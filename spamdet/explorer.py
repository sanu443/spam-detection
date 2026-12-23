"""The interactive presentation's web server (``spamdet explore``): the pages in ``spamdet/web/`` plus a JSON API
over ``spamdet.explain``, and ``/api/train``, which trains one of the run's models live and streams its epochs
(server-sent events). Standard library only (``http.server``), so it runs offline with nothing extra installed.

``Explorer`` holds the loaded run (record, first-seed models on CPU, the dataset split when it's on disk) and
answers each API call; ``make_server`` wires it to HTTP. ``export`` writes the snapshot ``spamdet/web/data.js``,
with which the presentation also opens by double-click, without this server.
"""
from __future__ import annotations

import json
import math
import select
import socket
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from . import explain
from .obfuscation import TYPES

WEB = Path(__file__).parent / "web"
DATA_JS = WEB / "data.js"
ANALYSIS = Path(__file__).resolve().parents[1] / "paper" / "analysis.json"
RUN_COMMAND = "uv run spamdet run configs/full.toml --report"
DOWNLOAD_COMMAND = "uv run spamdet download"
# Set here, not taken from ``mimetypes``: on Windows that reads the registry, which may map .js to text/plain.
CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8",
    ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
    ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
}


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


class Explorer:
    """One loaded run. ``results``: a results.json, run folder or results folder (newest full run)."""

    def __init__(self, results: str | Path = "results", device: str = "cpu", train_device: str = "auto"):
        from .reporting import latest_record_path, load_record

        path = Path(results)
        if path.is_dir() and not (path / "results.json").is_file():
            path = latest_record_path(path)
            if path is None:
                raise FileNotFoundError(f"No runs in {results}. Run `{RUN_COMMAND}` first.")
        self.record = load_record(path)
        self.record_path = self.record["path"]
        self.device = device
        self.train_device = train_device  # for /api/train only; the loaded models stay on ``device``
        self._training = threading.Lock()  # one live training at a time
        self._models = None
        self._splits = None
        self._lock = threading.Lock()

    # -------------------------------------------------- loading

    @property
    def models(self) -> dict:
        with self._lock:
            if self._models is None:
                from .reporting import first_seed_models

                models = first_seed_models(self.record_path, device=self.device)
                if not models:
                    raise ApiError(f"Run {self.record['run_id']} has no saved models. Run `{RUN_COMMAND}`.", 503)
                self._models = models
            return self._models

    def model(self, name: str, kind: str | None = None):
        models = self.models
        if name not in models:
            raise ApiError(f"No model named {name!r}; this run has {', '.join(models)}.")
        if kind and models[name].kind != kind:
            raise ApiError(f"{name} is a {models[name].kind} model, not {kind}.")
        return models[name]

    def _default(self, q, preferred: str, kind: str, tokenizer: str | None = None):
        """The model named in the query, else this run's model for that part."""
        name = q.get("model") or explain._role(self.models, preferred, kind, tokenizer)
        if name is None:
            raise ApiError(f"This run has no {kind} model.")
        return str(name), self.model(str(name), kind)

    def splits(self):
        """The run's own train/val/test split, or None when the dataset isn't on disk."""
        with self._lock:
            if self._splits is None:
                from .data import DatasetError, load_dataset, split_dataset

                cfg = self.record["config"]
                try:
                    data = load_dataset(cfg["dataset_path"])
                except DatasetError:
                    return None
                self._splits = split_dataset(data, cfg["split"]["val"], cfg["split"]["test"], cfg["split_seed"],
                                             cfg["subsample"])
            return self._splits

    # -------------------------------------------------- API

    def info(self, _):
        """Cheap: from the record alone, no model is loaded."""
        r = self.record
        return {"run_id": r["run_id"], "created": r["created"], "dataset": r["dataset"],
                "environment": r["environment"], "types": list(TYPES), "presets": explain.PROBE_MESSAGES,
                "models": {n: v["seeds"][0]["description"] for n, v in r["variants"].items()},
                "metrics": {n: v["aggregate"]["metrics"] for n, v in r["variants"].items()}}

    def tokenize(self, q):
        return explain.tokenize(self.models, _text(q))

    def predict(self, q):
        texts = q.get("texts")
        if texts is None:
            texts = [_text(q)]
        elif not isinstance(texts, list):
            raise ApiError("`texts` must be a list of messages.")
        return explain.predict(self.models, [str(t)[:MAX_TEXT] for t in texts][:200])

    def trace(self, q):
        """One message through every model: the shape of a ``FIXTURE.presets`` entry."""
        return explain.trace(self.models, _text(q))

    def bpe(self, q):
        return explain.bpe_trace(self._default(q, "cnn_lstm_bpe", "cnn_lstm", "bpe")[1], _text(q))

    def bayes(self, q):
        model = self._default(q, "naive_bayes", "naive_bayes")[1]
        return {**explain.nb_explain(model, _text(q)), "top": explain.nb_top_words(model)}

    def network(self, q):
        name, model = self._default(q, "cnn_lstm_word", "cnn_lstm", "word")
        out = explain.cnn_trace(model, _text(q))
        out["description"] = self.record["variants"][name]["seeds"][0]["description"]
        return out

    def embedding(self, q):
        return explain.embedding_map(self._default(q, "cnn_lstm_word", "cnn_lstm", "word")[1],
                                     max(2, min(_int(q, "n", 400), 5000)))

    def obfuscate(self, q):
        from .obfuscation import obfuscate

        types = q.get("types") or list(TYPES)
        if isinstance(types, str):
            types = [t for t in types.split(",") if t]
        try:
            if "word" in q:
                return {"text": explain.obfuscate_word(str(q["word"])[:MAX_TEXT], str(q.get("kind", "leet")),
                                                       _int(q, "seed", 0))}
            return {"text": obfuscate(_text(q), types, _float(q, "strength", 0.3), _int(q, "seed", 0))}
        except ValueError as e:
            raise ApiError(str(e)) from e

    def dataset(self, _):
        s = self.splits()
        if s is None:
            return explain.dataset_overview(self.record)
        return explain.dataset_overview(self.record, s.train.texts, s.train.labels.tolist())

    def game(self, q):
        return explain.game_wave(self.models, self.record, max(1, _int(q, "level", 1)),
                                 max(1, min(_int(q, "n", 10), 50)), _int(q, "seed", 0))

    def results(self, _):
        return explain.results_view(self.record)

    ROUTES = {"info": info, "tokenize": tokenize, "predict": predict, "trace": trace, "bpe": bpe, "bayes": bayes,
              "network": network, "embedding": embedding, "obfuscate": obfuscate, "dataset": dataset,
              "game": game, "results": results}

    # -------------------------------------------------- live training

    def train(self, q, emit) -> None:
        """Train one of the run's variants as ``runner.run_experiment`` does (same config, split, seed and
        augmentation) and report it through ``emit(event)``: ``start``, one ``epoch`` per epoch of a CNN-LSTM,
        then ``done`` with the test metrics at threshold 0.5; any failure is one ``error`` event. ``emit``
        returns False once the listener is gone, which stops the training after the current epoch. The
        trained model is thrown away: nothing is written to the results folder."""
        if not self._training.acquire(blocking=False):
            emit({"type": "error", "error": "A training run is already going. Wait for it to finish, then "
                                            "start again."})
            return
        try:
            self._train(q, emit)
        except ApiError as e:
            emit({"type": "error", "error": str(e)})
        except Exception as e:  # noqa: BLE001 - shown in the page
            traceback.print_exc()
            emit({"type": "error", "error": f"Training failed: {type(e).__name__}: {e}"})
        finally:
            self._training.release()

    def _train(self, q, emit) -> None:
        from .environment import resolve_device
        from .evaluation import threshold_metrics
        from .runner import prepare_training

        cfg = self.record["config"]
        variants = {v["name"]: v for v in cfg["variants"] if v["name"] in self.record["variants"]}
        name = str(q.get("variant") or ("cnn_lstm_word" if "cnn_lstm_word" in variants else next(iter(variants))))
        if name not in variants:
            raise ApiError(f"No variant named {name!r}; this run has {', '.join(variants)}.")
        seed = _int(q, "seed", cfg["seeds"][0])
        if not 0 <= seed < 2 ** 32:
            raise ApiError("`seed` must be between 0 and 4294967295.")
        splits = self.splits()
        if splits is None:
            raise ApiError(f"The dataset isn't at {cfg['dataset_path']}, so there is nothing to train on. "
                           f"Run `{DOWNLOAD_COMMAND}`, then start again.", 503)
        variant = variants[name]
        deep = variant["kind"] == "cnn_lstm"
        device = resolve_device(self.train_device) if deep else "cpu"
        model, train = prepare_training(variant, seed, device, splits, cfg)
        p = model.params
        alive = emit({
            "type": "start", "variant": name, "kind": variant["kind"], "device": device, "train": len(train),
            "val": len(splits.val), "test": len(splits.test), "max_epochs": p["epochs"] if deep else None,
            "patience": p["patience"] if deep else None, "batch_size": p["batch_size"] if deep else None,
            "updates_per_epoch": math.ceil(len(train) / p["batch_size"]) if deep else None,
        }) is not False
        if not alive:
            return
        start = time.perf_counter()

        def on_epoch(h):
            nonlocal alive
            alive = emit({"type": "epoch", "epoch": h["epoch"], "train_loss": h["train_loss"],
                          "val_loss": h["val_loss"], "val_f1": h["val_f1"],
                          "seconds": round(time.perf_counter() - start, 3)}) is not False
            return alive

        try:
            model.fit(train, splits.val, on_epoch=on_epoch)
            seconds = time.perf_counter() - start
            if not alive:
                return
            metrics = threshold_metrics(splits.test.labels, model.predict_proba(splits.test.texts))
            emit({"type": "done", "seconds": round(seconds, 3),
                  "epochs_run": len(model.history) if deep else None,
                  "best_epoch": model.best_epoch if deep else None, "test": metrics})
        finally:
            del model
            if device == "cuda":
                import torch

                torch.cuda.empty_cache()

    # -------------------------------------------------- snapshot

    def presentation_data(self, analysis: dict | None = None) -> dict:
        return explain.presentation_data(self.record, self.models, analysis)


MAX_TEXT = 2000


def _text(q) -> str:
    text = q.get("text")
    if not isinstance(text, str):
        raise ApiError("Send the message as `text`.")
    return text[:MAX_TEXT]


def _number(q, key, default, cast):
    try:
        return cast(q.get(key, default))
    except (TypeError, ValueError) as e:
        raise ApiError(f"`{key}` must be a number.") from e


def _int(q, key, default):
    return _number(q, key, default, int)


def _float(q, key, default):
    return _number(q, key, default, float)


def static_file(web: Path, url_path: str) -> Path | None:
    """The file under ``web`` that a URL path names, or None: nothing outside ``web`` is ever served."""
    rel = unquote(url_path).lstrip("/") or "index.html"
    if "\x00" in rel or ":" in rel or "\\" in rel:  # drive letters, NTFS streams, Windows separators
        return None
    root = web.resolve()
    try:
        target = (root / rel).resolve()
    except (OSError, ValueError):
        return None
    if root not in target.parents or not target.is_file():
        return None
    return target


def make_server(explorer: Explorer, host: str = "127.0.0.1", port: int = 8600,
                web: Path | None = None) -> ThreadingHTTPServer:
    web = Path(web) if web is not None else WEB

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # quiet: the terminal shows only the URL and errors
            pass

        def _send(self, status, body: bytes, ctype: str):
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, status, obj):
            self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def _api(self, name, query):
            fn = Explorer.ROUTES.get(name)
            if fn is None:
                return self._json(404, {"error": f"No API call {name!r}."})
            if not isinstance(query, dict):
                return self._json(400, {"error": "Send a JSON object."})
            try:
                self._json(200, fn(explorer, query))
            except ApiError as e:
                self._json(e.status, {"error": str(e)})
            except Exception as e:  # noqa: BLE001 - shown in the page, not as a dead connection
                traceback.print_exc()
                self._json(500, {"error": f"{type(e).__name__}: {e}"})

        def _client_gone(self) -> bool:
            """True once the browser closed the connection (it sends nothing more after its request)."""
            try:
                if not select.select([self.connection], [], [], 0)[0]:
                    return False
                return self.connection.recv(1, socket.MSG_PEEK) == b""
            except (OSError, ValueError):
                return True

        def _train(self, query):
            """Server-sent events: one ``data: <json>`` message per training event, flushed as it happens."""
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            if self.command == "HEAD":
                return

            def emit(event) -> bool:
                if self._client_gone():
                    return False
                try:
                    self.wfile.write(b"data: " + json.dumps(event).encode("ascii") + b"\n\n")
                    self.wfile.flush()
                except OSError:  # the listener left mid-write
                    return False
                return True

            explorer.train(query, emit)

        def do_GET(self):
            url = urlparse(self.path)
            if url.path.startswith("/api/"):
                query = {k: v[-1] for k, v in parse_qs(url.query, keep_blank_values=True).items()}
                if url.path == "/api/train":
                    return self._train(query)
                return self._api(url.path[5:], query)
            target = static_file(web, url.path)
            if target is None:
                return self._send(404, b"Not found", "text/plain; charset=utf-8")
            ctype = CONTENT_TYPES.get(target.suffix.lower(), "application/octet-stream")
            self._send(200, target.read_bytes(), ctype)

        do_HEAD = do_GET

        def do_POST(self):
            url = urlparse(self.path)
            if not url.path.startswith("/api/"):
                return self._json(404, {"error": "Not found"})
            try:
                length = int(self.headers.get("Content-Length") or 0)
                query = json.loads(self.rfile.read(length) or b"{}")
            except ValueError:  # includes JSONDecodeError and UnicodeDecodeError
                return self._json(400, {"error": "The request body isn't JSON."})
            self._api(url.path[5:], query)

    return ThreadingHTTPServer((host, port), Handler)


def export(results: str | Path = "results", out: str | Path | None = None,
           analysis: str | Path | None = None) -> Path:
    """Write the presentation's data snapshot (``window.FIXTURE`` / ``window.EXTRA``) for a run to ``out``
    (default ``spamdet/web/data.js``). ``analysis``: a ``paper/analysis.json``; by default the project's own, when
    it exists and belongs to this run."""
    explorer = Explorer(results)
    data = None
    path = Path(analysis) if analysis else ANALYSIS
    if path.is_file():
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("run_id") != explorer.record["run_id"]:
            if analysis:
                raise FileNotFoundError(f"{path} is from run {data.get('run_id')}, not {explorer.record['run_id']}.")
            data = None
    elif analysis:
        raise FileNotFoundError(f"No analysis file at {path}.")
    try:
        snapshot = explorer.presentation_data(data)
    except ApiError as e:
        raise FileNotFoundError(str(e)) from e
    out = Path(out) if out else DATA_JS
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(explain.to_js(snapshot), encoding="utf-8", newline="\n")
    return out


def serve(results: str = "results", port: int = 8600, open_browser: bool = True) -> int:
    explorer = Explorer(results)
    server = make_server(explorer, port=port)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Presentation for run {explorer.record['run_id']} at {url}  (Ctrl+C stops it)")
    threading.Thread(target=_warm, args=(explorer,), daemon=True).start()
    if open_browser:
        import webbrowser

        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


def _warm(explorer: Explorer) -> None:
    """Load the models and run one message through them, so the first live request is as fast as the rest."""
    try:
        explain.trace(explorer.models, "warm up")
    except Exception:  # noqa: BLE001 - the first request will report it
        pass
    try:  # and for /api/train: the split in memory, CUDA started (several seconds the first time)
        from .environment import resolve_device

        explorer.splits()
        if resolve_device(explorer.train_device) == "cuda":
            import torch

            torch.zeros(1, device="cuda")
    except Exception:  # noqa: BLE001 - the training request will report it
        pass
