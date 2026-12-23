# SMS spam detection with a hybrid CNN-LSTM

Deep Learning course project 4.6, "Spam Detection in SMS Messages" (topic 18, Teișanu F. Mihai).

## What the project is about

An SMS arrives; is it spam? The project trains a hybrid **CNN-LSTM** text classifier on the UCI SMS Spam
Collection (5,159 distinct messages, 12.4 % spam) and studies the three extensions the brief asks for:

- **Sub-word tokenization:** the same network over BPE pieces instead of whole words.
- **Robustness to deliberate misspellings:** every model is scored again on test messages whose words were
  disguised (`FR33`, `c.l.a.i.m`, `pr1ze`), at six strengths.
- **Naive Bayes baseline:** accuracy and training time compared with TF-IDF + Multinomial Naive Bayes.

The network is Embedding → Conv1D → Max-pooling → LSTM → Dropout → sigmoid output, trained with class-weighted
binary cross-entropy, Adam and early stopping on the validation loss. Each model is trained with three
seeds; the test split (1,032 messages) is scored once per model.

### Results in brief

| Model | F1, clean test | F1, 50 % of words disguised | Training time |
|---|---|---|---|
| Naive Bayes (TF-IDF) | **0.929** | **0.903** | **0.17 s** |
| CNN-LSTM, words | 0.874 | 0.680 | 4.5 s |
| CNN-LSTM, sub-words | 0.870 | 0.518 | 6.1 s |
| CNN-LSTM, sub-words + disguised training | **0.929** | 0.852 | 10.9 s |

Mean of three seeds, spam class, run `full-20261212-161324`. On clean text the best network ties the baseline;
under disguise the baseline degrades least; sub-words help only when the network also sees disguised text
during training. The report discusses why.

### Deliverables

| Deliverable (brief) | Where |
|---|---|
| Technical report (LaTeX article, 15 pages, 4,469 words) | [`paper/out/Technical-Report.pdf`](paper/out/Technical-Report.pdf), source `paper/report.tex` |
| Oral presentation | Interactive page: [`spam-detection-presentation.html`](https://github.com/sanu443/spam-detection/releases/latest/download/spam-detection-presentation.html) (one file, opens offline), source `spamdet/web/`. Static fallback: [`paper/out/Presentation.pptx`](paper/out/Presentation.pptx) ([PDF](paper/out/Presentation.pdf)) |
| Experimental software | Package [`spamdet/`](spamdet), configs in `configs/`, 165 tests in `tests/` |
| Results, tables and figures | [`results/full-20261212-161324/`](results/full-20261212-161324) (`results.json`, `report/`) |
| Public notebook | [`notebooks/reproduce.ipynb`](notebooks/reproduce.ipynb) · [Open in Colab](https://colab.research.google.com/github/sanu443/spam-detection/blob/main/notebooks/reproduce.ipynb) |
| Step-by-step reproduction | [Quick start](#quick-start-for-the-reviewer) below |
| Repository | [https://github.com/sanu443/spam-detection](https://github.com/sanu443/spam-detection) · [latest release](https://github.com/sanu443/spam-detection/releases/latest) (source code, report, presentation, trained models) |

## Quick start for the reviewer

Every command below was run on a fresh clone (Windows 11, GTX 1650 Ti). The times are from that run, with
the packages already in uv's cache; the first `uv sync` also downloads them.

### 0. See the presentation and the report, no setup

Download [`spam-detection-presentation.html`](https://github.com/sanu443/spam-detection/releases/latest/download/spam-detection-presentation.html)
(one 2.4 MB file from the [latest release](https://github.com/sanu443/spam-detection/releases/latest)) and open it in a browser. It works offline. In a clone,
double-clicking `spamdet/web/index.html` shows the same page. `→` or `Space` moves forward, `?` lists the
keys. Opened this way the page shows the stored outputs of the committed run; the live features need step 5.

The report is [`paper/out/Technical-Report.pdf`](paper/out/Technical-Report.pdf), also attached to the release.

### 1. Install

The only prerequisite is [uv](https://docs.astral.sh/uv/getting-started/installation/) (`winget install astral-sh.uv`
on Windows) and git. Windows or Linux, x86-64; macOS is not supported, because the project pins the CUDA
build of PyTorch. A GPU is optional: without one, the same build runs on the CPU.

```powershell
git clone https://github.com/sanu443/spam-detection
cd spam-detection
uv sync
```

`uv sync` downloads Python 3.12 if it is missing and creates `.venv` with the locked dependencies: PyTorch
2.11 (CUDA 12.8 wheel), scikit-learn, Hugging Face `tokenizers`, pandas, matplotlib, Streamlit, pytest and
Playwright. Nothing is installed outside the project folder and uv's cache. The download is a few GB
(mostly PyTorch) and `.venv` takes 5 GB. It ends with a list of `+ package==version` lines.

### 2. Run the tests

```powershell
uv run pytest -q
```

Expected: `165 passed` in about 1 minute. The tests run on the CPU, offline, on a small sample dataset in
`tests/data/`; they need neither the dataset nor a GPU. 17 of them drive the presentation in the installed
Edge or Chrome and are skipped if neither is found.

### 3. Reproduce the results

```powershell
uv run spamdet download                         # 4 s:   prints "Saved data\SMSSpamCollection"
uv run spamdet run configs/smoke.toml           # 10 s:  pipeline check on 600 messages, 1 epoch
uv run spamdet run configs/full.toml --report   # 1 min 40 s on the GPU: every number in the report
```

- The smoke run prints one line per epoch and ends with `results record: results\smoke-<time>\results.json`.
  Its scores are low on purpose (one epoch on 420 training messages); it only shows that the pipeline runs.
- The full run trains 6 model variants with 3 seeds each and writes `results/full-<time>/` with
  `results.json`, the trained models and `report/` (tables and figures). Expected: Naive Bayes at about
  0.98 accuracy and 0.93 spam F1; the CNN-LSTMs at 0.96–0.98 accuracy and 0.87–0.93 F1 (they vary by seed).
  It also runs on a CPU, more slowly.
- The committed run behind the report is `results/full-20261212-161324/` (record, tables and figures). Its
  trained models are not in git; they are attached to the [latest release](https://github.com/sanu443/spam-detection/releases/latest) as
  `trained-models.zip`. To use them instead of retraining, unpack the zip in the repository folder (it
  restores `results/full-20261212-161324/models/`). Steps 5 and 6 need either that or the full run above.

### 4. Open the notebook

[Open `notebooks/reproduce.ipynb` in Colab](https://colab.research.google.com/github/sanu443/spam-detection/blob/main/notebooks/reproduce.ipynb)
and choose *Runtime → Run all*. It clones this repository, installs the package and downloads the dataset.
With `MODE = "load"` (the default) it renders the committed run; `"smoke"` and `"full"` retrain. Locally,
`uv run python scripts/check_notebook.py smoke` runs it top to bottom without saving outputs (17 s; it needs the dataset from step 3) and ends with
`OK: notebook ran end to end with MODE = 'smoke'`.

### 5. Start the live presentation

```powershell
uv run spamdet explore
```

It prints the address, `http://127.0.0.1:8600`, and opens the browser (`--port N` and `--no-browser` change
that; `Ctrl+C` stops it). Served this way, the page can call the project's code: the **your message** button
(key `L`) scores a typed SMS with the trained models, the frame *Live: one message, four models* disguises a
message and scores it again, and the frame *Live: training the network now* retrains a model in a few seconds
(**train now**) and sets its numbers beside the stored run. All three need the dataset and trained models (the full run of step 3, or `trained-models.zip`). Without
them the page still opens and shows the stored values, and a live request answers
``Run full-20261212-161324 has no saved models. Run `uv run spamdet run configs/full.toml --report`.``

### 6. Start the dashboard

```powershell
uv run spamdet dashboard
```

Then open `http://localhost:8501` (no browser opens by itself; `Ctrl+C` stops it). It also needs the full
run of step 3.

## Setup notes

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

The talk is an interactive web page, not a slide file: 16:9 frames that follow one SMS through the model, with one
hand-drawn figure per frame. Every value on screen is a real output of the trained models from the committed
run (`spamdet/web/data.js`).

```powershell
uv run spamdet explore       # serves it at http://127.0.0.1:8600 and opens the browser
```

`spamdet/web/index.html` also opens by double-click, with no server. Served by `spamdet explore`, the page gets
live calls into the project's code:

- **your message**: a typed SMS is scored by the trained models, and every figure then follows it (under 0.1 s
  per message on the CPU);
- **Live: training the network now**: the runner's own training code is started from the page and each epoch is
  drawn as it finishes (3-4 s on the GPU; about 9 s the first time, while PyTorch starts). The seed is the stored
  run's, so the table shows the live numbers coming back equal to the stored ones;
- **Live: one message, four models**: the project's obfuscation function disguises 0-75 % of the words and the
  four trained models score the result.

These need the dataset and the run's models on disk (`results/<run>/models/`, rebuilt by a full run). Without a
server the same frames show the stored values.

- **Order:** overview, task and data, training / validation / test data, the six stages of the network
  (tokens, embedding, convolution, max-pooling, LSTM, output), the training algorithm (with its pseudocode), epochs and early
  stopping, live training, the Naive Bayes baseline, disguised words and sub-words, robustness, the live
  comparison, results, conclusions; then
  an appendix (training setup, implementation, references).
- **Keys:** `→` / `Space` next step, `←` back, `O` outline, `M` next example message, `L` your own message,
  `R` replay the figure, `A` show the whole frame, `T` light / dark, `F` fullscreen, `?` the key list.
- **Refresh the data** after a new full run: `uv run spamdet explore --export` rewrites `spamdet/web/data.js`.
- **One file to carry:** `uv run python scripts/build_presentation.py` writes
  `spamdet/web/dist/presentation.html` (fonts, maths and data inlined; works offline). A build is attached
  to the [latest release](https://github.com/sanu443/spam-detection/releases/latest) as `spam-detection-presentation.html`.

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
