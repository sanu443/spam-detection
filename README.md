# SMS spam detection with a hybrid CNN-LSTM

Deep Learning course project 4.6, "Spam Detection in SMS Messages" (topic 18, Teișanu F. Mihai).

A CNN-LSTM text classifier trained on the UCI SMS Spam Collection, with the brief's three extensions:

- **Sub-word tokenization:** the same network over BPE pieces, compared with word tokens.
- **Robustness to deliberate misspellings:** every model is scored on obfuscated copies of the test set.
- **Naive Bayes baseline:** accuracy and training time compared with a TF-IDF + Multinomial Naive Bayes model.

- **Reproduction notebook:** [`notebooks/reproduce.ipynb`](notebooks/reproduce.ipynb) · [Open in Colab](https://colab.research.google.com/github/sanu443/spam-detection/blob/main/notebooks/reproduce.ipynb)
- **GitHub:** [https://github.com/sanu443/spam-detection](https://github.com/sanu443/spam-detection)
- **Report:** [`paper/out/Technical-Report.pdf`](paper/out/Technical-Report.pdf) · **Slides:** [`paper/out/Presentation.pptx`](paper/out/Presentation.pptx) ([PDF](paper/out/Presentation.pdf))
- **Interactive presentation (the talk):** [`spamdet/web/`](spamdet/web/index.html), `uv run spamdet explore` (see [Presentation](#presentation-the-talk))

## Setup

You need [uv](https://docs.astral.sh/uv/). It installs Python 3.12 and the CUDA build of PyTorch.

```powershell
uv sync                    # creates .venv with every dependency (CUDA 12.8 PyTorch wheel)
uv run pytest -q           # about 150 tests: CPU only, offline, about 1 min (11 drive the presentation in Edge or Chrome)
```

Training uses the GPU when PyTorch sees one and the CPU otherwise. Set `device` in a config, or pass
`--device cpu|cuda`, to force one.

## Dataset

The [UCI SMS Spam Collection](https://archive.ics.uci.edu/dataset/228/sms+spam+collection) has 5,574 English
SMS messages, 747 of them spam (CC BY 4.0). It isn't committed. Download it once:

```powershell
uv run spamdet download    # writes data/SMSSpamCollection
```

The Kaggle copy ([`spam.csv`](https://www.kaggle.com/datasets/uciml/sms-spam-collection-dataset)) also works:
download it with `kaggle datasets download uciml/sms-spam-collection-dataset` and set `dataset_path` to the
CSV. Before splitting, duplicate messages are removed, keeping the first copy. Two messages count as
duplicates when they match ignoring case and extra whitespace; 415 messages are removed this way. So
the same text can't appear in both train and test. The split is 70/10/20 train/validation/test, stratified by
label, with a fixed split seed, and every model and seed uses the same split.

## Reproducing the results

| Result | Command | Output |
|---|---|---|
| Everything in the report | `uv run spamdet run configs/full.toml --report` | `results/full-<time>/` |
| Architecture-size sweep | `uv run spamdet run configs/sweep.toml --report` | `results/sweep-<time>/` |
| Pipeline check (600 messages, 1 epoch) | `uv run spamdet run configs/smoke.toml` | `results/smoke-<time>/` |
| One variant only | `uv run spamdet run configs/full.toml --variant cnn_lstm_bpe` | |
| Tables and figures for an existing run | `uv run spamdet report results/full-<time>` | `<run>/report/` |

Each run folder holds:

- **`results.json`, the results record.** It has the resolved config, the environment (Python, PyTorch, CUDA,
  GPU, library versions), dataset statistics, and the test set. For each variant and seed it has the metrics
  (accuracy, precision, recall, F1, ROC-AUC, PR-AUC), ROC and PR curve points, the confusion matrix, training
  and inference time, per-epoch history, robustness per obfuscation strength and the misclassified messages.
  It also has the mean ± std over seeds.
- **`models/<variant>/seed<N>/`, the trained models.** Each holds its tokenizer and config. They aren't
  committed (see `.gitignore`).
- **`report/`, the tables and figures.** The tables come as Markdown, CSV and LaTeX: model comparison,
  timings, robustness and hyperparameters. The figures come as PNG and SVG: learning curves, ROC and PR
  curves, confusion matrices, F1 against obfuscation strength, and dataset statistics. Every file names the
  run ID it came from, and `manifest.json` lists them.

**Expected outputs** of the full config: about 2 minutes on a GTX 1650 Ti. Naive Bayes reaches about 0.98
accuracy and 0.93 spam F1. The CNN-LSTMs reach 0.96–0.98 accuracy and 0.87–0.93 F1, and they vary from seed
to seed. Naive Bayes trains in under a second; the CNN-LSTMs take about 5 s. The exact numbers are in the
committed run behind the report, `results/full-20261212-161324/` (the size sweep is `results/sweep-20261214-202548/`).

**Timing.** Training time is the wall time of `fit`. Inference time is one `predict_proba` call over the whole
test split, after a warm-up call, divided by the number of messages. The CNN-LSTMs run on the GPU when
there is one; Naive Bayes always runs on the CPU.

**Determinism.** Seeds are set for Python, NumPy and PyTorch. cuDNN runs in deterministic mode, and the BPE
merges are learned with a deterministic tie-break. A re-run on the CPU gives identical metrics; the tests
check this. On a GPU, a few cuDNN kernels can still differ in the last digits between runs.

The notebook's "load" mode reads the committed run, so it shows the report's numbers. A new run gets a new
folder; the report keeps citing the committed one until `paper/tex_facts.py` is pointed at another.

## Notebook

[`notebooks/reproduce.ipynb`](notebooks/reproduce.ipynb) calls the same package. Set `MODE` in its first
cell:

- **`"load"`** renders the saved full run.
- **`"smoke"`** retrains quickly.
- **`"full"`** retrains as in the report.

In Colab it clones the repository (`REPO_URL`), installs the package and downloads the dataset. To check
that it runs top to bottom before publishing:

```powershell
uv run python scripts/check_notebook.py smoke
```

## Presentation (the talk)

The talk is an interactive web page, not a slide file: 22 frames that follow one SMS through the model, with one
hand-drawn figure per frame. Every value on screen is a real output of the trained models from the committed
run (`spamdet/web/data.js`).

```powershell
uv run spamdet explore       # serves it at http://127.0.0.1:8600 and opens the browser
```

`spamdet/web/index.html` also opens by double-click, with no server. Served by `spamdet explore`, the page gets
one more button, **your message**: a typed SMS is scored live by the trained models, and every figure then
follows it (about 60 ms per message on the CPU). This needs the run's models on disk (`results/<run>/models/`, rebuilt by a full run).

- **Order:** overview, task and data, training / validation / test data, the six stages of the network
  (tokens, embedding, convolution, max-pooling, LSTM, output), the training algorithm, epochs and early
  stopping, the Naive Bayes baseline, disguised words and sub-words, robustness, results, conclusions; then
  an appendix (training setup, implementation, references).
- **Keys:** `→` / `Space` next step, `←` back, `O` outline, `M` next example message, `L` your own message,
  `R` replay the figure, `A` show the whole frame, `T` light / dark, `F` fullscreen, `?` the key list.
- **Refresh the data** after a new full run: `uv run spamdet explore --export` rewrites `spamdet/web/data.js`.
- **One file to carry:** `uv run python scripts/build_presentation.py` writes
  `spamdet/web/dist/presentation.html` (fonts, maths and data inlined; works offline). The latest build is
  attached to the repository's GitHub release `presentation`.

## Dashboard (live demo)

```powershell
uv run spamdet dashboard     # then open http://localhost:8501 (it starts headless: no browser opens by itself)
```

The dashboard has two pages:

- **Try a message.** Type an SMS or pick an example (clear spam, clear ham, borderline, obfuscated spam) to
  see each model's spam probability side by side. You can then:
  - turn on **Obfuscate** to perturb the message at a chosen strength and see how the scores change;
  - see how each model tokenizes the message, with out-of-vocabulary words and unknown characters in red.
- **Results.** The comparison, timing, robustness and hyperparameter tables and every figure of the same run.

Both pages use the newest `full-*` run, or the newest run of any config if there is no full run yet. The
dashboard needs that run's trained models. If they're missing or fail to load, it says which command to run.

## Software design

One package, `spamdet`, with thin faces: the command line, the notebook, the dashboard and the presentation.
The first three call `run_experiment(config, dataset)` and the reporting functions; the presentation reads
per-stage traces of the trained models from `spamdet.explain`. See [`AGENTS.md`](AGENTS.md) for the
module map.

### Starting point

The brief names Analytics Vidhya, "Spam Detection with TensorFlow and Keras" (2021), as the starting tutorial.
Its page returned HTTP 404 when checked on 14 December 2026, so the report describes only what this project
kept: the task, the dataset and the classic Keras text pipeline (word tokens, a capped vocabulary with an
out-of-vocabulary token, padding, an embedding layer and a sigmoid output). Everything below is this project's own.

### Own contributions

- **PyTorch port** of the Keras model, with:
  - class-weighted binary cross-entropy;
  - early stopping on validation loss that keeps the best epoch;
  - a max length taken from the 95th percentile of training lengths;
  - configurable sizes.
- **BPE sub-word tokenizer.** Trained from scratch on the training split only, with a deterministic merge
  learner. Run through Hugging Face `tokenizers`.
- **Obfuscation suite.** Seeded perturbations: character swaps, leetspeak, separators, dropped vowels and
  Cyrillic homoglyphs. It drives the robustness curves and an optional augmented-training experiment.
- **Naive Bayes comparison.** TF-IDF (unigrams and bigrams) with Multinomial Naive Bayes, behind the same
  interface. Training and inference are timed the same way for every model.
- **Evaluation.** Multiple seeds with mean ± std, threshold-free metrics (ROC-AUC, PR-AUC), confusion
  matrices, error analysis and dataset statistics.
- **Reproducibility tooling.** Declarative TOML configs, a JSON results record per run, and report tables and
  figures generated from it.
- **The Streamlit dashboard.**
- **The interactive presentation** and the per-stage model traces behind it (`spamdet/explain.py`).

### Libraries

- PyTorch: the CNN-LSTM.
- scikit-learn: Naive Bayes, TF-IDF, metrics and the stratified split.
- Hugging Face `tokenizers`: BPE encoding.
- pandas and matplotlib: tables and figures.
- Streamlit: the dashboard.
- pytest: tests; Playwright drives the presentation in a browser.

## Report and slides

`paper/` holds the technical report (a LaTeX article) and a static slide deck, both generated from the
committed results so every number traces back to a results record. The talk itself is the interactive
[presentation](#presentation-the-talk); the .pptx is the fallback.

| File | What it does |
|---|---|
| `paper/analysis.py` | Error analysis behind the robustness discussion (F1 per attack type, token counts, truncation, untouched cues, the worked example) → `paper/analysis.json` |
| `paper/facts.js` | For the deck: reads the full run, the sweep and `analysis.json`; the runs it uses are named at the top |
| `paper/report.tex`, `paper/references.bib` | The technical report (LaTeX). Numbers, tables and figures are generated by `paper/tex_facts.py` into `paper/generated/` and `paper/figures/` |
| `paper/build.ps1` | Compiles the report with [Tectonic](https://tectonic-typesetting.github.io) into `paper/out/Technical-Report.pdf`; `paper/count_words.py` prints the prose word count (limit 5000) |
| `paper/slides.js` | Builds `paper/out/Presentation.pptx` (15 slides, speaker notes hold the talk) |
| `paper/render.ps1` | Exports the .pptx to PDF through the installed Microsoft Office |
| `paper/assets/dashboard.png` | Dashboard screenshot for the demo slide |

Rebuild (the report needs Tectonic; the deck needs Node.js and Microsoft Office):

```powershell
uv run python paper/analysis.py results/full-20261212-161324
pwsh paper/build.ps1 -Facts          # report: regenerate numbers and figures, compile the PDF
uv run python paper/count_words.py   # prose word count
cd paper; npm install; node slides.js; pwsh render.ps1 out/Presentation.pptx
```

The reference list is in `paper/references.bib`.
