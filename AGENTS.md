# AGENTS.md: spam-detection/

Deep Learning course project 4.6 (SMS spam detection). Package `spamdet` holds:

- a CNN-LSTM over word or BPE tokens;
- a Naive Bayes baseline;
- obfuscation robustness tests;
- multi-seed evaluation;
- report tables and figures;
- a Streamlit demo;
- the talk: an interactive HTML presentation of the algorithms on real model outputs (`spamdet/web/`).

Humans start at `README.md`; agents start here. The spec and tickets are in
`../.scratch/sms-spam-detection/`. The course PDFs are in `docs/`. This folder is its own git repo.

## Run and test

```powershell
uv sync                                         # Python 3.12 + CUDA PyTorch (cu128), dev tools
uv run pytest -q                                # ~165 tests, CPU only, offline, ~1 min (17 drive the talk in Edge/Chrome)
uv run spamdet download                         # data/SMSSpamCollection (not committed)
uv run spamdet run configs/smoke.toml           # pipeline check, ~10 s
uv run spamdet run configs/full.toml --report   # the report's numbers, ~2 min on the GTX 1650 Ti
uv run spamdet report results/<run>             # tables + figures for an existing run
uv run spamdet dashboard                        # Streamlit on :8501, newest full run in results/
uv run spamdet explore                          # the talk (interactive presentation) on :8600, live /api/trace, /api/predict, /api/train
uv run spamdet explore --export                 # regenerate spamdet/web/data.js from the newest full run, no server
uv run python scripts/check_notebook.py smoke   # run the notebook top to bottom
uv run python paper/analysis.py results/<full run>  # then: pwsh paper/build.ps1 -Facts (report PDF); in paper/: node slides.js; pwsh render.ps1 out/Presentation.pptx
```

## Seams and data flow

`cli` / notebook / `dashboard` → `runner.run_experiment(config, dataset)`. The runner does these steps:

1. Split the data with `data.split_dataset`: deduplicate (case-insensitive, whitespace collapsed), then a
   stratified split with the fixed `split_seed`.
2. Obfuscate the test set once per strength with `obfuscation.obfuscate_all`.
3. For each variant and seed:
   1. `environment.set_seed`, then `classifiers.build_classifier`, then `fit` (per-epoch lines go to `log`).
   2. After a warm-up call, time one `predict_proba` over the test split.
   3. Score it with `evaluation.evaluate` and save the model under `models/<variant>/seed<N>/`.
4. Aggregate the seeds with `evaluation.aggregate` into mean ± std.
5. Write `<output_dir>/<run_id>/results.json`.

The **results record** is the contract with `reporting`, the notebook and the dashboard. Change its shape
only with all three, and bump `runner.SCHEMA_VERSION`.

Tests sit at these seams:

- `run_experiment`, on the checked-in sample data;
- the dashboard's `render(Services)`, through Streamlit `AppTest` with fake classifiers;
- the presentation: its server over real HTTP on the smoke run's models (`tests/test_explorer.py`), `explain`'s
  functions directly, and the page itself in a browser (`tests/test_presentation.py`).

Obfuscation also has direct tests, for its seeding and its examples.

## File map

| File | What it does |
|---|---|
| `spamdet/config.py` | `load_config(path, **overrides)` → resolved dict with defaults (`DEFAULTS`). Unknown top-level keys fail; keys inside a variant are not checked. Variant-level defaults live with their owner: `CnnLstmClassifier.DEFAULTS`, `NaiveBayesClassifier.DEFAULTS`, `WordTokenizer`/`BpeTokenizer.DEFAULTS`. `select_variants` for `--variant` |
| `spamdet/data.py` | `load_dataset` (UCI TSV or Kaggle `spam.csv`; `DatasetError` names the download command), `deduplicate`, `split_dataset`, `dataset_stats`, `download_dataset` (UCI zip) |
| `spamdet/classifiers.py` | `Classifier` interface (`fit(train, val, log, on_epoch)`, `predict_proba(texts)`, `tokens(text)`, `save`, `describe`), `NaiveBayesClassifier` (TF-IDF + MultinomialNB), `build_classifier`, `load_classifier`. Imports torch only when a CNN-LSTM is needed |
| `spamdet/cnn_lstm.py` | `CnnLstmNet` (Embedding → Conv1D → MaxPool → LSTM → Dropout → Linear) and `CnnLstmClassifier`: class-weighted BCE, Adam, early stopping on val loss keeping the best weights, per-epoch `history` (also handed to `fit`'s `on_epoch` callback, which can stop the training). Saves `model.pt` + `tokenizer.json` |
| `spamdet/tokenizers.py` | `WordTokenizer` and `BpeTokenizer` (`fit`, `encode` → pre-padded ids, `split` → (token, known), `to_dict`). `train_bpe_merges` learns BPE merges deterministically. HF's `BpeTrainer` breaks ties randomly, so it's not used |
| `spamdet/obfuscation.py` | `obfuscate(text, types, strength, seed)`, a pure function (types: swap, leet, separator, drop_vowels, homoglyph). `obfuscate_all` for a list |
| `spamdet/evaluation.py` | `threshold_metrics`, `evaluate` (metrics, AUCs, curves, confusion matrix, misclassified), `aggregate` (mean ± sample std over seeds) |
| `spamdet/environment.py` | `set_seed` (all RNGs + deterministic cuDNN), `resolve_device`, `environment_info` |
| `spamdet/runner.py` | `run_experiment`, the main seam; `prepare_training` (seed, build, training split), shared with the live training in `explorer`. Also obfuscation-augmented training (a variant's `augment = {strength, copies, types}`; `types` defaults to `obfuscation.types`) |
| `spamdet/reporting.py` | `find_records` (all runs, oldest first by file time), `latest_record_path` (newest `full-*` run, else newest), `load_record` (a results folder → its newest run); table functions (`TABLES`) and figure functions (`FIGURES`), reused by the notebook and dashboard; `write_report` writes `report/{tables,figures}` + `manifest.json` |
| `spamdet/dashboard.py` | `Services` (injected `models()` / `record()`), `default_services(results_dir)` (newest full run, cached, first-seed models on CPU), `render`, the two pages, presets. Scores show `SCORE_COLUMNS` (3) models per row, so values aren't truncated. Load failures show `st.error`, not a trace |
| `scripts/dashboard_app.py` | Streamlit entry script (`render(default_services(--results or $SPAMDET_RESULTS))`). Outside the package on purpose: Streamlit puts the script's folder on `sys.path`, where `spamdet/tokenizers.py` would shadow HF `tokenizers` |
| `spamdet/web/index.html`, `deck.js`, `deck.css` | The talk: an interactive presentation in 16:9 frames (plain JS, no build). `deck.js` holds the theme, the sketch kit (rough.js), the figures (`FIGLIB`, `overviewFigure`, `splitsFigure`, `loopFigure`, `epochsFigure`, and the live ones: `liveTrainFigure` on `/api/train`, `compareFigure` on `/api/obfuscate` + `/api/predict`; both fall back to stored values without a server), the frames (`SLIDES`: two short points, one figure, formula or pseudocode card `algo`, observation), the reveal engine (the figure is on screen from a frame's first step), keys, the navigation bar, the key list and the live "your message" overlay (`/api/trace`). `window.DECK` exposes the state to the tests. All numbers come from `data.js` |
| `spamdet/web/data.js` | Generated by `spamdet explore --export`, committed: `window.FIXTURE` (dataset stats, four example messages with every stage's real values, results) and `window.EXTRA` (timings, parameters, per-attack F1 from `paper/analysis.json`, per-seed epochs and histories, per-seed test F1 and training time in `seeds`) from the full run named in its header, so the page opens by double-click. Regenerate after a new full run; never edit by hand |
| `spamdet/web/vendor/` | Bundled fonts (CMU Serif/Typewriter, Excalifont, Virgil), KaTeX and rough.js with their licences. Third-party: don't edit |
| `scripts/build_presentation.py` | Inlines `spamdet/web/` into one HTML file (`spamdet/web/dist/presentation.html`, git-ignored; attached to the latest GitHub release, with the report PDF and `trained-models.zip` = `results/full-20261212-161324/models/`) |
| `spamdet/cli.py` | `spamdet download / run / report / dashboard / explore` (`explore --export [PATH]` writes the presentation's data snapshot and exits); `DASHBOARD_SCRIPT` |
| `spamdet/explain.py` | Pure functions that look inside trained models, all JSON-safe: `tokenize`, `predict`, `bpe_trace` (merge replay), `nb_explain` (log-odds that sum to the model's probability), `cnn_trace` (every layer, LSTM gates recomputed and checked against PyTorch, occlusion), `embedding_map`, `dataset_overview`, `game_wave`, `results_view`; `trace(models, text)` = one preset entry; `presentation_data(record, models, analysis)` → `{"fixture", "extra"}` incl. `extra.epochs` / `extra.history` (`training_epochs`) and `extra.seeds` (`seed_scores`) per seed; `to_js` (ASCII-only script). `PROBE_MESSAGES` are the presets |
| `spamdet/explorer.py` | The presentation's server (stdlib `http.server`): `Explorer` (one run, first-seed models on CPU, lazy), `ROUTES` (`/api/info`, `trace`, `predict`, `tokenize`, `bpe`, `bayes`, `network`, `embedding`, `obfuscate`, `dataset`, `game`, `results`; GET query or POST JSON; errors as `{"error"}` with 400/404/503), `Explorer.train` behind `GET /api/train?variant=&seed=` (trains that variant live as the runner does, on `train_device`, and streams `start` / `epoch` / `done` / `error` as server-sent events; one at a time, model discarded), `static_file` (nothing outside `spamdet/web/`), `CONTENT_TYPES`, `make_server(explorer, port, web)`, `export` (writes `data.js`), `serve` |
| `configs/smoke.toml`, `full.toml`, `sweep.toml` | Smoke check; the report's run (6 variants, 3 seeds, 6 strengths); CNN-LSTM size sweep |
| `notebooks/reproduce.ipynb` | Reproduction notebook (Colab or local): setup, dataset, `MODE` load/smoke/full, report, error analysis |
| `scripts/check_notebook.py` | Executes the notebook with `MODE` forced, without saving outputs |
| `tests/conftest.py` | `sample_dataset`, `smoke_config` (sample data, temp output, CPU), session `fixture_record` |
| `tests/test_experiment.py`, `test_cnn_lstm.py`, `test_evaluation.py`, `test_obfuscation.py` | Through `run_experiment`: record shape, determinism, splits, save/load, dataset errors, CNN-LSTM/BPE, metrics depth, robustness |
| `tests/test_reporting.py` | `write_report` on the fixture record: every file, run ID in each |
| `tests/test_dashboard.py` | `AppTest` with `FakeClassifier`: scores, presets, obfuscate, tokens, Results page, friendly messages and load errors; real models via `default_services` and via the real entry script |
| `tests/test_explain.py` | Each `explain` function on the smoke models: shapes, probabilities, traces equal to `predict_proba`, BPE pieces rejoin to the word, pooled values traced to their conv winner, occlusion, `presentation_data` incl. epochs/history, `to_js` ASCII and "£" |
| `tests/test_explorer.py` | `make_server` on port 0 in a thread: static files and content types, HEAD, path traversal → 404, every API route, 400/404/503 cases, POST, the `/api/train` stream (event shapes, metrics equal to the recorded run's, error events, one run at a time, stop when the listener leaves), and the `--export` CLI (parsable, deterministic, analysis from the same run only) |
| `tests/test_presentation.py` | Playwright (installed Edge or Chrome; skipped without one): every frame in both themes renders inside 1600×900 with no script or KaTeX error, nothing leaves its card and no text is under 15 px; next/back buttons, arrow keys, theme, outline, example switch, figure controls, key list, the pseudocode highlight, the live message through a stubbed `/api/trace`, the live comparison and live training through stubbed routes (also offline and on a server error), and a typed message through the real server on the smoke models |
| `tests/data/sample_sms.tsv` | 76 hand-written, separable rows: 75 unique messages plus 1 duplicate on purpose |
| `paper/analysis.py` | Error analysis for the report (per-attack-type F1, token counts/truncation/OOV, untouched cues, the worked example) → `paper/analysis.json`. Loads every seed's saved models of a full run |
| `paper/facts.js` | The single source of the deck's numbers: reads `results/<FULL_RUN>`, `results/<SWEEP_RUN>` and `analysis.json` (run IDs at the top; fails if `analysis.json` is from another run) |
| `paper/report.tex`, `paper/references.bib` | The technical report as a LaTeX article (libertinus, booktabs, TikZ architecture diagram, natbib numeric). Contains no typed results: numbers are `\V{key}` macros and table bodies are `\tabin{tab_*}` from `paper/generated/` |
| `paper/tex_facts.py` | Reads `results/<FULL_RUN>`, `results/<SWEEP_RUN>` (run IDs at the top) and `analysis.json`; writes `paper/generated/numbers.tex` (+ `facts.txt`, the same values readable), `generated/tab_*.tex` and the vector figures `paper/figures/*.pdf`. Add a number with `put("key", value)` |
| `paper/build.ps1` | `pwsh paper/build.ps1 [-Facts]`: compiles `report.tex` with Tectonic (PATH, else `~\tools\tectonic\tectonic.exe`) into `paper/build/` (git-ignored) and copies the PDF to `paper/out/Technical-Report.pdf`; warns on overfull boxes and undefined references. `-Facts` runs `tex_facts.py` first |
| `paper/count_words.py` | Prints the prose word count of `report.tex` (brief: ≤ 5000; floats, captions, displayed equations and references excluded) |
| `paper/slides.js` | Generator (pptxgenjs) → `paper/out/Presentation.pptx`, the static fallback deck; numbers from `facts.js` |
| `paper/apply_theme.js`, `paper/render.ps1` | Writes the deck's theme colours after pptxgenjs; exports the .pptx to PDF via Microsoft Office COM |
| `paper/out/` | The compiled report (`Technical-Report.pdf`) and the fallback deck (.pptx + .pdf), committed. `paper/node_modules/` and `paper/build/` are git-ignored |
| `docs/` | Course PDFs, local only (git-ignored: the repo is public and the assignment list names other students): `Proiecte_DL.pdf` (brief 4.6), `teme-IS-2026-2027.pdf` (assignment) |
| branch `explorer-prototype` | History only: the 14 design rounds that led to the talk, in `prototypes/explorer-ui/` (`HANDOFF.md` lists them). Not on `main` |
| `data/`, `results/` | Created at runtime. `data/` and `results/*/models/` are git-ignored. Smoke runs are ignored too |

## Rules

- Keep logic in `spamdet/`. The CLI, notebook and dashboard only parse input, call the package and render.
- Tests stay CPU-only, offline and fast. Force `device="cpu"` (the `smoke_config` fixture does), and render
  figures once per module.
- Anything random takes a seed. The same config must give identical metrics on CPU. Ties in any learned
  vocabulary need a deterministic order.
- The talk (`spamdet/web/`) shows only values from `data.js`; never type a result into `deck.js`. Keep a frame to
  two or three short points and one figure, and run `tests/test_presentation.py` after any change: it fails when
  a frame overflows the 16:9 page.
- Add a config key in `config.DEFAULTS`, which is also its documentation, and in the shipped configs where it
  matters.
