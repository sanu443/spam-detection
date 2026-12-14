// Builds the 15-minute workshop deck: paper/out/Presentation.pptx (speaker notes carry the talk).
// Run: node paper/slides.js   (numbers come from facts.js, the worked example from paper/analysis.json)
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const { applyTheme } = require("./apply_theme.js");
const F = require("./facts");
const { f, int, pct, agg, time, rob, A, sp, ds } = F;

const THEME = {
  name: "SMS Signal", headFontFace: "Cambria", bodyFontFace: "Calibri",
  colors: {
    dk1: "17202B", lt1: "FFFFFF", dk2: "3A4656", lt2: "EEF1F4",
    accent1: "1B998B", // Naive Bayes, "holds up"
    accent2: "E09F3E", // word CNN-LSTM
    accent3: "D7263D", // BPE CNN-LSTM, spam
    accent4: "6A4C93", // BPE + augmentation
    accent5: "8FA3B8", accent6: "C9D3DD", hlink: "1B6FA8", folHlink: "6A4C93",
  },
};
const HEX = THEME.colors;
const MODEL_HEX = { naive_bayes: HEX.accent1, cnn_lstm_word: HEX.accent2, cnn_lstm_bpe: HEX.accent3, cnn_lstm_bpe_aug: HEX.accent4 };
const SHORT = { naive_bayes: "Naive Bayes", cnn_lstm_word: "CNN-LSTM word", cnn_lstm_bpe: "CNN-LSTM BPE", cnn_lstm_bpe_aug: "CNN-LSTM BPE + aug." };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Can misspellings fool a spam filter?";
pres.author = "Teișanu F. Mihai";
const C = pres.SchemeColor;

// ---------------------------------------------------------------- layouts
pres.defineSlideMaster({
  title: "DARK", background: { color: C.text1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 2.2, w: 11.7, h: 1.5, fontSize: 44, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 3.9, w: 11.7, h: 1.6, fontSize: 20, color: C.accent6, valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "CONTENT", background: { color: C.background1 },
  margin: [0.5, 0.6, 0.6, 0.6],
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.85, fontSize: 34, bold: true, color: C.text1, valign: "middle", margin: 0 }, text: "" } },
    { text: { text: "SMS spam detection · Deep Learning project 4.6 · Teișanu F. Mihai", options: { x: 0.6, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent5, margin: 0 } } },
  ],
  slideNumber: { x: 12.2, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent5, align: "right" },
});

let n = 0;
const name = (s) => `${s}-${++n}`;
function content(section, title, notes) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(title, { placeholder: "title" });
  s.addNotes(notes);
  return s;
}
const text = (s, t, o) => s.addText(t, { isTextBox: true, objectName: name("text"), fontSize: 16, color: C.text2, margin: 0, valign: "top", ...o });

// An SMS bubble, the deck's motif: a rounded card holding a message.
function bubble(s, msg, { x, y, w, h, tint = C.accent3, label, mono = false, size = 16, ink = C.text1 }) {
  s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.18, fill: { color: tint, transparency: 86 }, line: { color: tint, width: 1 }, objectName: name("bubble") });
  if (label) text(s, label, { x: x + 0.25, y: y + 0.15, w: w - 0.5, h: 0.3, fontSize: 12, bold: true, color: tint, charSpacing: 1 });
  text(s, msg, { x: x + 0.25, y: y + (label ? 0.5 : 0.2), w: w - 0.5, h: h - (label ? 0.65 : 0.4), fontSize: size, color: ink, fontFace: mono ? "Consolas" : undefined });
}
function stat(s, big, small, { x, y, w, color = C.accent3, bigSize = 48 }) {
  text(s, big, { x, y, w, h: 0.95, fontSize: bigSize, bold: true, color, fontFace: THEME.headFontFace, valign: "bottom" });
  text(s, small, { x, y: y + 1.0, w, h: 0.75, fontSize: 15, color: C.text2 });
}
function circleNum(s, num, x, y, color = C.accent3) {
  s.addShape(pres.ShapeType.ellipse, { x, y, w: 0.5, h: 0.5, fill: { color }, line: { color }, objectName: name("circle") });
  text(s, String(num), { x, y, w: 0.5, h: 0.5, fontSize: 18, bold: true, color: C.background1, align: "center", valign: "middle" });
}
// Token chips, wrapped inside a width. Unknown tokens are red and struck through.
function chips(s, tokens, { x, y, w, size = 13 }) {
  let cx = x, cy = y;
  const h = 0.36, gap = 0.07;
  for (const [tok, known] of tokens) {
    const cw = Math.max(0.32, tok.length * 0.095 + 0.22);
    if (cx + cw > x + w) { cx = x; cy += h + gap; }
    s.addShape(pres.ShapeType.roundRect, { x: cx, y: cy, w: cw, h, rectRadius: 0.06, fill: { color: known ? C.background2 : C.accent3, transparency: known ? 0 : 82 }, line: { color: known ? C.accent6 : C.accent3, width: 0.75 }, objectName: name("chip") });
    s.addText(tok, { isTextBox: true, objectName: name("chiptext"), x: cx, y: cy, w: cw, h, fontSize: size, fontFace: "Consolas", align: "center", valign: "middle", margin: 0, color: known ? C.text1 : C.accent3, strike: known ? undefined : "sngStrike" });
    cx += cw + gap;
  }
  return cy + h;
}
const CHART_TEXT = { catAxisLabelColor: HEX.dk2, valAxisLabelColor: HEX.dk2, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", catAxisLabelFontSize: 13, valAxisLabelFontSize: 12, dataLabelFontFace: "+mn-lt", dataLabelFontSize: 12, dataLabelColor: HEX.dk1, legendFontFace: "+mn-lt", legendFontSize: 13, legendColor: HEX.dk2, titleFontFace: "+mn-lt", titleFontSize: 14, titleColor: HEX.dk2 };
const quiet = () => ({ valGridLine: { color: "E3E7EB", size: 0.75 }, catGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false });

const nb = "naive_bayes", w = "cnn_lstm_word", b = "cnn_lstm_bpe", ba = "cnn_lstm_bpe_aug", wa = "cnn_lstm_word_aug", nba = "naive_bayes_aug";
const EX = A.example, T = A.tokens, PT = A.per_type;

// ---------------------------------------------------------------- 1 title
pres.addSection({ title: "Introduction" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "Introduction" });
  s.addText("Can misspellings fool a spam filter?", { placeholder: "title" });
  s.addText([
    { text: "A hybrid CNN-LSTM against Naive Bayes, with word and sub-word tokens", options: { breakLine: true } },
    { text: "Deep Learning project 4.6 · Teișanu F. Mihai · December 2026", options: { fontSize: 16 } },
  ], { placeholder: "body" });
  bubble(s, "C0ngr4tulati0ns! U h4ve w0n a FR33 pr1ze", { x: 5.7, y: 0.8, w: 6.8, h: 0.8, tint: C.accent3, size: 18, ink: C.background1, mono: true });
  s.addNotes(`Good morning. My project is number 4.6 from the course list: detecting spam in SMS messages. The brief asks for a hybrid CNN-LSTM network, and three extensions: robustness to deliberate misspellings, sub-word tokenization, and a comparison with Naive Bayes. The question in the title is the thread through the whole talk: spammers misspell words on purpose, like the message in the corner. Does that fool a deep learning filter, and does it fool a simple one? I will show the method, the results, and then a short live demo.`);
}

// ---------------------------------------------------------------- 2 problem + RQs
{
  const s = content("Introduction", "Spammers disguise the words filters look for",
    `A spam filter learns which words signal spam: free, prize, claim, call. Spammers know this, so they disguise those words: digits for letters, dots between letters, dropped vowels, or letters from another alphabet that look identical. A human still reads the message; a word-based filter no longer recognizes it. This gives three research questions. One: is a CNN-LSTM better than Naive Bayes, and what does it cost in training time? Two: do sub-word tokens, which can spell any word from smaller pieces, make the network more robust to these disguises? Three: if we train on disguised messages, does robustness come back? Note that a missed spam exposes the user to fraud, but a false alarm hides a real message, so we need both precision and recall.`);
  bubble(s, EX.clean, { x: 0.6, y: 1.5, w: 6.0, h: 1.45, tint: C.accent1, label: "WHAT THE FILTER LEARNED" });
  text(s, "↓  the same message, disguised", { x: 0.85, y: 3.1, w: 5.5, h: 0.4, fontSize: 15, italic: true, color: C.accent5 });
  bubble(s, EX.attacked, { x: 0.6, y: 3.6, w: 6.0, h: 1.45, tint: C.accent3, label: "WHAT THE SPAMMER SENDS", mono: true, size: 15 });
  const rqs = [
    ["Accuracy and cost", "Is a CNN-LSTM better than Naive Bayes, and how much slower to train?"],
    ["Sub-word tokens", "Does BPE tokenization resist misspellings better than word tokens?"],
    ["Training on attacks", "Does training on disguised messages restore robustness?"],
  ];
  rqs.forEach(([h, d], i) => {
    const y = 1.5 + i * 1.25;
    circleNum(s, i + 1, 7.2, y + 0.05);
    text(s, h, { x: 7.9, y, w: 4.8, h: 0.4, fontSize: 19, bold: true, color: C.text1 });
    text(s, d, { x: 7.9, y: y + 0.42, w: 4.8, h: 0.7, fontSize: 15 });
  });
  text(s, "A missed spam risks fraud; a false alarm hides a real message.", { x: 7.2, y: 5.45, w: 5.5, h: 0.5, fontSize: 15, italic: true, color: C.accent5 });
}

// ---------------------------------------------------------------- 3 dataset
pres.addSection({ title: "Method" });
{
  const s = content("Method", "5,159 unique messages, one in eight is spam",
    `The data is the UCI SMS Spam Collection, the dataset named in the brief: ${int(F.raw.messages)} English messages. It contains repeated messages, mostly the same spam campaign sent many times. If a copy is in training and another in test, the test is too easy, so I removed ${int(ds.duplicates_removed)} duplicates first. That leaves ${int(ds.messages)} unique messages, ${pct(sp.test.spam_ratio)} spam. I split them 70, 10, 20 percent, stratified, so every split has the same spam share. The validation set is only for early stopping; every result I show is on the ${int(sp.test.messages)} test messages, which no model saw in training. On the right: spam messages are longer and very uniform, around 25 to 30 words, because they fill the 160-character SMS.`);
  stat(s, int(F.raw.messages), "messages in the UCI SMS Spam Collection", { x: 0.6, y: 1.45, w: 4.2, color: C.accent5, bigSize: 44 });
  stat(s, `−${int(ds.duplicates_removed)}`, "duplicates removed before splitting, so no copy leaks into the test set", { x: 0.6, y: 3.1, w: 4.2, color: C.accent3, bigSize: 44 });
  stat(s, `${int(sp.train.messages)} / ${int(sp.val.messages)} / ${int(sp.test.messages)}`, `train / validation / test, each ${pct(sp.test.spam_ratio)} spam`, { x: 0.6, y: 4.75, w: 4.2, color: C.accent1, bigSize: 34 });
  s.addImage({ path: F.figure("dataset_stats"), x: 5.2, y: 2.0, w: 7.5, h: 7.5 * 640 / 1600, objectName: "dataset-figure", altText: "Class balance per split and message length by class" });
}

// ---------------------------------------------------------------- 4 architecture
{
  const s = content("Method", "CNN spots phrases, LSTM reads them in order",
    `This is the hybrid network the brief asks for, which I implemented in PyTorch. Each token becomes a vector of 128 numbers. The convolution slides a window of five tokens along the message, so each of its 64 filters learns to fire on a phrase pattern, like "won a free prize call". Max-pooling keeps the strongest response of each pair. The LSTM then reads these detections in order and keeps a memory, and its last state summarizes the message. Dropout, one output, sigmoid: a spam probability. For training, spam is rare, so its errors count ${f(F.posWeight, 1)} times more in the loss; otherwise the network could just say "ham" and be 87 percent accurate. Early stopping keeps the best epoch, which was always between the first and the fourth: the data is small and the network memorizes it quickly.`);
  const steps = [
    ["Embedding", "128 numbers per token", "33 × 128"],
    ["Conv1D + ReLU", "64 filters, width 5", "33 × 64"],
    ["Max-pool", "keep the stronger of 2", "17 × 64"],
    ["LSTM", "64 units, reads in order", "64"],
    ["Dropout", "p = 0.4", "64"],
    ["Sigmoid", "spam probability", "1"],
  ];
  const bw = 1.78, gap = 0.27, y = 1.9;
  steps.forEach(([h, d, shape], i) => {
    const x = 0.6 + i * (bw + gap);
    const fill = i === 1 || i === 3 ? C.accent3 : C.accent5;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: bw, h: 1.7, rectRadius: 0.15, fill: { color: fill, transparency: 85 }, line: { color: fill, width: 1 }, objectName: name("layer") });
    text(s, h, { x: x + 0.1, y: y + 0.18, w: bw - 0.2, h: 0.45, fontSize: 17, bold: true, color: C.text1, align: "center" });
    text(s, d, { x: x + 0.1, y: y + 0.68, w: bw - 0.2, h: 0.55, fontSize: 14, align: "center" });
    text(s, shape, { x: x + 0.1, y: y + 1.25, w: bw - 0.2, h: 0.35, fontSize: 13, color: C.accent5, align: "center", fontFace: "Consolas" });
    if (i < steps.length - 1) text(s, "→", { x: x + bw, y: y + 0.6, w: gap, h: 0.45, fontSize: 18, color: C.accent5, align: "center" });
  });
  text(s, `${int(F.desc(w).trainable_parameters)} trainable parameters (word version); 90% of them are the embedding table.`, { x: 0.6, y: 3.8, w: 12, h: 0.4, fontSize: 15, italic: true, color: C.accent5 });
  const cards = [
    [`×${f(F.posWeight, 1)}`, "weight on spam errors in the loss: spam is only 12% of training"],
    ["Adam, batch 32", "learning rate 0.001, at most 20 epochs"],
    ["Early stopping", "on validation loss; the best epoch was always 1–4"],
  ];
  cards.forEach(([h, d], i) => {
    const x = 0.6 + i * 4.1;
    s.addShape(pres.ShapeType.roundRect, { x, y: 4.5, w: 3.85, h: 1.65, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: name("card") });
    text(s, h, { x: x + 0.25, y: 4.68, w: 3.4, h: 0.55, fontSize: 24, bold: true, color: C.text1, fontFace: THEME.headFontFace });
    text(s, d, { x: x + 0.25, y: 5.28, w: 3.4, h: 0.8, fontSize: 15 });
  });
}

// ---------------------------------------------------------------- 5 tokenizers
{
  const pw = EX.probs;
  const s = content("Method", "Two ways to cut a message into tokens",
    `Before the network sees a message, a tokenizer cuts it into pieces. Here is the disguised message from before. The word tokenizer, like the original tutorial's, knows the 5,000 most frequent training words; anything else becomes one "unknown" token, shown in red. Look what happens: "wn", "fr33", "prz" are unknown, and "h.a.v.e" falls apart into single letters. The words that made this spam, free, prize, claim, are gone. The BPE tokenizer is the sub-word extension. It learned 4,000 frequent pieces of words from the training data, so it can spell anything: "fr33" becomes "fr" plus "33". Nothing is unknown. On this message the word model's probability drops from ${f(pw[w].clean, 2)} to ${f(pw[w].attacked, 2)}, now ham, while the BPE model stays at ${f(pw[b].attacked, 2)}. That was my hypothesis. The next slides test it on the whole test set.`);
  bubble(s, EX.attacked, { x: 0.6, y: 1.35, w: 12.1, h: 0.75, tint: C.accent3, mono: true, size: 16 });
  text(s, "Word tokens · vocabulary 5,000", { x: 0.6, y: 2.3, w: 6, h: 0.35, fontSize: 16, bold: true, color: C.accent2 });
  let y = chips(s, EX.tokens[w].attacked, { x: 0.6, y: 2.72, w: 12.1 });
  text(s, "BPE sub-word tokens · vocabulary 4,000  (“##” continues the previous piece)", { x: 0.6, y: y + 0.25, w: 12, h: 0.35, fontSize: 16, bold: true, color: C.accent3 });
  y = chips(s, EX.tokens[b].attacked, { x: 0.6, y: y + 0.67, w: 12.1, size: 12 });
  const res = [[nb, "Naive Bayes"], [w, "CNN-LSTM word"], [b, "CNN-LSTM BPE"]];
  const ry = y + 0.55;
  s.addShape(pres.ShapeType.roundRect, { x: 0.6, y: ry, w: 12.1, h: 1.2, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: "probs-card" });
  text(s, "Spam probability, clean → disguised (seed 0)", { x: 0.9, y: ry + 0.15, w: 8, h: 0.35, fontSize: 14, color: C.accent5 });
  res.forEach(([v, label], i) => {
    const x = 0.9 + i * 3.95;
    text(s, [{ text: `${label}: `, options: { bold: true, color: C.text1 } }, { text: `${f(pw[v].clean, 2)} → ${f(pw[v].attacked, 2)}`, options: { color: pw[v].attacked < 0.5 ? C.accent3 : C.text1, bold: true } }], { x, y: ry + 0.55, w: 3.8, h: 0.45, fontSize: 19 });
  });
}

// ---------------------------------------------------------------- 6 attacks
{
  const s = content("Method", "Five attacks, applied to a share of the words",
    `To test this systematically I wrote an obfuscation function with five attacks, the disguises spammers really use: swapping two letters, leetspeak digits, separators between letters, dropping vowels, and homoglyphs, which are letters from the Cyrillic alphabet that look exactly like Latin ones. The strength is the fraction of words attacked; I test 0 up to 0.75. Numbers and punctuation are never changed. The function is seeded, so every run attacks exactly the same way. Important: I attack every test message, ham too. A good filter must still catch disguised spam, and must not panic at a legitimate message that looks strange.`);
  const types = [
    ["swap", "two letters change place", "Yuo hvae wno a FERE prize"],
    ["leet", "digits for letters", "Y0u h4v3 w0n a FR33 prize"],
    ["separator", "symbols between letters", "w_o_n a F-R-E-E prize"],
    ["drop vowels", "only consonants stay", "Y hv wn a FR prize"],
    ["homoglyph", "Cyrillic look-alikes", "Yоu hаve wоn a FREЕ prize (о, а, Е are Cyrillic)"],
  ];
  types.forEach(([h, d, ex], i) => {
    const x = 0.6 + i * 2.46;
    s.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 2.3, h: 2.75, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: name("card") });
    circleNum(s, i + 1, x + 0.2, 1.7, C.accent5);
    text(s, h, { x: x + 0.2, y: 2.3, w: 1.95, h: 0.4, fontSize: 19, bold: true, color: C.text1 });
    text(s, d, { x: x + 0.2, y: 2.72, w: 1.95, h: 0.45, fontSize: 14 });
    text(s, ex, { x: x + 0.2, y: 3.25, w: 1.95, h: 0.9, fontSize: 13, fontFace: "Consolas", color: C.accent3 });
  });
  text(s, "Strength = fraction of words attacked", { x: 0.6, y: 4.6, w: 12, h: 0.4, fontSize: 20, bold: true, color: C.text1 });
  text(s, `Tested at ${F.STRENGTHS.join(", ")}. Numbers, “£” and punctuation are never changed. Every test message is attacked, ham included, with a fixed seed.`, { x: 0.6, y: 5.05, w: 12, h: 0.7, fontSize: 16 });
  bubble(s, `s = 0.5:  ${EX.attacked}`, { x: 0.6, y: 5.8, w: 12.1, h: 0.7, tint: C.accent3, mono: true, size: 15 });
}

// ---------------------------------------------------------------- 7 clean results
pres.addSection({ title: "Results" });
{
  const s = content("Results", `Clean data: Naive Bayes is as accurate, ${Math.round(F.speedup(w))}× faster`,
    `First research question, on clean messages. Left: F1 for spam, averaged over three seeds. Naive Bayes reaches ${f(agg(nb, "f1").mean, 2)}; the two CNN-LSTMs ${f(agg(w, "f1").mean, 2)} and ${f(agg(b, "f1").mean, 2)}. The networks catch slightly more spam but raise more false alarms; their ranking quality, the ROC-AUC, is the same, about 0.985 for all. They also vary with the seed: the word model gave 58, 9 and 14 false alarms with three seeds. Right: training time. Naive Bayes trains in ${f(time(nb, "train_s").mean, 2)} seconds, the networks in ${f(time(w, "train_s").mean, 1)} and ${f(time(b, "train_s").mean, 1)} seconds on my GPU, ${Math.round(F.speedup(w))} to ${Math.round(F.speedup(b))} times slower. So on clean data, the deep model does not pay off. The interesting question is what happens under attack.`);
  const vs = [nb, w, b];
  s.addChart(pres.ChartType.bar, [{ name: "spam F1", labels: vs.map((v) => SHORT[v]), values: vs.map((v) => +agg(v, "f1").mean.toFixed(3)) }], {
    x: 0.6, y: 1.4, w: 6.0, h: 4.6, barDir: "col", chartColors: vs.map((v) => MODEL_HEX[v]), showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00",
    valAxisMinVal: 0, valAxisMaxVal: 1, valAxisLabelFormatCode: "0.0", showTitle: true, title: "Spam F1, clean test set (mean of 3 seeds)", showLegend: false, barGapWidthPct: 60, ...CHART_TEXT, ...quiet(),
  });
  s.addChart(pres.ChartType.bar, [{ name: "training time (s)", labels: vs.map((v) => SHORT[v]), values: vs.map((v) => +time(v, "train_s").mean.toFixed(2)) }], {
    x: 6.9, y: 1.4, w: 5.8, h: 4.6, barDir: "col", chartColors: vs.map((v) => MODEL_HEX[v]), showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0#\"s\"",
    valAxisMinVal: 0, valAxisLabelFormatCode: "0", showTitle: true, title: "Training time in seconds (GTX 1650 Ti)", showLegend: false, barGapWidthPct: 60, ...CHART_TEXT, ...quiet(),
  });
  text(s, `Same ranking quality: ROC-AUC ${f(agg(nb, "roc_auc").mean)}–${f(agg(b, "roc_auc").mean)} for all three. The networks trade precision for recall.`, { x: 0.6, y: 6.2, w: 12, h: 0.5, fontSize: 16, italic: true, color: C.accent5 });
}

// ---------------------------------------------------------------- 8 robustness
{
  const s = content("Results", "Under attack, Naive Bayes holds and the networks fall",
    `Second question, the central result. On the horizontal axis, the share of words attacked; vertically, spam F1. The green line, Naive Bayes, is almost flat: with half the words disguised it still has ${f(rob(nb, 0.5).mean, 2)}. The word CNN-LSTM, orange, falls to ${f(rob(w, 0.5).mean, 2)}. And the BPE model, red, the one I expected to be robust, falls fastest, to ${f(rob(b, 0.5).mean, 2)}. So my hypothesis was wrong, at least in this simple form. The purple line is the BPE model trained on disguised copies; I come back to it in two slides. The next slide explains why the red line falls.`);
  const vs = [nb, w, b, ba];
  s.addChart(pres.ChartType.line, vs.map((v) => ({ name: SHORT[v], labels: F.STRENGTHS.map(String), values: F.STRENGTHS.map((st) => +rob(v, st).mean.toFixed(3)) })), {
    x: 0.6, y: 1.35, w: 8.4, h: 5.4, chartColors: vs.map((v) => MODEL_HEX[v]), lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 8,
    valAxisMinVal: 0.3, valAxisMaxVal: 1, valAxisLabelFormatCode: "0.0", showLegend: true, legendPos: "b", showTitle: true, title: "Spam F1 vs. fraction of words attacked (mean of 3 seeds)",
    showCatAxisTitle: true, catAxisTitle: "attack strength", catAxisTitleColor: HEX.dk2, catAxisTitleFontSize: 13, ...CHART_TEXT, ...quiet(),
  });
  const rows = [[nb, "Naive Bayes"], [w, "CNN-LSTM word"], [b, "CNN-LSTM BPE"]];
  text(s, "At strength 0.5", { x: 9.4, y: 1.6, w: 3.3, h: 0.4, fontSize: 18, bold: true, color: C.text1 });
  rows.forEach(([v, label], i) => {
    stat(s, f(rob(v, 0.5).mean, 2), `${label} (clean ${f(rob(v, 0).mean, 2)})`, { x: 9.4, y: 2.05 + i * 1.55, w: 3.3, color: { naive_bayes: C.accent1, cnn_lstm_word: C.accent2, cnn_lstm_bpe: C.accent3 }[v], bigSize: 40 });
  });
}

// ---------------------------------------------------------------- 9 precision vs recall
{
  const s = content("Results", "BPE still catches the spam, but it flags ham too",
    `Here I split F1 into its two parts, at strength 0.5. Recall, the spam caught: the BPE model still catches ${pct(rob(b, 0.5, "recall").mean, 0)} of disguised spam, as much as Naive Bayes and more than the word model, ${pct(rob(w, 0.5, "recall").mean, 0)}. So sub-words do help, as I hoped. But precision collapses to ${f(rob(b, 0.5, "precision").mean, 2)}: it labels most disguised ham as spam. It learned, correctly on clean data, that strange pieces mean spam, because real spam is full of codes and numbers. When the attack makes a normal message look strange, that rule misfires. So the answer to question two is split: sub-words keep recall, but alone they cost precision.`);
  const vs = [nb, w, b];
  s.addChart(pres.ChartType.bar, [
    { name: "precision", labels: vs.map((v) => SHORT[v]), values: vs.map((v) => +rob(v, 0.5, "precision").mean.toFixed(3)) },
    { name: "recall", labels: vs.map((v) => SHORT[v]), values: vs.map((v) => +rob(v, 0.5, "recall").mean.toFixed(3)) },
  ], {
    x: 0.6, y: 1.35, w: 7.6, h: 5.4, barDir: "col", barGrouping: "clustered", chartColors: [HEX.accent5, HEX.dk2], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00",
    valAxisMinVal: 0, valAxisMaxVal: 1.05, valAxisLabelFormatCode: "0.0", showLegend: true, legendPos: "b", showTitle: true, title: "Precision and recall with half the words attacked", barGapWidthPct: 50, ...CHART_TEXT, ...quiet(),
  });
  stat(s, pct(rob(b, 0.5, "recall").mean, 0), "of disguised spam still caught by the BPE model (Naive Bayes: " + pct(rob(nb, 0.5, "recall").mean, 0) + ")", { x: 8.7, y: 1.6, w: 4.0, color: C.text1, bigSize: 54 });
  stat(s, f(rob(b, 0.5, "precision").mean, 2), "its precision: most disguised ham is now called spam (clean: " + f(rob(b, 0, "precision").mean, 2) + ")", { x: 8.7, y: 3.85, w: 4.0, color: C.accent3, bigSize: 54 });
}

// ---------------------------------------------------------------- 10 why
{
  const s = content("Results", "Why the networks break and Naive Bayes doesn't",
    `Three measurements explain it. First, separators are the worst attack for both networks: "f-r-e-e" drops their F1 to ${f(PT[w].separator.mean, 2)} and ${f(PT[b].separator.mean, 2)}. For Naive Bayes the dotted word simply disappears, because its tokenizer ignores single letters, and the rest of the message still counts. Second, disguised messages get much longer in BPE pieces: ${pct(T[b].obfuscated.truncated_share, 0)} of attacked spam no longer fits in ${T[b].max_len} tokens, and the end is cut off, which is where the "call this number" usually is. Third, ${pct(A.untouched_cues.spam_share, 0)} of spam contains a long number or a currency sign, which the attack never changes. Naive Bayes adds up independent evidence, so those cues still carry it. The networks read a sequence, and a broken sequence breaks them.`);
  const cards = [
    [`${f(PT[w].separator.mean, 2)} / ${f(PT[b].separator.mean, 2)}`, "F1 of the word / BPE network under the separator attack alone", `Naive Bayes: ${f(PT[nb].separator.mean, 2)}. Its tokenizer drops single letters, so “f-r-e-e” vanishes instead of becoming noise.`, C.accent3],
    [pct(T[b].obfuscated.truncated_share, 0), `of attacked spam longer than ${T[b].max_len} BPE tokens, so its end is cut`, `Clean: ${pct(T[b].clean.truncated_share, 0)}. Tokens per spam: ${T[b].clean.mean_tokens} → ${T[b].obfuscated.mean_tokens}. The cut end is often “call 0906…”.`, C.accent2],
    [pct(A.untouched_cues.spam_share, 0), "of test spam has a long number or a currency sign", "The attack never changes them, and Naive Bayes adds them up as independent evidence.", C.accent1],
  ];
  cards.forEach(([big, small, detail, color], i) => {
    const x = 0.6 + i * 4.1;
    s.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 3.85, h: 4.1, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: name("card") });
    text(s, big, { x: x + 0.3, y: 1.75, w: 3.3, h: 1.0, fontSize: 46, bold: true, color, fontFace: THEME.headFontFace, valign: "bottom" });
    text(s, small, { x: x + 0.3, y: 2.9, w: 3.3, h: 1.1, fontSize: 17, bold: true, color: C.text1 });
    text(s, detail, { x: x + 0.3, y: 4.05, w: 3.3, h: 1.4, fontSize: 15 });
  });
}

// ---------------------------------------------------------------- 11 augmentation
{
  const s = content("Results", "Training on disguised copies restores robustness",
    `Third question. I trained each model again on the training set plus one disguised copy of it, at strength 0.3, with different random choices than the test attacks. This is the purple line from before. At strength 0.5, the BPE model goes from ${f(rob(b, 0.5).mean, 2)} to ${f(rob(ba, 0.5).mean, 2)}; its precision recovers from ${f(rob(b, 0.5, "precision").mean, 2)} to ${f(rob(ba, 0.5, "precision").mean, 2)}, because it has now seen disguised ham. On clean data it also reaches ${f(agg(ba, "f1").mean, 2)}, the same as Naive Bayes, and is the most stable network across seeds. The word model gains less: a disguised word is still unknown to it. Naive Bayes barely changes. So yes: augmentation works, especially together with sub-words.`);
  const vs = [[nb, nba], [w, wa], [b, ba]];
  s.addChart(pres.ChartType.bar, [
    { name: "trained on clean data", labels: vs.map(([v]) => SHORT[v]), values: vs.map(([v]) => +rob(v, 0.5).mean.toFixed(3)) },
    { name: "+ one disguised copy", labels: vs.map(([v]) => SHORT[v]), values: vs.map(([, a]) => +rob(a, 0.5).mean.toFixed(3)) },
  ], {
    x: 0.6, y: 1.35, w: 7.6, h: 5.4, barDir: "col", barGrouping: "clustered", chartColors: [HEX.accent6, HEX.accent4], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00",
    valAxisMinVal: 0, valAxisMaxVal: 1, valAxisLabelFormatCode: "0.0", showLegend: true, legendPos: "b", showTitle: true, title: "Spam F1 with half the words attacked", barGapWidthPct: 50, ...CHART_TEXT, ...quiet(),
  });
  stat(s, `${f(rob(b, 0.5).mean, 2)} → ${f(rob(ba, 0.5).mean, 2)}`, "BPE network under attack, after training on disguised copies", { x: 8.7, y: 1.6, w: 4.0, color: C.accent4, bigSize: 44 });
  stat(s, f(agg(ba, "f1").mean, 2), `its clean F1, equal to Naive Bayes (${f(agg(nb, "f1").mean, 2)}), with the smallest seed spread (±${f(agg(ba, "f1").std, 3)})`, { x: 8.7, y: 3.85, w: 4.0, color: C.text1, bigSize: 44 });
}

// ---------------------------------------------------------------- 12 size sweep
{
  const SW = ["cnn_lstm_small", "cnn_lstm_medium", "cnn_lstm_large"];
  const s = content("Results", "A bigger network does not help",
    `The brief encourages comparing model sizes, so I trained three sizes of the word network, from a third of a million to 1.6 million parameters. F1 stays between 0.87 and 0.89, and the differences are smaller than the spread between seeds of the same size. With about 3,600 training messages, the amount of data, not the size of the network, is the limit. A side note on reproducibility: the medium configuration is identical to the word model in the main run, and two days later it reproduced exactly the same metrics.`);
  SW.forEach((v, i) => {
    const x = 0.6 + i * 4.1, p = F.sweepDesc(v);
    s.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 3.85, h: 3.9, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: name("card") });
    text(s, ["Small", "Medium (default)", "Large"][i], { x: x + 0.3, y: 1.7, w: 3.3, h: 0.45, fontSize: 20, bold: true, color: C.text1 });
    text(s, `${(F.sweepParams(v) / 1e6).toFixed(2)} M parameters`, { x: x + 0.3, y: 2.15, w: 3.3, h: 0.4, fontSize: 15, color: C.accent5 });
    text(s, f(F.sweep(v, "f1").mean, 3), { x: x + 0.3, y: 2.65, w: 3.3, h: 1.0, fontSize: 50, bold: true, color: C.accent2, fontFace: THEME.headFontFace, valign: "bottom" });
    text(s, `spam F1, ± ${f(F.sweep(v, "f1").std, 3)} across seeds`, { x: x + 0.3, y: 3.7, w: 3.3, h: 0.4, fontSize: 15 });
    text(s, [{ text: `embedding ${p.embedding_dim} · LSTM ${p.lstm_units}`, options: { breakLine: true } }, { text: `${p.filters} filters of width ${p.kernel_size}` }], { x: x + 0.3, y: 4.4, w: 3.3, h: 0.7, fontSize: 14, color: C.accent5 });
  });
  text(s, "The spread between seeds is larger than the difference between sizes: with 3,611 training messages, data, not capacity, is the limit.", { x: 0.6, y: 5.75, w: 12.1, h: 0.7, fontSize: 18, italic: true, color: C.text2 });
}

// ---------------------------------------------------------------- 13 demo
pres.addSection({ title: "Demo and conclusion" });
{
  const s = content("Demo and conclusion", "Live demo: try to fool the models yourself",
    `Now a short live demo; the dashboard is started with one command, uv run spamdet dashboard. Steps: one, pick "Clear spam": every model says spam. Two, switch on "Obfuscate the message" at strength 0.5 and watch the word model's probability fall. Three, scroll to the tokens: unknown words in red for the word model, pieces for BPE. Four, open the Results page: the same tables and figures as in the report, from the same results file. If the projector or laptop fails, this screenshot is the fallback. Professor, you are welcome to type your own message.`);
  s.addImage({ path: path.join(__dirname, "assets", "dashboard.png"), x: 0.6, y: 1.4, w: 7.4, h: 7.4 * 900 / 1440, objectName: "dashboard-screenshot", altText: "The Streamlit dashboard scoring a spam message with six models" });
  const steps = ["Pick “Clear spam”: every model says spam", "Turn on “Obfuscate”, strength 0.5: watch the word model drop", "Scroll to the tokens: unknown words in red", "Open “Results”: the report's tables and figures"];
  steps.forEach((t, i) => {
    const y = 1.5 + i * 1.12;
    circleNum(s, i + 1, 8.4, y);
    text(s, t, { x: 9.05, y: y - 0.02, w: 3.7, h: 0.95, fontSize: 16, color: C.text1 });
  });
  text(s, "uv run spamdet dashboard", { x: 8.4, y: 6.15, w: 4.3, h: 0.4, fontSize: 15, fontFace: "Consolas", color: C.accent5 });
}

// ---------------------------------------------------------------- 14 conclusion
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "Demo and conclusion" });
  s.addText("What the experiments show", { placeholder: "title" });
  s.addNotes(`To conclude, the three answers. One: on clean SMS, the CNN-LSTM does not beat Naive Bayes, and it trains about thirty times slower. Two: sub-word tokens keep recall under deliberate misspellings, but alone they make the filter flag disguised legitimate messages. Three: training on disguised copies fixes most of that; the augmented BPE network is the best deep model. But the most robust model overall is still the simplest one. Limitations: one English dataset, synthetic attacks that do not adapt, and a fixed threshold. The most promising next step is to normalize the text before the model sees it: map look-alike letters back and remove separators, which targets the two strongest attacks directly. Everything is reproducible from the public repository and notebook. Thank you, I am happy to take questions.`);
  const ans = [
    ["Accuracy and cost", `CNN-LSTM does not beat Naive Bayes on clean SMS (F1 ${f(agg(w, "f1").mean, 2)} vs ${f(agg(nb, "f1").mean, 2)}) and trains ${Math.round(F.speedup(w))}× slower.`, C.accent1],
    ["Sub-word tokens", `BPE keeps recall under attack (${pct(rob(b, 0.5, "recall").mean, 0)}) but flags disguised ham: F1 ${f(rob(b, 0.5).mean, 2)}.`, C.accent3],
    ["Training on attacks", `Restores it: the augmented BPE network keeps ${f(rob(ba, 0.5).mean, 2)} with half the words attacked.`, C.accent4],
  ];
  ans.forEach(([h, d, color], i) => {
    const y = 1.45 + i * 1.3;
    circleNum(s, i + 1, 0.6, y + 0.05, color);
    text(s, h, { x: 1.3, y, w: 11.3, h: 0.45, fontSize: 20, bold: true, color: C.text1 });
    text(s, d, { x: 1.3, y: y + 0.47, w: 11.3, h: 0.6, fontSize: 17 });
  });
  s.addShape(pres.ShapeType.roundRect, { x: 0.6, y: 5.4, w: 12.1, h: 1.25, rectRadius: 0.15, fill: { color: C.background2 }, line: { color: C.background2 }, objectName: "next-card" });
  text(s, [
    { text: "Limits: ", options: { bold: true, color: C.text1 } },
    { text: "one English dataset, synthetic non-adaptive attacks, fixed 0.5 threshold.", options: { breakLine: true } },
    { text: "Next: ", options: { bold: true, color: C.text1 } },
    { text: "normalize text before the model (undo look-alikes and separators), character-level input, adaptive adversarial training." },
  ], { x: 0.9, y: 5.55, w: 11.6, h: 1.0, fontSize: 16 });
}

// ---------------------------------------------------------------- 15 questions
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "Demo and conclusion" });
  s.addText("Thank you. Questions?", { placeholder: "title" });
  s.addText([
    { text: "Code, notebook, results and report: github.com/sanu443/spam-detection", options: { breakLine: true } },
    { text: "uv sync · uv run spamdet download · uv run spamdet run configs/full.toml --report", options: { fontSize: 14, fontFace: "Consolas" } },
  ], { placeholder: "body" });
  s.addNotes(`Repository link on the slide. Likely questions and short answers. Why PyTorch and not the tutorial's Keras: TensorFlow has no GPU support on native Windows, and PyTorch runs the same code on my laptop GPU, in Colab and on CPU. Why is Naive Bayes deterministic: it has no random initialization, so its standard deviation is zero. Why remove duplicates: otherwise copies of the same spam end up in train and test. Why did you write your own BPE trainer: the library breaks ties in a random order, so results would not be reproducible. Is a 0.5 threshold fair to the networks: ROC-AUC is equal for all, so tuning the threshold could raise their precision; that is in the limitations.`);
}

// ---------------------------------------------------------------- write
const out = path.join(__dirname, "out", "Presentation.pptx");
fs.mkdirSync(path.dirname(out), { recursive: true });
pres.writeFile({ fileName: out }).then(async () => {
  await applyTheme(out, THEME);
  console.log(out);
});
