"""The hybrid CNN-LSTM classifier (PyTorch port of the Keras tutorial's model) behind the Classifier interface.

Network: Embedding → Conv1D (ReLU, 'same' padding) → MaxPool1D → LSTM (last hidden state) → Dropout →
Linear → sigmoid. Training: class-weighted binary cross-entropy (``pos_weight`` = ham/spam ratio of the
training split), Adam, early stopping on validation loss with the best epoch's weights restored.
Callers only pass strings; tensors stay inside this module.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn

from .classifiers import Classifier
from .environment import resolve_device
from .evaluation import threshold_metrics
from .tokenizers import PAD_ID, make_tokenizer, tokenizer_from_dict


class CnnLstmNet(nn.Module):
    def __init__(self, vocab_size, embedding_dim, filters, kernel_size, pool_size, lstm_units, dropout):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, embedding_dim, padding_idx=PAD_ID)
        self.conv = nn.Conv1d(embedding_dim, filters, kernel_size, padding="same")
        self.pool = nn.MaxPool1d(pool_size, ceil_mode=True)
        self.lstm = nn.LSTM(filters, lstm_units, batch_first=True)
        self.dropout = nn.Dropout(dropout)
        self.out = nn.Linear(lstm_units, 1)

    def forward(self, ids):  # (batch, seq) -> logits (batch,)
        x = self.embedding(ids).transpose(1, 2)  # (batch, emb, seq)
        x = self.pool(torch.relu(self.conv(x))).transpose(1, 2)  # (batch, seq/pool, filters)
        _, (h, _) = self.lstm(x)
        return self.out(self.dropout(h[-1])).squeeze(-1)


class CnnLstmClassifier(Classifier):
    kind = "cnn_lstm"
    ARCH = ("embedding_dim", "filters", "kernel_size", "pool_size", "lstm_units", "dropout")
    DEFAULTS = {
        "embedding_dim": 128, "filters": 64, "kernel_size": 5, "pool_size": 2, "lstm_units": 64, "dropout": 0.4,
        "learning_rate": 1e-3, "batch_size": 32, "epochs": 10, "patience": 3, "class_weighted": True,
    }

    def __init__(self, params=None, seed=0, tokenizer_config=None, device="auto"):
        super().__init__({**self.DEFAULTS, **(params or {})}, seed)
        self.tokenizer = make_tokenizer(tokenizer_config or {"kind": "word"})
        self.device = resolve_device(device)
        self.net: CnnLstmNet | None = None
        # Optional live-view hook: on_batch(epoch, batch, batches, loss, correct, size) after each optimiser step.
        # It may raise to stop training (the explorer does when its browser tab goes away).
        self.on_batch = None

    def _build_net(self):
        self.net = CnnLstmNet(self.tokenizer.vocab_size, **{k: self.params[k] for k in self.ARCH}).to(self.device)

    def _tensor(self, texts):
        return torch.from_numpy(self.tokenizer.encode(list(texts)))

    def fit(self, train, val, log=None):
        p = self.params
        torch.manual_seed(self.seed)
        self.tokenizer.fit(train.texts)
        self._build_net()
        x_train, y_train = self._tensor(train.texts), torch.tensor(train.labels, dtype=torch.float32)
        x_val, y_val = self._tensor(val.texts), torch.tensor(val.labels, dtype=torch.float32)
        spam = float(train.labels.sum())
        pos_weight = (len(train) - spam) / spam if p["class_weighted"] and spam else 1.0
        loss_fn = nn.BCEWithLogitsLoss(pos_weight=torch.tensor(pos_weight, device=self.device))
        optimizer = torch.optim.Adam(self.net.parameters(), lr=p["learning_rate"])
        rng = np.random.default_rng(self.seed)

        best_loss, best_state, waited = float("inf"), None, 0
        self.history = []
        for epoch in range(1, p["epochs"] + 1):
            self.net.train()
            order = torch.from_numpy(rng.permutation(len(train)))
            total, correct = 0.0, 0
            batches = -(-len(order) // p["batch_size"])
            for start in range(0, len(order), p["batch_size"]):
                idx = order[start:start + p["batch_size"]]
                xb, yb = x_train[idx].to(self.device), y_train[idx].to(self.device)
                optimizer.zero_grad()
                logits = self.net(xb)
                loss = loss_fn(logits, yb)
                loss.backward()
                optimizer.step()
                total += loss.item() * len(idx)
                hits = ((logits >= 0).float() == yb).sum().item()
                correct += hits
                if self.on_batch:
                    self.on_batch(epoch, start // p["batch_size"] + 1, batches, loss.item(), hits, len(idx))

            val_logits = self._logits(x_val)
            val_loss = loss_fn(val_logits.to(self.device), y_val.to(self.device)).item()
            val_metrics = threshold_metrics(val.labels, torch.sigmoid(val_logits).numpy())
            self.history.append({
                "epoch": epoch, "train_loss": round(total / len(train), 6),
                "train_accuracy": round(correct / len(train), 6), "val_loss": round(val_loss, 6),
                "val_accuracy": val_metrics["accuracy"], "val_f1": val_metrics["f1"],
            })
            if log:
                h = self.history[-1]
                log(f"    epoch {epoch:>2}: train loss {h['train_loss']:.4f}, val loss {h['val_loss']:.4f}, "
                    f"val acc {h['val_accuracy']:.4f}, val F1 {h['val_f1']:.4f}")
            if val_loss < best_loss - 1e-6:
                best_loss, best_state, waited = val_loss, copy.deepcopy(self.net.state_dict()), 0
            else:
                waited += 1
                if waited >= p["patience"]:
                    break
        if best_state is not None:
            self.net.load_state_dict(best_state)
        self.best_epoch = int(np.argmin([h["val_loss"] for h in self.history])) + 1

    @torch.no_grad()
    def _logits(self, x: torch.Tensor, batch_size: int = 512) -> torch.Tensor:
        self.net.eval()
        parts = [self.net(x[i:i + batch_size].to(self.device)).cpu() for i in range(0, len(x), batch_size)]
        return torch.cat(parts) if parts else torch.empty(0)

    def predict_proba(self, texts):
        return torch.sigmoid(self._logits(self._tensor(texts))).numpy().astype(np.float64)

    def tokens(self, text):
        return self.tokenizer.split(text)

    def describe(self):
        info = super().describe()
        info["tokenizer"] = {**self.tokenizer.config, "max_len": self.tokenizer.max_len,
                             "vocab_size_actual": self.tokenizer.vocab_size}
        if self.net is not None:
            info["trainable_parameters"] = sum(p.numel() for p in self.net.parameters() if p.requires_grad)
        if self.history:
            info["best_epoch"] = self.best_epoch
        return info

    def _save_files(self, folder):
        (folder / "tokenizer.json").write_text(json.dumps(self.tokenizer.to_dict()), encoding="utf-8")
        torch.save(self.net.state_dict(), folder / "model.pt")

    @classmethod
    def _load_files(cls, folder, meta, device="auto"):
        obj = cls(meta["params"], meta["seed"], tokenizer_config=meta["tokenizer"], device=device)
        obj.tokenizer = tokenizer_from_dict(json.loads((folder / "tokenizer.json").read_text(encoding="utf-8")))
        obj._build_net()
        obj.net.load_state_dict(torch.load(folder / "model.pt", map_location=obj.device, weights_only=True))
        obj.net.eval()
        return obj
