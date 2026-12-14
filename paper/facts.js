// Every number the report and the slides cite, read from the results records and paper/analysis.json.
// Nothing here is typed by hand: change the run below and both documents follow.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const FULL_RUN = "full-20261212-161324";
const SWEEP_RUN = "sweep-20261214-202548";

const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const R = read(`results/${FULL_RUN}/results.json`);
const S = read(`results/${SWEEP_RUN}/results.json`);
const A = read("paper/analysis.json");
if (A.run_id !== R.run_id) throw new Error(`analysis.json is for ${A.run_id}, not ${R.run_id}: rerun paper/analysis.py`);

const f = (x, d = 3) => Number(x).toFixed(d);
const int = (x) => Number(x).toLocaleString("en-US");
const pct = (x, d = 1) => `${(100 * x).toFixed(d)}%`;
const pm = (a, d = 3) => `${f(a.mean, d)} ± ${f(a.std, d)}`;

const V = R.variants;
const agg = (v, m) => V[v].aggregate.metrics[m];
const time = (v, m) => V[v].aggregate.timings[m];
const rob = (v, s, m = "f1") => V[v].aggregate.robustness.find((r) => r.strength === s).metrics[m];
const desc = (v) => V[v].seeds[0].description;
const ds = R.dataset;
const sp = ds.splits;

const NAMES = {
  naive_bayes: "Naive Bayes", cnn_lstm_word: "CNN-LSTM (word)", cnn_lstm_bpe: "CNN-LSTM (BPE)",
  naive_bayes_aug: "Naive Bayes + aug.", cnn_lstm_word_aug: "CNN-LSTM (word) + aug.", cnn_lstm_bpe_aug: "CNN-LSTM (BPE) + aug.",
  cnn_lstm_small: "small", cnn_lstm_medium: "medium (default)", cnn_lstm_large: "large",
};
const BASE = ["naive_bayes", "cnn_lstm_word", "cnn_lstm_bpe"];
const ALL = Object.keys(V);
const STRENGTHS = R.config.obfuscation.strengths;

const trainHam = sp.train.ham, trainSpam = sp.train.spam;
const raw = { messages: ds.messages + ds.duplicates_removed };
const totalSpam = sp.train.spam + sp.val.spam + sp.test.spam;

module.exports = {
  ROOT, FULL_RUN, SWEEP_RUN, R, S, A, V, f, int, pct, pm, agg, time, rob, desc, ds, sp, NAMES, BASE, ALL, STRENGTHS,
  figure: (name) => path.join(ROOT, "results", FULL_RUN, "report", "figures", `${name}.png`),
  env: R.environment,
  posWeight: trainHam / trainSpam,
  raw, totalSpam,
  speedup: (v) => time(v, "train_s").mean / time("naive_bayes", "train_s").mean,
  sweep: (v, m) => S.variants[v].aggregate.metrics[m],
  sweepTime: (v) => S.variants[v].aggregate.timings.train_s,
  sweepParams: (v) => S.variants[v].seeds[0].description.trainable_parameters,
  sweepDesc: (v) => S.variants[v].seeds[0].description.params,
  bestEpochs: (v) => V[v].seeds.map((s) => s.description.best_epoch),
  cm: (v, seed = 0) => V[v].seeds[seed].confusion_matrix, // [[TN, FP], [FN, TP]]
  testProbs: (v) => { // mean spam probability over seeds, per test message
    const seeds = V[v].seeds.map((s) => s.test_probs);
    return seeds[0].map((_, i) => seeds.reduce((acc, p) => acc + p[i], 0) / seeds.length);
  },
};
