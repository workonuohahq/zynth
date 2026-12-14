"""ZYNTH-owned BioCore model definitions.

These are randomly initialized research architectures, not trained models.
They must not be loaded by the production runtime until provenance, evaluation,
security and privacy release gates have passed.
"""
from __future__ import annotations

import torch
from torch import nn
from torch.nn import functional as F

ARCHITECTURE_VERSION = "zynth-biocore-v1"
PAD_CLASSES = ("bona_fide", "print", "display_replay", "mask", "injection")


class ConvNormAct(nn.Sequential):
    def __init__(self, in_channels: int, out_channels: int, stride: int = 1):
        super().__init__(
            nn.Conv2d(in_channels, out_channels, 3, stride=stride, padding=1, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.SiLU(inplace=True),
        )


class ResidualBlock(nn.Module):
    def __init__(self, channels: int):
        super().__init__()
        self.layers = nn.Sequential(
            ConvNormAct(channels, channels),
            nn.Conv2d(channels, channels, 3, padding=1, bias=False),
            nn.BatchNorm2d(channels),
        )

    def forward(self, value: torch.Tensor) -> torch.Tensor:
        return F.silu(value + self.layers(value))


class CompactBackbone(nn.Module):
    def __init__(self, width: int = 32):
        super().__init__()
        self.features = nn.Sequential(
            ConvNormAct(3, width, 2),
            ConvNormAct(width, width * 2, 2),
            ResidualBlock(width * 2),
            ConvNormAct(width * 2, width * 4, 2),
            ResidualBlock(width * 4),
            ConvNormAct(width * 4, width * 6, 2),
            ResidualBlock(width * 6),
        )
        self.output_channels = width * 6

    def forward(self, images: torch.Tensor) -> torch.Tensor:
        return self.features(images)


class FaceDetector(nn.Module):
    """Anchor-free face detector with objectness, box and five-landmark heads."""

    def __init__(self, width: int = 32):
        super().__init__()
        self.backbone = CompactBackbone(width)
        channels = self.backbone.output_channels
        self.objectness = nn.Conv2d(channels, 1, 1)
        self.boxes = nn.Conv2d(channels, 4, 1)
        self.landmarks = nn.Conv2d(channels, 10, 1)

    def forward(self, images: torch.Tensor) -> dict[str, torch.Tensor]:
        features = self.backbone(images)
        return {
            "objectness": self.objectness(features),
            "boxes": self.boxes(features),
            "landmarks": self.landmarks(features),
        }


class FaceEmbeddingNet(nn.Module):
    """Compact L2-normalized identity embedding; classifier head is training-only."""

    def __init__(self, embedding_dim: int = 512, identity_count: int = 1, width: int = 32):
        super().__init__()
        if embedding_dim < 64 or embedding_dim > 4096:
            raise ValueError("embedding_dim must be between 64 and 4096")
        if identity_count < 1:
            raise ValueError("identity_count must be positive")
        self.backbone = CompactBackbone(width)
        self.pool = nn.AdaptiveAvgPool2d(1)
        self.projection = nn.Linear(self.backbone.output_channels, embedding_dim)
        self.identity_classifier = nn.Linear(embedding_dim, identity_count, bias=False)

    def forward(self, images: torch.Tensor) -> dict[str, torch.Tensor]:
        features = self.pool(self.backbone(images)).flatten(1)
        embedding = F.normalize(self.projection(features), p=2, dim=1)
        return {
            "embedding": embedding,
            "identity_logits": self.identity_classifier(embedding),
        }


class ArcMarginHead(nn.Module):
    """Additive angular-margin logits for identity classification during training."""

    def __init__(self, embedding_dim: int, identity_count: int, margin: float = 0.5, scale: float = 64.0):
        super().__init__()
        if identity_count < 2:
            raise ValueError("ArcMarginHead requires at least two training identities")
        self.weight = nn.Parameter(torch.empty(identity_count, embedding_dim))
        nn.init.xavier_uniform_(self.weight)
        self.margin = margin
        self.scale = scale

    def forward(self, embeddings: torch.Tensor, labels: torch.Tensor) -> torch.Tensor:
        cosine = F.linear(F.normalize(embeddings), F.normalize(self.weight)).clamp(-1.0, 1.0)
        sine = torch.sqrt((1.0 - cosine.square()).clamp_min(1e-7))
        phi = cosine * torch.cos(torch.tensor(self.margin, device=cosine.device)) - sine * torch.sin(torch.tensor(self.margin, device=cosine.device))
        one_hot = F.one_hot(labels, num_classes=self.weight.shape[0]).to(dtype=cosine.dtype)
        return (one_hot * phi + (1.0 - one_hot) * cosine) * self.scale


class TemporalPADNet(nn.Module):
    """Frame-sequence PAD classifier; five output classes separate attack species."""

    def __init__(self, hidden_size: int = 256, width: int = 24):
        super().__init__()
        self.backbone = CompactBackbone(width)
        self.pool = nn.AdaptiveAvgPool2d(1)
        self.temporal = nn.GRU(
            input_size=self.backbone.output_channels,
            hidden_size=hidden_size,
            batch_first=True,
            bidirectional=True,
        )
        self.classifier = nn.Sequential(
            nn.LayerNorm(hidden_size * 2),
            nn.Linear(hidden_size * 2, len(PAD_CLASSES)),
        )

    def forward(self, frame_sequences: torch.Tensor) -> torch.Tensor:
        if frame_sequences.ndim != 5:
            raise ValueError("PAD input must have shape [batch, time, channels, height, width]")
        batch, steps, channels, height, width = frame_sequences.shape
        if steps < 3 or steps > 12 or channels != 3:
            raise ValueError("PAD requires 3-12 RGB frames per sequence")
        frames = frame_sequences.reshape(batch * steps, channels, height, width)
        features = self.pool(self.backbone(frames)).flatten(1)
        sequence = features.reshape(batch, steps, -1)
        temporal, _ = self.temporal(sequence)
        return self.classifier(temporal[:, -1, :])
