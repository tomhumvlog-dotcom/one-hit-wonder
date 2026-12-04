"""Evaluate an app-compatible image detector on the fixed 20-image CIFAKE holdout."""

from __future__ import annotations

import argparse
from pathlib import Path

import torch
from torch import nn
from torchvision import models

from train_image_model import load_samples


class AIImageDetector(nn.Module):
    def __init__(self, backbone: nn.Module, feature_dim: int, dropout: float = 0.4):
        super().__init__()
        self.backbone = backbone
        self.avgpool = nn.AdaptiveAvgPool2d(1)
        self.classifier = nn.Sequential(nn.Dropout(p=dropout), nn.Linear(feature_dim, 1))

    def forward(self, inputs: torch.Tensor) -> torch.Tensor:
        features = self.backbone(inputs)
        pooled = self.avgpool(features)
        return self.classifier(torch.flatten(pooled, 1))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    args = parser.parse_args()

    _, holdout = load_samples(args.archive)
    images, labels = holdout.tensors
    model_def = models.efficientnet_b0(weights=None)
    model = AIImageDetector(
        backbone=model_def.features,
        feature_dim=model_def.classifier[1].in_features,
    )
    checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    model.load_state_dict(checkpoint["model_state_dict"], strict=True)
    model.eval()

    with torch.inference_mode():
        predictions = (torch.sigmoid(model(images).squeeze(1)) >= 0.5).long()
    actual = labels.long()
    tn = int(((actual == 0) & (predictions == 0)).sum())
    fp = int(((actual == 0) & (predictions == 1)).sum())
    fn = int(((actual == 1) & (predictions == 0)).sum())
    tp = int(((actual == 1) & (predictions == 1)).sum())
    accuracy = (tp + tn) / max(1, len(actual))
    precision_fake = tp / max(1, tp + fp)
    recall_fake = tp / max(1, tp + fn)
    precision_real = tn / max(1, tn + fn)
    recall_real = tn / max(1, tn + fp)

    print(f"holdout_count={len(actual)} (selected dataset cap: 100 total)")
    print(f"confusion_matrix rows=actual[real,fake], columns=predicted[real,fake]: [[{tn}, {fp}], [{fn}, {tp}]]")
    print(f"accuracy={accuracy:.3f}")
    print(f"real precision={precision_real:.3f} recall={recall_real:.3f}")
    print(f"fake precision={precision_fake:.3f} recall={recall_fake:.3f}")
    print("Note: this holdout was used to choose the best training epoch; treat the metrics as exploratory, not an independent final test.")


if __name__ == "__main__":
    main()
