# Final (2026-12-23): the talk moved into the package

The presentation is no longer a prototype. Round 14 was shortened (two short points per frame, 22 frames, navigation
buttons, key list, live "your message") and moved to `spamdet/web/` (`index.html`, `deck.js`, `deck.css`, `data.js`,
`vendor/`); `uv run spamdet explore` serves it, `tests/test_presentation.py` drives it in a browser, and
`scripts/build_presentation.py` builds the single file. Everything below is history: the rounds that led there.

# Round 14 (2026-12-17): round 13b plus training epochs, the training algorithm, and validation vs test

The user asked for round 13b again, with the slides also covering training epochs, the training algorithm, and
the difference between the test and validation data.

- `round14/index.html` + `r14.js` + `r14.css`: copies of round 13b (same look, engine, figures, assets from `../round7/`),
  22 frames instead of 19. The outline descriptions of Data and Training are updated.
- New **Training, validation and test data** (Data section, after "Task and data"): the three disjoint stratified
  splits and their roles. Training changes the weights (and alone fits the vocabulary, the BPE merges and the Naive
  Bayes counts). Validation is scored every epoch but never updates a weight; it picks the stopping epoch, so it is
  slightly optimistic. Test is used once, nothing is tuned on it, and the disguised test sets come from it.
  Figure `splitsFigure` (bars → role boxes, a "during training / after training" frame, hover per row). Formula:
  $\hat\theta = \theta^{(e^*)}$, $e^*$ = argmin of the validation loss, $F_1$ reported on $D_{test}$.
- **Training objective and setup**: the points no longer repeat backprop/Adam (moved to the next frame); they cover
  class weighting and regularisation.
- New **Training algorithm: mini-batch gradient descent**: gradient descent, mini-batches (113 updates per epoch),
  backpropagation (through time in the LSTM), Adam. Figure `loopFigure`: shuffle → mini-batch → forward → loss +
  backprop → Adam step, the inner loop (113 per epoch), then validation and the outer "next epoch" loop (hover per box).
  The formula is Adam's update rule.
- **Epochs and training curves** (was "Training curves"): opens with the definition of an epoch.
- New **How many epochs?**: under- vs overfitting, and every run's epochs. Figure `epochsFigure`: 4 networks ×
  3 seeds, kept epochs (hatched) up to the best one, 3 discarded epochs of patience, against the limit of 20.
  `EPOCHS` in `r14.js` is copied from `results/full-20261212-161324/results.json` (the fixture has only seed 0's
  history). Runs last 4–7 epochs (62 in all), with best epochs 1–4. Formula: the early-stopping rule.
- Build: `make_standalone.py round14` → `round14/dist/index.html`. Still open: the user's verdict.

# Round 13 (2026-12-17): a presentation in round 7's Stage look, with formal LaTeX-like content

The user's direction after round 11: a presentation, not a document; formal like a LaTeX presentation; keep the theme
switch. Round 12 (`round12/`, kept for the record, not released) tried a full beamer look (CM Sans, headline, footline,
blocks, flat TikZ-like figures); the user's verdict: too serious, "not what it needs to be". Keep round 7's themes
(D · Stage was the favourite), keep the hand-drawn figure font in dark, content formal, layout like the round-7 files.

- `round13/index.html` + `r13.js` + `r13.css` (on top of `../round7/r7.css`). `r13.js` is round 12's engine and
  19 frames with the beamer chrome replaced by the Stage look: CMU Serif text, centred frame title, the workflow strip
  under it, three points, one large hand-drawn figure, then the formula with its "where …" line and the observation on
  the running example, separated by a hairline. Corners: section in small caps (top left, opens the outline), frame
  number and the theme switch (top right).
- Frames: title, outline (sections with one-line descriptions), overview, task and data, tokens, embedding,
  convolution, max-pooling, LSTM, output, objective and setup, training curves, baseline, disguised words, robustness,
  results, conclusions, implementation, references.
- Themes: round 7's dark board and light paper; the light palette has darker ink and colours for contrast on a
  projector. Figures stay hand-drawn (Excalifont) in both themes.
- Keys: → / Space next step, ← back, Home / End, A whole frame, R replay, M next message, T theme, [ ] slider,
  F fullscreen, H hide the bar. URL: `?slide=<id>&theme=light&msg=<preset>`.
- Revision 13b (same day), after the user's feedback ("content too succinct and not good", "the workflow strip at the
  top shouldn't be there", "understand the principles from a theoretical perspective without too much detail"): the
  strip is gone; every frame's points now give the principle (the problem the layer solves, how it works in theory,
  what it is in our model: one-hot vs embedding, local patterns and weight sharing, vanishing gradients and gates,
  maximum likelihood and backpropagation, generative model and Bayes' rule, distribution shift and sub-words,
  augmentation); the formula and the example sit in two labelled cards ("Formally", "Example: …").
- Release `explorer-round13`: `spam-explorer-round13.html` (single file, offline) + `explorer-prototypes-round13.zip`.

# Round 11 (2026-12-17): the explorer as an interactive LaTeX-style article

The user's direction after round 10: an article rather than a stage, opening with the architecture overview; at every
step the reader should see where they are in the workflow; general principles first, the exact technologies only at
the end; formulas only after the idea, with their terms explained; diagrams and examples on our messages; still
interactive; dark (3Blue1Brown / Pocock), plus a light theme that looks like an interactive LaTeX article.

- `round11/index.html` + `r11.js` + `r11.css` (on top of `../round7/r7.css`; assets from `../round7/`). `r11.js`
  reuses round 10's figure functions unchanged (`FIGLIB`, the old page list) and builds a scrolling article around
  them: title and abstract, contents, 11 numbered sections with subsections, numbered figures with captions and a
  live reading line, numbered equations each followed by a "where …" line, booktabs tables, margin remarks,
  cross-references (`@fig:`, `@sec:`, `@tab:`) and six references (`[[key]]`).
- Order: 1 Overview (a new workflow figure: six stages with shapes and the running example's values at each, the
  training loop, the baseline lane; click a stage to jump), 2 Task and data (F1 defined after the motivation),
  3 From text to vectors, 4 Local patterns, 5 Reading in order, 6 From a vector to a probability, 7 Learning the
  weights (objective, optimisation, settings table, curves), 8 Baseline, 9 Disguised text, 10 Results and conclusion,
  11 Implementation (the only place software and hardware are named), References.
- A workflow strip (network or baseline lane, current stage lit, clickable) sits at the head of each workflow section.
- Figures draw themselves when scrolled into view (round 10's stroke animation), then run their own animation; ↻
  replays. The running example is chosen in the header, in the Overview box, or with M.
- Two variants (`?variant=A|B`, ← →, bottom-centre bar): A single column (contents after the abstract, strips and
  remarks inline); B margin notes (fixed contents on the left with the current section lit, one workflow strip fixed
  under the header that follows the reader, remarks in the right margin, figures over text and margin).
- Themes (T): dark is round 10's hand-drawn board; light is a white page on a grey viewer, figures near-crisp with flat
  fills and serif labels (TikZ-like, set in `sketch()`'s `opt`), hyperref-blue links.
- Build: `make_standalone.py round11`. Release: `explorer-round11`. Still open: which variant, and the user's verdict.

# Round 10 (2026-12-17): round 9 with slide-like context

The user's feedback on round 9: the stack diagram and the extensions on the opening slides go; full words instead of
cryptic layer names; more context (terms explained, how training was done), closer to formal slides, not bloated.

- `round10/index.html` + `r10.js` + `r10.css`, copied from round 9 (same look, assets from `../round7/`).
- Key points replace the one-at-a-time subtitles: each page's `lead` items are bullets (bold term + explanation) that
  build up with → and stay, with the observation last (`.pts`).
- Title slide: title only. New "Project" slide (task, starting point, and a table: course, dataset, model, framework,
  evaluation); no extensions there. The technology stack is a table (`stackTable`). New "Training setup" slide
  (`setupTable`: hardware, data, optimiser, batches, epochs and early stopping, loss weighting, dropout, disguised
  training, seeds, times) before "Training curves".
- Layer names in full: Convolution, Max-pooling, Output layer (strip, titles and architecture figure).
- 17 pages. Build: `make_standalone.py round10`. Release: `explorer-round10`. Still open: the user's verdict.

# Round 9 (2026-12-17): the round-7 D · Stage look with content for a deep-learning professor

The user's verdict on round 8: keep round 7's D look, show no code, drop the message line, and use real terminology
(layers, shapes, labelled equation terms). Brief: `../../../.scratch/sms-spam-detection/handoff-round9/HANDOFF.md`.

- `round9/index.html` + `r9.js` (engine, adapted from `round7/r7.js`, stage layout only) + `r9.css` (additions on top
  of `../round7/r7.css`, which is linked unchanged). Fonts, KaTeX, rough.js and `extra.js` come from `../round7/`.
- A layer strip on every content page: `Tokenizer (33 ids) → Embedding (33×128) → Conv1D + ReLU (33×64) →
  MaxPool1D (17×64) → LSTM (64) → Dense + σ (1)`, current layer lit; the Naive Bayes page has its own lane
  (TF-IDF → MultinomialNB → σ). Shapes come from the fixture and `hyper`; per-layer parameter counts are computed
  and checked against `extra.js` (714,369 / 586,369; a mismatch logs a console warning).
- Equations label their terms with `ub(colour, body, label)` (`\underbrace`, a two-line label when given an array),
  coloured like the matching part of the figure.
- 15 pages: title (the brief's three extensions), technology stack (Pocock-style diagram), data, architecture
  (layers, shapes, parameters, baseline lane), tokenizer, embedding, Conv1D, MaxPool1D, LSTM (gate means per step),
  Dense + σ (new: the 64 contributions w_i·h_T,i and the sigmoid), training, Naive Bayes, extensions (disguise + BPE
  merges), robustness, results (F₁, P and R at 50 %, training and inference time, parameters).
- No message selector or message line: `M` cycles the four presets; the prototype bar shows "message n/4".
  `T` or the top-right button toggles light/dark (stored in `localStorage` as `r9-theme`).
- Build: `uv run --no-project python -I prototypes/explorer-ui/make_standalone.py round9` → `round9/dist/index.html`.
  Release: `explorer-round9`.
- Still open: the user's verdict.

# Round 8 (2026-12-17): message-first, in the D · Stage look, with the real code beside it

The user kept round 7's D · Stage look and asked for new content: open on one SMS and follow it through the pipeline,
meaning before maths, a pipeline strip always visible, a one-click light/dark toggle (button or `T`), and the
application's real code typed beside the presentation whenever something happens on it.

- `round8/r8.js` is the engine, and `r8.css` holds the styles. It reuses `../round7/vendor` and `../fixture.js`.
  The variants set `window.R8 = {variant}`: `A-stage.html` shows the stage alone. `B-source.html` adds the real
  `spamdet` source lines typed on the right, with file, line number and the value for this message.
  `C-console.html` adds a Python console at the bottom that types the calls and their recorded outputs.
  `index.html` lists all three.
- There are 14 pages: why, words, numbers, vectors, patterns (convolution, called a "detector"), pool, memory (LSTM),
  verdict, learning (epochs animate), Naive Bayes (its own strip lane), disguise (BPE), robustness, errors
  (confusion in plain words, with precision and recall as a word formula), and practice. Each page shows subtitle
  lines one at a time (`subs`), then an observation, then an optional formula with `\underbrace` labels.
- `make_code.py` writes `round8/code.js`: real source excerpts with their line numbers, parsed with `ast`. A page's
  `code.at[beat]` entries pick lines by substring (`find`, or `Block:substring`). The figures call `ctx.act(...)` on
  clicks to type the line that matches.
- The content was checked against the data. Naive Bayes beats every network, also at 50 % disguise (F1 0.90 against
  0.85 for sub-words with disguised training), and the closing pages say so.
- Build: `uv run --no-project python -I prototypes/explorer-ui/make_standalone.py round8` writes `round8/dist/`.
  Release: `explorer-round8`. The plan for a live version (real models through `spamdet explore`, a console that
  really executes, live training) is in `round8/INTEGRATION.md`.
- Still open: the user's pick among A, B and C, and whether live integration should come next.

# Round 7 (2026-12-17): four looks, chosen by the user from a GitHub release

The user asked for a mix of Matt Pocock's videos (dark #111113 board, Excalidraw-style hatched shapes), 3Blue1Brown
(Manim colours, progressive disclosure) and a LaTeX article (Computer Modern prose, KaTeX equations), with
handwritten text only in the figures. Round 7 lives in `round7/` and implements much of the polish backlog below.

- `round7/r7.js` is the shared engine; `r7.css` holds the styles. Each variant file sets `window.R7 = {variant, theme, layout}`:
  `A-blackboard.html` (dark, handwritten margin notes with arrows), `B-dark-article.html` (round-6 article, dark),
  `C-paper-ink.html` (round-6 article on cream paper), `D-stage.html` (3b1b stage: centred title and equation, one
  explanatory sentence at a time at the bottom). `index.html` lists them.
- 14 pages: title, data, tokens, embed, conv, pool, lstm, decision, **training** (new: loss/F1 curves, early
  stopping), nb, **disguise** (new: BPE merge steps), robust (with per-attack F1), **evaluation** (new: confusion
  matrix, precision and recall, clean or 50 % disguise), results (real training times and parameter counts).
- Each page reveals step by step on →: text, equation, figure (drawn on once, then its animation), observation.
  `A` shows all; `?full=1` loads fully revealed (used for screenshots). Arrow keys always navigate, even with a slider focused.
- Offline: `round7/vendor/` holds CMU Serif/Typewriter (woff2 subset), Excalifont, Virgil, KaTeX 0.16.22 and
  rough.js 4.6.6, with licences in `vendor/licenses/`. `make_extra.py` writes `round7/extra.js` (timings, params,
  confusion matrices, per-attack F1) from the full run; `make_standalone.py` inlines everything into
  `round7/dist/*.html` (one file per variant, no dependencies; not committed, published as a GitHub release).
- The user said there is no voice: they present themselves. "Narration" in D only means the explanatory sentences
  shown one at a time; ask whether D should drop them and keep only the observation line.
- Still open: the user's pick among A–D; page numbers or a contents page; live typing; U+FFFD for £ in
  `fixture.js` (patched on display by `fix()`; the source text in `spamdet/explain.py` is correct).

# Handoff (round 6): polish the LaTeX-paper explorer (SMS spam detection, project 4.6)

## Where things stand

The user picked a design after six prototype rounds. The winner is **round 6, variant A ("Article")**:

- File: `C:\Users\Administrator\Desktop\home-repo\spam-detection\prototypes\explorer-ui\paper.html`
- Open it with `?variant=A`.
- It loads `fixture.js` from the same folder.

The user's words: "I like this last LaTeX idea, I also like the A variant better, but we should polish it a lot,
content-wise and appearance-wise … I like the main idea of how you organized it inside the LaTeX presentation."

**Keep:**
- **Look:** the paper look and the fixed 16:9 page that scales to fill the screen.
- **Page order:** a title page (title, abstract and architecture figure), then one section per page.
- **Page anatomy:** heading, short paragraph, one numbered equation, one interactive figure, caption, and a live
  *Observation.* line that changes with interaction.

**Drop:** variant B (Spread).

The full history of the rounds and verdicts is in
`C:\Users\Administrator\Desktop\home-repo\.scratch\sms-spam-detection\issues\10-visual-explorer.md`. Its status is
now `ready-for-agent`; read it first. Earlier rounds sit in the same prototype folder (`index.html`, `pipeline.html`,
`slides.html`, `lessons.html`, `present.html`). They are useful only to see what the user rejected.

**Audience:** the user presents this fullscreen to university professors, with nothing else on screen, in the
course's 15-minute presentation. The user is not a deep-learning expert, so the pages must teach clearly.

## The user's standing preferences (collected over the rounds)

- **Formal, not playful:** no game look, and no admin-dashboard or "X-ray" look.
- **No clutter:** no coloured dots or circles in the navigation, and no stage numbers like 1, 2, 3 in the navigation.
  Figure and equation numbers are fine because they are part of the paper look.
- **Amount of text:** round 4 had too much and round 5 had too little. Round 6's level (a 2–3 sentence paragraph plus
  an observation line) is close to right.
- **Observations persist:** keep them on screen, not as fading pop-ups.
- **Animations run once:** never loop them. They run on demand ("slide once" / "read once"), and you must be able to
  get the final state at once.
- **One message through every stage:** follow the same message from start to finish; the user can switch it.
- **One tokenizer for the walkthrough:** use whole words. Sub-words (BPE) appear only where they matter, on the
  robustness and results pages.
- **Useful for learning:** every figure must help a human understand. Cut anything decorative.
- **No student names anywhere in the UI:** the repo is public. Also never put the user's name or email in
  external requests.
- **Ask only real decisions:** no quiz or "grill" questions. Keep an assumptions ledger.

## Polish backlog (the next session's job)

### Appearance

1. **Real LaTeX font.**
   - The page uses Palatino as a fallback, because downloading Computer Modern failed: the jsdelivr paths for
     `dreampulse/computer-modern-web-font` returned 404, and no npm package was found.
   - Get Latin Modern or CMU Serif (regular, italic, bold, bold italic, typewriter) as woff/woff2 files.
     Possible sources: GUST/CTAN `lm` fonts, converted with `fonttools`, or the CMU fonts from CTAN `cm-unicode`.
   - Bundle them next to the page so it works offline. Check the licence (the GUST Font License is fine).
2. **Real equations.**
   - Today's equations are hand-built HTML (`<var>`, `<sub>`, Unicode), and the result is uneven.
   - Better: bundle KaTeX locally (CSS, JS and fonts; no CDN at presentation time) and write the equations in LaTeX.
     The KaTeX fonts also give the right maths look.
3. **Figure quality pass in TikZ / pgfplots style.**
   - Use the same line weights, arrowheads, font sizes and hatching on every figure.
   - The robustness plot's legend collides with the x-axis label; move it to a framed legend inside the axes, as
     pgfplots does.
   - Token labels are truncated ("been select…", "090617…"). Use rotated labels or a smaller font instead.
   - Leave the convolution value label clear of the arrow.
4. **Layout.**
   - Make use of the page height consistently: some pages leave empty bands, as Results and Tokenization do.
   - Try every page with all 4 preset messages, because only "Clear spam" was checked visually. "Obfuscated spam" has
     18 tokens, so check that the embedding figure's height and the token rows still fit on the page.
5. **Paper details.**
   - Optional page numbers in a LaTeX-style footer. Ask the user, because they disliked stage numbering.
   - Consider a contents page, and possibly a bibliography or references page. `paper/report.js` has `REFS`.
   - Remove the prototype switcher bar.
6. **Interaction affordances.**
   - Make hoverable things discoverable without clutter, for example a faint underline or a cursor change.
   - Check keyboard use while the presenter stays on the arrow keys: a focused slider currently swallows ← and →.
7. **No coloured accents except data.** Use red and blue for spam and ham, and pgfplots colours for the plot series.

### Content

1. **Check every number** against the run `results/full-20261212-161324` and `paper/facts.js`, which is the single
   source of the report's numbers.
   - The training times on the Results page are hard-coded (0.17 s, 4.53 s, 6.14 s). The augmented model shows "—".
     Read the real values from the results record instead.
2. **Fill gaps the brief needs** (brief 4.6: a hybrid CNN-LSTM, extensions (1) obfuscation robustness, (2) sub-word
   tokenization, (3) Naive Bayes comparison of time and accuracy):
   - **Training page:** loss and F1 curves per epoch from `F.results.variants[k].history`, early stopping, class
     weights, Adam.
   - **Evaluation page:** confusion matrix, precision and recall explained with TP/FP/FN/TN. The run's key nuance
     (from `learning/spam-detection/NOTES.md`): at 50% disguise, BPE precision is 0.38 and recall 0.84. The F1
     collapse comes from false alarms on disguised ham.
   - **Sub-word idea:** a small BPE figure on the robustness page. `fixture.presets[*].bpe.words[*].steps` holds the
     merge steps, for example `pr1ze → pr ##1 ##ze`.
   - **Model size:** parameter counts (714,369 for words, 586,369 for BPE) and dropout, which belong on the
     architecture or decision page.
   - **Per-attack-type F1:** possibly one page, from `paper/analysis.json`, if it exists.
3. **Tighten the prose.**
   - Use formal paper English: 2–3 sentences per section, with no "we follow this one SMS" chattiness.
   - The ordinal-suffix code on the Tokenization page is hacky, so rewrite it.
   - Reword the Decision page's "disagree" sentence; today it is built with a string-replace hack.
4. **Presets.**
   - The 4 messages come from `fixture.js`: "Clear spam", "Clear ham", "Borderline" (the models disagree:
     NB 0.544, word 0.930, BPE 0.038), and "Obfuscated spam".
   - The obfuscated text in the fixture contains U+FFFD where "£" should be. `fix()` patches this on display; fix it
     at the source in `make_fixture.py`.
5. **Optional live typing.** The plan was a real front end in `spamdet/web/`, driven by the explorer API, so that
   typed messages are scored by the real models (see "Code state" below). Ask the user whether presets are enough
   for the talk.

## Code state (uncommitted, in `spam-detection/`, its own git repo)

- **Modified, untested:** `spamdet/cli.py`, `cnn_lstm.py`, `dashboard.py`, `reporting.py` and `tokenizers.py`. These
  are hooks for intermediate values.
- **New, untested:** `spamdet/explain.py` (per-stage traces), `spamdet/explorer.py` (a local server plus the
  `spamdet explore` CLI) and `spamdet/web/index.html` (a shell only).
- **Tests:** the suite has not been run since these changes. Run `uv run pytest -q`.
- **Fixture:** `prototypes/` is untracked. `prototypes/explorer-ui/make_fixture.py` builds `fixture.js` from the full
  run's saved models.
- **When finalising:**
  - Move validated logic into `spamdet/` and add tests (`tests/test_explain.py`, `tests/test_explorer.py`).
  - Update the file map in `spam-detection/AGENTS.md` and the README.
  - Commit the prototypes to a throwaway branch, remove them from main, and note the branch in issue 10.
  - Commit only when the user asks.

## Environment notes

- **Platform:** Windows. Git Bash has no bare `python`; use `uv run --offline python`, adding `--project ../..` when
  running from `prototypes/explorer-ui`. Node is not installed in Git Bash.
- **Headless checks with Edge:** `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"`.
  - Errors: `--headless=new --enable-logging=stderr --v=0 --dump-dom URL`, then grep for "uncaught". Ignore the
    mojo/pipe noise.
  - Screenshots: `--screenshot=PATH --window-size=1600,900 --virtual-time-budget=9000`.
  - Headless runs do not show CSS transitions or animations finishing.
- **Opening the page for the user:** `("$E" --new-window "file:///C:/Users/Administrator/Desktop/home-repo/spam-detection/prototypes/explorer-ui/paper.html?variant=A" >/dev/null 2>&1 &)`.
- **URL parameters and keys:**
  - `?stage=<id>` jumps to a page. The ids are title, data, tokens, embed, conv, pool, lstm, decision, nb, robust,
    results.
  - `&msg=Obfuscated%20spam` picks the message.
  - Keys: ← → and Space move between pages, F toggles fullscreen, H hides the prototype bar.

## Open questions for the user

- Rows 22 and 25 of the assignment list share topic 18. Are those students teammates? This was asked earlier and is
  still unanswered; it matters for the title page.
- Should the page have page numbers or a contents page?
- Is live typed input needed in the talk, or are the presets enough?

## Suggested skills

- `mattpocock-skills:prototype`: only for a quick appearance variant (for example two font or figure treatments)
  before committing to one.
- `dataviz`: before reworking the pgfplots-style charts (colour, axes, legends).
- `mattpocock-skills:tdd`: when moving the logic into `spamdet/` with tests at the existing seams.
- `mattpocock-skills:code-review`: on the `spamdet/` changes before the user asks to commit.
