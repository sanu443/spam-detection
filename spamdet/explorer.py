"""The visual explorer's web server (``spamdet explore``): the pages in ``spamdet/web/`` plus a JSON API over
``spamdet.explain``. Standard library only (``http.server``), so it runs offline with nothing extra installed.

``Explorer`` holds the loaded run (record, first-seed models on CPU, the dataset split when it's on disk) and
answers each API call; ``make_server`` wires it to HTTP. Live training streams Server-Sent Events.
"""
from __future__ import annotations

import json
import mimetypes
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import explain
from .obfuscation import TYPES

WEB = Path(__file__).parent / "web"
RUN_COMMAND = "uv run spamdet run configs/full.toml --report"


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


class Explorer:
    """One loaded run. ``record_path``: a results.json, run folder or results folder (newest full run)."""

    def __init__(self, results: str | Path = "results", device: str = "cpu", train_device: str = "auto"):
        from .reporting import latest_record_path, load_record

        path = Path(results)
        if path.is_dir() and not (path / "results.json").is_file():
            path = latest_record_path(path)
            if path is None:
                raise FileNotFoundError(f"No runs in {results}. Run `{RUN_COMMAND}` first.")
        self.record = load_record(path)
        self.record_path = self.record["path"]
        self.device, self.train_device = device, train_device
        self._models = None
        self._splits = None
        self._lock = threading.Lock()
        self.training = threading.Lock()

    # -------------------------------------------------- loading

    @property
    def models(self) -> dict:
        with self._lock:
            if self._models is None:
                from .reporting import first_seed_models

                self._models = first_seed_models(self.record_path, device=self.device)
                if not self._models:
                    raise ApiError(f"Run {self.record['run_id']} has no saved models. Run `{RUN_COMMAND}`.", 503)
            return self._models

    def model(self, name: str, kind: str | None = None):
        models = self.models
        if name not in models:
            raise ApiError(f"No model named {name!r}; this run has {', '.join(models)}.")
        if kind and models[name].kind != kind:
            raise ApiError(f"{name} is a {models[name].kind} model, not {kind}.")
        return models[name]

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
        r = self.record
        models = self.models
        return {"run_id": r["run_id"], "created": r["created"], "dataset": r["dataset"],
                "environment": r["environment"], "types": list(TYPES), "presets": explain.PROBE_MESSAGES,
                "models": {n: m.describe() for n, m in models.items()},
                "metrics": {n: v["aggregate"]["metrics"] for n, v in r["variants"].items()}}

    def tokenize(self, q):
        return explain.tokenize(self.models, _text(q))

    def predict(self, q):
        texts = q.get("texts") or [_text(q)]
        return explain.predict(self.models, [str(t) for t in texts][:200])

    def bpe(self, q):
        return explain.bpe_trace(self.model(q.get("model", "cnn_lstm_bpe"), "cnn_lstm"), _text(q))

    def bayes(self, q):
        model = self.model(q.get("model", "naive_bayes"), "naive_bayes")
        return {**explain.nb_explain(model, _text(q)), "top": explain.nb_top_words(model)}

    def network(self, q):
        name = q.get("model", "cnn_lstm_word")
        out = explain.cnn_trace(self.model(name, "cnn_lstm"), _text(q))
        out["description"] = self.models[name].describe()
        return out

    def embedding(self, q):
        return explain.embedding_map(self.model(q.get("model", "cnn_lstm_word"), "cnn_lstm"),
                                     int(q.get("n", 400)))

    def obfuscate(self, q):
        types = q.get("types") or list(TYPES)
        if "word" in q:
            return {"text": explain.obfuscate_word(str(q["word"]), str(q.get("kind", "leet")), int(q.get("seed", 0)))}
        from .obfuscation import obfuscate

        try:
            return {"text": obfuscate(_text(q), types, float(q.get("strength", 0.3)), int(q.get("seed", 0)))}
        except ValueError as e:
            raise ApiError(str(e)) from e

    def dataset(self, _):
        s = self.splits()
        if s is None:
            return explain.dataset_overview(self.record)
        return explain.dataset_overview(self.record, s.train.texts, s.train.labels.tolist())

    def game(self, q):
        return explain.game_wave(self.models, self.record, int(q.get("level", 1)), int(q.get("n", 10)),
                                 int(q.get("seed", 0)))

    def results(self, _):
        return explain.results_view(self.record)

    def code(self, q):
        try:
            return explain.source(str(q.get("name", "")))
        except KeyError as e:
            raise ApiError(str(e.args[0])) from e

    ROUTES = {"info": info, "tokenize": tokenize, "predict": predict, "bpe": bpe, "bayes": bayes,
              "network": network, "embedding": embedding, "obfuscate": obfuscate, "dataset": dataset,
              "game": game, "results": results, "code": code}

    def train(self, q, emit):
        """Live training (``/api/train``): streams ``explain.train_live`` events through ``emit``."""
        splits = self.splits()
        if splits is None:
            raise ApiError("Live training needs the dataset. Run `uv run spamdet download`.", 503)
        if not self.training.acquire(blocking=False):
            raise ApiError("A training run is already going (another tab?). Stop it first.", 409)
        try:
            params = {"epochs": int(q.get("epochs", 6)), "learning_rate": float(q.get("lr", 0.001)),
                      "embedding_dim": int(q.get("embedding_dim", 64)), "filters": int(q.get("filters", 32)),
                      "lstm_units": int(q.get("lstm_units", 32)), "patience": int(q.get("patience", 99))}
            return explain.train_live(splits, emit, tokenizer=q.get("tokenizer", "word"), params=params,
                                      slowmo=min(0.2, float(q.get("slowmo", 0.0))), device=self.train_device)
        finally:
            self.training.release()


def _text(q) -> str:
    text = q.get("text")
    if not isinstance(text, str):
        raise ApiError("Send the message as `text`.")
    return text[:2000]


def make_server(explorer: Explorer, host: str = "127.0.0.1", port: int = 8600) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # quiet: the terminal shows only the URL and errors
            pass

        def _send(self, status, body: bytes, ctype: str):
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _json(self, status, obj):
            self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def _api(self, name, query):
            fn = Explorer.ROUTES.get(name)
            if fn is None:
                return self._json(404, {"error": f"No API call {name!r}."})
            try:
                self._json(200, fn(explorer, query))
            except ApiError as e:
                self._json(e.status, {"error": str(e)})
            except Exception as e:  # noqa: BLE001 - shown in the page, not as a dead connection
                traceback.print_exc()
                self._json(500, {"error": f"{type(e).__name__}: {e}"})

        def do_GET(self):
            url = urlparse(self.path)
            query = {k: v[-1] for k, v in parse_qs(url.query).items()}
            if url.path == "/api/train":
                return self._train(query)
            if url.path.startswith("/api/"):
                return self._api(url.path[5:], query)
            rel = url.path.lstrip("/") or "index.html"
            target = (WEB / rel).resolve()
            if WEB.resolve() not in target.parents or not target.is_file():
                return self._send(404, b"Not found", "text/plain")
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype.endswith(("javascript", "json")):
                ctype += "; charset=utf-8"
            self._send(200, target.read_bytes(), ctype)

        def do_POST(self):
            url = urlparse(self.path)
            length = int(self.headers.get("Content-Length") or 0)
            try:
                query = json.loads(self.rfile.read(length) or b"{}")
            except json.JSONDecodeError:
                return self._json(400, {"error": "The request body isn't JSON."})
            if not url.path.startswith("/api/"):
                return self._json(404, {"error": "Not found"})
            self._api(url.path[5:], query)

        def _train(self, query):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()

            def emit(event):
                try:
                    self.wfile.write(f"data: {json.dumps(event)}\n\n".encode())
                    self.wfile.flush()
                except OSError as e:  # the tab closed or pressed Stop
                    raise explain.StopTraining() from e

            try:
                explorer.train(query, emit)
            except explain.StopTraining:
                pass
            except ApiError as e:
                try:
                    emit({"type": "error", "error": str(e)})
                except explain.StopTraining:
                    pass
            except Exception as e:  # noqa: BLE001
                traceback.print_exc()
                try:
                    emit({"type": "error", "error": f"{type(e).__name__}: {e}"})
                except explain.StopTraining:
                    pass

    mimetypes.add_type("text/javascript", ".js")
    return ThreadingHTTPServer((host, port), Handler)


def serve(results: str = "results", port: int = 8600, open_browser: bool = True) -> int:
    explorer = Explorer(results)
    server = make_server(explorer, port=port)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"Explorer for run {explorer.record['run_id']} at {url}  (Ctrl+C stops it)")
    threading.Thread(target=lambda: explorer.models, daemon=True).start()  # warm the models up front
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
