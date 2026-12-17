# Round 8: how the presentation connects to the real application

Goal (the user's words, condensed): whenever the presenter does something in the web presentation, the matching code
of the real application should be typed beside it, so the audience sees the correspondence between the picture and
the program.

## What the round-8 prototype already does

| Piece | Where | How it stays true |
|---|---|---|
| Source excerpts with real file names and line numbers | `make_code.py` → `round8/code.js` | Parsed from `spamdet/*.py` with `ast` (no import). Re-run after any change to `spamdet`; it fails if a listed function is gone |
| Which lines belong to which step | `code:{key, at:{beat:[{find, val, py}]}}` in each page of `r8.js` | `find` matches source lines by substring, not by line number, so edits that move code do not break it. `findLines` returns nothing for a stale pattern (the check in the browser console: every pattern currently matches) |
| Values shown next to the code | `fixture.js` (`make_fixture.py`) and `round7/extra.js` | Exported from the run `full-20261212-161324` through `spamdet.explain`, the same functions the server uses |
| Interaction → code | `ctx.act(entry)` in the figures | Clicking a word, moving the detector slider, clicking a memory step or a Naive Bayes bar or a BPE word types its line (B) or its call and output (C) |

The values are recorded, not computed live: the prototype works offline from one HTML file.

## Making it live (proposed steps, each usable on its own)

1. **Serve the round-8 page from `spamdet explore`.** `spamdet/explorer.py` already loads the run's first-seed models and
   answers `/api/network?text=` (`explain.cnn_trace`), `/api/bayes` (`nb_explain`), `/api/bpe` (`bpe_trace`),
   `/api/tokenize`, `/api/predict` and `/api/code?name=` (`explain.source`, the real source of an allow-listed
   function). Copy the page into `spamdet/web/`, and replace `F.presets[msg]` in `D()` with one fetch per message.
   Then a message typed live is processed by the real models, and every page, B's values and C's outputs follow.
2. **Run the console for real (variant C).** Add an endpoint that evaluates only the allow-listed expressions the pages
   use (`tok.ids(message)`, `model.net.pool(c).shape`, …) in a session holding `model`, `tok`, `message`. It returns
   the real `repr`. The console then shows output that was executed at that moment, not recorded.
3. **Parameters updating during training.** `/api/train` already streams Server-Sent Events from
   `explain.train_live` (per-batch loss, probe messages). The "Where do the numbers come from?" page can subscribe and
   redraw the curves, and the verdict on the travelling message, batch by batch. This is the 3Blue1Brown "weights
   moving" scene with real numbers. It is untested today.
4. **Jump into the editor.** When served locally, each source line in B can carry a `vscode://file/<path>:<line>`
   link, so a click opens the real file at that line in VS Code. This works only on the machine that has the repo.
5. **Presenter types code (optional).** The console in C accepts input. The presenter types, for example,
   `message = "FR33 pr1ze, call now"`, the server runs it, and the stage redraws the whole pipeline for the new
   message.

Steps 1 and 3 need the models on disk (`uv run spamdet run configs/full.toml`). The standalone release stays the
offline fallback for presenting on another machine.
