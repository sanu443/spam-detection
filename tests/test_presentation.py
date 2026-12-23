"""Browser tests of the talk (``spamdet/web/``): every frame renders inside the 16:9 page without a script error,
and the buttons, keys and figure controls do what they say. Runs in the installed Microsoft Edge or Chrome through
Playwright; skipped when neither Playwright nor a browser is available. Offline: the pages are served from a
local port, and the live "your message" call is answered by a stub."""
from __future__ import annotations

import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

sync_api = pytest.importorskip("playwright.sync_api")
WEB = Path(__file__).resolve().parents[1] / "spamdet" / "web"
MAIN_FRAMES = ["overview", "data", "splits", "tokens", "embed", "conv", "pool", "lstm", "dense", "algorithm",
               "training", "epochs", "livetrain", "nb", "disguise", "robust", "livecompare", "results"]


class _Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def base_url():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=str(WEB)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}/index.html"
    server.shutdown()
    server.server_close()


@pytest.fixture(scope="module")
def browser():
    with sync_api.sync_playwright() as p:
        b = None
        for channel in ("msedge", "chrome", None):
            try:
                b = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
                break
            except Exception:  # noqa: BLE001 - try the next browser
                continue
        if b is None:
            pytest.skip("no Chromium-based browser for Playwright")
        yield b
        b.close()


@pytest.fixture
def page(browser):
    ctx = browser.new_context(viewport={"width": 1600, "height": 900})
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.on("console", lambda m: pg.errors.append(m.text)
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.on("response", lambda r: pg.errors.append(f"{r.status} {r.url}")      # a missing font or script
          if r.status >= 400 and "/api/" not in r.url else None)
    # No backend in these tests: the page must work as a static file (the live button stays hidden).
    pg.route("**/api/**", lambda r: r.fulfill(status=404, body="{}"))
    yield pg
    ctx.close()


def open_deck(page, base_url, query=""):
    page.goto(base_url + query)
    page.wait_for_function("window.DECK && document.querySelector('.page')")


def state(page):
    return page.evaluate("({cur: DECK.cur, beat: DECK.beat, steps: DECK.steps, msg: DECK.msg, ids: DECK.ids})")


def test_opens_on_the_title_without_errors(page, base_url):
    open_deck(page, base_url)
    assert "Detecting SMS spam" in page.inner_text(".tp h1")
    assert state(page)["cur"] == 0
    assert page.is_disabled("#btn-prev")
    assert page.locator("#btn-live").count() == 0          # no server: no live button
    assert page.errors == []


def test_every_frame_renders_inside_the_page(page, base_url):
    open_deck(page, base_url)
    ids = state(page)["ids"]
    assert set(MAIN_FRAMES) <= set(ids)
    for theme in ("dark", "light"):
        for frame in ids:
            open_deck(page, base_url, f"?slide={frame}&full=1&theme={theme}")
            assert state(page)["cur"] == ids.index(frame)
            if frame in MAIN_FRAMES:
                assert page.locator("figure svg, figure table").count() >= 1, frame
            # nothing revealed may fall outside the 1600 x 900 frame
            worst = page.evaluate("""() => { const pg = document.querySelector('.page').getBoundingClientRect();
                let w = 0; document.querySelectorAll('.fbody [data-step]').forEach(e => { const r = e.getBoundingClientRect();
                  if (r.width) w = Math.max(w, r.bottom - pg.bottom, r.right - pg.right, pg.left - r.left, pg.top - r.top); });
                return w; }""")
            assert worst <= 1, f"{frame} ({theme}) overflows the frame by {worst:.0f}px"
            assert page.locator(".katex-error").count() == 0, frame
            # a formula, table or sentence must stay inside its own card (it would run into the neighbouring one)
            spill = page.evaluate("""() => { let w = 0;
                document.querySelectorAll('.bottom .obs, .bottom .eqcol').forEach(card => { const c = card.getBoundingClientRect();
                  card.querySelectorAll('.katex-html, table, p, div').forEach(e => { const r = e.getBoundingClientRect();
                    if (r.width) w = Math.max(w, r.right - c.right, c.left - r.left, r.bottom - c.bottom); }); });
                return w; }""")
            assert spill <= 1, f"{frame} ({theme}): content leaves its card by {spill:.0f}px"
            # nothing on a frame is too small to read from the back of a room
            small = page.evaluate("""() => { const out = []; const w = document.createTreeWalker(document.querySelector('.fbody'), NodeFilter.SHOW_TEXT);
                for (let n; (n = w.nextNode());) { const e = n.parentElement; if (!n.textContent.trim() || e.closest('.katex, sub, sup, tspan') || !e.getClientRects().length) continue;
                  const f = parseFloat(getComputedStyle(e).fontSize); if (f < 15) out.push(n.textContent.trim().slice(0, 30) + ' @' + f); }
                return out; }""")
            assert small == [], f"{frame} ({theme}): text under 15px: {small[:5]}"
    assert page.errors == []


def test_next_and_back_buttons_step_through_a_frame_and_across_frames(page, base_url):
    open_deck(page, base_url, "?slide=conv")
    start = state(page)
    assert start["beat"] == 0 and start["steps"] >= 3
    hidden = "e => e.classList.contains('off')"
    assert not page.locator("figure").evaluate(hidden)            # the figure is there from the first step
    assert page.locator("ul.pts li").nth(1).evaluate(hidden)      # the second point is not yet
    assert page.locator(".eqcol").evaluate(hidden)
    page.click("#btn-next")
    assert state(page)["beat"] == 1
    assert not page.locator("ul.pts li").nth(1).evaluate(hidden)
    for _ in range(start["steps"] - 1):
        page.click("#btn-next")
    after = state(page)
    assert after["cur"] == start["cur"] + 1 and after["beat"] == 0
    page.click("#btn-prev")
    back = state(page)
    assert back["cur"] == start["cur"] and back["beat"] == back["steps"] - 1    # going back shows the whole frame
    assert page.errors == []


def test_arrow_keys_reach_the_last_frame_and_stop_there(page, base_url):
    open_deck(page, base_url)
    n = len(state(page)["ids"])
    for _ in range(n * 5):
        page.keyboard.press("ArrowRight")
    s = state(page)
    assert s["cur"] == n - 1
    assert page.is_disabled("#btn-next")
    page.keyboard.press("Home")
    assert state(page)["cur"] == 0
    assert page.errors == []


def test_theme_button_switches_light_and_dark(page, base_url):
    open_deck(page, base_url, "?slide=overview&theme=dark")
    assert page.evaluate("document.body.classList.contains('theme-dark')")
    page.click(".tbtn")
    assert page.evaluate("document.body.classList.contains('theme-light')")
    page.keyboard.press("t")
    assert page.evaluate("document.body.classList.contains('theme-dark')")


def test_outline_jumps_to_a_section(page, base_url):
    open_deck(page, base_url, "?slide=results")
    page.click("#btn-outline")
    s = state(page)
    assert s["ids"][s["cur"]] == "outline"
    page.click("ol.toc li .s:text-is('Training')")
    s = state(page)
    assert s["ids"][s["cur"]] == "algorithm"


def test_example_button_switches_the_running_message(page, base_url):
    open_deck(page, base_url, "?slide=tokens&full=1")
    first = state(page)["msg"]
    text_before = page.inner_text("figure")
    page.click("#btn-msg")
    assert state(page)["msg"] != first
    assert page.inner_text("figure") != text_before
    assert state(page)["msg"].lower() in page.inner_text(".obs .k").lower()
    for _ in range(3):                       # every preset renders every network frame
        for frame in ("tokens", "embed", "conv", "pool", "lstm", "dense", "nb", "overview"):
            page.evaluate(f"history.replaceState(null, '', '?slide={frame}&full=1')")
            page.reload()
            page.wait_for_function("window.DECK && document.querySelector('.page')")
        page.click("#btn-msg")
    assert page.errors == []


def test_figure_controls_work(page, base_url):
    open_deck(page, base_url, "?slide=conv&full=1")
    note = page.inner_text(".obs")
    page.select_option("figure select", index=1)                 # another filter
    assert page.inner_text(".obs") != note
    page.click("figure button:has-text('slide once')")
    page.wait_for_timeout(400)
    open_deck(page, base_url, "?slide=lstm&full=1")
    page.click("figure button:has-text('read once')")
    open_deck(page, base_url, "?slide=disguise&full=1")
    page.click("figure button:has-text('merge once')")
    open_deck(page, base_url, "?slide=training&full=1")
    page.select_option("figure select", index=1)
    open_deck(page, base_url, "?slide=results&full=1")
    note = page.inner_text(".obs")
    page.click("th.click >> nth=1")
    assert page.inner_text(".obs") != note
    page.wait_for_timeout(300)
    assert page.errors == []


def test_help_overlay_opens_and_closes(page, base_url):
    open_deck(page, base_url, "?slide=overview")
    page.click("#btn-help")
    assert "Keys" in page.inner_text("#overlay")
    page.keyboard.press("Escape")
    assert page.locator("#overlay").count() == 0
    assert state(page)["beat"] == 0                              # Escape did not advance the frame


def test_live_message_is_scored_through_the_api(page, base_url):
    """With a server behind the page, a typed message replaces the running example in every figure."""
    open_deck(page, base_url, "?slide=tokens&full=1")
    preset = page.evaluate("JSON.stringify(Object.values(FIXTURE.presets)[1])")
    asked = []
    page.unroute("**/api/**")
    page.route("**/api/info", lambda r: r.fulfill(json={"run_id": "test"}))

    def trace(route):
        asked.append(route.request.url)
        route.fulfill(json={**json.loads(preset), "text": "see you at lunch"})

    page.route("**/api/trace*", trace)
    page.reload()
    page.wait_for_selector("#btn-live")
    page.click("#btn-live")
    page.fill("#live-text", "see you at lunch")
    page.keyboard.press("ArrowRight")                            # typing must not turn the frame
    assert state(page)["ids"][state(page)["cur"]] == "tokens"
    page.click("#live-go")
    page.wait_for_function("DECK.msg === 'Your message'")
    assert "text=see%20you%20at%20lunch" in asked[0]
    assert page.locator("#overlay").count() == 0
    assert "your message" in page.inner_text(".obs .k").lower()
    assert page.errors == []


def test_live_message_reports_a_server_error(page, base_url):
    open_deck(page, base_url, "?slide=tokens&full=1")
    page.unroute("**/api/**")
    page.route("**/api/info", lambda r: r.fulfill(json={"run_id": "test"}))
    page.route("**/api/trace*", lambda r: r.fulfill(status=400, json={"error": "Send the message as `text`."}))
    page.reload()
    page.wait_for_selector("#btn-live")
    page.keyboard.press("l")
    page.fill("#live-text", "x")
    page.click("#live-go")
    page.wait_for_function("document.getElementById('live-err').textContent.includes('Send the message')")
    assert state(page)["msg"] != "Your message"


def test_pseudocode_line_lights_up_with_its_box(page, base_url):
    open_deck(page, base_url, "?slide=algorithm&full=1")
    assert page.locator(".algo .al").count() == 7
    assert page.locator(".algo .al.on").count() == 0
    page.locator("figure svg g.hov").nth(2).dispatch_event("mouseenter")       # the forward-pass box
    assert "f_\\theta" in page.locator(".algo .al.on annotation").text_content()
    page.locator("figure svg g.hov").nth(2).dispatch_event("mouseleave")
    assert page.locator(".algo .al.on").count() == 0


def test_live_frames_show_stored_values_without_a_server(page, base_url):
    open_deck(page, base_url, "?slide=livecompare&full=1")
    assert "stored scores" in page.inner_text(".obs")
    assert page.locator("figure button.dz:disabled").count() == 4
    open_deck(page, base_url, "?slide=livetrain&full=1")
    assert page.is_disabled("figure button:has-text('train now')")
    assert "stored run" in page.inner_text("figure")
    assert page.errors == []


def sse(*events):
    return "".join(f"data: {json.dumps(e)}\n\n" for e in events)


def test_live_comparison_disguises_and_scores_through_the_api(page, base_url):
    open_deck(page, base_url, "?slide=livecompare&full=1")
    calls = []
    page.unroute("**/api/**")
    page.route("**/api/info", lambda r: r.fulfill(json={"run_id": "test"}))
    page.route("**/api/obfuscate*", lambda r: (calls.append(r.request.url), r.fulfill(json={"text": "W1NNER y.o.u h4ve w0n"}))[1])

    def predict(route):
        calls.append(route.request.post_data)
        route.fulfill(json={k: [0.9 if k == "naive_bayes" else 0.2] for k in
                            ("naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe", "cnn_lstm_bpe_aug", "cnn_lstm_word_aug", "naive_bayes_aug")})

    page.route("**/api/predict", predict)
    page.reload()
    page.wait_for_function("window.DECK && document.querySelector('.page')")
    page.keyboard.press("a")                                     # the URL keeps the frame, not the reveal state
    page.wait_for_selector("figure button.dz:not(:disabled)")
    page.click("figure button.dz:has-text('50 %')")
    page.wait_for_function("document.querySelector('.obs').innerText.includes('Scored just now')")
    assert "strength=0.5" in calls[0] and "W1NNER" in calls[1]
    assert "W1NNER y.o.u h4ve w0n" in page.inner_text("figure")
    assert "1 of 4 models flag it" in page.inner_text(".obs")
    assert page.locator("figure button.dz.sel").inner_text() == "50 %"
    assert page.errors == []


def test_live_training_draws_each_epoch_and_then_the_baseline(page, base_url):
    open_deck(page, base_url, "?slide=livetrain&full=1")
    page.unroute("**/api/**")
    page.route("**/api/info", lambda r: r.fulfill(json={"run_id": "test"}))
    net = sse({"type": "start", "variant": "cnn_lstm_word", "kind": "cnn_lstm", "device": "cpu", "train": 3611, "val": 516,
               "test": 1032, "max_epochs": 20, "patience": 3, "batch_size": 32, "updates_per_epoch": 113},
              *[{"type": "epoch", "epoch": e, "train_loss": 0.6 / e, "val_loss": 0.2 + 0.02 * abs(e - 2), "val_f1": 0.9,
                 "seconds": float(e)} for e in range(1, 6)],
              {"type": "done", "seconds": 5.25, "epochs_run": 5, "best_epoch": 2,
               "test": {"accuracy": 0.97, "precision": 0.9, "recall": 0.9, "f1": 0.9}})
    nb = sse({"type": "start", "variant": "naive_bayes", "kind": "naive_bayes", "device": "cpu", "train": 3611, "val": 516,
              "test": 1032, "max_epochs": None, "patience": None, "batch_size": None, "updates_per_epoch": None},
             {"type": "done", "seconds": 0.21, "epochs_run": None, "best_epoch": None,
              "test": {"accuracy": 0.98, "precision": 0.99, "recall": 0.88, "f1": 0.93}})
    page.route("**/api/train*", lambda r: r.fulfill(content_type="text/event-stream",
                                                    body=nb if "naive_bayes" in r.request.url else net))
    page.reload()
    page.wait_for_function("window.DECK && document.querySelector('.page')")
    page.keyboard.press("a")                                     # the URL keeps the frame, not the reveal state
    page.wait_for_selector("figure button:has-text('train now'):not(:disabled)")
    page.click("figure button:has-text('train now')")
    page.wait_for_function("document.querySelector('.obs').innerText.includes('Naive Bayes, on the same data: 0.21 s')")
    note = page.inner_text(".obs")
    assert "5.3 s" in note or "5.2 s" in note
    assert "stopped after 5 epochs and kept epoch 2" in note
    fig = page.inner_text("figure")
    assert "0.900" in fig and "0.930" in fig and "best epoch 2" in fig
    assert not page.is_disabled("figure button:has-text('train now')")
    assert page.errors == []


def test_live_training_shows_the_servers_error(page, base_url):
    open_deck(page, base_url, "?slide=livetrain&full=1")
    page.unroute("**/api/**")
    page.route("**/api/info", lambda r: r.fulfill(json={"run_id": "test"}))
    page.route("**/api/train*", lambda r: r.fulfill(content_type="text/event-stream", body=sse(
        {"type": "error", "error": "Live training needs the dataset. Run `uv run spamdet download`."})))
    page.reload()
    page.wait_for_function("window.DECK && document.querySelector('.page')")
    page.keyboard.press("a")                                     # the URL keeps the frame, not the reveal state
    page.wait_for_selector("figure button:has-text('train now'):not(:disabled)")
    page.click("figure button:has-text('train now')")
    page.wait_for_function("document.querySelector('.obs').innerText.includes('needs the dataset')")
    assert not page.is_disabled("figure button:has-text('train now')")


def test_typed_message_goes_through_the_real_server_and_models(page, fixture_record):
    """End to end: the real server, real (smoke-run) models, the real page; every network frame draws the typed message."""
    from spamdet.explorer import Explorer, make_server

    server = make_server(Explorer(fixture_record["path"]), port=0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        page.unroute("**/api/**")
        open_deck(page, f"http://127.0.0.1:{server.server_address[1]}/", "?slide=tokens&full=1")
        page.wait_for_selector("#btn-live")
        page.click("#btn-live")
        page.fill("#live-text", "Free prize! Call now to claim your cash")
        page.click("#live-go")
        page.wait_for_function("DECK.msg === 'Your message'", timeout=30000)
        assert "prize" in page.inner_text("figure")
        for frame in ("overview", "embed", "conv", "pool", "lstm", "dense", "nb", "tokens"):
            page.evaluate(f"DECK.go('{frame}')")
            assert state(page)["msg"] == "Your message"
            assert page.locator("figure svg").count() >= 1, frame
        assert page.errors == []
    finally:
        server.shutdown()
        server.server_close()
