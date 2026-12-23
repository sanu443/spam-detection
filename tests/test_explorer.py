"""The presentation's server (``spamdet explore``) over real HTTP, on the session's smoke run: static files,
every API route, error statuses, path traversal, the live training stream, and the ``--export`` snapshot."""
import http.client
import json
import threading
from pathlib import Path
from urllib.parse import quote, urlencode

import pytest

from spamdet import explain
from spamdet.cli import main
from spamdet.explorer import WEB, Explorer, export, make_server, static_file

TEXT = "WINNER!! Claim your £900 cash prize now"


@pytest.fixture(scope="module")
def explorer(fixture_record):
    return Explorer(fixture_record["path"], train_device="cpu")


@pytest.fixture(scope="module")
def web(tmp_path_factory):
    """A small site next to a file that must stay out of reach."""
    root = tmp_path_factory.mktemp("site")
    (root / "secret.txt").write_text("secret", encoding="utf-8")
    web = root / "web"
    (web / "vendor" / "fonts").mkdir(parents=True)
    (web / "index.html").write_text("<!DOCTYPE html><title>deck</title>", encoding="utf-8")
    (web / "deck.css").write_text("body{}", encoding="utf-8")
    (web / "deck.js").write_text("// £", encoding="utf-8")
    (web / "my file.json").write_text("{}", encoding="utf-8")
    (web / "vendor" / "fonts" / "a.woff2").write_bytes(b"wOF2\x00\x01")
    (web / "blob.bin").write_bytes(b"\x00")
    return web


@pytest.fixture(scope="module")
def server(explorer, web):
    srv = make_server(explorer, port=0, web=web)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    yield srv
    srv.shutdown()
    srv.server_close()
    thread.join(5)


def request(server, method, path, body=None):
    """(status, content type, body bytes). ``http.client`` sends ``path`` as written, dots and all."""
    conn = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=30)
    try:
        headers = {"Content-Type": "application/json"} if body is not None else {}
        conn.request(method, path, body=body, headers=headers)
        r = conn.getresponse()
        return r.status, r.getheader("Content-Type"), r.read()
    finally:
        conn.close()


def api(server, route, /, **query):
    status, ctype, body = request(server, "GET", f"/api/{route}?{urlencode(query)}")
    assert ctype == "application/json; charset=utf-8"
    return status, json.loads(body)


def test_root_serves_the_page(server):
    status, ctype, body = request(server, "GET", "/")
    assert (status, ctype) == (200, "text/html; charset=utf-8") and b"<title>deck</title>" in body
    assert request(server, "GET", "/index.html?v=2")[2] == body


@pytest.mark.parametrize("path, ctype", [
    ("/deck.css", "text/css; charset=utf-8"), ("/deck.js", "text/javascript; charset=utf-8"),
    ("/vendor/fonts/a.woff2", "font/woff2"), ("/my%20file.json", "application/json; charset=utf-8"),
    ("/blob.bin", "application/octet-stream"),
])
def test_static_files_get_their_content_type(server, web, path, ctype):
    status, got, body = request(server, "GET", path)
    assert (status, got) == (200, ctype)
    assert body == (web / path.lstrip("/").replace("%20", " ")).read_bytes()


def test_head_sends_headers_without_a_body(server):
    assert request(server, "HEAD", "/deck.css") == (200, "text/css; charset=utf-8", b"")


@pytest.mark.parametrize("path", [
    "/../secret.txt", "/..%2fsecret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt", "/..\\secret.txt",
    "/vendor/../../secret.txt", "//../secret.txt", "/vendor/fonts/../../../secret.txt", "/missing.js", "/vendor",
    "/vendor/", "/deck.js::$DATA", "/C:/Windows/win.ini", "/%00", "/.", "/..",
])
def test_nothing_outside_the_web_folder_is_served(server, path):
    status, _, body = request(server, "GET", path)
    assert status == 404 and b"secret" not in body


def test_static_file_resolves_only_inside_the_folder(web):
    assert static_file(web, "/") == (web / "index.html").resolve()
    assert static_file(web, "/vendor/../deck.js") == (web / "deck.js").resolve()  # stays inside: fine
    assert static_file(web, "/../secret.txt") is None
    assert static_file(web, quote(str(web.parent / "secret.txt"))) is None


def test_the_shipped_web_folder_has_a_page():
    assert static_file(WEB, "/") == (WEB / "index.html").resolve()


def test_info_is_answered_from_the_record_without_loading_models(fixture_record):
    fresh = Explorer(fixture_record["path"])
    info = fresh.info({})
    assert fresh._models is None
    assert info["run_id"] == fixture_record["run_id"] and info["presets"] == explain.PROBE_MESSAGES
    assert set(info["models"]) == set(info["metrics"]) == set(fixture_record["variants"])
    assert info["models"]["cnn_lstm_word"]["trainable_parameters"] > 0


def test_api_info(server, fixture_record):
    status, info = api(server, "info")
    assert status == 200 and info["run_id"] == fixture_record["run_id"]
    assert info["types"] and info["dataset"] == fixture_record["dataset"]


def test_api_predict_get_and_post_agree(server, explorer):
    status, one = api(server, "predict", text=TEXT)
    assert status == 200 and set(one) == set(explorer.models)
    assert all(len(v) == 1 and 0 <= v[0] <= 1 for v in one.values())
    status, _, body = request(server, "POST", "/api/predict", json.dumps({"texts": [TEXT, "see you at home"]}))
    many = json.loads(body)
    assert status == 200 and all(len(v) == 2 for v in many.values())
    assert {n: v[:1] for n, v in many.items()} == one


def test_api_trace_has_the_shape_of_a_preset(server, explorer):
    status, trace = api(server, "trace", text=TEXT)
    assert status == 200 and trace["text"] == TEXT  # the pound sign survives the round trip
    assert trace == json.loads(json.dumps(explain.trace(explorer.models, TEXT)))
    preset = explain.presentation_data(explorer.record, explorer.models)["fixture"]["presets"]["Clear spam"]

    def shape(x):
        return {k: shape(v) for k, v in x.items()} if isinstance(x, dict) else type(x).__name__

    assert shape(trace) == shape(preset)
    for name, t in trace["cnn"].items():
        assert t["prob"] == pytest.approx(trace["predict"][name][0], abs=1e-4)
        assert len(t["embedding"][0]) == min(explain.EMBEDDING_DIMS_SHOWN, explorer.models[name].params["embedding_dim"])


def test_api_trace_accepts_an_empty_message(server):
    status, trace = api(server, "trace", text="")
    assert status == 200 and trace["tokens"]["cnn_lstm_word"]["tokens"] == []


def test_api_network_bpe_bayes_tokenize(server, fixture_record):
    status, net = api(server, "network", text=TEXT)
    assert status == 200 and net["torch_hidden_matches"]
    assert net["description"] == fixture_record["variants"]["cnn_lstm_word"]["seeds"][0]["description"]
    status, bpe_net = api(server, "network", text=TEXT, model="cnn_lstm_bpe")
    assert status == 200 and bpe_net["description"]["tokenizer"]["kind"] == "bpe"
    status, bpe = api(server, "bpe", text=TEXT)
    assert status == 200 and bpe["words"] and bpe["tokens"]
    status, bayes = api(server, "bayes", text=TEXT)
    assert status == 200 and 0 <= bayes["prob"] <= 1 and bayes["top"]["spam"]
    status, tokens = api(server, "tokenize", text=TEXT)
    assert status == 200 and set(tokens) == set(fixture_record["variants"])


def test_api_embedding_obfuscate_dataset_game_results(server, fixture_record):
    status, emb = api(server, "embedding", n=30)
    assert status == 200 and 2 <= len(emb["points"]) <= 30
    status, word = api(server, "obfuscate", word="free", kind="leet")
    assert status == 200 and word["text"] != "free"
    status, same = api(server, "obfuscate", text=TEXT, strength=0)
    assert status == 200 and same["text"] == TEXT
    status, changed = api(server, "obfuscate", text=TEXT, strength=1, types="leet,swap", seed=3)
    assert status == 200 and changed["text"] != TEXT
    status, data = api(server, "dataset")
    assert status == 200 and data["source"] == "training split" and data["dataset"] == fixture_record["dataset"]
    status, game = api(server, "game", level=2, n=4)
    assert status == 200 and game["items"] and game["level"] == 2
    status, results = api(server, "results")
    assert status == 200 and results["run_id"] == fixture_record["run_id"]


@pytest.mark.parametrize("name, query, status", [
    ("trace", {}, 400), ("predict", {}, 400), ("network", {}, 400), ("tokenize", {}, 400),
    ("network", {"text": "hi", "model": "naive_bayes"}, 400), ("network", {"text": "hi", "model": "nope"}, 400),
    ("bayes", {"text": "hi", "model": "cnn_lstm_word"}, 400), ("embedding", {"n": "many"}, 400),
    ("obfuscate", {"text": "hi", "types": "nope"}, 400), ("obfuscate", {"word": "hi", "kind": "nope"}, 400),
    ("obfuscate", {"text": "hi", "strength": "x"}, 400),
    ("nope", {"text": "hi"}, 404), ("code", {"name": "fit"}, 404), ("", {}, 404),
])
def test_bad_requests_get_a_json_error(server, name, query, status):
    got, body = api(server, name, **query)
    assert got == status and isinstance(body["error"], str) and body["error"]


def test_post(server):
    status, ctype, body = request(server, "POST", "/api/trace", json.dumps({"text": TEXT}))
    assert status == 200 and ctype.startswith("application/json") and json.loads(body)["text"] == TEXT
    assert request(server, "POST", "/api/trace", "{not json")[0] == 400
    assert request(server, "POST", "/api/trace", "[1, 2]")[0] == 400
    assert request(server, "POST", "/api/trace", json.dumps({"text": 5}))[0] == 400
    assert request(server, "POST", "/api/predict", json.dumps({"texts": "one string"}))[0] == 400
    assert request(server, "POST", "/api/nope", "{}")[0] == 404
    assert request(server, "POST", "/index.html", "{}")[0] == 404


def test_a_run_without_saved_models_says_so(fixture_record, tmp_path):
    (tmp_path / "results.json").write_text(Path(fixture_record["path"]).read_text(encoding="utf-8"), encoding="utf-8")
    bare = Explorer(tmp_path)
    assert bare.info({})["run_id"] == fixture_record["run_id"]
    srv = make_server(bare, port=0)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        status, body = api(srv, "trace", text="hi")
    finally:
        srv.shutdown()
        srv.server_close()
    assert status == 503 and "no saved models" in body["error"]
    with pytest.raises(FileNotFoundError, match="no saved models"):
        export(tmp_path, tmp_path / "data.js")
    with pytest.raises(FileNotFoundError):
        Explorer(tmp_path / "empty-results-folder-that-does-not-exist")


def train(server, **query):
    """The events of one ``/api/train`` stream, in order."""
    conn = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=120)
    try:
        conn.request("GET", f"/api/train?{urlencode(query)}")
        r = conn.getresponse()
        assert r.status == 200 and r.getheader("Content-Type") == "text/event-stream"
        assert r.getheader("Cache-Control") == "no-store"
        messages = r.read().decode("utf-8").split("\n\n")
    finally:
        conn.close()
    assert messages.pop() == "" and all(m.startswith("data: ") and "\n" not in m for m in messages)
    return [json.loads(m.removeprefix("data: ")) for m in messages]


@pytest.mark.parametrize("variant, seed", [("cnn_lstm_word", 0), ("cnn_lstm_bpe", 1)])
def test_train_streams_a_cnn_lstm_epoch_by_epoch_and_repeats_the_run(server, fixture_record, variant, seed):
    events = train(server, variant=variant, seed=seed)
    start, *epochs, done = events
    recorded = next(s for s in fixture_record["variants"][variant]["seeds"] if s["seed"] == seed)
    data, params = fixture_record["dataset"], recorded["description"]["params"]
    assert start == {
        "type": "start", "variant": variant, "kind": "cnn_lstm", "device": "cpu",
        "train": recorded["train_messages"], "val": data["splits"]["val"]["messages"],
        "test": len(fixture_record["test_set"]["texts"]), "max_epochs": params["epochs"],
        "patience": params["patience"], "batch_size": params["batch_size"],
        "updates_per_epoch": -(-recorded["train_messages"] // params["batch_size"]),
    }
    assert all(set(e) == {"type", "epoch", "train_loss", "val_loss", "val_f1", "seconds"} for e in epochs)
    assert [e["type"] for e in epochs] == ["epoch"] * len(epochs)
    assert [e["seconds"] for e in epochs] == sorted(e["seconds"] for e in epochs)
    # Same config, split and seed on CPU: the live run repeats the recorded one, epoch for epoch.
    assert [{k: e[k] for k in ("epoch", "train_loss", "val_loss", "val_f1")} for e in epochs] == [
        {k: h[k] for k in ("epoch", "train_loss", "val_loss", "val_f1")} for h in recorded["history"]]
    assert set(done) == {"type", "seconds", "epochs_run", "best_epoch", "test"} and done["type"] == "done"
    assert done["seconds"] >= epochs[-1]["seconds"] > 0
    assert (done["epochs_run"], done["best_epoch"]) == (len(epochs), recorded["description"]["best_epoch"])
    assert done["test"] == {k: recorded["metrics"][k] for k in ("accuracy", "precision", "recall", "f1")}


def test_train_naive_bayes_has_no_epochs(server, fixture_record):
    start, done = train(server, variant="naive_bayes", seed=1)
    recorded = fixture_record["variants"]["naive_bayes"]["seeds"][1]
    assert (start["type"], start["variant"], start["kind"]) == ("start", "naive_bayes", "naive_bayes")
    assert start["train"] == recorded["train_messages"] and start["val"] > 0 and start["test"] > 0
    assert [start[k] for k in ("max_epochs", "patience", "batch_size", "updates_per_epoch")] == [None] * 4
    assert done["type"] == "done" and done["seconds"] >= 0
    assert (done["epochs_run"], done["best_epoch"]) == (None, None)
    assert done["test"] == {k: recorded["metrics"][k] for k in ("accuracy", "precision", "recall", "f1")}


def test_train_defaults_to_the_word_cnn_lstm_and_the_first_seed(server, fixture_record):
    events = train(server)
    assert events[0]["variant"] == "cnn_lstm_word" and events[-1]["type"] == "done"
    recorded = fixture_record["variants"]["cnn_lstm_word"]["seeds"][0]
    assert events[-1]["test"]["f1"] == recorded["metrics"]["f1"]


def test_train_writes_nothing_to_the_results_folder(server, fixture_record):
    run = Path(fixture_record["path"]).parent
    before = sorted((str(p), p.stat().st_mtime_ns) for p in run.rglob("*"))
    assert train(server, variant="naive_bayes")[-1]["type"] == "done"
    assert sorted((str(p), p.stat().st_mtime_ns) for p in run.rglob("*")) == before


@pytest.mark.parametrize("query, message", [
    ({"variant": "nope"}, "cnn_lstm_word"), ({"variant": "naive_bayes", "seed": "x"}, "seed"),
    ({"variant": "naive_bayes", "seed": -1}, "seed"),
])
def test_train_bad_requests_get_one_error_event(server, query, message):
    events = train(server, **query)
    assert [e["type"] for e in events] == ["error"] and message in events[0]["error"]
    assert train(server, variant="naive_bayes")[-1]["type"] == "done"  # and the next run is free to start


def test_train_refuses_a_second_run_while_one_is_going(server, explorer):
    assert explorer._training.acquire(blocking=False)  # a run is going
    try:
        events = train(server, variant="naive_bayes")
        assert api(server, "info")[0] == 200  # other calls still answer
    finally:
        explorer._training.release()
    assert [e["type"] for e in events] == ["error"] and "already going" in events[0]["error"]


def test_train_without_the_dataset_names_the_download_command(fixture_record, tmp_path):
    record = json.loads(Path(fixture_record["path"]).read_text(encoding="utf-8"))
    record["config"]["dataset_path"] = str(tmp_path / "no-such-file.tsv")
    (tmp_path / "results.json").write_text(json.dumps(record), encoding="utf-8")
    srv = make_server(Explorer(tmp_path, train_device="cpu"), port=0)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        events = train(srv, variant="naive_bayes")
    finally:
        srv.shutdown()
        srv.server_close()
    assert [e["type"] for e in events] == ["error"] and "uv run spamdet download" in events[0]["error"]


def test_train_stops_after_the_epoch_in_which_the_listener_left(explorer):
    seen = []

    def emit(event):
        seen.append(event["type"])
        return event["type"] != "epoch"  # gone when the first epoch is reported

    explorer.train({"variant": "cnn_lstm_word", "seed": 0}, emit)
    assert seen == ["start", "epoch"]
    assert explorer._training.acquire(blocking=False)  # released
    explorer._training.release()


def read_data_js(path):
    raw = path.read_bytes()
    assert raw.isascii() and b"\r" not in raw
    header, fixture, extra = raw.decode("ascii").rstrip("\n").split("\n")
    return (header, json.loads(fixture.removeprefix("window.FIXTURE = ").removesuffix(";")),
            json.loads(extra.removeprefix("window.EXTRA = ").removesuffix(";")))


def test_export_cli_writes_a_parsable_deterministic_snapshot(fixture_record, tmp_path, capsys):
    out = tmp_path / "web" / "data.js"
    assert main(["explore", "--results", fixture_record["path"], "--export", str(out)]) == 0
    assert str(out) in capsys.readouterr().out
    header, fixture, extra = read_data_js(out)
    assert fixture_record["run_id"] in header
    assert fixture["run_id"] == extra["run_id"] == fixture_record["run_id"]
    assert set(fixture["presets"]) == set(explain.PROBE_MESSAGES)
    assert "£" in fixture["presets"]["Obfuscated spam"]["text"]
    assert set(extra["epochs"]) == set(extra["history"]) == {"cnn_lstm_word", "cnn_lstm_bpe"}
    first = out.read_bytes()
    export(fixture_record["path"], out)
    assert out.read_bytes() == first


def test_export_cli_reads_an_analysis_file_and_rejects_another_runs(fixture_record, tmp_path, capsys):
    analysis = tmp_path / "analysis.json"
    per_type = {"naive_bayes": {"leet": {"mean": 0.9, "std": 0.0}}}
    analysis.write_text(json.dumps({"run_id": fixture_record["run_id"], "strength": 0.5, "per_type": per_type}),
                        encoding="utf-8")
    out = tmp_path / "data.js"
    assert main(["explore", "--results", fixture_record["path"], "--export", str(out),
                 "--analysis", str(analysis)]) == 0
    assert read_data_js(out)[2]["per_type"] == per_type
    analysis.write_text(json.dumps({"run_id": "other", "strength": 0.5, "per_type": {}}), encoding="utf-8")
    assert main(["explore", "--results", fixture_record["path"], "--export", str(out),
                 "--analysis", str(analysis)]) == 2
    assert "other" in capsys.readouterr().err
    assert main(["explore", "--results", str(tmp_path / "no-such-folder"), "--export", str(out)]) == 2
