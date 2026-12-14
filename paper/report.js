// Builds the technical report: paper/out/Technical-Report.docx (then render.ps1 → PDF).
// Run: node paper/report.js   (numbers come from facts.js; prose markup: **bold**, *italic*, `code`, {cite,keys})
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, HeadingLevel, LevelFormat, Footer, PageNumber, BorderStyle, ExternalHyperlink, TabStopType,
} = require("docx");
const F = require("./facts");
const { f, int, pct, pm, agg, time, rob, desc, ds, sp, NAMES, BASE, ALL, A, env } = F;

// ---------------------------------------------------------------- references (numbered in this order)
const REFS = [
  ["brief", "C. Bădică. *30 Practical Deep Learning Projects*. Course document, Deep Learning, November 2026. Project 4.6."],
  ["almeida", "T. A. Almeida, J. M. G. Hidalgo, A. Yamakami. Contributions to the study of SMS spam filtering: new collection and results. In *Proceedings of the ACM Symposium on Document Engineering (DocEng)*, 2011."],
  ["uci", "T. A. Almeida, J. M. G. Hidalgo. SMS Spam Collection [Dataset]. UCI Machine Learning Repository, 2011. https://archive.ics.uci.edu/dataset/228/sms+spam+collection (CC BY 4.0)."],
  ["kaggle", "UCI. SMS Spam Collection Dataset. Kaggle, 2012. https://www.kaggle.com/datasets/uciml/sms-spam-collection-dataset."],
  ["tutorial", "Utkarsh. Spam Detection with TensorFlow and Keras. Analytics Vidhya, 2021. https://www.analyticsvidhya.com/blog/2021/09/spam-detection-with-tensorflow-and-keras/ (returned HTTP 404 when checked on 14 December 2026)."],
  ["kim", "Y. Kim. Convolutional Neural Networks for Sentence Classification. In *Proceedings of EMNLP*, 2014. arXiv:1408.5882."],
  ["lstm", "S. Hochreiter, J. Schmidhuber. Long Short-Term Memory. *Neural Computation*, 9(8):1735–1780, 1997."],
  ["clstm", "C. Zhou, C. Sun, Z. Liu, F. C. M. Lau. A C-LSTM Neural Network for Text Classification. arXiv:1511.08630, 2015."],
  ["bpe", "R. Sennrich, B. Haddow, A. Birch. Neural Machine Translation of Rare Words with Subword Units. In *Proceedings of ACL*, 2016. arXiv:1508.07909."],
  ["deepwordbug", "J. Gao, J. Lanchantin, M. L. Soffa, Y. Qi. Black-box Generation of Adversarial Text Sequences to Evade Deep Learning Classifiers. In *IEEE Deep Learning and Security Workshop*, 2018. arXiv:1801.04354."],
  ["pruthi", "D. Pruthi, B. Dhingra, Z. C. Lipton. Combating Adversarial Misspellings with Robust Word Recognition. In *Proceedings of ACL*, 2019. arXiv:1905.11268."],
  ["eger", "S. Eger, G. G. Şahin, A. Rücklé, J.-U. Lee, C. Schulz, M. Mesgar, K. Swarnkar, E. Simpson, I. Gurevych. Text Processing Like Humans Do: Visually Attacking and Shielding NLP Systems. In *Proceedings of NAACL*, 2019. arXiv:1903.11508."],
  ["adam", "D. P. Kingma, J. Ba. Adam: A Method for Stochastic Optimization. In *ICLR*, 2015. arXiv:1412.6980."],
  ["dropout", "N. Srivastava, G. Hinton, A. Krizhevsky, I. Sutskever, R. Salakhutdinov. Dropout: A Simple Way to Prevent Neural Networks from Overfitting. *Journal of Machine Learning Research*, 15(56):1929–1958, 2014."],
  ["sklearnnb", "scikit-learn developers. User Guide, §1.9 Naive Bayes. https://scikit-learn.org/stable/modules/naive_bayes.html."],
  ["sklearn", "F. Pedregosa et al. Scikit-learn: Machine Learning in Python. *Journal of Machine Learning Research*, 12(85):2825–2830, 2011."],
  ["pytorch", "A. Paszke et al. PyTorch: An Imperative Style, High-Performance Deep Learning Library. In *NeurIPS*, 2019. arXiv:1912.01703."],
  ["hftok", "Hugging Face. tokenizers: fast state-of-the-art tokenizers. https://github.com/huggingface/tokenizers."],
  ["metrics", "Google. Classification: Accuracy, recall, precision, and related metrics. Machine Learning Crash Course. https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall."],
  ["repo", "M. Teișanu. spam-detection: source code, notebook and results for this report. https://github.com/sanu443/spam-detection, 2026."],
];
const refNum = Object.fromEntries(REFS.map(([k], i) => [k, i + 1]));
const cited = new Set();

// ---------------------------------------------------------------- styling
const FONT = "Cambria";
const SIZE = 22; // 11 pt
const W = 9026;  // A4 text width in DXA with 1" margins (11906 - 2*1440)
const GREY = "F2F2F2";
let words = 0;   // prose words (tables, figures, captions, references excluded: the brief's 5000-word rule)

function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\{[a-z,]+\})/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else if (t.startsWith("*")) out.push(new TextRun({ text: t.slice(1, -1), italics: true, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: "Consolas", size: 19, ...base }));
    else {
      const nums = t.slice(1, -1).split(",").map((k) => {
        if (!refNum[k]) throw new Error(`unknown reference ${k}`);
        cited.add(k);
        return refNum[k];
      });
      out.push(new TextRun({ text: `[${nums.join(", ")}]`, ...base }));
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}
const count = (t) => { words += t.replace(/\{[a-z,]+\}|[*`]/g, "").split(/\s+/).filter(Boolean).length; };
const P = (text, opts = {}) => { count(text); return new Paragraph({ children: runs(text), spacing: { after: 120 }, alignment: AlignmentType.JUSTIFIED, ...opts }); };
const H1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(text)] });
const H2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const B = (text) => { count(text); return new Paragraph({ children: runs(text), numbering: { reference: "bullets", level: 0 }, spacing: { after: 60 } }); };
const N = (text) => { count(text); return new Paragraph({ children: runs(text), numbering: { reference: "numbers", level: 0 }, spacing: { after: 60 } }); };

let figNo = 0, tabNo = 0;
function pngSize(file) { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
function figure(file, widthIn, caption) {
  figNo++;
  const { w, h } = pngSize(file);
  const px = widthIn * 96;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new ImageRun({ type: "png", data: fs.readFileSync(file), transformation: { width: px, height: px * h / w },
        altText: { title: `Figure ${figNo}`, description: caption, name: `figure${figNo}` } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: `Figure ${figNo}. `, bold: true, size: 19 }), ...runs(caption, { size: 19 })] }),
  ];
}
const cell = (text, width, { head = false, right = false, shade } = {}) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: "E7E6E1" } : shade ? { type: ShadingType.CLEAR, color: "auto", fill: shade } : undefined,
  margins: { top: 40, bottom: 40, left: 80, right: 80 },
  children: String(text).split("\n").map((line, li) => new Paragraph({ alignment: right ? AlignmentType.RIGHT : AlignmentType.LEFT,
    children: runs(line, li ? { size: 16, color: "6B6B6B" } : { size: 18, bold: head || undefined }) })),
});
function table(caption, headers, rows, widths, { numeric = [], highlight = [] } = {}) {
  tabNo++;
  const scale = W / widths.reduce((a, b) => a + b, 0);
  const ws = widths.map((x) => Math.floor(x * scale));
  ws[ws.length - 1] += W - ws.reduce((a, b) => a + b, 0);
  const border = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
  return [
    new Paragraph({ keepNext: true, spacing: { before: 160, after: 80 },
      children: [new TextRun({ text: `Table ${tabNo}. `, bold: true, size: 19 }), ...runs(caption, { size: 19 })] }),
    new Table({
      width: { size: W, type: WidthType.DXA }, columnWidths: ws,
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
      rows: [
        new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, ws[i], { head: true, right: numeric.includes(i) })) }),
        ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, ws[i], { right: numeric.includes(i), shade: highlight.includes(ri) ? "FBF3DC" : undefined })) })),
      ],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
  ];
}

// ---------------------------------------------------------------- facts used in prose
const nb = "naive_bayes", w = "cnn_lstm_word", b = "cnn_lstm_bpe", wa = "cnn_lstm_word_aug", ba = "cnn_lstm_bpe_aug", nba = "naive_bayes_aug";
const T = A.tokens, PT = A.per_type;
const pm2 = (a, d = 3) => `${f(a.mean, d)}\n± ${f(a.std, d)}`; // two-line cell: mean, then the spread
const nbMissed = F.cm(nb)[1][0];
const missedByAll = (() => { const [pn, pw, pb] = [nb, w, b].map(F.testProbs); return F.R.test_set.labels.filter((y, i) => y === 1 && pn[i] < 0.5 && pw[i] < 0.5 && pb[i] < 0.5).length; })();
const maxLen = (v) => desc(v).tokenizer.max_len;
const params = (v) => desc(v).trainable_parameters;
const cmW = [0, 1, 2].map((s) => F.cm(w, s)[0][1]); // false alarms per seed, word model
const epochs = [...new Set([w, b, wa, ba].flatMap(F.bestEpochs))].sort();
const vocabTrain = ds.vocabulary_size.train;
const len = ds.length;

// error-analysis examples, picked by their opening words from the test set
const probs = Object.fromEntries([nb, w, b, ba].map((v) => [v, F.testProbs(v)]));
const tests = F.R.test_set;
function example(prefix) {
  const i = tests.texts.findIndex((t) => t.startsWith(prefix));
  if (i < 0) throw new Error(`no test message starts with ${prefix}`);
  return { text: tests.texts[i], label: tests.labels[i] ? "spam" : "ham", p: [nb, w, b, ba].map((v) => f(probs[v][i], 2)) };
}
const EX = [
  example("Sorry I missed your call let's talk"),
  example("LookAtMe!: Thanks for your purchase"),
  example("Yes.. now only saw your message"),
  example("Glad to see your reply."),
];

// ---------------------------------------------------------------- content
const body = [];
const add = (...xs) => xs.flat().forEach((x) => body.push(x));

// Title block
add(
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: "Robustness of a Hybrid CNN-LSTM SMS Spam Filter to Deliberate Misspellings", bold: true, size: 34 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: "Word versus sub-word tokenization, and a Naive Bayes baseline", italics: true, size: 26 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Teișanu F. Mihai", size: 24 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Deep Learning, project 4.6 “Spam Detection in SMS Messages” · Instructor: Costin Bădică", size: 20 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, children: [
    new TextRun({ text: "December 2026 · Code, notebook and results: ", size: 20 }),
    new ExternalHyperlink({ link: "https://github.com/sanu443/spam-detection", children: [new TextRun({ text: "github.com/sanu443/spam-detection", style: "Hyperlink", size: 20 })] }),
  ] }),
);

add(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: "Abstract", bold: true })] }));
add(P(`SMS spam filters face senders who misspell words on purpose (“FR33”, “f.r.e.e”) so that the words a filter has learned no longer match. This report ports a Keras SMS-spam tutorial to PyTorch as a hybrid CNN-LSTM and adds three extensions: a seeded suite of five obfuscation attacks, byte-pair-encoding (BPE) sub-word tokenization, and a TF-IDF Naive Bayes baseline. On a deduplicated, stratified split of the UCI SMS Spam Collection (${int(ds.messages)} unique messages, three seeds), Naive Bayes reaches a spam F1 of ${f(agg(nb, "f1").mean)} and trains in ${f(time(nb, "train_s").mean, 2)} s. The word-level and BPE CNN-LSTMs reach ${pm(agg(w, "f1"))} and ${pm(agg(b, "f1"))} and train ${Math.round(F.speedup(w))}–${Math.round(F.speedup(b))} times slower. With half of the words obfuscated, Naive Bayes keeps an F1 of ${f(rob(nb, 0.5).mean)}, while the word and BPE models fall to ${f(rob(w, 0.5).mean)} and ${f(rob(b, 0.5).mean)}. Sub-words do keep recall: the BPE model still catches ${pct(rob(b, 0.5, "recall").mean, 0)} of the attacked spam. But it also flags attacked ham as spam (precision ${f(rob(b, 0.5, "precision").mean, 2)}). Training on one obfuscated copy of the data fixes most of this. The augmented BPE model is the best neural model: F1 ${f(agg(ba, "f1").mean)} on clean text and ${f(rob(ba, 0.5).mean)} under attack. Model size, from ${(F.sweepParams("cnn_lstm_small") / 1e6).toFixed(2)} M to ${(F.sweepParams("cnn_lstm_large") / 1e6).toFixed(2)} M parameters, matters less than the random seed. Every number can be reproduced from a public notebook.`, { spacing: { after: 240 } }));

// 1 Introduction
add(H1("1  Introduction"));
add(P(`Unsolicited SMS messages (advertising, premium-rate subscriptions, prize scams and phishing links) reach users on a channel they read almost immediately and trust more than e-mail. The task of this project, set by the course brief {brief}, is to classify each SMS as **spam** or **ham** (legitimate). The two errors cost different things. A false negative exposes the user to fraud. A false positive hides a real message from a friend, a bank or a doctor, which users tolerate even less. A useful filter therefore needs both high precision and high recall on the spam class, not only high accuracy.`));
add(P(`SMS text makes this hard in four ways. Messages are short: half of the ham messages in our data have ${len.ham.words.p50} words or fewer. The language is informal (“u”, “2day”, “txt”). The classes are imbalanced: about one message in eight is spam. And the setting is adversarial. Spammers know that filters key on words like “free”, “prize” and “claim”, so they disguise them with character swaps, look-alike digits (“leetspeak”), inserted separators, dropped vowels or visually identical characters from other alphabets. Such small perturbations reliably fool neural text classifiers {deepwordbug,pruthi}, including attacks based on look-alike characters {eger}.`));
add(P(`Deep learning suits the problem because it learns its features from the data. A convolutional network over word embeddings detects local phrase patterns, much like learned n-grams {kim}. A long short-term memory (LSTM) network reads a sequence in order and keeps a memory of what came before {lstm}. The hybrid “C-LSTM” stacks the two: convolution extracts phrase features and the LSTM composes them into a representation of the whole message {clstm}. The brief recommends this hybrid. Sub-word tokenization with byte-pair encoding (BPE) represents rare and unseen words as sequences of known pieces {bpe}. This suggests that it could also absorb slang and obfuscated spellings. Naive Bayes over word counts is the classic, very fast spam baseline {sklearnnb}, and the dataset's authors report results for several such classical methods {almeida}.`));
add(P(`The project answers three research questions:`));
add(N(`**RQ1.** How does the hybrid CNN-LSTM compare with Naive Bayes in accuracy and training time?`));
add(N(`**RQ2.** Does sub-word (BPE) tokenization make the CNN-LSTM more robust to deliberate misspellings than word tokenization?`));
add(N(`**RQ3.** Does training on obfuscated messages (data augmentation) restore robustness?`));
add(P(`The contributions are: a PyTorch implementation of the hybrid CNN-LSTM with configurable size; a deterministic BPE tokenizer trained only on the training split; a seeded obfuscation suite with five attack types and a robustness protocol over six strengths; a TF-IDF Naive Bayes baseline timed in the same way as the networks; multi-seed evaluation with confusion matrices, ROC and precision-recall curves; an error analysis that explains *why* each model breaks; and an interactive Streamlit dashboard. Section 2 describes the method, Section 3 the software, Section 4 the dataset and Section 5 the experiments. Section 6 concludes.`));

// 2 Methodology
add(H1("2  Deep Learning Methodology"));
add(H2("2.1  Task"));
add(P(`Given a message *x*, each model outputs a spam probability *p*(spam | *x*) between 0 and 1, and predicts spam when *p* ≥ 0.5. Spam is the positive class for all metrics.`));
add(H2("2.2  Hybrid CNN-LSTM architecture"));
add(P(`The network (Table 1) maps the token ids of a message to dense vectors through an **embedding** layer of dimension 128. A one-dimensional **convolution** with 64 filters of width 5 and ReLU activation slides along the sequence. Each output position is a learned detector over a window of five tokens (“won a free prize call”). “Same” padding keeps the sequence length. **Max-pooling** of size 2 keeps the stronger response of each pair of positions and halves the sequence. An **LSTM** with 64 units reads the pooled sequence, and its final hidden state summarizes the message. **Dropout** of 0.4 {dropout} regularizes this summary. A linear layer produces one logit *z*, and the probability is the sigmoid σ(*z*). The word variant has ${int(params(w))} trainable parameters, ${pct(5000 * 128 / params(w), 0)} of them in the embedding table. The BPE variant has ${int(params(b))}, because its vocabulary is smaller.`));
add(table(`Layers of the word-level CNN-LSTM (batch dimension omitted; sequence length ${maxLen(w)}).`,
  ["Layer", "Settings", "Output shape", "Parameters"],
  [
    ["Input", `token ids, pre-padded to ${maxLen(w)}`, `${maxLen(w)}`, "–"],
    ["Embedding", "5,000 × 128, id 0 = padding", `${maxLen(w)} × 128`, int(5000 * 128)],
    ["Conv1D + ReLU", "64 filters, width 5, same padding", `${maxLen(w)} × 64`, int(128 * 64 * 5 + 64)],
    ["MaxPool1D", "size 2", `${Math.ceil(maxLen(w) / 2)} × 64`, "–"],
    ["LSTM", "64 units, last hidden state", "64", int(4 * 64 * (64 + 64) + 8 * 64)],
    ["Dropout", "p = 0.4", "64", "–"],
    ["Linear + sigmoid", "1 output", "1", "65"],
  ], [1.4, 2.6, 1.3, 1.1], { numeric: [3] }));
add(H2("2.3  Tokenization"));
add(P(`**Word tokenizer.** Text is lower-cased and split into runs of letters, digits and underscores. The 4,998 most frequent training words receive ids, and id 0 (padding) and id 1 (unknown, “OOV”) complete the vocabulary of 5,000. Every other word maps to the unknown id. The sequence length is the 95th percentile of training-message lengths (${maxLen(w)} tokens). Shorter messages are padded at the front. Longer ones are truncated, keeping their first tokens.`));
add(P(`**BPE tokenizer.** Text is NFKC-normalized, lower-cased and pre-split on whitespace and punctuation. Starting from single characters, the tokenizer repeatedly merges the most frequent adjacent pair in the training split {bpe}, until the vocabulary holds 4,000 tokens (minimum pair frequency 2). Pieces inside a word carry a “##” prefix, so “fr33” becomes “fr ##33”. Any word can thus be spelled from known pieces, down to single characters. We wrote the merge learner ourselves: the library trainer breaks frequency ties in a random order, which would make results depend on more than the seed. The learned merges are then applied by the Hugging Face \`tokenizers\` BPE model {hftok}. The sequence length is again the 95th percentile, ${maxLen(b)} tokens. Both tokenizers are fitted on the training split only.`));
add(H2("2.4  Training"));
add(P(`The loss is binary cross-entropy on the logit, with the spam term weighted by the ham-to-spam ratio of the training split (${int(sp.train.ham)} / ${int(sp.train.spam)} ≈ ${f(F.posWeight, 2)}). Without the weight, a network could reach 87% accuracy by always answering “ham”. Optimization uses Adam {adam} with learning rate 10⁻³ and batches of 32 for at most 20 epochs. **Early stopping** monitors the validation loss, stops after 3 epochs without improvement, and restores the weights of the best epoch. In practice the best epoch was always between ${epochs[0]} and ${epochs[epochs.length - 1]} (Figure 2). The models fit the training data within a few passes and overfit soon after.`));
add(H2("2.5  Naive Bayes baseline"));
add(P(`The baseline converts each message into TF-IDF weights over word unigrams and bigrams (sublinear term frequency; tokens of two or more word characters) and fits a Multinomial Naive Bayes classifier with smoothing α = 0.1 {sklearnnb,sklearn}. It treats words as independent evidence and ignores their order. Training is a single counting pass.`));
add(H2("2.6  Obfuscation attacks and augmentation"));
add(P(`The obfuscation function imitates the disguises spammers use (Table 2). Its **strength** *s* is the fraction of alphabetic words (two letters or more) that are perturbed. Numbers, punctuation and spacing are never changed. Each chosen word receives one attack type drawn at random, and every result depends only on (text, types, strength, seed). The test set is obfuscated once per strength *s* ∈ {${F.STRENGTHS.join(", ")}}, with all five types mixed. The attack is applied to **every** test message, ham as well as spam. A robust filter must still catch disguised spam, and it must also not raise alarms on legitimate messages that look unusual. For the augmentation experiment (RQ3), each model is trained on the training split plus one obfuscated copy of it at *s* = 0.3, generated with different seeds from the test attacks. The validation and test splits are left as they are.`));
add(table("The five obfuscation types, applied to one message by the project's own obfuscation function.",
  ["Type", "What changes", "Example"],
  [
    ["swap", "two adjacent inner letters", "Yuo hvae wno a FERE prize"],
    ["leet", "letters → look-alike digits", "Y0u h4v3 w0n a FR33 prize"],
    ["separator", "a symbol between letters", "w_o_n a F-R-E-E prize"],
    ["drop_vowels", "vowels removed, first letter kept", "Y hv wn a FR prize"],
    ["homoglyph", "Latin → identical Cyrillic letters", "Yоu hаve wоn (о, а are Cyrillic)"],
  ], [1.2, 2.3, 3]));
add(H2("2.7  Evaluation protocol"));
add(P(`All variants share one fixed test split. We report accuracy, and precision, recall and F1 for the spam class {metrics}. We also report the threshold-free ROC-AUC and PR-AUC (average precision), the confusion matrix and the misclassified messages. Each variant is trained with seeds 0, 1 and 2, which control weight initialization, batch order and augmentation; the data split uses its own fixed seed. Results are given as mean ± sample standard deviation over the seeds. **Training time** is the wall time of fitting. **Inference time** is one prediction call over the whole test split, after a warm-up call, divided by the number of messages.`));

// 3 Software
add(H1("3  Software Design and Implementation"));
add(H2("3.1  Architecture"));
add(P(`The software is one Python package, \`spamdet\` (${int(1772)} lines), with three thin front ends that only parse input and display output: a command line, a reproduction notebook and a Streamlit dashboard. One function, \`run_experiment(config, dataset)\`, does all the work. It splits the data, obfuscates the test set, and trains and evaluates every variant over every seed. Then it aggregates the seeds and writes a JSON **results record**. The record holds the resolved configuration, the software and hardware environment, dataset statistics, per-seed and aggregated metrics, curves, timings, robustness results and paths to the saved models. The report generator, the notebook and the dashboard all read this record. Every table and figure therefore names the run it came from. Table 3 lists the modules.`));
add(table("Modules of the spamdet package.",
  ["Module", "Responsibility"],
  [
    ["config", "Declarative TOML experiment files with documented defaults"],
    ["data", "Loading and validation of the dataset, de-duplication, stratified split, dataset statistics, download"],
    ["tokenizers", "Word and BPE tokenizers (fit on training split, encode, show the split of a message)"],
    ["cnn_lstm", "The network and its classifier: class-weighted training, early stopping, save and load"],
    ["classifiers", "Common interface (fit, predict_proba, tokens, save, load) and the Naive Bayes baseline"],
    ["obfuscation", "The seeded, pure obfuscation function and its five attack types"],
    ["evaluation", "Threshold metrics, AUCs, curves, confusion matrix, misclassified messages, seed aggregation"],
    ["runner", "run_experiment: the experiment loop, augmentation, timing, results record"],
    ["reporting", "Tables (Markdown, CSV, LaTeX) and figures (PNG, SVG) from a results record"],
    ["dashboard, cli", "Streamlit demo and command line"],
  ], [1.3, 5]));
add(P(`The external libraries are PyTorch ${env.torch.split("+")[0]} with CUDA ${env.cuda} {pytorch} for the networks, scikit-learn ${env.libraries["scikit-learn"]} {sklearn} for TF-IDF, Naive Bayes and the metrics, Hugging Face tokenizers ${env.libraries.tokenizers} {hftok}, NumPy, pandas, matplotlib and Streamlit ${env.libraries.streamlit}. The uv tool pins every version in a lock file.`));
add(H2("3.2  Starting point and original contributions"));
add(P(`The brief names a TensorFlow/Keras tutorial as the starting point {tutorial}. Its page could no longer be reached when this report was written, so the description here is limited to what this project kept: the task, the dataset and the classic Keras text pipeline. That pipeline is word-level tokenization with a capped vocabulary and an out-of-vocabulary token, padded sequences, an embedding layer and a sigmoid output trained with binary cross-entropy. Everything else is original work in this project:`));
add(B(`**Port to PyTorch.** TensorFlow no longer supports GPUs on native Windows, while PyTorch runs on the author's GTX 1650 Ti, in Google Colab and on the CPU with the same code.`));
add(B(`**The hybrid CNN-LSTM** recommended by the brief, with every size a configuration value, class-weighted loss and early stopping that restores the best weights.`));
add(B(`**Extension 2:** a deterministic BPE tokenizer trained only on the training split.`));
add(B(`**Extension 1:** the five-type obfuscation suite, the robustness protocol over six strengths, the augmentation experiment, and the error-analysis script (\`paper/analysis.py\`).`));
add(B(`**Extension 3:** the Naive Bayes baseline, timed exactly like the networks.`));
add(B(`**Rigor and tooling:** de-duplication before splitting, multi-seed evaluation, the results record, generated tables and figures, a reproduction notebook, ${52} automated tests and the dashboard.`));
add(H2("3.3  Reproducibility"));
add(P(`Every random source (Python, NumPy, PyTorch, data split, obfuscation, augmentation) takes a seed from the configuration, and cuDNN runs in deterministic mode. A repeated CPU run gives identical metrics, and the test suite checks this. On the GPU, a few cuDNN kernels may still differ in the last digits. In our runs the size sweep's “medium” model, whose configuration equals the word-level CNN-LSTM, reproduced that model's metrics to all reported digits two days later. The complete command list is in Appendix A. The repository {repo} contains the code, the configurations, the results records with all tables and figures, and a notebook that can either load the saved results or retrain everything, locally or in Google Colab.`));
add(H2("3.4  Demonstration dashboard"));
add(P(`The optional dashboard has two pages. On *Try a message*, the user types an SMS or picks an example. The page shows each model's spam probability side by side and how the word and BPE tokenizers split the text, with unknown words highlighted. An *obfuscate* control attacks the message at a chosen strength and scores it again. On *Results*, the page shows the tables and figures of the latest run. Models load once and are cached, and a missing model or result produces a short explanation instead of an error trace.`));

// 4 Dataset
add(H1("4  Dataset"));
add(P(`The experiments use the SMS Spam Collection {almeida,uci}, also distributed on Kaggle {kaggle}, which the brief designates. It contains ${int(F.raw.messages)} English SMS messages labelled ham or spam and is released under CC BY 4.0. The collection contains repeated messages, mostly copies of the same spam campaign. If they were left in, a model could be tested on exact copies of its training messages. We therefore removed duplicates before splitting, treating two messages as equal when they match ignoring case and extra whitespace. This removed ${int(ds.duplicates_removed)} messages and left ${int(ds.messages)} (${int(F.totalSpam)} spam). The remaining messages were split 70/10/20 into training, validation and test sets, stratified by label (Table 4). Figure 1 shows the class balance and the length distribution. Spam messages are longer and more uniform in length than ham: a median of ${len.spam.words.p50} words against ${len.ham.words.p50}. The training split contains ${int(vocabTrain)} distinct words.`));
add(table("Data splits after de-duplication.",
  ["Split", "Messages", "Ham", "Spam", "Spam share", "Used for"],
  ["train", "val", "test"].map((k) => [k === "val" ? "validation" : k, int(sp[k].messages), int(sp[k].ham), int(sp[k].spam), pct(sp[k].spam_ratio), { train: "fitting, tokenizer vocabularies", val: "early stopping", test: "all reported results" }[k]]),
  [1.1, 1, 0.8, 0.8, 1, 2.2], { numeric: [1, 2, 3, 4] }));
add(figure(F.figure("dataset_stats"), 6.2, "Class balance per split (left) and words per message by class (right)."));

// 5 Experiments
add(H1("5  Experiments and Results"));
add(H2("5.1  Setup"));
add(P(`All results come from one run of the full configuration (\`${F.FULL_RUN}\`): six variants (three models, each with and without augmentation), three seeds each, and six obfuscation strengths. The run used a laptop with an NVIDIA ${env.gpu.replace("NVIDIA ", "")} (4 GB), ${env.platform.split("-").slice(0, 2).join(" ")}, Python ${env.python} and PyTorch ${env.torch}, and took about one and a half minutes. Appendix A lists every hyperparameter. A separate sweep (\`${F.SWEEP_RUN}\`) varied the size of the word-level network.`));
add(H2("5.2  Clean test set (RQ1)"));
add(table("Test-set results, spam = positive class, mean ± standard deviation over three seeds.",
  ["Model", "Accuracy", "Precision", "Recall", "F1", "ROC-AUC", "PR-AUC"],
  ALL.map((v) => [NAMES[v], ...["accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc"].map((m) => pm2(agg(v, m)))]),
  [2.2, 1.2, 1.2, 1.2, 1.2, 1.2, 1.2], { numeric: [1, 2, 3, 4, 5, 6], highlight: [0, 5] }));
add(P(`Table 5 answers the accuracy half of RQ1. Naive Bayes has the best accuracy (${f(agg(nb, "accuracy").mean)}) and by far the best precision (${f(agg(nb, "precision").mean)}). The two plain CNN-LSTMs reach an F1 of about ${f(agg(w, "f1").mean, 2)}, with a different balance. They catch more spam (recall ${f(agg(w, "recall").mean, 2)} and ${f(agg(b, "recall").mean, 2)}, against ${f(agg(nb, "recall").mean, 2)}) but raise more false alarms. The threshold-free scores are almost equal (ROC-AUC ${f(agg(nb, "roc_auc").mean)}–${f(agg(b, "roc_auc").mean)}). So the models *rank* messages about equally well, and the gap lies in where they put the 0.5 threshold. The class weight of ${f(F.posWeight, 1)} pushes the networks towards answering spam. The networks also vary from seed to seed. The word model raised ${cmW.join(", ")} false alarms with seeds 0, 1 and 2 (Figure 3), which explains its standard deviation of ${f(agg(w, "f1").std, 2)} in F1. Naive Bayes is deterministic, so its deviation is zero. Its ${nbMissed} missed spam messages are the price of its caution. Figure 4 shows that the precision-recall curves overlap, except at high recall.`));
add(figure(F.figure("learning_curves"), 6.5, "Training and validation loss per epoch (seed 0). Validation loss bottoms out after one to three epochs; early stopping keeps that epoch."));
add(figure(F.figure("confusion_matrices"), 5.4, "Confusion matrices on the 1,032 test messages (seed 0)."));
add(figure(F.figure("pr_curves"), 4.2, "Precision-recall curves (seed 0) with average precision."));
add(table("Training time (s) and inference time per message (ms), mean ± standard deviation over three seeds.",
  ["Model", "Training messages", "Training time (s)", "× Naive Bayes", "Inference (ms/msg)"],
  ALL.map((v) => [NAMES[v], int(F.V[v].seeds[0].train_messages), pm(time(v, "train_s"), 2), `${F.speedup(v).toFixed(1)}×`, pm(time(v, "infer_ms_per_message"), 3)]),
  [2.2, 1.3, 1.5, 1.2, 1.6], { numeric: [1, 2, 3, 4] }));
add(P(`For the training-time half of RQ1 (Table 6), Naive Bayes trains in ${f(time(nb, "train_s").mean, 2)} s. That is ${Math.round(F.speedup(w))} times faster than the word CNN-LSTM and ${Math.round(F.speedup(b))} times faster than the BPE model, even though the networks run on a GPU. Augmentation doubles the training data and roughly doubles training time. Inference is far below a millisecond per message for every model, so prediction cost is irrelevant at SMS volumes.`));

add(H2("5.3  Robustness to obfuscation (RQ2)"));
add(figure(F.figure("robustness"), 5.4, "Spam F1 on obfuscated copies of the test set against attack strength (mean ± standard deviation over three seeds)."));
add(table("Spam F1 at each obfuscation strength (fraction of words attacked), mean over three seeds.",
  ["Model", ...F.STRENGTHS.map(String)],
  ALL.map((v) => [NAMES[v], ...F.STRENGTHS.map((s) => f(rob(v, s).mean))]),
  [2.4, 1, 1, 1, 1, 1, 1], { numeric: [1, 2, 3, 4, 5, 6] }));
add(P(`Figure 5 and Table 7 show the central result. Naive Bayes barely notices the attack: its F1 drops from ${f(rob(nb, 0).mean)} to ${f(rob(nb, 0.5).mean)} with half the words obfuscated. The word-level CNN-LSTM falls steadily, to ${f(rob(w, 0.5).mean)}. Against the RQ2 hypothesis, the BPE model falls fastest, to ${f(rob(b, 0.5).mean)}. Separating precision from recall (Table 8) shows what actually happens.`));
add(table("Precision and recall at strength 0.5. The BPE model keeps recall but loses precision.",
  ["Model", "Precision (clean → 0.5)", "Recall (clean → 0.5)"],
  [nb, w, b, ba].map((v) => [NAMES[v], `${f(rob(v, 0, "precision").mean)} → ${f(rob(v, 0.5, "precision").mean)}`, `${f(rob(v, 0, "recall").mean)} → ${f(rob(v, 0.5, "recall").mean)}`]),
  [2.4, 2, 2], { numeric: [1, 2], highlight: [2] }));
add(P(`Under attack, the BPE model still catches ${pct(rob(b, 0.5, "recall").mean, 0)} of the spam, as many as Naive Bayes and more than the word model (${pct(rob(w, 0.5, "recall").mean, 0)}). Sub-words do help recall, as hypothesized. But its precision collapses to ${f(rob(b, 0.5, "precision").mean, 2)}, because it labels most *attacked ham* as spam. The model has learned that unusual character pieces signal spam. That holds on clean data, where spam is full of codes, numbers and abbreviations. Once the attack makes ordinary messages look unusual too, the signal misleads. RQ2 therefore has a split answer: sub-word tokenization preserves the ability to catch disguised spam, but without further measures it makes the filter flag disguised legitimate messages.`));
add(table(`Spam F1 when one attack type is applied alone at strength 0.5 (mean over three seeds; from paper/analysis.py).`,
  ["Model", "clean", "swap", "leet", "separator", "drop vowels", "homoglyph"],
  [nb, w, b, wa, ba].map((v) => [NAMES[v], ...["clean", "swap", "leet", "separator", "drop_vowels", "homoglyph"].map((t) => f(PT[v][t].mean))]),
  [2.4, 1, 1, 1, 1.1, 1.1, 1.1], { numeric: [1, 2, 3, 4, 5, 6] }));
add(P(`Table 9 breaks the attack down by type. Inserted **separators** (“f-r-e-e”) are the most damaging for both networks: F1 drops to ${f(PT[w].separator.mean, 2)} (word) and ${f(PT[b].separator.mean, 2)} (BPE). **Leetspeak** hurts the BPE model most (${f(PT[b].leet.mean, 2)}): digits inside words produce pieces such as “##33”, which resemble the numbers typical of spam. Dropped vowels hurt least. Table 10 measures the mechanism on the ${A.test_spam} test spam messages. Obfuscation raises the share of the word model's tokens that are unknown from ${pct(T[w].clean.unknown_share, 0)} to ${pct(T[w].obfuscated.unknown_share, 0)}. It also nearly doubles the length of BPE sequences, so ${pct(T[b].obfuscated.truncated_share, 0)} of the attacked spam no longer fits in ${maxLen(b)} tokens and loses its end. The end of a spam message is often the call to action (“call 0906…”, “txt STOP”).`));
add(table("Effect of obfuscation (strength 0.5) on the input the networks see, test spam only.",
  ["Tokenizer", "Mean tokens", "Truncated (> max length)", "Unknown tokens"],
  [w, b].map((v) => [`${v === w ? "word" : "BPE"} (max ${T[v].max_len})`, `${T[v].clean.mean_tokens} → ${T[v].obfuscated.mean_tokens}`, `${pct(T[v].clean.truncated_share, 0)} → ${pct(T[v].obfuscated.truncated_share, 0)}`, `${pct(T[v].clean.unknown_share, 0)} → ${pct(T[v].obfuscated.unknown_share, 0)}`]),
  [1.8, 1.4, 2, 1.6], { numeric: [1, 2, 3] }));
add(P(`Naive Bayes survives for three reasons. First, its evidence is a sum over independent words, so destroying half of them still leaves the other half. Second, ${pct(A.untouched_cues.spam_share, 0)} of the test spam contains a long number or a currency sign, which the attack never changes. These are among the strongest spam features. Third, its tokenizer ignores single characters, so a separator-attacked word simply disappears instead of turning into a long run of noise tokens. The sequential networks, by contrast, receive a broken sequence that is longer than any they were trained on.`));

add(H2("5.4  Training on obfuscated data (RQ3)"));
add(P(`Augmentation helps every network (Tables 5 and 7). The augmented BPE model becomes the best neural model overall. On clean data it matches Naive Bayes (F1 ${f(agg(ba, "f1").mean)}, with the smallest seed deviation of any network, ${f(agg(ba, "f1").std, 3)}), and with half the words obfuscated it keeps ${f(rob(ba, 0.5).mean)}, against ${f(rob(b, 0.5).mean)} without augmentation. The gain comes from precision (${f(rob(b, 0.5, "precision").mean, 2)} → ${f(rob(ba, 0.5, "precision").mean, 2)}). Having seen attacked ham during training, the model no longer treats every strange spelling as spam. The word model gains less (${f(rob(w, 0.5).mean)} → ${f(rob(wa, 0.5).mean)}). Its unknown-word problem remains, because an obfuscated word that is not in the vocabulary is still mapped to the unknown id. Naive Bayes hardly changes (${f(rob(nba, 0.5).mean)}). Separators remain the hardest attack even after augmentation (Table 9). The answer to RQ3 is yes, especially for sub-word models, although Naive Bayes still holds up better at the highest strength.`));

add(H2("5.5  Network size"));
const SW = ["cnn_lstm_small", "cnn_lstm_medium", "cnn_lstm_large"];
add(table("Size sweep of the word-level CNN-LSTM, clean test set, mean ± standard deviation over three seeds.",
  ["Size", "Embedding / filters / kernel / LSTM / dropout", "Parameters", "F1", "Accuracy", "Training (s)"],
  SW.map((v) => { const p = F.sweepDesc(v); return [NAMES[v], `${p.embedding_dim} / ${p.filters} / ${p.kernel_size} / ${p.lstm_units} / ${p.dropout}`, int(F.sweepParams(v)), pm2(F.sweep(v, "f1")), pm2(F.sweep(v, "accuracy")), pm2(F.sweepTime(v), 2)]; }),
  [1.4, 2.4, 1.1, 1.3, 1.3, 1.2], { numeric: [2, 3, 4, 5] }));
add(P(`As the brief encourages, a sweep compared three sizes of the word model (Table 11). A five-fold increase in parameters leaves F1 within ${f(Math.max(...SW.map((v) => F.sweep(v, "f1").mean)) - Math.min(...SW.map((v) => F.sweep(v, "f1").mean)), 3)} across sizes. That is smaller than the seed-to-seed deviation of any single size. On ${int(sp.train.messages)} training messages, capacity is not what limits the network. The small model is as good as the large one, and the medium model's larger deviation comes from its single weak seed.`));

add(H2("5.6  Error analysis"));
add(table("Selected test messages with the mean spam probability over three seeds.",
  ["Message (start)", "True", "NB", "Word", "BPE", "BPE + aug."],
  EX.map((e) => [e.text.length > 70 ? e.text.slice(0, 68) + "…" : e.text, e.label, ...e.p]),
  [4.2, 0.6, 0.6, 0.6, 0.6, 0.8], { numeric: [2, 3, 4, 5] }));
add(P(`Table 12 shows typical errors. Some spam is missed by every model because it contains no spam vocabulary: “Sorry I missed your call… I'm on 0709…” reads like ham except for a premium-rate number. Some spam is missed only by Naive Bayes, such as the “LookAtMe!” purchase notice, whose words are ordinary but whose structure the networks recognize. The word CNN-LSTM's false alarms are mostly very short, informal ham such as “Yes.. now only saw your message..”. With only a handful of tokens, a single unusual token can tip the prediction, and the strong class weighting makes this worse. In the whole test set, ${missedByAll} spam messages were missed by all three plain models. Several are dating or adult-service adverts written in a conversational tone.`));

// 6 Conclusion
add(H1("6  Conclusion"));
add(P(`**Findings.** (RQ1) On clean SMS, a hybrid CNN-LSTM does not beat a TF-IDF Naive Bayes baseline. It reaches a similar ranking quality but lower precision, trains ${Math.round(F.speedup(w))}–${Math.round(F.speedup(b))} times slower and varies with the seed. (RQ2) Sub-word tokenization preserves recall under deliberate misspellings, but alone it makes the filter flag disguised legitimate messages, so its F1 falls fastest. (RQ3) Training on obfuscated copies fixes this. The augmented BPE model is the best neural model: it matches Naive Bayes on clean data and keeps an F1 of ${f(rob(ba, 0.5).mean)} with half the words attacked. The most robust model overall, however, is still the simplest one. Its independence assumption and the number and currency cues that obfuscation leaves intact make it hard to fool.`));
add(P(`**Difficulties.** TensorFlow's missing GPU support on Windows forced a port to PyTorch. The library BPE trainer was not deterministic, so we wrote our own merge learner. Network results varied with the seed more than with the architecture, which made multi-seed reporting necessary. The tutorial named as the starting point became unavailable during the project.`));
add(P(`**Limitations.** The study uses one English dataset of about five thousand messages, collected over a decade ago. The attacks are synthetic and do not adapt to the model, unlike a real adversary. All models use a fixed 0.5 threshold; tuning it on the validation set would trade precision against recall differently. Truncating at the 95th length percentile cuts long obfuscated messages, and GPU runs are reproducible only up to cuDNN's remaining nondeterminism.`));
add(P(`**Future work.** Normalizing text before tokenization (mapping look-alike characters and removing inserted separators) would address the two strongest attacks directly. Character-level convolutions or a longer sequence limit with truncation from the middle would keep a message's call to action. Adaptive adversarial training, threshold calibration, and pre-trained sub-word models such as transformers are natural next steps, the last being outside the scope of this brief.`));

add(H2("Use of AI tools"));
add(P(`The implementation and a first draft of this report were prepared with the help of an AI coding assistant (Claude Code), directed by the author. The author checked the code, the experiments and the text, and takes responsibility for them.`));

// References
add(H1("References"));
REFS.forEach(([k, text], i) => body.push(new Paragraph({
  children: [new TextRun({ text: `[${i + 1}]`, size: 19 }), new TextRun({ text: "\t", size: 19 }), ...runs(text, { size: 19 })],
  tabStops: [{ type: TabStopType.LEFT, position: 500 }], indent: { left: 500, hanging: 500 }, spacing: { after: 80 },
})));

// Appendix
add(H1("Appendix A  Hyperparameters and reproduction"));
add(table("Hyperparameters of every variant in the full run (identical for all three seeds).",
  ["Variant", "Tokenizer", "Model hyperparameters", "Augmentation"],
  ALL.map((v) => {
    const d = desc(v), p = d.params, aug = F.R.config.variants.find((x) => x.name === v).augment;
    const tok = d.kind === "naive_bayes" ? "TF-IDF, 1–2-grams, sublinear tf" : `${d.tokenizer.kind}, vocab ${int(d.tokenizer.vocab_size)}, max_len ${d.tokenizer.max_len} (95th pct.)`;
    const hp = d.kind === "naive_bayes" ? `MultinomialNB α = ${p.alpha}` : `emb ${p.embedding_dim}, conv ${p.filters}×${p.kernel_size}, pool ${p.pool_size}, LSTM ${p.lstm_units}, dropout ${p.dropout}, Adam lr ${p.learning_rate}, batch ${p.batch_size}, ≤${p.epochs} epochs, patience ${p.patience}, class-weighted`;
    return [NAMES[v], tok, hp, aug ? `1 copy, s = ${aug.strength}` : "none"];
  }),
  [1.7, 1.9, 3.6, 1.1]));
add(P(`Common settings: split 70/10/20 with split seed ${F.R.config.split_seed}; seeds ${F.R.config.seeds.join(", ")}; obfuscation seed ${F.R.config.obfuscation.seed}; decision threshold 0.5. The configuration files are \`configs/full.toml\` and \`configs/sweep.toml\` in the repository.`));
add(table("Commands that reproduce every result (from the repository root, with uv installed).",
  ["Step", "Command"],
  [
    ["Install", "`uv sync`"],
    ["Download the dataset", "`uv run spamdet download`"],
    ["Run the tests", "`uv run pytest -q`"],
    ["Full experiment + tables and figures", "`uv run spamdet run configs/full.toml --report`"],
    ["Size sweep", "`uv run spamdet run configs/sweep.toml --report`"],
    ["Error analysis (Tables 9, 10)", "`uv run python paper/analysis.py results/full-<time>`"],
    ["Dashboard", "`uv run spamdet dashboard`, then http://localhost:8501"],
    ["Notebook", "`notebooks/reproduce.ipynb` (Open in Colab link in the README)"],
  ], [2.2, 4.6]));

// ---------------------------------------------------------------- document
const uncited = REFS.map(([k]) => k).filter((k) => !cited.has(k) && k !== "tutorial");
if (uncited.length) console.warn("references never cited:", uncited.join(", "));

const doc = new Document({
  creator: "Teișanu F. Mihai",
  title: "Robustness of a Hybrid CNN-LSTM SMS Spam Filter to Deliberate Misspellings",
  styles: {
    default: { document: { run: { font: FONT, size: SIZE }, paragraph: { spacing: { line: 276 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 28, bold: true, color: "1F3A5F" }, paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 23, bold: true, color: "1F3A5F" }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
    { reference: "numbers", levels: [{ level: 0, format: LevelFormat.NONE, text: "", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "7F7F7F" })] })] }) },
    children: body,
  }],
});

const out = path.join(__dirname, "out", "Technical-Report.docx");
fs.mkdirSync(path.dirname(out), { recursive: true });
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(out, buf);
  console.log(`${out}\nprose words (limit 5000, excluding tables, figures, captions, references): ${words}`);
});
