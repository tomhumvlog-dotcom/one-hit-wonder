"""Train the app's EfficientNet-B0 image detector from at most 100 CIFAKE images."""

from __future__ import annotations

import argparse
import random
import zipfile
from io import BytesIO
from pathlib import Path

import torch
from PIL import Image
from torch import nn
from torch.utils.data import DataLoader, TensorDataset
from torchvision import models, transforms
from torchvision.transforms import InterpolationMode

IMAGE_SIZE = 224
MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)
SEED = 17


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


def load_samples(archive_path: Path, limit_per_class: int = 50):
    rng = random.Random(SEED)
    selected: list[tuple[str, int]] = []
    with zipfile.ZipFile(archive_path) as archive:
        names = archive.namelist()
        for folder, label in (("real/", 0), ("fake/", 1)):
            candidates = [
                name for name in names
                if name.startswith(folder) and name.lower().endswith((".jpg", ".jpeg", ".png"))
            ]
            if len(candidates) < limit_per_class:
                raise RuntimeError(f"Dataset archive does not contain enough samples in {folder}")
            rng.shuffle(candidates)
            selected.extend((name, label) for name in candidates[:limit_per_class])

        transform = transforms.Compose([
            transforms.Resize((IMAGE_SIZE, IMAGE_SIZE), interpolation=InterpolationMode.BILINEAR),
            transforms.ToTensor(),
            transforms.Normalize(mean=MEAN, std=STD),
        ])
        samples = []
        for name, label in selected:
            with Image.open(BytesIO(archive.read(name))) as image:
                samples.append((transform(image.convert("RGB")), float(label)))

    rng.shuffle(samples)
    images = torch.stack([sample[0] for sample in samples])
    labels = torch.tensor([sample[1] for sample in samples], dtype=torch.float32)
    train_indices = list(range(0, 40)) + list(range(50, 90))
    val_indices = list(range(40, 50)) + list(range(90, 100))
    return (
        TensorDataset(images[train_indices], labels[train_indices]),
        TensorDataset(images[val_indices], labels[val_indices]),
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=12)
    args = parser.parse_args()

    random.seed(SEED)
    torch.manual_seed(SEED)
    train_data, validation_data = load_samples(args.archive)
    loader = DataLoader(train_data, batch_size=8, shuffle=True)
    validation_loader = DataLoader(validation_data, batch_size=8)

    weights = models.EfficientNet_B0_Weights.DEFAULT
    efficientnet = models.efficientnet_b0(weights=weights)
    for parameter in efficientnet.features.parameters():
        parameter.requires_grad = False
    model = AIImageDetector(
        backbone=efficientnet.features,
        feature_dim=efficientnet.classifier[1].in_features,
    )
    device = torch.device("cpu")
    model.to(device)
    optimizer = torch.optim.AdamW(model.classifier.parameters(), lr=2e-3, weight_decay=1e-3)
    loss_fn = nn.BCEWithLogitsLoss()
    best_accuracy = -1.0

    for epoch in range(args.epochs):
        model.train()
        for inputs, labels in loader:
            inputs, labels = inputs.to(device), labels.to(device).unsqueeze(1)
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(model(inputs), labels)
            loss.backward()
            optimizer.step()

        model.eval()
        correct = total = 0
        with torch.inference_mode():
            for inputs, labels in validation_loader:
                predictions = (torch.sigmoid(model(inputs.to(device)).squeeze(1)) >= 0.5).cpu()
                correct += int((predictions == labels.bool()).sum())
                total += len(labels)
        accuracy = correct / total
        print(f"epoch {epoch + 1}/{args.epochs}: validation_accuracy={accuracy:.2f}", flush=True)
        if accuracy > best_accuracy:
            best_accuracy = accuracy
            args.output.parent.mkdir(parents=True, exist_ok=True)
            torch.save({"model_state_dict": model.cpu().state_dict()}, args.output)
            model.to(device)

    print(f"Saved checkpoint: {args.output} (validation accuracy={best_accuracy:.2f}, images=100)")


if __name__ == "__main__":
    main()
