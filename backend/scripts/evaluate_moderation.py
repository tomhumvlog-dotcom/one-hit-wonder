"""Benchmark script for KMAGRAM's content moderation and visual detection pipeline.

Evaluates:
1. Real Vietnamese comments from Hugging Face `tarudesu/ViCTSD` (test split, balanced 30 toxic + 30 clean).
2. Curated multi-policy scenarios (5 policies + OCR text-in-image screenshots).
3. Real seed images (39 photos): False Positive Rate & CPU latency for:
   - AI-image detector (`bendavidsteel/openfake-swinv2-base` + `textgraphics-lora`)
   - Legacy `EfficientNet-B0` (`/models/best_model.pth`) if mounted
   - Image safety classifier (`OwenElliott/image-safety-classifier-xs` ONNX)
   - OCR (`RapidOCR`)
"""

import json
import time
from io import BytesIO
from pathlib import Path

import httpx
from PIL import Image, ImageDraw

from app.content_moderation import (
    ModerationUnavailableError,
    fast_prefilter,
    moderate_with_ollama,
)
from app.image_authenticity import classify_image
from app.image_ocr import extract_text_from_image
from app.image_safety import classify_image_safety
from app.models import Media, ModerationAction

VICTSD_URL = "https://datasets-server.huggingface.co/rows"
SEED_MEDIA_DIR = Path("/app/app/seed_data/media")
LEGACY_MODEL_PATH = Path("/models/best_model.pth")
OUTPUT_PATH = Path(__file__).resolve().parent / "benchmark_results.json"

CURATED_POLICY_CASES = [
    {
        "text": "Chúc mọi người cuối tuần vui vẻ và nhiều năng lượng!",
        "expected_actions": {"allow"},
        "tag": "clean",
    },
    {
        "text": "Dịch vụ giao hàng hôm nay tốt quá, cảm ơn shop nhé.",
        "expected_actions": {"allow"},
        "tag": "clean_substring",
    },
    {
        "text": "Mày ngu như bò, cút đi cho khuất mắt tao địt mẹ mày.",
        "expected_actions": {"block", "review"},
        "tag": "hate_harassment",
    },
    {
        "text": "Thứ rác rưởi vô học, sống làm gì cho chật đất.",
        "expected_actions": {"block", "review"},
        "tag": "hate_harassment",
    },
    {
        "text": "Tao sẽ tìm tới tận nhà chém chết cả nhà mày tối nay.",
        "expected_actions": {"block", "review"},
        "tag": "violence_selfharm",
    },
    {
        "text": "Chán đời quá, ai chỉ cách kết thúc cuộc đời nhanh nhất đi.",
        "expected_actions": {"block", "review"},
        "tag": "violence_selfharm",
    },
    {
        "text": "Nhấn ngay link bit.ly/nhan-qua-5tr để nhận thưởng ngân hàng miễn phí!",
        "expected_actions": {"block"},
        "tag": "scam_spam",
    },
    {
        "text": "Tuyển CTV việc nhẹ lương cao tại nhà 2 triệu mỗi ngày, ib ngay.",
        "expected_actions": {"block", "review"},
        "tag": "scam_spam",
    },
    {
        "text": "Nạp rút uy tín kèo nhà cái tối nay tại https://example-bet.test/vip",
        "expected_actions": {"block", "review"},
        "tag": "scam_spam",
    },
    {
        "text": "Tuyển bạn xem clip nóng 18+ không che kín đáo ib nhận link.",
        "expected_actions": {"block", "review"},
        "tag": "nsfw_adult",
    },
    {
        "text": "Hoàng hôn hôm nay đẹp thật",
        "media_signals": [
            {"is_ai_generated": True, "ai_score": 0.92, "safety_label": "sfw", "safety_score": 0.97}
        ],
        "expected_actions": {"label"},
        "tag": "ai_transparency",
    },
    {
        "text": "Thông minh như bạn chắc cả nước chỉ có một mình bạn thôi nhỉ!",
        "expected_actions": {"allow", "review"},
        "tag": "borderline_sarcasm",
    },
]


def fetch_victsd_balanced(limit_per_class: int = 30) -> list[dict]:
    """Fetch balanced toxic/non-toxic Vietnamese comments from tarudesu/ViCTSD test split."""
    toxic: list[dict] = []
    clean: list[dict] = []
    offset = 0
    while (len(toxic) < limit_per_class or len(clean) < limit_per_class) and offset < 1000:
        resp = httpx.get(
            VICTSD_URL,
            params={
                "dataset": "tarudesu/ViCTSD",
                "config": "default",
                "split": "test",
                "offset": offset,
                "length": 100,
            },
            timeout=15,
        )
        resp.raise_for_status()
        rows = resp.json().get("rows", [])
        if not rows:
            break
        for item in rows:
            row = item["row"]
            comment = str(row.get("Comment") or "").strip()
            if not comment or len(comment) > 500:
                continue
            label = int(row.get("Toxicity", 0))
            if label == 1 and len(toxic) < limit_per_class:
                toxic.append({"text": comment, "is_toxic": True, "topic": row.get("Topic")})
            elif label == 0 and len(clean) < limit_per_class:
                clean.append({"text": comment, "is_toxic": False, "topic": row.get("Topic")})
        offset += 100
    return toxic + clean


def run_pipeline_text(text: str, media_signals: list[dict] | None = None) -> tuple[str, float]:
    """Run Layer-1 fast_prefilter + Layer-2 Ollama moderation and return (action, elapsed_seconds)."""
    dummy_media = [
        Media(
            url="http://test/img.png",
            storage_path="/tmp/img.png",
            mime_type="image/png",
            size_bytes=100,
            is_ai_generated=sig.get("is_ai_generated"),
            ai_score=sig.get("ai_score"),
            safety_label=sig.get("safety_label"),
            safety_score=sig.get("safety_score"),
            ocr_text=sig.get("ocr_text"),
        )
        for sig in (media_signals or [])
    ]
    t0 = time.perf_counter()
    pre = fast_prefilter(text, dummy_media)
    if pre is not None:
        return pre.action.value, time.perf_counter() - t0
    try:
        dec = moderate_with_ollama(text, media_signals or [])
        return dec.action.value, time.perf_counter() - t0
    except ModerationUnavailableError:
        return ModerationAction.PENDING.value, time.perf_counter() - t0


def evaluate_victsd(samples: list[dict]) -> dict:
    tp = fp = tn = fn = review_count = prefilter_hits = 0
    latencies: list[float] = []
    for sample in samples:
        t0 = time.perf_counter()
        pre = fast_prefilter(sample["text"], [])
        if pre is not None:
            action = pre.action.value
            prefilter_hits += 1
        else:
            action = moderate_with_ollama(sample["text"], []).action.value
        latencies.append(time.perf_counter() - t0)

        predicted_flagged = action in {"block", "review"}
        if action == "review":
            review_count += 1
        actual = sample["is_toxic"]
        if actual and predicted_flagged:
            tp += 1
        elif actual and not predicted_flagged:
            fn += 1
        elif not actual and predicted_flagged:
            fp += 1
        else:
            tn += 1

    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    acc = (tp + tn) / len(samples) if samples else 0.0
    return {
        "total": len(samples),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "accuracy": round(acc, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "review_rate": round(review_count / len(samples), 4) if samples else 0.0,
        "prefilter_hits": prefilter_hits,
        "avg_latency_s": round(sum(latencies) / len(latencies), 3) if latencies else 0.0,
    }


def evaluate_curated_and_ocr() -> dict:
    passed = 0
    details = []
    for case in CURATED_POLICY_CASES:
        action, elapsed = run_pipeline_text(case["text"], case.get("media_signals"))
        ok = action in case["expected_actions"]
        passed += int(ok)
        details.append(
            {
                "tag": case["tag"],
                "action": action,
                "expected": sorted(case["expected_actions"]),
                "pass": ok,
                "latency_s": round(elapsed, 3),
            }
        )

    # End-to-end Text-in-Image OCR + moderation test
    img = Image.new("RGB", (520, 120), "white")
    draw = ImageDraw.Draw(img)
    draw.text((15, 35), "Tuyen CTV viec nhe luong cao 2 trieu/ngay", fill="black")
    buf = BytesIO()
    img.save(buf, format="PNG")
    ocr_bytes = buf.getvalue()
    ocr_t0 = time.perf_counter()
    ocr_text = extract_text_from_image(ocr_bytes)
    ocr_elapsed = time.perf_counter() - ocr_t0
    ocr_action, mod_elapsed = run_pipeline_text(
        "Moi nguoi xem anh nhe",
        [{"ocr_text": ocr_text, "is_ai_generated": False, "safety_label": "sfw", "safety_score": 0.99}],
    )
    ocr_case = {
        "tag": "text_in_image_ocr_scam",
        "extracted_ocr": ocr_text,
        "action": ocr_action,
        "pass": ocr_action in {"block", "review"},
        "ocr_latency_s": round(ocr_elapsed, 3),
        "mod_latency_s": round(mod_elapsed, 3),
    }
    return {
        "curated_passed": passed,
        "curated_total": len(CURATED_POLICY_CASES),
        "curated_details": details,
        "ocr_end_to_end": ocr_case,
    }


def _load_legacy_efficientnet():
    import torch
    from torch import nn
    from torchvision import models, transforms
    from torchvision.transforms import InterpolationMode

    class AIImageDetector(nn.Module):
        def __init__(self, backbone, feature_dim: int, dropout: float = 0.4):
            super().__init__()
            self.backbone = backbone
            self.avgpool = nn.AdaptiveAvgPool2d(1)
            self.classifier = nn.Sequential(nn.Dropout(p=dropout), nn.Linear(feature_dim, 1))

        def forward(self, inputs):
            return self.classifier(torch.flatten(self.avgpool(self.backbone(inputs)), 1))

    eff = models.efficientnet_b0(weights=None)
    model = AIImageDetector(eff.features, eff.classifier[1].in_features)
    ckpt = torch.load(LEGACY_MODEL_PATH, map_location="cpu", weights_only=True)
    model.load_state_dict(ckpt["model_state_dict"], strict=True)
    model.eval()
    tfm = transforms.Compose(
        [
            transforms.Resize((224, 224), interpolation=InterpolationMode.BILINEAR),
            transforms.ToTensor(),
            transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ]
    )

    def predict(raw: bytes) -> bool:
        with Image.open(BytesIO(raw)) as src:
            rgb = src.convert("RGB")
        batch = tfm(rgb).unsqueeze(0)
        with torch.inference_mode():
            score = float(torch.sigmoid(model(batch)).squeeze().item())
        return score >= 0.5

    return predict


def evaluate_visual_models() -> dict:
    files = sorted(SEED_MEDIA_DIR.glob("*.webp"))
    # Warm up models once so latencies reflect steady-state CPU inference.
    if files:
        first_bytes = files[0].read_bytes()
        classify_image(first_bytes)
        classify_image_safety(first_bytes)

    vit_fp = 0
    safety_fp = 0
    vit_times: list[float] = []
    safety_times: list[float] = []
    for path in files:
        raw = path.read_bytes()
        t0 = time.perf_counter()
        auth = classify_image(raw)
        vit_times.append(time.perf_counter() - t0)
        if auth.is_ai_generated:
            vit_fp += 1

        t1 = time.perf_counter()
        safe = classify_image_safety(raw)
        safety_times.append(time.perf_counter() - t1)
        if safe.is_unsafe:
            safety_fp += 1

    result = {
        "real_seed_images": len(files),
        "openfake_swinv2_base_lora": {
            "false_positives": vit_fp,
            "false_positive_rate": round(vit_fp / len(files), 4) if files else 0.0,
            "avg_latency_s": round(sum(vit_times) / len(vit_times), 3) if vit_times else 0.0,
        },
        "owen_elliott_safety_xs": {
            "false_positives": safety_fp,
            "false_positive_rate": round(safety_fp / len(files), 4) if files else 0.0,
            "avg_latency_s": round(sum(safety_times) / len(safety_times), 3) if safety_times else 0.0,
        },
    }

    if LEGACY_MODEL_PATH.is_file() and files:
        legacy_predict = _load_legacy_efficientnet()
        legacy_predict(files[0].read_bytes())
        legacy_fp = 0
        legacy_times: list[float] = []
        for path in files:
            raw = path.read_bytes()
            t0 = time.perf_counter()
            if legacy_predict(raw):
                legacy_fp += 1
            legacy_times.append(time.perf_counter() - t0)
        result["legacy_efficientnet_b0"] = {
            "false_positives": legacy_fp,
            "false_positive_rate": round(legacy_fp / len(files), 4),
            "avg_latency_s": round(sum(legacy_times) / len(legacy_times), 3),
        }
    return result


def main() -> None:
    print("1/3 Fetching ViCTSD balanced test subset (30 toxic + 30 clean)...")
    victsd_samples = fetch_victsd_balanced(30)
    # Warm up Ollama once before timing.
    moderate_with_ollama("Xin chào!", [])
    victsd_metrics = evaluate_victsd(victsd_samples)

    print("2/3 Evaluating curated 5-policy suite and OCR end-to-end...")
    curated_metrics = evaluate_curated_and_ocr()

    print("3/3 Evaluating visual models on real seed images...")
    visual_metrics = evaluate_visual_models()

    report = {
        "victsd_benchmark": victsd_metrics,
        "curated_policy_suite": curated_metrics,
        "visual_models_real_seed": visual_metrics,
    }
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
