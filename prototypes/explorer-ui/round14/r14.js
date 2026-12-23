// PROTOTYPE round 14, throwaway: round 13b plus frames on the data roles (train / validation / test), the training
// algorithm (mini-batch gradient descent with Adam) and epochs / early stopping (per-seed epochs from the full run).
// Round 13 header follows.
// PROTOTYPE round 13, throwaway: round 12's frames (formal, LaTeX-like content: one idea per frame, the formula after
// the idea with its terms explained, the workflow strip, outline, conclusions, appendix) in round 7's "D · Stage" look:
// CMU Serif text, a centred title, one large hand-drawn figure, the equation and the observation underneath.
// The user's verdict on round 12: the beamer styling was too serious; keep round 7's themes (dark board, light paper),
// keep the hand-drawn figure font, keep the content formal. Figures and data: round 10's (FIGLIB, ../fixture.js,
// ../round7/extra.js, run full-20261212-161324).
// Keys: → / Space / PageDown next step, ← / PageUp back, Home / End, A whole frame, R replay the figure,
// M next example message, T theme, [ ] figure slider, F fullscreen, H hide the prototype bar.
'use strict';
const F = window.FIXTURE, X = window.EXTRA, V = F.results.variants;
const q = new URLSearchParams(location.search);
const NS = 'http://www.w3.org/2000/svg';

const THEMES = {   // round 7's palettes; the light paper gets darker ink and colours for contrast on a projector
  dark: { bg:'#111113', ink:'#ECEAE4', mute:'#8D8C93', faint:'#2B2B31', note:'#F4D345',
    blue:'#58C4DD', teal:'#5CD0B3', green:'#83C167', yellow:'#F4D345', gold:'#F0AC5F', red:'#FC6255', purple:'#B58CD6', pink:'#E07AD0', orange:'#FF8A3D' },
  light: { bg:'#FBF9F3', ink:'#141414', mute:'#57554F', faint:'#DDD8CB', note:'#A8361A',
    blue:'#1D5F92', teal:'#127661', green:'#3A7121', yellow:'#8C6B00', gold:'#A8540D', red:'#B92E27', purple:'#653C92', pink:'#922879', orange:'#B8500E' },
};
const T = {}, C = {};
let theme = THEMES[q.get('theme')] ? q.get('theme') : (localStorage.getItem('r14-theme') || 'dark');
function applyTheme(name) {
  theme = THEMES[name] ? name : 'dark';
  for (const k of Object.keys(T)) delete T[k];
  Object.assign(T, THEMES[theme]);
  Object.assign(C, T, { tok:T.purple, emb:T.teal, conv:T.yellow, pool:T.orange, lstm:T.green, out:T.gold, nb:T.pink, spam:T.red, ham:T.blue, pos:T.teal, neg:T.pink });
  for (const k of ['bg', 'ink', 'mute', 'faint', 'note', 'tok', 'emb', 'conv', 'pool', 'lstm', 'out', 'nb', 'spam', 'ham'])
    document.documentElement.style.setProperty('--' + k, C[k]);
  document.body.classList.remove('theme-dark', 'theme-light'); document.body.classList.add('theme-' + theme);
  try { localStorage.setItem('r14-theme', theme); } catch (_) {}
}
applyTheme(theme);
const MODELS = [
  { k:'naive_bayes', name:'Naive Bayes', ck:'nb', mk:'square' },
  { k:'cnn_lstm_word', name:'CNN-LSTM, words', ck:'lstm', mk:'circle' },
  { k:'cnn_lstm_bpe', name:'CNN-LSTM, BPE', ck:'emb', mk:'tri' },
  { k:'cnn_lstm_bpe_aug', name:'CNN-LSTM, BPE + disguised training', ck:'out', mk:'diamond' },
].map(m => ({ ...m, get c() { return C[m.ck]; } }));
const MK = Object.fromEntries(MODELS.map(m => [m.k, m]));

// ---------- small helpers ----------
const fix = s => s.replace(/�/g, '£');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const pct = p => (p * 100).toFixed(p > .995 || p < .005 ? 2 : 1) + ' %';
const nf = n => n.toLocaleString('en');
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const tex = (s, display) => katex.renderToString(s, { displayMode:!!display, throwOnError:false, strict:false, trust:c => c.command === '\\htmlClass' });
const md = s => s.replace(/\$([^$]+)\$/g, (_, t) => tex(t));             // inline $…$ maths in subtitles
const cls = (c, s) => `\\htmlClass{c-${c}}{${s}}`;
// a labelled equation term: the brace and its label take the colour of the matching part of the figure
const ub = (c, body, label) => `\\underbrace{${cls(c, body)}}_{${cls(c, Array.isArray(label) ? '\\substack{' + label.join(' \\\\ ') + '}' : label)}}`;
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const mix = (a, b, t) => { const p = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const timers = new Set();
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); return id; };
const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
const mctx = document.createElement('canvas').getContext('2d');
const tw = (s, px, fam = 'CMU Typewriter') => { mctx.font = `${px}px "${fam}"`; return mctx.measureText(s).width; };
const metric = (k, st) => V[k].robustness.find(r => Math.abs(r.strength - st) < 1e-9).metrics;

// ---------- the sketch kit: rough.js shapes in SVG, deterministic seeds so redraws do not jitter ----------
function sketch(w, hh, seed0 = 11) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${w} ${hh}`); svg.classList.add('sk');
  const rc = rough.svg(svg); let seed = seed0, target = svg;
  // dark: hand-drawn (rough); light: near-crisp strokes and flat light fills, like a TikZ figure in a LaTeX article
  const opt = o => { const tk = !!T.tikz, fs0 = o.fs || 'hachure', flat = tk && fs0 === 'hachure';
    return { roughness:(o.rough ?? 1.05) * (tk ? .1 : 1), bowing:tk ? 0 : (o.bow ?? .7), stroke:o.c || T.ink, strokeWidth:(o.sw || 1.9) * (tk ? .8 : 1),
    fill:o.fill && o.fill[0] === '#' && fs0 !== 'solid' && !o.full ? mix(T.bg, o.fill, flat ? .26 : (o.fmix ?? .55)) : o.fill, fillStyle:flat ? 'solid' : fs0, hachureGap:o.gap || 6.5, hachureAngle:o.ang ?? -41, fillWeight:o.fw || 1.3,
    seed:seed++, strokeLineDash:o.dash, disableMultiStroke:tk || !!o.single, preserveVertices:!!o.pv }; };
  const put = (el, o = {}) => { if (o.cls) el.setAttribute('class', o.cls); if (o.data) Object.assign(el.dataset, o.data); if (o.op != null) el.setAttribute('opacity', o.op); (o.into || target).appendChild(el); return el; };
  const K = {
    svg, w, h:hh,
    g(o = {}) { const g = document.createElementNS(NS, 'g'); return put(g, o); },
    within(g, fn) { const t = target; target = g; try { fn(); } finally { target = t; } return g; },
    rect:(x, y, ww, hh2, o = {}) => put(rc.rectangle(x, y, ww, hh2, opt(o)), o),
    line:(x1, y1, x2, y2, o = {}) => put(rc.line(x1, y1, x2, y2, opt(o)), o),
    circle:(cx, cy, d, o = {}) => put(rc.circle(cx, cy, d, opt(o)), o),
    path:(d, o = {}) => put(rc.path(d, opt(o)), o),
    curve:(pts, o = {}) => put(rc.curve(pts, opt(o)), o),
    poly:(pts, o = {}) => put(rc.linearPath(pts, opt(o)), o),
    polygon:(pts, o = {}) => put(rc.polygon(pts, opt(o)), o),
    crisp(x, y, ww, hh2, fill, o = {}) { const r = document.createElementNS(NS, 'rect'); Object.entries({ x, y, width:ww, height:hh2, fill, rx:o.rx || 0 }).forEach(([a, v]) => r.setAttribute(a, v)); return put(r, o); },
    head(x, y, ang, o = {}) { const L = o.hl || 13, a1 = ang + Math.PI - .45, a2 = ang + Math.PI + .45;
      K.line(x, y, x + L * Math.cos(a1), y + L * Math.sin(a1), { ...o, rough:.5 }); K.line(x, y, x + L * Math.cos(a2), y + L * Math.sin(a2), { ...o, rough:.5 }); },
    arrow(x1, y1, x2, y2, o = {}) { const g = K.g(o.g || {}); K.within(g, () => { K.line(x1, y1, x2, y2, o); K.head(x2, y2, Math.atan2(y2 - y1, x2 - x1), o); }); return g; },
    carrow(x1, y1, x2, y2, bend = .25, o = {}) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
      const cx = mx - dy * bend, cy = my + dx * bend, g = K.g(o.g || {});
      K.within(g, () => { K.path(`M${x1},${y1} Q${cx},${cy} ${x2},${y2}`, { ...o, fill:undefined }); K.head(x2, y2, Math.atan2(y2 - cy, x2 - cx), o); }); return g; },
    text(x, y, s, o = {}) { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', x); t.setAttribute('y', y);
      t.setAttribute('text-anchor', o.a || 'middle'); t.setAttribute('font-size', o.fs || 22); if (o.c) t.style.fill = o.c;
      if (o.rot) t.setAttribute('transform', `rotate(${o.rot} ${x} ${y})`); if (o.it) t.setAttribute('font-style', 'italic'); if (o.b) t.setAttribute('font-weight', '700');
      const c = [o.font || '', o.mute ? 'mute' : '', o.cls || ''].join(' ').trim(); if (c) t.setAttribute('class', c);
      t.innerHTML = s; if (o.data) Object.assign(t.dataset, o.data); (o.into || target).appendChild(t); return t; },
    mark(kind, x, y, c, r = 7, o = {}) {
      const f = { fill:c, fs:'solid', c, sw:1.6, rough:.6, ...o };
      if (kind === 'circle') return K.circle(x, y, 2 * r, f);
      if (kind === 'square') return K.rect(x - r, y - r, 2 * r, 2 * r, f);
      if (kind === 'tri') return K.polygon([[x, y - r * 1.2], [x + r * 1.1, y + r * .8], [x - r * 1.1, y + r * .8]], f);
      return K.polygon([[x, y - r * 1.25], [x + r * 1.1, y], [x, y + r * 1.25], [x - r * 1.1, y]], { ...f, fill:T.bg });
    },
    axes(o) {   // hand-drawn pgfplots-style axes; returns scale functions
      const Xs = v => o.x + (v - o.xmin) / (o.xmax - o.xmin) * o.w, Ys = v => o.y + o.h - (v - o.ymin) / (o.ymax - o.ymin) * o.h;
      K.arrow(o.x, o.y + o.h, o.x + o.w + 22, o.y + o.h, { sw:1.7, rough:.7 }); K.arrow(o.x, o.y + o.h, o.x, o.y - 20, { sw:1.7, rough:.7 });
      (o.xt || []).forEach(([v, lab]) => { const x = Xs(v); K.line(x, o.y + o.h - 5, x, o.y + o.h + 5, { sw:1.4, rough:.3 }); K.text(x, o.y + o.h + 30, lab, { fs:20, mute:true }); });
      (o.yt || []).forEach(([v, lab]) => { const y = Ys(v); K.line(o.x - 5, y, o.x + 5, y, { sw:1.4, rough:.3 }); K.text(o.x - 13, y + 7, lab, { fs:20, a:'end', mute:true }); });
      if (o.xl) K.text(o.x + o.w / 2, o.y + o.h + 64, o.xl, { fs:22 });
      if (o.yl) K.text(o.x - 64, o.y + o.h / 2, o.yl, { fs:22, rot:-90 });
      return { X:Xs, Y:Ys };
    },
  };
  return K;
}
function put(fb, svg, replace = true) {
  if (replace) fb.replaceChildren(svg); else fb.append(svg);
  let b; try { b = svg.getBBox(); } catch (_) { return svg; }
  if (!b.width) return svg;
  const pad = 16, u = fb._bb && replace ? fb._bb : null;
  const x0 = Math.min(b.x, u ? u[0] : 1e9), y0 = Math.min(b.y, u ? u[1] : 1e9), x1 = Math.max(b.x + b.width, u ? u[2] : -1e9), y1 = Math.max(b.y + b.height, u ? u[3] : -1e9);
  fb._bb = [x0, y0, x1, y1]; svg.setAttribute('viewBox', `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`);
  return svg;
}
// Pocock-style "Create" animation: strokes draw themselves once, fills and text fade in behind them
function drawOn(root, dur = 1100) {
  const els = [...root.querySelectorAll('svg.sk path, svg.sk text, svg.sk rect')], n = els.length || 1;
  els.forEach((e, i) => {
    const d = (i / n) * dur * .7;
    if (e.tagName === 'path' && e.getAttribute('stroke') && e.getAttribute('stroke') !== 'none') {
      let L = 0; try { L = e.getTotalLength(); } catch (_) {}
      if (!L) return; e.style.strokeDasharray = L; e.style.strokeDashoffset = L;
      e.getBoundingClientRect(); e.style.transition = `stroke-dashoffset ${dur * .55}ms ease-out ${d}ms`; e.style.strokeDashoffset = 0;
      later(() => { e.style.strokeDasharray = ''; e.style.strokeDashoffset = ''; e.style.transition = ''; }, dur * .55 + d + 50);
    } else { e.style.opacity = 0; e.getBoundingClientRect(); e.style.transition = `opacity 450ms ease ${d + 180}ms`; e.style.opacity = '';
      later(() => e.style.transition = '', d + 700); }
  });
}
// chips laid out in rows; returns [{x,y,w}] and the total height
function flow(items, maxW, gapX, gapY, rowH) {
  let x = 0, y = 0; const out = [];
  items.forEach(w => { if (x && x + w > maxW) { x = 0; y += rowH + gapY; } out.push({ x, y, w }); x += w + gapX; });
  const rows = {}; out.forEach(p => { (rows[p.y] = rows[p.y] || []).push(p); });
  Object.values(rows).forEach(r => { const last = r[r.length - 1], off = (maxW - (last.x + last.w)) / 2; r.forEach(p => p.x += off); });   // centre each row
  return { pos:out, height:y + rowH };
}

// ---------- data access for the travelling message (switched with M, no visible selector) ----------
let msg = F.presets[q.get('msg')] ? q.get('msg') : 'Clear spam';
let filt = null;
function D() { const P = F.presets[msg], Cw = P.cnn.cnn_lstm_word, s0 = Cw.slots.findIndex(Boolean); return { P, Cw, s0, toks:Cw.slots.slice(s0), j0:Math.floor(s0 / 2) }; }
const topFilters = (Cw, s0) => Cw.conv.map((r, f) => [f, Math.max(...r.slice(s0))]).sort((a, b) => b[1] - a[1]).slice(0, 4);
const DS = F.dataset, total = DS.messages + DS.duplicates_removed, nTest = DS.splits.test.messages;
const hyper = X.variants.cnn_lstm_word.hyper, Hd = hyper.embedding_dim, Nf = hyper.filters, Ks = hyper.kernel_size, Nu = hyper.lstm_units;
const C0 = F.presets['Clear spam'].cnn.cnn_lstm_word, Tlen = C0.slots.length, Jlen = C0.pooled[0].length;
const VOCAB = { word:5000, bpe:4000 };
const posW = DS.splits.train.ham / DS.splits.train.spam;
// parameter count per layer, from the architecture (checked against the saved models' counts below)
const LAYER_PARAMS = voc => ({ embed:voc * Hd, conv:Ks * Hd * Nf + Nf, lstm:4 * (Nf * Nu + Nu * Nu + 2 * Nu), dense:Nu + 1 });
const sumP = o => Object.values(o).reduce((a, b) => a + b, 0);
if (sumP(LAYER_PARAMS(VOCAB.word)) !== X.variants.cnn_lstm_word.params || sumP(LAYER_PARAMS(VOCAB.bpe)) !== X.variants.cnn_lstm_bpe.params) console.warn('parameter count mismatch');
const PW = LAYER_PARAMS(VOCAB.word);
const FIGLIB = [
{ id:'title', title:'Overview', titlePage:true },
{ id:'project', title:'Project', at:null,
  lead:['<b>Task</b>: decide for each SMS whether it is spam or a legitimate message.',
    '<b>Starting point</b>: a Keras text-classification tutorial (word tokens, embedding, sigmoid output), rebuilt in PyTorch as a hybrid convolutional-recurrent network.'],
  eq:null,
  fig(x) { projectTable(x.fb); x.note(`Every model is trained three times (seeds 0, 1, 2) and scored once on the same held-out test set.`, null, true); } },
{ id:'stack', title:'Technology stack', at:null,
  lead:['The Keras/TensorFlow tutorial model was ported to <b>PyTorch</b>, because TensorFlow has no GPU support on native Windows.',
    'One <b>configuration file</b> fixes the data split, the models and the seeds; each run writes one <b>results file</b>, which the report, the notebook and the dashboard all read.'],
  eq:null,
  fig(x) { stackTable(x.fb); x.note('Every number in this presentation is read from the results file of one run.', null, true); } },
{ id:'data', title:'Data', at:null,
  lead:[`<b>Dataset</b>: the UCI SMS Spam Collection, ${nf(total)} labelled messages; ${DS.duplicates_removed} duplicates are removed, leaving ${nf(DS.messages)}.`,
    `<b>Stratified split</b> with a fixed seed: ${nf(DS.splits.train.messages)} messages for training, ${nf(DS.splits.val.messages)} for validation (when to stop training) and ${nf(nTest)} for the final test.`,
    `<b>Class imbalance</b>: only ${((DS.splits.train.spam + DS.splits.val.spam + DS.splits.test.spam) / DS.messages * 100).toFixed(1)} % of messages are spam, so models are compared by F$_1$, the harmonic mean of precision and recall, rather than by accuracy.`],
  eq:`F_1 = \\frac{2\\,${ub('spam', 'P', '\\text{precision}')}\\;${ub('spam', 'R', '\\text{recall}')}}{P + R}`,
  fig(x) {
    const S = DS.splits, K = sketch(1380, 420), mx = S.train.messages;
    K.text(300, 26, '(a) stratified split', { fs:22, mute:true });
    [['train', 'training'], ['val', 'validation'], ['test', 'test']].forEach(([k, nm], i) => {
      const y = 62 + i * 82, w = S[k].messages / mx * 380, ws = w * S[k].spam_ratio;
      K.text(150, y + 33, nm, { a:'end', fs:24 });
      K.rect(170, y, w - ws, 48, { c:C.ham, fill:C.ham, gap:8 }); K.rect(170 + w - ws, y, ws, 48, { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:6 });
      K.text(186 + w, y + 33, nf(S[k].messages), { a:'start', fs:23 });
    });
    K.rect(170, 330, 30, 22, { c:C.ham, fill:C.ham, gap:6 }); K.text(210, 349, 'ham', { a:'start', fs:22 });
    K.rect(290, 330, 30, 22, { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:5 }); K.text(330, 349, 'spam', { a:'start', fs:22 });
    const H = DS.length_histogram, e = H.bin_edges_words, th = H.ham.reduce((a, b) => a + b), ts = H.spam.reduce((a, b) => a + b);
    const ax = K.axes({ x:790, y:50, w:540, h:270, xmin:0, xmax:55, ymin:0, ymax:.6, xt:[0, 10, 20, 30, 40, 50].map(v => [v, v]), yt:[.2, .4, .6].map(v => [v, v * 100 + '%']), xl:'length (words)', yl:'share of class' });
    K.text(1060, 26, '(b) length distribution per class', { fs:22, mute:true });
    let peak = 0; H.spam.forEach((c, i) => { if (c > H.spam[peak]) peak = i; });
    H.ham.forEach((c, i) => { const x0 = ax.X(e[i]) + 3, w = (ax.X(e[i + 1]) - ax.X(e[i])) / 2 - 3, g = K.g({ cls:'hov bin', data:{ i } });
      K.within(g, () => { if (c) K.rect(x0, ax.Y(c / th), w, ax.Y(0) - ax.Y(c / th), { c:C.ham, fill:C.ham, gap:5, sw:1.5 });
        if (H.spam[i]) K.rect(x0 + w, ax.Y(H.spam[i] / ts), w, ax.Y(0) - ax.Y(H.spam[i] / ts), { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:5, sw:1.5 });
        K.crisp(x0, ax.Y(.6), 2 * w, ax.Y(0) - ax.Y(.6), 'transparent'); }); });
    put(x.fb, K.svg, false);
    const L = DS.length, o0 = `Median length: spam ${L.spam.words.p50} words, ham ${L.ham.words.p50}. The 95th percentile of training lengths fixes the sequence length T = ${Tlen}.`;
    const anchor = { svg:K.svg, x:ax.X((e[peak] + e[peak + 1]) / 2) + 10, y:ax.Y(H.spam[peak] / ts) };
    x.note(o0, anchor, true);
    K.svg.querySelectorAll('.bin').forEach(g => { const i = +g.dataset.i;
      g.onmouseenter = () => x.note(`${e[i]}–${e[i + 1]} words: ${H.ham[i]} ham (${(H.ham[i] / th * 100).toFixed(1)} %), ${H.spam[i]} spam (${(H.spam[i] / ts * 100).toFixed(1)} %).`, { svg:K.svg });
      g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'arch', title:'Architecture', at:'all',
  lead:['<b>Convolution</b> detects short local word patterns; <b>max-pooling</b> keeps the stronger response of each pair of neighbouring positions.',
    'The <b>LSTM</b> (long short-term memory) reads the pooled sequence in order; one <b>output unit</b> with a sigmoid gives the probability of spam.',
    `${nf(X.variants.cnn_lstm_word.params)} trainable parameters with word tokens, ${nf(X.variants.cnn_lstm_bpe.params)} with sub-words. The baseline uses TF-IDF features and Naive Bayes instead.`],
  eq:null,
  fig(x) { archFigure(x.fb); x.note(`The embedding holds ${Math.round(PW.embed / sumP(PW) * 100)} % of the parameters; the convolution, the LSTM and the output unit together hold ${nf(PW.conv + PW.lstm + PW.dense)}. Click a layer to open its page.`, null, true); } },
{ id:'tokens', title:'Tokenizer', at:'tokens',
  lead:[`<b>Tokenizer</b>: the text is lower-cased and split into words; each word becomes its rank in a ${nf(VOCAB.word)}-word vocabulary built from the training split.`,
    '<b>Out-of-vocabulary</b> words share the id 1 (UNK, unknown).',
    `<b>Padding</b>: zeros on the left bring every message to the same length, T = ${Tlen} (the 95th percentile of training lengths).`],
  eq:`${cls('tok', '\\mathbf{x}')} = \\big(${ub('mute', '0, \\dots, 0', '\\text{left padding}')},\\; ${ub('tok', 'x_{s}, \\dots, x_{T}', '\\text{token ids}')}\\big), \\qquad x_t \\in \\{0,\\; ${ub('spam', '1', '\\text{UNK}')},\\; 2, \\dots, ${VOCAB.word - 1}\\}`,
  fig(x) {
    const { P, s0 } = D(), tk = P.tokens.cnn_lstm_word.tokens, txt = fix(P.text), W = 1040, K = sketch(1080, 500);
    const pieces = []; let last = 0; tk.forEach((t, i) => { if (t.start > last) pieces.push([txt.slice(last, t.start), -1]); pieces.push([txt.slice(t.start, t.end), i]); last = t.end; }); if (last < txt.length) pieces.push([txt.slice(last), -1]);
    const fs = 27, lines = [[]]; let lx = 0;
    pieces.forEach(([s, i]) => { const w = tw(s, fs); if (lx + w > W - 60 && i >= 0) { lines.push([]); lx = 0; } lines[lines.length - 1].push([s, i]); lx += w; });
    K.rect(10, 8, W + 20, lines.length * 40 + 26, { c:T.mute, sw:1.5, rough:.8 });
    lines.forEach((ln, r) => { const t = K.text(40, 48 + r * 40, '', { a:'start', fs, font:'tt' });
      t.innerHTML = ln.map(([s, i]) => `<tspan${i >= 0 ? ` data-i="${i}"` : ''}>${esc(s).replace(/ /g, '&#160;')}</tspan>`).join(''); });
    const y0 = lines.length * 40 + 60;
    K.arrow(W / 2 + 20, y0, W / 2 + 20, y0 + 48, { sw:2 });
    const cf = 25, items = [{ pad:true, text:`0 × ${s0}`, lab:'padding' }, ...tk.map((t, i) => ({ ...t, i, lab:t.known ? String(t.id) : 'UNK = 1' }))];
    const ws = items.map(it => Math.max(tw(it.text, cf) + 28, tw(it.lab, 19, 'Excalifont') + 10));
    const fl = flow(ws, W, 16, 34, 52), cy0 = y0 + 76;
    items.forEach((it, k) => { const p = fl.pos[k], g = K.g({ cls:it.pad ? '' : 'hov chip', data:it.pad ? {} : { i:it.i } });
      K.within(g, () => {
        const col = it.pad ? T.mute : it.known ? C.tok : C.spam;
        K.rect(20 + p.x, cy0 + p.y, p.w, 44, { c:col, fill:it.pad || !it.known ? undefined : col, gap:9, fw:1, dash:it.pad || !it.known ? [7, 5] : undefined, sw:it.known ? 1.9 : 2.2 });
        K.text(20 + p.x + p.w / 2, cy0 + p.y + 30, esc(it.text), { fs:cf, font:'tt' });
        K.text(20 + p.x + p.w / 2, cy0 + p.y + 70, esc(it.lab), { fs:19, c:it.pad ? T.mute : it.known ? T.mute : C.spam });
      }); });
    put(x.fb, K.svg, false);
    const unk = tk.filter(t => !t.known).map(t => t.text);
    const o0 = `${tk.length} tokens and ${s0} padding positions; ` + (unk.length ? `${unk.length} out of vocabulary (<span class="tt">${esc(unk.join(', '))}</span>), so ${unk.length > 1 ? 'their embeddings are' : 'its embedding is'} the UNK row.` : 'none is out of vocabulary.');
    x.note(o0, null, true);
    K.svg.querySelectorAll('.chip').forEach(g => { const i = +g.dataset.i, t = tk[i], span = K.svg.querySelector(`tspan[data-i="${i}"]`);
      g.onmouseenter = () => { if (span) { span.style.fill = t.known ? C.tok : C.spam; span.setAttribute('text-decoration', 'underline'); }
        x.note(`<span class="tt">${esc(t.text)}</span> → ` + (t.known ? `id ${t.id}: the ${ord(t.id - 1)} most frequent word of the training split.` : 'not in the vocabulary: id 1 (UNK).')); };
      g.onmouseleave = () => { if (span) { span.style.fill = ''; span.removeAttribute('text-decoration'); } x.note(o0, null, true); }; });
  }},
{ id:'embed', title:'Embedding', at:'embed',
  lead:[`<b>Embedding</b>: a learned lookup table; token id $x_t$ selects row $x_t$ of the matrix $E$, a vector of ${Hd} numbers.`,
    'The rows start random and are learned from the classification loss alone; no pre-trained word vectors are used.',
    `The table holds ${nf(PW.embed)} parameters, ${Math.round(PW.embed / sumP(PW) * 100)} % of the network.`],
  eq:`${ub('emb', '\\mathbf{e}_t', '\\in\\, \\mathbb{R}^{' + Hd + '}')} = ${ub('emb', 'E', ['\\text{embedding matrix}', '\\in \\mathbb{R}^{' + VOCAB.word + ' \\times ' + Hd + '}'])}\\,\\big[\\, ${ub('tok', 'x_t', '\\text{token id}')} \\,\\big]`,
  fig(x) {
    const { Cw, s0, toks } = D(), rows = Cw.embedding.slice(s0), n = rows.length, mx = Math.max(...rows.flat().map(Math.abs)), nd = rows[0].length;
    const lw = 250, cw = 36, rh = 30, top = 56, K = sketch(lw + nd * cw + 200, top + n * rh + 20);
    K.path(`M${lw},${top - 12} q0,-12 12,-12 L${lw + nd / 2 * cw - 10},${top - 24} q10,0 10,-10 q0,10 10,10 L${lw + nd * cw - 12},${top - 24} q12,0 12,12`, { sw:1.6, c:T.mute, rough:.6 });
    K.text(lw + nd / 2 * cw, top - 42, `dimensions 1–${nd} of ${Hd}`, { fs:21, mute:true });
    K.text(lw + nd * cw + 34, top - 14, 'cos', { fs:21, mute:true, a:'start' });
    rows.forEach((r, i) => { const y = top + i * rh, g = K.g({ cls:'hov er', data:{ i } });
      K.within(g, () => {
        K.text(lw - 16, y + 22, esc(toks[i].text), { a:'end', fs:Math.min(23, (lw - 24) / Math.max(1, toks[i].text.length) / .55), font:'tt', c:toks[i].known ? T.ink : C.spam });
        r.forEach((v, k) => { const a = Math.min(1, Math.abs(v) / mx * 1.4); K.crisp(lw + k * cw + 1.5, y + 1.5, cw - 3, rh - 3, mix(T.bg, v >= 0 ? C.pos : C.neg, a), { rx:3 }); });
        K.text(lw + nd * cw + 34, y + 22, '', { fs:21, a:'start', cls:'cos' });
      }); });
    K.rect(lw - 4, top - 4, nd * cw + 8, n * rh + 8, { c:C.emb, sw:2, rough:1 });
    put(x.fb, K.svg, false);
    const o0 = `${n} rows $\\mathbf{e}_t$ (teal positive, pink negative); the ${s0} padding rows are zero. Hover a token: cosine similarity to the other rows.`;
    x.note(md(o0), null, true);
    const norm = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0)), cos = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0) / (norm(a) * norm(b) + 1e-9);
    const gs = [...K.svg.querySelectorAll('.er')];
    gs.forEach(g => { const i = +g.dataset.i; g.onmouseenter = () => { let best = [-2, -1];
        gs.forEach((o, j) => { const c = cos(rows[i], rows[j]); o.querySelector('.cos').textContent = j === i ? '—' : c.toFixed(2); o.style.opacity = j === i ? 1 : .3 + .7 * Math.max(0, c); if (j !== i && c > best[0] && toks[j].text !== toks[i].text) best = [c, j]; });
        x.note(best[1] >= 0 ? `Nearest row to <span class="tt">${esc(toks[i].text)}</span> in this message: <span class="tt">${esc(toks[best[1]].text)}</span> (cosine ${best[0].toFixed(2)}, first ${nd} dimensions).` : md(o0)); };
      g.onmouseleave = () => { gs.forEach(o => { o.style.opacity = ''; o.querySelector('.cos').textContent = ''; }); x.note(md(o0), null, true); }; });
  }},
{ id:'conv', title:'Convolution', at:'conv',
  lead:[`<b>Convolution</b>: each of ${Nf} filters (kernels) is a learned ${Ks}×${Hd} weight pattern that slides along the sequence one position at a time.`,
    `At every position the filter scores how well the ${Ks} neighbouring embeddings match its pattern: a learned ${Ks}-word feature.`,
    `<b>ReLU</b> (rectified linear unit) sets negative scores to zero. The result is a ${Tlen}×${Nf} feature map.`],
  eq:`${ub('conv', 'c^{(k)}_t', ['\\text{feature map}', '\\text{channel } k'])} = \\mathrm{ReLU}\\Big(\\sum_{\\tau=-2}^{2} ${ub('conv', 'W^{(k)}_{\\tau}', ['\\text{kernel}', '\\in \\mathbb{R}^{' + Ks + '\\times' + Hd + '}'])} \\cdot ${ub('emb', '\\mathbf{e}_{t+\\tau}', ['\\text{receptive}', '\\text{field}'])} + b^{(k)}\\Big), \\quad k = 1, \\dots, ${Nf}`,
  fig(x) {
    const { Cw, s0, toks } = D(), tops = topFilters(Cw, s0); if (filt === null || !tops.some(t => t[0] === filt)) filt = tops[0][0];
    const n = toks.length, W = 1300, L = 60, cw = W / n; let t = 0, sweep = false;
    const best = () => { const r = Cw.conv[filt].slice(s0); return r.indexOf(Math.max(...r)); };
    const draw = () => {
      const r = Cw.conv[filt].slice(s0), mx = Math.max(...r, 1e-6), K = sketch(1380, 520, 31);
      const a = Math.max(0, t - 2), b = Math.min(n - 1, t + 2);
      toks.forEach((tk, i) => { const cx = L + i * cw + cw / 2, inW = i >= a && i <= b;
        K.text(cx + 4, 118, esc(tk.text), { fs:Math.min(22, 150 / Math.max(3, tk.text.length) * 1.4), font:'tt', rot:-38, a:'start', c:tk.known ? (inW ? T.ink : T.mute) : C.spam });
        K.rect(cx - cw / 2 + 4, 130, cw - 8, 34, { c:inW ? C.emb : T.mute, fill:inW ? C.emb : undefined, gap:5, sw:inW ? 2 : 1.3, dash:tk.known ? undefined : [5, 4], rough:.8 }); });
      K.rect(L + a * cw - 2, 122, (b - a + 1) * cw + 4, 50, { c:C.conv, sw:3.2, rough:1.2 });
      K.text(L + a * cw + (b - a + 1) * cw / 2, 205, `filter k = ${filt}`, { fs:21, c:C.conv });
      const ax = K.axes({ x:L, y:250, w:W, h:200, xmin:0, xmax:n, ymin:0, ymax:mx * 1.15, yt:[[0, '0'], [mx, mx.toFixed(1)]] });
      K.text(L - 40, 360, `c<tspan font-size="16" dy="7">t</tspan>`, { fs:26, it:true, font:'serif' });
      r.forEach((v, i) => { if (sweep && i > t) return; if (v <= 0) { K.line(ax.X(i) + cw * .2, ax.Y(0) - 1, ax.X(i) + cw * .8, ax.Y(0) - 1, { c:T.mute, sw:1.4, rough:.3 }); return; }
        K.rect(ax.X(i) + cw * .2, ax.Y(v), cw * .6, ax.Y(0) - ax.Y(v), { c:C.conv, fill:C.conv, fs:i === t ? 'solid' : 'hachure', gap:5, sw:1.6, rough:.8 }); });
      K.line(ax.X(t + .5), 216, ax.X(t + .5), ax.Y(r[t]) - 4, { dash:[4, 6], c:T.mute, sw:1.4, rough:.3 });
      K.text(ax.X(t + .5) + cw * .45 + 8, ax.Y(r[t]) - 10, r[t].toFixed(2), { fs:24, a:'start', c:C.conv });
      put(x.fb, K.svg);
      const win = toks.slice(a, b + 1).map(z => z.text).join(' '), zero = r.filter(v => v <= 0).length;
      x.note(`Filter ${filt} on <span class="tt">${esc(win)}</span>: c = ${r[t].toFixed(2)}` + (t === best() ? `, its maximum over this message; ReLU zeroes ${zero} of ${n} positions.` : '.'), { svg:K.svg });
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = n - 1; sl.value = 0; sl.oninput = () => { t = +sl.value; sweep = false; draw(); };
    const fs = h('select'); tops.forEach(([f, m]) => fs.append(new Option(`filter ${f} (max ${m.toFixed(2)})`, f, false, f === filt))); fs.onchange = () => { filt = +fs.value; t = best(); sl.value = t; draw(); fs.blur(); };
    const pb = h('button', null, 'slide once');
    const play = () => { pb.disabled = true; sweep = true; for (let i = 0; i < n; i++) later(() => { t = i; sl.value = i; draw(); if (i === n - 1) later(() => { sweep = false; t = best(); sl.value = t; draw(); pb.disabled = false; }, 500); }, i * 200); };
    pb.onclick = play; x.slider = d => { t = Math.max(0, Math.min(n - 1, t + d)); sl.value = t; sweep = false; draw(); };
    x.ctl.append(h('span', 'lab', 'position t'), sl, fs, pb);
    t = best(); draw();
    return { play, end:() => { t = best(); sl.value = t; sweep = false; draw(); } };
  }},
{ id:'pool', title:'Max-pooling', at:'pool',
  lead:['<b>Max-pooling</b>: of each pair of neighbouring positions, only the larger value is kept, separately for every filter.',
    `The sequence shrinks from ${Tlen} to ${Jlen} steps, and a pattern shifted by one position gives the same result.`,
    'The layer has no parameters to learn.'],
  eq:`${ub('pool', 'm^{(k)}_j', 'j = 1, \\dots, ' + Jlen)} = \\max\\!\\big(${ub('conv', 'c^{(k)}_{2j-1},\\; c^{(k)}_{2j}', '\\text{window 2, stride 2}')}\\big)`,
  fig(x) {
    const { Cw, s0, j0 } = D(), tops = topFilters(Cw, s0); if (filt === null) filt = tops[0][0];
    const J = Cw.pooled[filt].length - j0, L = 40, cw = 1300 / (2 * J), K = sketch(1380, 470), fsz = Math.min(22, cw * .5);
    let jmax = 0;
    for (let jj = 0; jj < J; jj++) { const j = j0 + jj; if (Cw.pooled[filt][j] > Cw.pooled[filt][j0 + jmax]) jmax = jj;
      [2 * j, 2 * j + 1].forEach((sl, u) => { if (sl >= Cw.slots.length) return; const cx = L + (2 * jj + u) * cw + cw / 2, tk = Cw.slots[sl], win = sl === Cw.pool_from[filt][j];
        if (tk) K.text(cx + 2, 104, esc(tk.text), { fs:Math.min(21, fsz * 1.1), font:'tt', rot:-38, a:'start', c:T.mute });
        K.rect(cx - cw / 2 + 3, 118, cw - 6, 44, { c:tk ? (win ? C.conv : T.mute) : T.faint, sw:win ? 2.4 : 1.2, dash:tk ? undefined : [4, 4], rough:.7 });
        K.text(cx, 147, tk ? Cw.conv[filt][sl].toFixed(1) : '–', { fs:fsz, c:tk ? (win ? T.ink : T.mute) : T.mute });
        const tx = L + (2 * jj + 1) * cw;
        if (tk) K.arrow(cx, 168, tx + (u ? 6 : -6), 254, { c:win ? C.pool : T.faint, sw:win ? 2 : 1.2, dash:win ? undefined : [5, 5], rough:.6, hl:10 }); });
      const g = K.g({ cls:'hov pj', data:{ j:jj } });
      K.within(g, () => { K.rect(L + 2 * jj * cw + 6, 262, 2 * cw - 12, 50, { c:C.pool, fill:C.pool, gap:6, sw:2 }); K.text(L + (2 * jj + 1) * cw, 296, Cw.pooled[filt][j].toFixed(2), { fs:Math.min(24, cw * .55) }); }); }
    K.text(L + 650, 370, `channel k = ${filt}: ${2 * J} positions → ${J} pooled steps (padding omitted)`, { fs:22, mute:true });
    put(x.fb, K.svg, false);
    const anchor = { svg:K.svg, x:L + (2 * jmax + 1) * cw, y:318 };
    const o0 = `Channel ${filt}: ${2 * J} activations become ${J}; the maximum, ${Math.max(...Cw.pooled[filt]).toFixed(2)}, passes to the LSTM unchanged.`;
    x.note(o0, anchor, true);
    K.svg.querySelectorAll('.pj').forEach(g => { const j = j0 + +g.dataset.j; g.onmouseenter = () => { const w = Cw.slots[Cw.pool_from[filt][j]]; x.note(`m<sub>${j + 1}</sub> = ${Cw.pooled[filt][j].toFixed(2)}, taken from the position of <span class="tt">${esc(w ? w.text : 'pad')}</span>.`, { svg:K.svg }); }; g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'lstm', title:'LSTM', at:'lstm',
  lead:[`<b>LSTM</b> (long short-term memory): ${Nu} recurrent units read the ${Jlen} pooled vectors in order and keep a memory, the cell state $\\mathbf{c}_t$.`,
    '<b>Gates</b> with values between 0 and 1 decide at every step what to forget, what to write and what to output.',
    'Only the final state $\\mathbf{h}_T$ is passed on; the plot applies the output layer to every intermediate state.'],
  eq:`${cls('lstm', '\\mathbf{c}_t')} = ${ub('lstm', '\\mathbf{f}_t', '\\text{forget gate}')} \\odot ${cls('lstm', '\\mathbf{c}_{t-1}')} + ${ub('lstm', '\\mathbf{i}_t', '\\text{input gate}')} \\odot ${ub('lstm', '\\tilde{\\mathbf{c}}_t', '\\text{candidate}')}, \\qquad ${cls('lstm', '\\mathbf{h}_t')} = ${ub('lstm', '\\mathbf{o}_t', '\\text{output gate}')} \\odot \\tanh(${cls('lstm', '\\mathbf{c}_t')})`,
  fig(x) {
    const { Cw, j0 } = D(), ys = Cw.readout.slice(j0), J = ys.length, G = Cw.lstm, mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const labs = ys.map((_, k) => [2 * (j0 + k), 2 * (j0 + k) + 1].map(s => Cw.slots[s]).filter(Boolean).map(t => t.text).join(' '));
    const L = 80, W = 1260, cw = W / J; let t = J - 1, upto = J - 1;
    const draw = () => {
      const K = sketch(1380, 560, 51), bw = Math.min(96, cw - 20);
      K.line(L, 30, L + W, 30, { c:C.lstm, sw:3, rough:.8 }); K.text(L + W + 14, 38, 'c', { fs:28, it:true, font:'serif', a:'start', c:C.lstm });
      for (let k = 0; k < J; k++) { const cx = L + k * cw + cw / 2, on = k === t, vis = k <= upto, g = K.g({ cls:'hov lc', data:{ k }, op:vis ? 1 : .22 });
        K.within(g, () => { K.line(cx, 30, cx, 58, { c:C.lstm, sw:1.6, rough:.4 });
          K.rect(cx - bw / 2, 58, bw, 52, { c:C.lstm, fill:C.lstm, fs:on ? 'solid' : 'hachure', gap:6, sw:on ? 3 : 1.8 });
          K.text(cx, 92, `t=${j0 + k + 1}`, { fs:Math.min(21, bw * .26), c:on ? T.bg : T.ink });
          K.text(cx - bw / 2 + 4, 134, esc(labs[k]), { fs:Math.min(20, cw * .4), font:'tt', rot:28, a:'start', c:T.mute }); });
        if (k < J - 1) K.arrow(cx + bw / 2 + 2, 84, cx + cw - bw / 2 - 4, 84, { sw:1.4, rough:.5, hl:9 }); }
      const ax = K.axes({ x:L, y:290, w:W, h:220, xmin:0, xmax:J, ymin:0, ymax:1, yt:[[0, '0'], [.5, '0.5'], [1, '1']] });
      K.line(L, ax.Y(.5), L + W, ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 }); K.text(L + W - 6, ax.Y(.5) - 12, 'decision threshold', { fs:20, a:'end', mute:true });
      K.text(L - 84, ax.Y(.5) + 8, 'σ(wᵀh<tspan font-size="15" dy="6">t</tspan><tspan dy="-6">+b)</tspan>', { fs:22, font:'serif', rot:-90 });
      const pts = ys.slice(0, upto + 1).map((v, k) => [ax.X(k + .5), ax.Y(v)]);
      if (pts.length > 1) K.poly(pts, { sw:2.2, rough:.6 });
      pts.forEach(([px, py], k) => K.mark('circle', px, py, ys[k] >= .5 ? C.spam : C.ham, k === t ? 9 : 6));
      K.line(ax.X(t + .5), ax.Y(ys[t]) + 10, ax.X(t + .5), ax.Y(0), { dash:[3, 5], sw:1.2, c:T.mute, rough:.2 });
      K.text(ax.X(t + .5) + 14, ax.Y(ys[t]) - 14, pct(ys[t]), { a:'start', fs:23, c:ys[t] >= .5 ? C.spam : C.ham });
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.lc').forEach(g => g.onclick = () => { t = +g.dataset.k; upto = Math.max(upto, t); sl.value = t; draw(); });
      const j = j0 + t;
      x.note(`t = ${j + 1} (<span class="tt">${esc(labs[t])}</span>): mean forget gate ${mean(G.forget[j]).toFixed(2)}, input gate ${mean(G.input[j]).toFixed(2)}, output gate ${mean(G.output[j]).toFixed(2)} over ${Nu} units; probe ${pct(ys[t])}.`,
        { svg:K.svg }, t === J - 1);
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = J - 1; sl.value = t; sl.oninput = () => { t = +sl.value; upto = Math.max(upto, t); draw(); };
    const pb = h('button', null, 'read once');
    const play = () => { pb.disabled = true; for (let k = 0; k < J; k++) later(() => { t = upto = k; sl.value = k; draw(); if (k === J - 1) pb.disabled = false; }, k * 360); };
    pb.onclick = play; x.slider = d => { t = Math.max(0, Math.min(J - 1, t + d)); upto = Math.max(upto, t); sl.value = t; draw(); };
    x.ctl.append(h('span', 'lab', 'step t'), sl, pb);
    draw();
    return { play, end:() => { t = upto = J - 1; sl.value = t; draw(); } };
  }},
{ id:'dense', title:'Output layer', at:'dense',
  lead:[`<b>Dropout</b>: during training only, ${hyper.dropout * 100} % of the ${Nu} values are set to zero at random, to reduce over-fitting.`,
    `<b>Output unit</b>: a weighted sum of the ${Nu} final LSTM values plus a bias gives the score (logit) $z$.`,
    '<b>Sigmoid</b>: $\\hat y = \\sigma(z)$ turns the score into a probability; above 0.5 the message is labelled spam.'],
  eq:`${ub('out', '\\hat y', 'P(\\text{spam} \\mid \\mathbf{x})')} = \\sigma(z), \\qquad z = ${ub('out', '\\mathbf{w}^{\\top}', ['\\text{weights}', '\\in \\mathbb{R}^{' + Nu + '}'])}\\, ${ub('lstm', '\\mathbf{h}_T', ['\\text{last hidden}', '\\text{state}'])} + b`,
  fig(x) {
    const { Cw } = D(), push = Cw.neuron_push, hT = Cw.lstm.hidden[Cw.lstm.hidden.length - 1], w = Cw.out_weight, b = Cw.out_bias, z = Cw.logit, p = Cw.prob;
    const order = push.map((v, i) => [v, i]).sort((a, c) => c[0] - a[0]), mx = Math.max(...push.map(Math.abs), .05);
    const K = sketch(1380, 470, 61), x0 = 40, bw = 11, y0 = 210, sc = 150 / mx;
    K.text(x0 + 32 * bw, 18, `(a) contributions w<tspan font-size="15" dy="6">i</tspan><tspan dy="-6"> h</tspan><tspan font-size="15" dy="6">T,i</tspan><tspan dy="-6"> of the ${Nu} units, sorted</tspan>`, { fs:22, mute:true });
    K.line(x0 - 6, y0, x0 + Nu * bw + 6, y0, { c:T.mute, sw:1.4, rough:.3 });
    order.forEach(([v, i], k) => { const g = K.g({ cls:'hov du', data:{ i } }), col = v >= 0 ? C.spam : C.ham;
      K.within(g, () => { const hh = Math.max(1.5, Math.abs(v) * sc); K.rect(x0 + k * bw + 1, v >= 0 ? y0 - hh : y0, bw - 2, hh, { c:col, fill:col, fs:'solid', sw:1, rough:.5 });
        K.crisp(x0 + k * bw, y0 - 160, bw, 320, 'transparent'); }); });
    const sp = push.reduce((a, c) => a + c, 0);
    K.text(x0 + 32 * bw, 400, `Σ w<tspan font-size="15" dy="6">i</tspan><tspan dy="-6"> h</tspan><tspan font-size="15" dy="6">T,i</tspan><tspan dy="-6"> = ${sp.toFixed(2)},  b = ${b.toFixed(2)},  z = ${z.toFixed(2)}</tspan>`, { fs:24 });
    const ax = K.axes({ x:870, y:50, w:440, h:300, xmin:-8, xmax:8, ymin:0, ymax:1, xt:[-8, -4, 0, 4, 8].map(v => [v, v]), yt:[[.5, '0.5'], [1, '1']], xl:'logit z', yl:'ŷ = σ(z)' });
    K.text(1090, 18, '(b) sigmoid', { fs:22, mute:true });
    K.line(ax.X(-8), ax.Y(.5), ax.X(8), ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 });
    const pts = []; for (let v = -8; v <= 8.001; v += .5) pts.push([ax.X(v), ax.Y(1 / (1 + Math.exp(-v)))]); K.curve(pts, { sw:2.6, rough:.5, c:C.out });
    const zc = Math.max(-7.8, Math.min(7.8, z));
    K.line(ax.X(zc), ax.Y(p) + 10, ax.X(zc), ax.Y(0), { dash:[3, 5], c:C.out, sw:1.5, rough:.2 }); K.mark('circle', ax.X(zc), ax.Y(p), p >= .5 ? C.spam : C.ham, 10);
    K.text(ax.X(zc) + 18, ax.Y(p) + (z > 0 ? 40 : -18), pct(p), { a:'start', fs:24, c:p >= .5 ? C.spam : C.ham });
    put(x.fb, K.svg, false);
    const top = order.slice(0, 8).reduce((a, c) => a + c[0], 0), pos = push.filter(v => v > 0).reduce((a, c) => a + c, 0);
    const o0 = `z = ${z.toFixed(2)}, ŷ = ${pct(p)}: <b>${p >= .5 ? 'spam' : 'ham'}</b>. ` + (z > 0 ? `The 8 largest units give ${Math.round(top / pos * 100)} % of the positive evidence.` : `${push.filter(v => v < 0).length} of ${Nu} units push towards ham.`);
    x.note(o0, null, true);
    K.svg.querySelectorAll('.du').forEach(g => { const i = +g.dataset.i; g.onmouseenter = () => x.note(`Unit ${i}: w = ${w[i].toFixed(3)}, h<sub>T</sub> = ${hT[i].toFixed(3)}, contribution ${push[i] >= 0 ? '+' : '−'}${Math.abs(push[i]).toFixed(3)}.`); g.onmouseleave = () => x.note(o0, null, true); });
  }},
{ id:'setup', title:'Training setup', at:'all',
  lead:['<b>Supervised training</b>: backpropagation adjusts all weights to minimise the loss on the training split, one mini-batch at a time.',
    '<b>Validation</b> decides when to stop; the <b>test</b> split is used once, for the final scores.'],
  eq:null,
  fig(x) { setupTable(x.fb); x.note(`Early stopping ends every run within a few epochs, in seconds on the GPU.`, null, true); } },
{ id:'training', title:'Training curves', at:'all',
  lead:['<b>Loss</b>: class-weighted binary cross-entropy, on the training split (dashed) and the validation split (solid).',
    '<b>Early stopping</b> keeps the epoch with the lowest validation loss (vertical line); the shaded epochs are discarded.'],
  eq:`\\mathcal{L} = -\\frac{1}{N} \\sum_{i=1}^{N} \\Big[\\, ${ub('spam', '\\alpha', ['\\texttt{pos\\_weight}', DS.splits.train.ham + '/' + DS.splits.train.spam + ' \\approx ' + posW.toFixed(1)])}\\, y_i \\log ${cls('out', '\\sigma(z_i)')} + (1 - y_i) \\log\\big(1 - ${cls('out', '\\sigma(z_i)')}\\big) \\Big]`,
  fig(x) {
    let mk = x.state.trainModel || 'cnn_lstm_word';
    const draw = () => {
      const Hs = V[mk].history, n = Hs.length, best = Hs.reduce((b, e, i) => e.val_loss < Hs[b].val_loss ? i : b, 0), K = sketch(1380, 440, 71), c = MK[mk].c;
      const mxL = Math.max(...Hs.flatMap(e => [e.train_loss, e.val_loss])) * 1.1;
      const a = K.axes({ x:110, y:50, w:520, h:280, xmin:.5, xmax:Math.max(n, 5) + .5, ymin:0, ymax:mxL, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[mxL / 2, (mxL / 2).toFixed(2)], [mxL, mxL.toFixed(2)]], xl:'epoch', yl:'weighted BCE' });
      K.text(370, -10, '(a) loss', { fs:22, mute:true });
      const b = K.axes({ x:800, y:50, w:520, h:280, xmin:.5, xmax:Math.max(n, 5) + .5, ymin:.5, ymax:1, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[.5, '0.5'], [.75, '0.75'], [1, '1']], xl:'epoch', yl:'F₁ (validation)' });
      K.text(1060, -10, '(b) validation F₁', { fs:22, mute:true });
      [a, b].forEach((ax, i) => { const xb = ax.X(Hs[best].epoch), y0 = i ? b.Y(.5) : a.Y(0), y1 = i ? b.Y(1) : a.Y(mxL);
        if (best < n - 1) K.rect(xb, y1, ax.X(Hs[n - 1].epoch) - xb + 10, y0 - y1, { c:'none', fill:T.mute, gap:12, fw:.7, sw:.1, op:.35 });
        K.line(xb, y0, xb, y1, { c:C.out, sw:2, dash:[8, 6], rough:.4 }); });
      K.text(a.X(Hs[best].epoch) + 8, 34, `best epoch ${Hs[best].epoch}: weights restored`, { a:'start', fs:20, c:C.out });
      const P = (ax, key) => Hs.map(e => [ax.X(e.epoch), ax.Y(e[key])]);
      K.poly(P(a, 'train_loss'), { c, sw:2.2, dash:[9, 7], rough:.5 }); P(a, 'train_loss').forEach(([px, py]) => K.mark('circle', px, py, T.bg, 5, { c }));
      K.poly(P(a, 'val_loss'), { c, sw:2.6, rough:.5 }); P(a, 'val_loss').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
      K.poly(P(b, 'val_f1'), { c, sw:2.6, rough:.5 }); P(b, 'val_f1').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
      K.line(500, 430, 540, 430, { c, sw:2.2, dash:[9, 7], rough:.3 }); K.text(552, 437, 'training', { a:'start', fs:21 });
      K.line(700, 430, 740, 430, { c, sw:2.6, rough:.3 }); K.text(752, 437, 'validation', { a:'start', fs:21 });
      put(x.fb, K.svg);
      const e = Hs[best];
      x.note(`${MK[mk].name}, first seed: minimum validation loss at epoch ${e.epoch} (${e.val_loss.toFixed(3)}, F₁ ${e.val_f1.toFixed(3)}); training stopped after epoch ${Hs[n - 1].epoch}. Mean training time ${X.variants[mk].train_s.toFixed(1)} s per run.`,
        { svg:K.svg }, true);
    };
    const sel = h('select'); MODELS.slice(1).forEach(m => sel.append(new Option(m.name, m.k, false, m.k === mk)));
    sel.onchange = () => { mk = x.state.trainModel = sel.value; draw(); sel.blur(); };
    x.ctl.append(h('span', 'lab', 'model'), sel);
    draw();
  }},
{ id:'nb', title:'Naive Bayes baseline', at:'mnb', lane:'nb',
  lead:['<b>TF-IDF</b> (term frequency × inverse document frequency) weights each word and word pair by how often it occurs in the message and how rare it is overall.',
    '<b>Multinomial Naive Bayes</b> assumes the features independent given the class: each adds a learned log-likelihood ratio to a prior.',
    `It sees no word order beyond pairs and learns no representation; training takes ${X.variants.naive_bayes.train_s.toFixed(2)} s on the CPU.`],
  eq:`\\log \\frac{P(${cls('spam', '\\text{spam}')} \\mid \\mathbf{x})}{P(${cls('ham', '\\text{ham}')} \\mid \\mathbf{x})} = ${ub('mute', '\\beta_0', '\\text{log prior ratio}')} + \\sum_j ${ub('tok', '\\mathrm{tfidf}_j(\\mathbf{x})', '\\text{feature } j')}\\; ${ub('nb', '\\log \\frac{\\theta_{\\text{spam},j}}{\\theta_{\\text{ham},j}}', ['\\text{log-likelihood ratio}', '\\text{smoothing } \\alpha = 0.1'])}`,
  fig(x) {
    const { P } = D(), Nb = P.nb, fs = [...Nb.features].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 9);
    const rows = [{ feature:'prior β₀', contribution:Nb.prior_logit, prior:true }, ...fs], mx = Math.max(...rows.map(r => Math.abs(r.contribution)), 2) * 1.08;
    const rh = 40, K = sketch(1380, rows.length * rh + 150), L = 330, W = 900, Xs = v => L + (v + mx) / (2 * mx) * W;
    K.line(Xs(0), 10, Xs(0), rows.length * rh + 30, { c:T.mute, sw:1.5, rough:.4 });
    K.text(Xs(-mx / 2), rows.length * rh + 62, '← ham', { fs:22, c:C.ham }); K.text(Xs(mx / 2), rows.length * rh + 62, 'spam →', { fs:22, c:C.spam });
    rows.forEach((r, i) => { const y = 20 + i * rh, c = r.contribution, col = r.prior ? T.mute : c >= 0 ? C.spam : C.ham, g = K.g({ cls:'hov nr', data:{ i } });
      K.within(g, () => { K.text(L - 18, y + 25, esc(r.feature), { a:'end', fs:23, font:r.prior ? 'serif' : 'tt', it:r.prior });
        K.rect(Xs(Math.min(0, c)), y + 5, Math.abs(Xs(c) - Xs(0)), 28, { c:col, fill:col, gap:6, sw:1.7, rough:.8 });
        const out = c >= 0 || Xs(c) - 80 > L; K.text(out ? (c >= 0 ? Xs(c) + 10 : Xs(c) - 10) : Xs(0) + 10, y + 27, (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(2), { a:out && c < 0 ? 'end' : 'start', fs:21, mute:true }); }); });
    K.text(690, rows.length * rh + 112, `log-odds = ${Nb.logit.toFixed(2)}  →  P(spam | x) = ${pct(Nb.prob)}`, { fs:27, c:Nb.prob >= .5 ? C.spam : C.ham });
    put(x.fb, K.svg, false);
    const o0 = `The ${fs.length} largest of ${Nb.features.length} active features; the log-odds sum to ${Nb.logit.toFixed(2)}` + (Nb.unknown.length ? `. ${Nb.unknown.length} token${Nb.unknown.length > 1 ? 's are' : ' is'} outside the TF-IDF vocabulary and contribute${Nb.unknown.length > 1 ? '' : 's'} nothing (<span class="tt">${esc(Nb.unknown.join(', '))}</span>).` : '.');
    x.note(o0, null, true);
    K.svg.querySelectorAll('.nr').forEach(g => { const r = rows[+g.dataset.i]; g.onmouseenter = () => x.note(r.prior ? `Log prior ratio β₀ = ${Nb.prior_logit.toFixed(2)}, from the 12.5 % spam share of the training split.` : `<span class="tt">${esc(r.feature)}</span>: tf-idf ${r.tfidf.toFixed(2)} × log-ratio ${r.weight.toFixed(2)} = ${r.contribution.toFixed(2)}; θ<sub>spam</sub>/θ<sub>ham</sub> = ${(r.p_spam / r.p_ham).toFixed(r.p_spam > r.p_ham ? 0 : 3)}.`); g.onmouseleave = () => x.note(o0, null, true); });
  }},
{ id:'disguise', title:'Disguised words and sub-words', at:'tokens',
  lead:['<b>Disguise</b> (extension 1): five perturbations, namely swapped letters, leetspeak (<span class="tt">FR33</span>), separators (<span class="tt">c.l.a.i.m</span>), dropped vowels and look-alike letters (homoglyphs).',
    'With a word vocabulary, every disguised word becomes UNK and the network loses it.',
    `<b>Byte-pair encoding</b> (BPE, extension 2): ${nf(VOCAB.bpe)} sub-words; an unknown word is split into known pieces by merges learned from the training data.`],
  eq:`\\mathrm{BPE}(w) = ${ub('emb', '\\mathrm{merge}_{r_K} \\circ \\dots \\circ \\mathrm{merge}_{r_1}', '\\text{learned merges, in rank order}')}\\big(${ub('tok', '\\mathrm{chars}(w)', '\\text{characters}')}\\big)`,
  fig(x) {
    const O = F.presets['Obfuscated spam'], words = O.bpe.words.filter(w => /\w/.test(w.word));
    let wi = x.state.bpeWord ?? Math.max(0, words.findIndex(w => w.word === 'pr1ze')), k = 99;
    const draw = () => {
      const K = sketch(1380, 540, 91), wtk = O.tokens.cnn_lstm_word.tokens, fsz = 22;
      K.text(20, 34, 'word ids', { a:'start', fs:22, mute:true });
      const ws = wtk.map(t => tw(t.known ? t.text : 'UNK', fsz) + 22), fl = flow(ws, 880, 10, 14, 40);
      wtk.forEach((t, i) => { const p = fl.pos[i]; K.rect(150 + p.x, 12 + p.y, p.w, 38, { c:t.known ? C.tok : C.spam, fill:t.known ? C.tok : undefined, gap:9, fw:.9, dash:t.known ? undefined : [6, 5], sw:1.7, rough:.8 });
        K.text(150 + p.x + p.w / 2, 38 + p.y, esc(t.known ? t.text : 'UNK'), { fs:fsz, font:'tt', c:t.known ? T.ink : C.spam }); });
      const y1 = 12 + fl.height + 34;
      K.text(20, y1 + 22, 'BPE input', { a:'start', fs:20, mute:true });
      const wws = words.map(w => tw(w.word, fsz) + 20), fl2 = flow(wws, 880, 10, 12, 36);
      words.forEach((w, i) => { const p = fl2.pos[i], g = K.g({ cls:'hov bw', data:{ i } });
        K.within(g, () => { K.rect(150 + p.x, y1 + p.y, p.w, 34, { c:i === wi ? C.emb : T.mute, sw:i === wi ? 2.6 : 1.2, rough:.7, fill:i === wi ? C.emb : undefined, gap:7, fw:.8 });
          K.text(150 + p.x + p.w / 2, y1 + p.y + 24, esc(w.word), { fs:fsz, font:'tt' }); }); });
      const w = words[wi], steps = w.steps, shown = steps.slice(0, Math.min(k, steps.length - 1) + 1), y2 = y1 + fl2.height + 40;
      const rows = shown.length > 7 ? [...shown.slice(0, 2).map((s, i) => [s, i]), null, ...shown.slice(-4).map((s, i) => [s, shown.length - 4 + i])] : shown.map((s, i) => [s, i]);
      const rh = 50;
      rows.forEach((r, ri) => { const y = y2 + ri * rh;
        if (!r) { K.text(590, y + rh * .6, '⋮', { fs:26, mute:true }); return; }
        const [s, si] = r, next = steps[si + 1], pw = s.pieces.map(p => tw(p, 22) + 16), tot = pw.reduce((a, b) => a + b, 0) + (pw.length - 1) * 6; let px = 590 - tot / 2;
        K.text(200, y + rh * .62, si === 0 ? 'characters' : `merge rank ${s.rank}`, { a:'end', fs:20, c:si === 0 ? T.mute : C.emb });
        s.pieces.forEach((p, pi) => { const hit = next && next.pair && pi < s.pieces.length - 1 && s.pieces[pi] === next.pair[0] && s.pieces[pi + 1] === next.pair[1] && si === shown.length - 1 && k < steps.length - 1;
          const merged = si > 0 && s.pair && p === s.pair[0] + s.pair[1].replace(/^##/, '');
          K.rect(px, y + 4, pw[pi], rh - 10, { c:merged ? C.emb : hit ? C.conv : T.mute, sw:merged ? 2.2 : 1.2, rough:.6, fill:merged ? C.emb : undefined, gap:6, fw:.8 });
          K.text(px + pw[pi] / 2, y + rh * .62, esc(p), { fs:24, font:'tt' }); px += pw[pi] + 6; }); });
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.bw').forEach(g => g.onclick = () => { wi = x.state.bpeWord = +g.dataset.i; k = 99; draw(); });
      const fin = w.final, unk = wtk.filter(t => !t.known).length;
      x.note(`<span class="tt">${esc(w.word)}</span> → <span class="tt">${esc(fin.join(' '))}</span>: ${steps.length - 1} merge${steps.length === 2 ? '' : 's'}, ${fin.length} in-vocabulary sub-word${fin.length > 1 ? 's' : ''}. The word tokenizer maps ${unk} of ${wtk.length} tokens of this message to UNK.`, null, true);
    };
    const pb = h('button', null, 'merge once');
    const play = () => { pb.disabled = true; const n = words[wi].steps.length; for (let i = 0; i < n; i++) later(() => { k = i; draw(); if (i === n - 1) pb.disabled = false; }, i * 420); };
    pb.onclick = play; x.ctl.append(pb);
    draw();
    return { play, end:() => { k = 99; draw(); } };
  }},
{ id:'robust', title:'Robustness', at:null,
  lead:[`<b>Robustness test</b>: a growing share of the words in the ${nf(nTest)} test messages is disguised, and every model is scored again.`,
    '<b>Disguised training</b>: the training split plus one disguised copy of each message (30 % of words, with a different random seed than the test).',
    'The table breaks the 50 % level down by kind of disguise.'],
  eq:null,
  fig(x) {
    const K = sketch(1380, 500), st = F.results.strengths;
    const ax = K.axes({ x:110, y:30, w:560, h:360, xmin:0, xmax:Math.max(...st), ymin:.2, ymax:1, xt:st.map(v => [v, Math.round(v * 100) + '%']), yt:[.4, .6, .8, 1].map(v => [v, v.toFixed(1)]), xl:'share of words perturbed', yl:'F₁ (test)' });
    MODELS.forEach(m => { const pts = V[m.k].robustness.map(r => [ax.X(r.strength), ax.Y(r.metrics.f1.mean)]), g = K.g({ cls:'ln', data:{ k:m.k } });
      K.within(g, () => { K.poly(pts, { c:m.c, sw:2.6, rough:.6 }); pts.forEach(([px, py]) => K.mark(m.mk, px, py, m.c, 7)); }); });
    const lx = 132, ly = 228; K.rect(lx, ly, 420, 148, { c:T.mute, sw:1.2, rough:.5, fill:T.bg, fs:'solid' });
    MODELS.forEach((m, i) => { const g = K.g({ cls:'hov lg', data:{ k:m.k } }); K.within(g, () => { K.line(lx + 14, ly + 26 + i * 33, lx + 52, ly + 26 + i * 33, { c:m.c, sw:2.6, rough:.3 }); K.mark(m.mk, lx + 33, ly + 26 + i * 33, m.c, 6); K.text(lx + 64, ly + 33 + i * 33, m.name, { a:'start', fs:20 }); K.crisp(lx + 6, ly + 10 + i * 33, 408, 32, 'transparent'); }); });
    const types = ['clean', 'swap', 'leet', 'separator', 'drop_vowels', 'homoglyph', 'mixed'], tl = { clean:'clean', swap:'swap', leet:'leet', separator:'s.e.p', drop_vowels:'drp vwls', homoglyph:'homoglyph', mixed:'mixed' };
    const hx = 700, hy = 70, cwid = 78, rh = 64;
    K.text(hx + 3.5 * cwid + 110, 26, 'F₁ at 50 % by perturbation type', { fs:22, mute:true });
    types.forEach((t, j) => K.text(hx + 140 + j * cwid + cwid / 2, hy + 6, tl[t], { fs:19, font:'tt', rot:-35, a:'start', c:T.mute }));
    MODELS.forEach((m, i) => { K.text(hx + 126, hy + 50 + i * rh, m.name.replace('CNN-LSTM, BPE + disguised training', 'BPE + aug.').replace('CNN-LSTM, ', ''), { a:'end', fs:20, c:m.c });
      types.forEach((t, j) => { const v = X.per_type[m.k][t].mean, g = K.g({ cls:'hov cell', data:{ m:m.k, t } });
        K.within(g, () => { K.crisp(hx + 140 + j * cwid + 2, hy + 16 + i * rh + 2, cwid - 4, rh - 4, mix(T.bg, v < .6 ? C.spam : C.green, v < .6 ? Math.min(1, (.6 - v) * 2.2 + .25) : Math.min(1, (v - .6) * 2.4)), { rx:4 });
          K.text(hx + 140 + j * cwid + cwid / 2, hy + 16 + i * rh + rh / 2 + 8, v.toFixed(2), { fs:21 }); }); }); });
    K.rect(hx + 140, hy + 16, types.length * cwid, MODELS.length * rh, { c:T.mute, sw:1.3, rough:.6 });
    put(x.fb, K.svg, false);
    const f = k => metric(k, .5).f1.mean;
    const o0 = `At 50 %: Naive Bayes ${f('naive_bayes').toFixed(2)}, BPE + augmentation ${f('cnn_lstm_bpe_aug').toFixed(2)}, words ${f('cnn_lstm_word').toFixed(2)}, plain BPE ${f('cnn_lstm_bpe').toFixed(2)}. Separators are the hardest perturbation for every network.`;
    x.note(o0, null, true);
    const lns = [...K.svg.querySelectorAll('.ln')];
    K.svg.querySelectorAll('.lg').forEach(g => { g.onmouseenter = () => { lns.forEach(l => l.classList.toggle('dim', l.dataset.k !== g.dataset.k)); const m = metric(g.dataset.k, .5); x.note(`${MK[g.dataset.k].name} at 50 %: F₁ ${m.f1.mean.toFixed(3)}, precision ${m.precision.mean.toFixed(2)}, recall ${m.recall.mean.toFixed(2)}.`); };
      g.onmouseleave = () => { lns.forEach(l => l.classList.remove('dim')); x.note(o0, null, true); }; });
    K.svg.querySelectorAll('.cell').forEach(g => { g.onmouseenter = () => { const p = X.per_type[g.dataset.m][g.dataset.t]; x.note(`${MK[g.dataset.m].name}, ${g.dataset.t.replace('_', ' ')}: F₁ ${p.mean.toFixed(3)} ± ${p.std.toFixed(3)} (sample std over seeds).`); }; g.onmouseleave = () => x.note(o0, null, true); });
  }},
{ id:'results', title:'Results', at:null,
  lead:[`<b>Extension 3</b>: accuracy and cost of every model on the ${nf(nTest)} test messages, mean of three seeds.`,
    '<b>Precision</b>: the share of flagged messages that are spam. <b>Recall</b>: the share of spam that is flagged.',
    'At 50 % disguise the plain BPE network keeps its recall but loses its precision: it flags disguised legitimate messages.'],
  eq:null,
  fig(x) {
    const cols = [['F<sub>1</sub> clean', k => V[k].metrics.f1.mean, 'max'], ['F<sub>1</sub> at 50 %', k => metric(k, .5).f1.mean, 'max'], ['P at 50 %', k => metric(k, .5).precision.mean, 'max'], ['R at 50 %', k => metric(k, .5).recall.mean, 'max'],
      ['Training', k => X.variants[k].train_s, 'min', v => v.toFixed(2) + ' s'], ['Inference', k => X.variants[k].infer_ms * 1000, 'min', v => v.toFixed(0) + ' µs'], ['Parameters', k => X.variants[k].params, null, v => v ? nf(v) : '—']];
    const best = cols.map(([, g, m]) => m ? Math[m](...MODELS.map(r => g(r.k))) : null);
    const tb = h('table', 'bt');
    const sw = m => `<svg width="34" height="16" viewBox="0 0 34 16"><line x1="1" y1="8" x2="33" y2="8" stroke="${m.c}" stroke-width="3"/></svg>`;
    const close = (v, b) => Math.abs(v - b) < 5e-4;   // equal at the shown precision counts as best
    tb.innerHTML = `<thead><tr><th>Model</th>${cols.map((c, i) => `<th class="click" data-c="${i}">${c[0]}</th>`).join('')}</tr></thead><tbody>` +
      MODELS.map(m => `<tr><td>${sw(m)}${m.name}</td>${cols.map(([, g, , fmt], i) => `<td class="${best[i] != null && close(g(m.k), best[i]) && i < 4 || best[i] != null && i >= 4 && g(m.k) === best[i] ? 'b' : ''}" data-c="${i}">${fmt ? fmt(g(m.k)) : g(m.k).toFixed(3)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    const wrap = h('div'); wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%'; tb.style.margin = '0'; wrap.append(tb);
    wrap.append(h('div', 'tnote', 'Best value per column in bold. Inference: mean time per message for one batch over the test split.')); x.fb.append(wrap);
    const fN = k => metric(k, .5).f1.mean;
    const notes = [`Naive Bayes ${V.naive_bayes.metrics.f1.mean.toFixed(3)} and BPE + augmentation ${V.cnn_lstm_bpe_aug.metrics.f1.mean.toFixed(3)} are tied on clean text; both CNN-LSTMs without augmentation trail at 0.87.`,
      'Naive Bayes loses least under perturbation; the plain BPE network loses most.',
      `Plain BPE: precision ${metric('cnn_lstm_bpe', .5).precision.mean.toFixed(2)}. Most of its alarms at 50 % are perturbed ham.`,
      'Recall at 50 % is highest for the augmented BPE network.',
      `Naive Bayes trains about ${Math.round(X.variants.cnn_lstm_word.train_s / X.variants.naive_bayes.train_s)} times faster than the word CNN-LSTM.`,
      'Per message, every model classifies in well under a millisecond.',
      `BPE shrinks the embedding from ${nf(VOCAB.word * Hd)} to ${nf(VOCAB.bpe * Hd)} parameters.`];
    const o0 = `Naive Bayes ties on clean text (F₁ ${V.naive_bayes.metrics.f1.mean.toFixed(2)}) and is best at 50 % (${fN('naive_bayes').toFixed(2)}); BPE with disguised training is the best network (${fN('cnn_lstm_bpe_aug').toFixed(2)}).`;
    x.note(o0, null, true);
    tb.querySelectorAll('th.click').forEach(th => th.onclick = () => { const c = th.dataset.c, on = th.classList.contains('sel'); tb.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); if (!on) { tb.querySelectorAll(`[data-c="${c}"]`).forEach(e => e.classList.add('sel')); x.note(notes[c]); } else x.note(o0, null, true); });
  }},
];
function infoTable(fb, head, rows) {
  const tb = h('table', 'bt info');
  tb.innerHTML = (head.some(Boolean) ? `<thead><tr>${head.map(x => `<th>${x}</th>`).join('')}</tr></thead>` : '') + `<tbody>` + rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') + '</tbody>';
  const wrap = h('div'); wrap.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%'; tb.style.margin = '0'; wrap.append(tb); fb.append(wrap);
}

// ---------- the workflow strip: general stage names, the shape after each stage, the current one lit ----------
const STAGES = {
  nn:[['tokens', 'Tokens', `${Tlen} ids`, 'tok'], ['embed', 'Embedding', `${Tlen}×${Hd}`, 'emb'], ['conv', 'Convolution', `${Tlen}×${Nf}`, 'conv'],
    ['pool', 'Max-pooling', `${Jlen}×${Nf}`, 'pool'], ['lstm', 'LSTM', `${Nu}`, 'lstm'], ['dense', 'Output', '1', 'out']],
  nb:[['nb', 'Word counts', 'weighted', 'tok'], ['nb', 'Naive Bayes', 'evidence', 'nb'], ['nb', 'Probability', '1', 'out']],
};
function strip(at, lane = 'nn', nbIdx = 1) {
  const st = STAGES[lane], idx = lane === 'nb' ? nbIdx : st.findIndex(z => z[0] === at), s = h('div', 'strip');
  s.append(h('span', 'lane', lane === 'nb' ? 'baseline' : 'network'));
  st.forEach(([k, nm, sh, ck], i) => { if (i) s.append(h('span', 'ar'));
    const b = h('span', 'b' + (i === idx ? ' on' : (at === 'all' || (idx >= 0 && i < idx) ? ' done' : '')), `${nm}<small>${sh}</small>`);
    b.style.setProperty('--c', C[ck]); b.onclick = () => jump(k); s.append(b); });
  if (at === 'all') s.append(h('span', 'lane after', '+ training loop'));
  return s;
}

// ---------- the overview figure: the whole workflow with the running example's values at every stage ----------
function overviewFigure(x) {
  const { P, Cw, s0, toks, j0 } = D(), K = sketch(1420, 560, 7);
  const st = [['tokens', 'Tokens', 'text → ids', `${Tlen} ids`, C.tok], ['embed', 'Embedding', 'id → vector', `${Tlen}×${Hd}`, C.emb],
    ['conv', 'Convolution', 'local patterns', `${Tlen}×${Nf}`, C.conv], ['pool', 'Max-pooling', 'keep the larger', `${Jlen}×${Nf}`, C.pool],
    ['lstm', 'LSTM', 'read in order', `${Nu}`, C.lstm], ['dense', 'Output', 'probability', '1', C.out]];
  const bw = 184, gap = 36, x0 = 150, y = 96, bh = 78, xs = st.map((_, i) => x0 + i * (bw + gap));
  // what is fixed and what is learned
  K.text(xs[0] + bw / 2, 52, 'fixed rule', { fs:19, mute:true });
  const b0 = xs[1], b1 = xs[5] + bw;
  K.path(`M${b0},${70} q0,-12 12,-12 L${(b0 + b1) / 2 - 10},${58} q10,0 10,-10 q0,10 10,10 L${b1 - 12},${58} q12,0 12,12`, { sw:1.5, c:T.mute, rough:.5 });
  K.text((b0 + b1) / 2, 30, `learned from labelled examples: ${nf(X.variants.cnn_lstm_word.params)} weights`, { fs:20, mute:true });
  K.text(60, y + bh / 2 + 8, 'message', { fs:22, font:'serif', it:true });
  K.arrow(110, y + bh / 2, xs[0] - 6, y + bh / 2, { sw:2, rough:.6 });
  st.forEach(([go, nm, sub, sh, c], i) => { const g = K.g({ cls:'hov', data:{ go } });
    K.within(g, () => { K.rect(xs[i], y, bw, bh, { c, fill:c, gap:8, fw:1, sw:2.2 }); K.text(xs[i] + bw / 2, y + 34, nm, { fs:24 }); K.text(xs[i] + bw / 2, y + 62, sub, { fs:18, mute:true }); });
    K.text(xs[i] + bw / 2, y + bh + 30, sh, { fs:19, font:'tt' });
    if (i) K.arrow(xs[i - 1] + bw + 4, y + bh / 2, xs[i] - 6, y + bh / 2, { sw:2, rough:.6 }); });
  K.arrow(xs[5] + bw + 4, y + bh / 2, xs[5] + bw + 38, y + bh / 2, { sw:2, rough:.6 });
  K.text(xs[5] + bw + 48, y + bh / 2 + 10, 'ŷ', { a:'start', fs:30, font:'serif', it:true });
  // the running example, stage by stage
  const ey = y + bh + 50, eh = 58;
  K.text(60, ey + 36, 'example', { fs:20, mute:true, it:true });
  const tline = toks.map(t => t.text).join(' '); let tl = ''; for (const w of tline.split(' ')) { if (tw(tl + ' ' + w + ' …', 16) > bw - 6) break; tl = (tl ? tl + ' ' : '') + w; }
  K.text(xs[0] + bw / 2, ey + 24, esc(tl) + ' …', { fs:16, font:'tt' }); K.text(xs[0] + bw / 2, ey + 48, `${toks.length} tokens + ${s0} pads`, { fs:16, mute:true });
  const er = Cw.embedding.slice(s0).slice(0, 6), emx = Math.max(...er.flat().map(Math.abs)), cw0 = bw / 12, rh0 = eh / er.length;
  er.forEach((r, i) => r.slice(0, 12).forEach((v, k) => K.crisp(xs[1] + k * cw0 + 1, ey + i * rh0 + 1, cw0 - 2, rh0 - 2, mix(T.bg, v >= 0 ? C.pos : C.neg, Math.min(1, Math.abs(v) / emx * 1.4)), { rx:2 })));
  const f = topFilters(Cw, s0)[0][0], bars = (vals, xi, c) => { const m = Math.max(...vals, 1e-6), w = bw / vals.length;
    K.line(xs[xi], ey + eh, xs[xi] + bw, ey + eh, { c:T.mute, sw:1.1, rough:.2 });
    vals.forEach((v, k) => { if (v > 0) K.crisp(xs[xi] + k * w + w * .15, ey + eh - v / m * eh, w * .7, v / m * eh, c, { rx:1 }); }); };
  bars(Cw.conv[f].slice(s0), 2, C.conv); bars(Cw.pooled[f].slice(j0), 3, C.pool);
  const ro = Cw.readout.slice(j0), rx = k => xs[4] + 6 + k / Math.max(1, ro.length - 1) * (bw - 12), ry = v => ey + eh - v * eh;
  K.line(xs[4], ry(.5), xs[4] + bw, ry(.5), { c:T.mute, sw:1, dash:[4, 4], rough:.2 });
  K.poly(ro.map((v, k) => [rx(k), ry(v)]), { c:C.lstm, sw:2, rough:.4 });
  K.text(xs[5] + bw / 2, ey + 40, pct(Cw.prob), { fs:30, c:Cw.prob >= .5 ? C.spam : C.ham });
  K.text(xs[2] + bw / 2, ey + eh + 22, `filter ${f}`, { fs:15, mute:true }); K.text(xs[4] + bw / 2, ey + eh + 22, 'P(spam) after each step', { fs:15, mute:true });
  // training loop
  const ty = ey + eh + 70;
  K.poly([[xs[5] + bw / 2, ey + eh + 34], [xs[5] + bw / 2, ty], [xs[1] + bw / 2, ty]], { c:T.note, sw:1.8, dash:[8, 6], rough:.4 });
  [1, 2, 4].forEach(i => K.arrow(xs[i] + bw / 2, ty, xs[i] + bw / 2, ey + eh + 34, { c:T.note, sw:1.6, dash:[6, 5], rough:.3, hl:10 }));   // max-pooling has no weights
  K.text((xs[1] + xs[5] + bw) / 2, ty + 30, 'training: compare ŷ with the known label y, then adjust every learned weight', { fs:20, c:T.note });
  // baseline lane
  const ny = ty + 70, g = K.g({ cls:'hov', data:{ go:'nb' } });
  K.text(60, ny + 40, 'message', { fs:22, font:'serif', it:true }); K.text(60, ny - 4, 'baseline', { fs:18, mute:true });
  K.arrow(110, ny + 32, xs[1] - 6, ny + 32, { sw:2, rough:.6 });
  const wb = 2 * bw + gap;
  K.within(g, () => { K.rect(xs[1], ny, wb, 64, { c:C.tok, fill:C.tok, gap:8, fw:1, sw:2 }); K.text(xs[1] + wb / 2, ny + 28, 'count words and word pairs', { fs:21 }); K.text(xs[1] + wb / 2, ny + 52, 'weighted by rarity', { fs:17, mute:true });
    K.rect(xs[3], ny, wb, 64, { c:C.nb, fill:C.nb, gap:8, fw:1, sw:2 }); K.text(xs[3] + wb / 2, ny + 28, 'add up the evidence per feature', { fs:21 }); K.text(xs[3] + wb / 2, ny + 52, 'features independent given the class', { fs:17, mute:true }); });
  K.arrow(xs[1] + wb + 4, ny + 32, xs[3] - 6, ny + 32, { sw:2, rough:.6 }); K.arrow(xs[3] + wb + 4, ny + 32, xs[5] + 30, ny + 32, { sw:2, rough:.6 });
  K.text(xs[5] + 40, ny + 42, `ŷ<tspan font-size="17" dy="7">NB</tspan><tspan dy="-7"> = ${pct(P.nb.prob)}</tspan>`, { a:'start', fs:26, font:'serif', c:P.nb.prob >= .5 ? C.spam : C.ham });
  put(x.fb, K.svg, false);
  K.svg.querySelectorAll('[data-go]').forEach(g => g.onclick = () => jump(g.dataset.go));
  x.note(`Running example: ${Cw.prob >= .5 ? 'spam' : 'legitimate'} for the network (${pct(Cw.prob)}), ${P.nb.prob >= .5 ? 'spam' : 'legitimate'} for the baseline (${pct(P.nb.prob)}). Click a stage to open its frame.`);
  return { dur:2600 };
}

// ---------- tables ----------
function setupTable(fb) {
  const S = DS.splits.train;
  infoTable(fb, ['Setting', 'Value'], [
    ['Training data', `${nf(S.messages)} messages (${nf(S.ham)} legitimate, ${nf(S.spam)} spam)`],
    ['Objective', `binary cross-entropy, spam weighted by α = ${posW.toFixed(1)}`],
    ['Optimiser', 'Adam, learning rate 10<sup>−3</sup>'],
    ['Mini-batches', `${hyper.batch_size} messages, reshuffled every epoch`],
    ['Stopping', `at most ${hyper.epochs} epochs; stop after ${hyper.patience} epochs without improvement of the validation loss, keep the best weights`],
    ['Regularisation', `dropout ${hyper.dropout} before the output unit`],
    ['Repetitions', '3 random seeds per model; we report mean ± standard deviation'],
  ]);
}
function implTable(fb) {
  const tr = k => X.variants[k].train_s.toFixed(1) + ' s';
  infoTable(fb, ['Part', 'Implementation'], [
    ['Language', 'Python 3.12; dependencies pinned in a lock file (<span class="tt">uv</span>)'],
    ['Network', 'PyTorch 2, CUDA 12.8; one NVIDIA GTX 1650 Ti (4 GB)'],
    ['Baseline', 'scikit-learn: TF-IDF vectoriser and Multinomial Naive Bayes'],
    ['Sub-word vocabulary', 'Hugging Face <i>tokenizers</i> (BPE) with merges from our own deterministic trainer'],
    ['Experiment', 'one configuration file fixes splits, models and seeds; one results file per run'],
    ['Outputs', 'report figures (matplotlib), reproduction notebook (Jupyter), demo (Streamlit), this article'],
    ['Training time', `${tr('cnn_lstm_word')} (words), ${tr('cnn_lstm_bpe')} (sub-words), ${tr('cnn_lstm_bpe_aug')} (sub-words + disguised); Naive Bayes ${X.variants.naive_bayes.train_s.toFixed(2)} s`],
  ]);
}
const REFS = [
  ['data', 'T. A. Almeida, J. M. Gómez Hidalgo, A. Yamakami. Contributions to the study of SMS spam filtering: new collection and results. <i>Proc. ACM DocEng</i>, 2011.'],
  ['kim', 'Y. Kim. Convolutional neural networks for sentence classification. <i>Proc. EMNLP</i>, 2014.'],
  ['lstm', 'S. Hochreiter, J. Schmidhuber. Long short-term memory. <i>Neural Computation</i> 9(8), 1997.'],
  ['adam', 'D. P. Kingma, J. Ba. Adam: a method for stochastic optimization. <i>Proc. ICLR</i>, 2015.'],
  ['nb', 'A. McCallum, K. Nigam. A comparison of event models for naive Bayes text classification. <i>AAAI Workshop on Learning for Text Categorization</i>, 1998.'],
  ['bpe', 'R. Sennrich, B. Haddow, A. Birch. Neural machine translation of rare words with subword units. <i>Proc. ACL</i>, 2016.'],
];


// =====================================================================================================
// round 14: three figures on how training uses the data (roles of the splits, the update loop, epochs per run)
// =====================================================================================================
// Per seed: [best epoch (lowest validation loss), epochs run], from results/full-20261212-161324/results.json
// (variants[k].seeds[i].history); the fixture only carries the first seed's history.
const EPOCHS = {
  cnn_lstm_word:[[2, 5], [3, 6], [2, 5]], cnn_lstm_bpe:[[2, 5], [3, 6], [3, 6]],
  cnn_lstm_word_aug:[[1, 4], [1, 4], [1, 4]], cnn_lstm_bpe_aug:[[2, 5], [2, 5], [4, 7]],
};
const EPOCH_MODELS = [['cnn_lstm_word', 'words', 'lstm'], ['cnn_lstm_bpe', 'sub-words', 'emb'],
  ['cnn_lstm_word_aug', 'words + disguised', 'conv'], ['cnn_lstm_bpe_aug', 'sub-words + disguised', 'out']];
const nTrain = DS.splits.train.messages, nVal = DS.splits.val.messages, nAug = 2 * nTrain;
const perEpoch = n => Math.ceil(n / hyper.batch_size);
const allRuns = Object.values(EPOCHS).flat();
const runRange = i => [Math.min(...allRuns.map(r => r[i])), Math.max(...allRuns.map(r => r[i]))];

function splitsFigure(x) {
  const K = sketch(1400, 400, 41), S = DS.splits, mx = S.train.messages;
  const rows = [
    ['train', 'training', T.green, 'learns the weights', 'every mini-batch: forward pass, loss, gradient, update',
      `Training split: ${nf(S.train.messages)} messages (${nf(S.train.spam)} spam). The only data that moves a weight; the vocabulary, the BPE merges and the Naive Bayes counts are learned from it too.`],
    ['val', 'validation', T.gold, 'chooses the epoch', 'after every epoch: loss only, no gradient, no update',
      `Validation split: ${nf(S.val.messages)} messages (${nf(S.val.spam)} spam). Scored after each epoch; the epoch with the lowest validation loss is kept. It decides, so it is not an unbiased judge.`],
    ['test', 'test', T.purple, 'grades the final model', 'once, after training; nothing is tuned on it',
      `Test split: ${nf(S.test.messages)} messages (${nf(S.test.spam)} spam). Used once, for every score in the Results section; the disguised test sets are copies of it.`],
  ];
  const groups = [];
  rows.forEach(([k, nm, c, role, how], i) => {
    const y = 40 + i * 118, w = S[k].messages / mx * 300, g = K.g({ cls:'hov', data:{ i } }); groups.push(g);
    K.within(g, () => {
      K.text(150, y + 40, nm, { a:'end', fs:26 });
      K.rect(170, y + 8, w, 50, { c, fill:c, gap:7 });
      K.text(184 + w, y + 42, nf(S[k].messages), { a:'start', fs:24 });
      K.arrow(580, y + 33, 650, y + 33, { c, sw:2 });
      K.rect(670, y - 4, 690, 76, { c, sw:2 });
      K.text(690, y + 28, role, { a:'start', fs:27, c });
      K.text(690, y + 60, how, { a:'start', fs:21, mute:true });
      K.crisp(0, y - 10, 1380, 96, 'transparent');
    });
  });
  K.rect(640, 20, 740, 232, { c:T.mute, sw:1.4, dash:[7, 7], rough:.4 });
  K.text(1370, 12, `during training, repeated every epoch (≤ ${hyper.epochs})`, { a:'end', fs:20, mute:true });
  K.text(1370, 385, 'after training, exactly once', { a:'end', fs:20, mute:true });
  put(x.fb, K.svg);
  const o0 = 'Validation and test messages are both kept away from the gradients. The difference: validation takes a decision (the stopping epoch), the test split takes none, so only the test score is unbiased.';
  x.note(o0, null, true);
  groups.forEach((g, i) => { g.onmouseenter = () => x.note(rows[i][5]); g.onmouseleave = () => x.note(o0); });
}

function loopFigure(x) {
  const K = sketch(1420, 420, 53), y = 160, bh = 92, boxes = [
    [10, 215, 'shuffle', `all ${nf(nTrain)} training`, 'messages', T.mute,
      `Start of an epoch: the training messages are put in a new random order (seeded), so every epoch sees different mini-batches.`],
    [275, 215, 'next mini-batch', `${hyper.batch_size} messages`, '', T.green,
      `A mini-batch of ${hyper.batch_size} messages: small enough for cheap, frequent steps, large enough for a usable gradient estimate.`],
    [540, 215, 'forward pass', 'all layers →', 'probabilities', C.lstm,
      'Forward pass: each message goes through tokens, embedding, convolution, pooling, LSTM and the output unit; dropout is active.'],
    [805, 215, 'loss + backprop', 'gradient of every', 'weight (chain rule)', C.spam,
      `Weighted cross-entropy on the batch, then backpropagation: the chain rule from the output back to the embedding gives the gradient for all ${nf(sumP(PW))} weights.`],
    [1070, 215, 'Adam step', 'move every weight', 'against its gradient', C.out,
      'Adam: a step of size about 10⁻³ against a running average of the gradient (momentum), scaled per weight by the running size of its gradient.'],
  ];
  const gs = boxes.map(([bx, bw, t1, t2, t3, c, tip], i) => { const g = K.g({ cls:'hov', data:{ i } });
    K.within(g, () => { K.rect(bx, y, bw, bh, { c, sw:2.2 }); K.text(bx + bw / 2, y + 32, t1, { fs:23, c });
      K.text(bx + bw / 2, y + 60, t2, { fs:18, mute:true }); if (t3) K.text(bx + bw / 2, y + 82, t3, { fs:18, mute:true }); });
    return [g, tip]; });
  for (let i = 0; i < 4; i++) K.arrow(boxes[i][0] + boxes[i][1] + 6, y + bh / 2, boxes[i + 1][0] - 8, y + bh / 2, { sw:2 });
  // inner loop: back to the next mini-batch, ⌈N/32⌉ times
  K.carrow(1177, y + bh + 8, 382, y + bh + 8, -.16, { c:T.green, sw:2.2 });
  K.text(780, y + bh + 112, `${perEpoch(nTrain)} updates per epoch  (${nf(nTrain)} / ${hyper.batch_size}, rounded up)`, { fs:23, c:T.green });
  // end of the epoch: validation
  const vg = K.g({ cls:'hov' });
  K.within(vg, () => { K.rect(1320, y - 150, 170, 120, { c:T.gold, sw:2.2 }); K.text(1405, y - 112, 'validation', { fs:24, c:T.gold });
    K.text(1405, y - 82, `loss on ${nVal}`, { fs:18, mute:true }); K.text(1405, y - 58, 'best? stop?', { fs:18, mute:true }); });
  K.carrow(1240, y - 6, 1318, y - 90, .2, { sw:2 }); K.text(1235, y - 40, 'last batch', { a:'end', fs:18, mute:true });
  // outer loop: next epoch
  K.carrow(1318, y - 120, 118, y - 6, .13, { c:T.mute, sw:2, dash:[9, 7] });
  K.text(600, y - 172, `next epoch (at most ${hyper.epochs})`, { fs:22, mute:true });
  put(x.fb, K.svg);
  const o0 = `One epoch = ${perEpoch(nTrain)} weight updates on ${nf(nTrain)} messages (${perEpoch(nAug)} with the disguised copies, ${nf(nAug)} messages), then one look at the validation split.`;
  x.note(o0, null, true);
  [...gs, [vg, `End of the epoch: loss on the ${nVal} validation messages with dropout off and no update. A new minimum saves a copy of the weights; ${hyper.patience} epochs without one end training and restore that copy.`]]
    .forEach(([g, tip]) => { g.onmouseenter = () => x.note(tip); g.onmouseleave = () => x.note(o0); });
}

function epochsFigure(x) {
  const K = sketch(1400, 470, 67), ax = { x:330, w:1000 }, E = hyper.epochs, X0 = e => ax.x + e / E * ax.w;
  let y = 30; const rowH = 27, gap = 20, top = y;
  EPOCH_MODELS.forEach(([k, nm, ck]) => {
    const c = C[ck];
    K.text(300, y + rowH * 1.5 + 8, nm, { a:'end', fs:22, c });
    EPOCHS[k].forEach(([best, run], s) => {
      const yy = y + s * rowH + rowH / 2;
      K.line(X0(0), yy, X0(E), yy, { c:T.faint, sw:1.2, rough:.3 });
      K.rect(X0(0), yy - 8, X0(best) - X0(0), 16, { c, fill:c, gap:5, sw:1.4, rough:.5 });
      K.rect(X0(best), yy - 8, X0(run) - X0(best), 16, { c, sw:1.4, rough:.5, dash:[5, 5] });
      K.mark('circle', X0(best), yy, c, 7);
      K.text(X0(run) + 12, yy + 7, `seed ${s}: ${run} epochs, best ${best}`, { a:'start', fs:17, mute:true });
    });
    y += 3 * rowH + gap;
  });
  const yb = y - gap + 10;
  K.arrow(X0(0), yb, X0(E) + 22, yb, { sw:1.7, rough:.7 });
  [0, 1, 2, 3, 4, 5, 6, 7, 10, 15, 20].forEach(e => { K.line(X0(e), yb - 5, X0(e), yb + 5, { sw:1.4, rough:.3 }); K.text(X0(e), yb + 30, e, { fs:20, mute:true }); });
  K.text(X0(E / 2), yb + 62, 'epoch', { fs:22 });
  K.line(X0(E), top - 6, X0(E), yb, { c:T.mute, sw:1.6, dash:[6, 6], rough:.3 });
  K.text(X0(E) - 8, top - 12, `limit: ${E}`, { a:'end', fs:19, mute:true });
  K.rect(X0(0), yb + 82, 40, 16, { c:T.ink, fill:T.ink, gap:5, sw:1.2 }); K.text(X0(0) + 52, yb + 96, 'kept: up to the best epoch', { a:'start', fs:19 });
  K.rect(X0(6.6), yb + 82, 40, 16, { c:T.ink, sw:1.2, dash:[5, 5] }); K.text(X0(6.6) + 52, yb + 96, `discarded: ${hyper.patience} epochs of patience`, { a:'start', fs:19 });
  put(x.fb, K.svg);
  const [r0, r1] = runRange(1), [b0, b1] = runRange(0), tot = allRuns.reduce((a, r) => a + r[1], 0);
  x.note(`12 network runs: ${r0}–${r1} epochs each (${tot} in all, of ${12 * E} allowed); the best weights came from epoch ${b0}–${b1}. Training is cheap because it stops early.`, null, true);
}

// =====================================================================================================
// round 14: the frames
// =====================================================================================================
const R = String.raw;
const SECS = ['Overview', 'Data', 'Network', 'Training', 'Baseline', 'Robustness', 'Results', 'Appendix'];
const SECDESC = { Overview:'the workflow at a glance', Data:'task, data set, evaluation, training / validation / test', Network:'tokens, embedding, convolution, pooling, LSTM, output',
  Training:'objective, algorithm, epochs and early stopping', Baseline:'TF-IDF and Naive Bayes', Robustness:'disguised words, sub-words, disguised training',
  Results:'test scores and conclusions', Appendix:'implementation, references' };
const f1 = k => V[k].metrics.f1.mean, f50 = k => metric(k, .5).f1.mean;
const spamShare = (DS.splits.train.spam + DS.splits.val.spam + DS.splits.test.spam) / DS.messages;

const SLIDES = [
{ id:'title', kind:'title', sec:null },
{ id:'outline', kind:'outline', sec:null, title:'Outline' },
{ id:'overview', sec:'Overview', title:'The workflow at a glance', at:'all',
  pts:['A <b>supervised classifier</b> $f_\\theta$ maps a message to $P(\\text{spam} \\mid \\text{message})$; its parameters $\\theta$ are learned from labelled examples.',
    'The network stacks <b>representations</b>: symbols → vectors → local patterns → an order-aware summary → a probability.',
    '<b>Training</b> compares $\\hat y$ with the label $y$ and adjusts every weight; a probabilistic <b>baseline</b> without learned features sets the bar.'],
  fig:overviewFigure, ex:true },
{ id:'data', sec:'Data', title:'Task and data',
  pts:['<b>Task</b>: binary classification, estimate the probability that one SMS is spam.',
    `<b>Data</b>: SMS Spam Collection [1], ${nf(total)} messages, ${nf(DS.messages)} after removing duplicates; stratified split ${nf(DS.splits.train.messages)} / ${nf(DS.splits.val.messages)} / ${nf(nTest)}.`,
    `<b>Imbalance</b>: only ${(spamShare * 100).toFixed(1)} % spam, so “always legitimate” is already ${(100 - spamShare * 100).toFixed(1)} % accurate; accuracy is misleading, we report precision, recall and F$_1$.`],
  fig:'data',
  eq:{ title:'Evaluation', tex:R`P = \frac{\mathrm{TP}}{\mathrm{TP} + \mathrm{FP}}, \qquad R = \frac{\mathrm{TP}}{\mathrm{TP} + \mathrm{FN}}, \qquad F_1 = \frac{2PR}{P + R}`,
    where:'TP: spam flagged; FP: legitimate flagged; FN: spam missed. Flagged when $\\hat y > 0.5$.' } },
{ id:'splits', sec:'Data', title:'Training, validation and test data',
  pts:[`Three <b>disjoint</b> subsets, drawn stratified (${(spamShare * 100).toFixed(1)} % spam in each) with a fixed seed, so every model sees exactly the same messages.`,
    '<b>Training</b>: the only data that changes the weights; the vocabulary, the BPE merges and the Naive Bayes counts are learned from it alone.',
    '<b>Validation</b>: never used for a weight update, but scored after every epoch to choose when to stop. It influences the final model, so its score is slightly optimistic.',
    '<b>Test</b>: used once, after training; nothing is tuned on it, so it estimates the error on new messages. Disguised test sets are made from it, disguised training copies only from the training split.'],
  fig:splitsFigure,
  eq:{ tex:R`\hat\theta = \theta^{(e^*)}, \quad e^* = \arg\min_{e}\, \mathcal{L}\big(\theta^{(e)};\, ${cls('out', R`D_{\text{val}}`)}\big), \qquad \text{reported: } F_1\big(f_{\hat\theta};\, ${cls('tok', R`D_{\text{test}}`)}\big)`,
    where:'$\\theta^{(e)}$: weights after epoch $e$, learned from $D_{\\text{train}}$ only; the three sets share no message.' } },
{ id:'tokens', sec:'Network', title:'Tokens', at:'tokens', ex:true,
  pts:['A network computes with numbers: text is cut into <b>tokens</b> and each token is replaced by an integer id from a fixed <b>vocabulary</b>.',
    `Vocabulary: the ${nf(VOCAB.word)} most frequent training words; every other word shares the id <b>unknown</b>, the model's blind spot.`,
    `Mini-batches need equal lengths: messages are <b>padded</b> with zeros (or cut) to $T = ${Tlen}$, the 95th percentile of training lengths.`],
  fig:'tokens',
  eq:{ tex:R`\mathbf{x} = (\underbrace{0, \dots, 0}_{\text{padding}},\; ${cls('tok', R`x_s, \dots, x_T`)}), \qquad x_t \in \{0, 1, \dots, ${VOCAB.word - 1}\}`,
    where:'id 0 is padding, id 1 an unknown word.' } },
{ id:'embed', sec:'Network', title:'Embedding', at:'embed', ex:true,
  pts:['Ids are arbitrary labels: a <b>one-hot</b> vector keeps a word\'s identity but puts every pair of words at the same distance.',
    `An <b>embedding</b> maps each id to a dense, learned vector in $\\mathbb{R}^{${Hd}}$; it is a linear layer applied to the one-hot vector.`,
    `Trained through the classification loss, words with the same role (<span class="tt">prize</span>, <span class="tt">cash</span>) get nearby vectors; ${Math.round(PW.embed / sumP(PW) * 100)} % of all weights live here.`],
  fig:'embed',
  eq:{ tex:R`${cls('emb', R`\mathbf{e}_t`)} = ${cls('emb', 'E')}\,[\,${cls('tok', 'x_t')}\,], \qquad ${cls('emb', 'E')} \in \mathbb{R}^{${VOCAB.word} \times ${Hd}}`,
    where:'$x_t$: id at position $t$; $\\mathbf{e}_t$: its row. The padding row is fixed at zero.' } },
{ id:'conv', sec:'Network', title:'Convolution', at:'conv', ex:true,
  pts:['The evidence in spam is often <b>local</b>: short phrases such as <span class="tt">you have won</span> or <span class="tt">call now</span>.',
    `A 1-D <b>convolution</b> slides a learned filter over every window of ${Ks} consecutive word vectors: a learned, soft n-gram detector [2].`,
    `<b>Weight sharing</b>: the same filter at every position finds a phrase wherever it occurs; ${Nf} filters give a ${Tlen} × ${Nf} feature map, ReLU keeps positive evidence.`],
  fig:'conv',
  eq:{ tex:R`${cls('conv', R`c^{(k)}_t`)} = \max\Big(0,\; \sum_{\tau=-2}^{2} ${cls('conv', R`W^{(k)}_{\tau}`)} \cdot ${cls('emb', R`\mathbf{e}_{t+\tau}`)} + b^{(k)}\Big)`,
    where:`$W^{(k)}_\\tau$: row $\\tau$ of filter $k$; $b^{(k)}$: its bias; ${nf(PW.conv)} weights in all.` } },
{ id:'pool', sec:'Network', title:'Max-pooling', at:'pool', ex:true,
  pts:['<b>Pooling</b> summarises neighbouring outputs: of every two positions keep the stronger response, for each filter separately.',
    `It halves the sequence (${Tlen} → ${Jlen}), makes the features tolerant to small shifts of a phrase, and has no parameters.`,
    `The recurrent layer then reads ${Jlen} steps instead of ${Tlen}.`],
  fig:'pool',
  eq:{ tex:R`${cls('pool', R`m^{(k)}_j`)} = \max\big(${cls('conv', R`c^{(k)}_{2j-1}`)},\; ${cls('conv', R`c^{(k)}_{2j}`)}\big), \qquad j = 1, \dots, ${Jlen}`, where:null } },
{ id:'lstm', sec:'Network', title:'Reading in order: LSTM', at:'lstm', ex:true,
  pts:['A <b>recurrent</b> network reads a sequence step by step and updates a hidden state $\\mathbf{h}_t = g(\\mathbf{m}_t, \\mathbf{h}_{t-1})$ that summarises what it has read.',
    'Plain recurrent networks forget: gradients through many steps <b>vanish</b>. The <b>LSTM</b> [3] adds a cell state that is updated additively, through <b>gates</b> in $(0, 1)$ that decide what to forget, write and expose.',
    `Here it reads the ${Jlen} pooled vectors; the final state $\\mathbf{h}_T$ (${Nu} numbers) represents the message. The plot: $P(\\text{spam})$ if the message ended at step $t$.`],
  fig:'lstm',
  eq:{ tex:R`${cls('lstm', R`\mathbf{c}_t`)} = ${cls('lstm', R`\mathbf{f}_t`)} \odot \mathbf{c}_{t-1} + ${cls('lstm', R`\mathbf{i}_t`)} \odot ${cls('lstm', R`\tilde{\mathbf{c}}_t`)}, \qquad ${cls('lstm', R`\mathbf{h}_t`)} = ${cls('lstm', R`\mathbf{o}_t`)} \odot \tanh(\mathbf{c}_t)`,
    where:'$\\mathbf{f}_t, \\mathbf{i}_t, \\mathbf{o}_t$: forget, input and output gates, each $\\sigma(W\\mathbf{m}_t + U\\mathbf{h}_{t-1} + \\mathbf{b})$; $\\tilde{\\mathbf{c}}_t$: candidate.' } },
{ id:'dense', sec:'Network', title:'From a vector to a probability', at:'dense', ex:true,
  pts:['The last layer is a <b>logistic regression</b> on the learned features: a weighted sum $z = \\mathbf{w}^{\\top}\\mathbf{h}_T + b$, the logit.',
    'The <b>sigmoid</b> turns the logit into a probability $\\hat y \\in (0, 1)$; the message is flagged as spam when $\\hat y > 0.5$.',
    `<b>Dropout</b> ${hyper.dropout} zeroes random units during training only, a regulariser against overfitting ${nf(DS.splits.train.messages)} messages.`],
  fig:'dense',
  eq:{ tex:R`${cls('out', R`\hat y`)} = \sigma(z) = \frac{1}{1 + e^{-z}}, \qquad z = ${cls('out', R`\mathbf{w}^{\top}`)}\, ${cls('lstm', R`\mathbf{h}_T`)} + b`, where:null } },
{ id:'objective', sec:'Training', title:'Training objective and setup', at:'all',
  pts:['Training is <b>maximum likelihood</b>: making the observed labels most probable is the same as minimising the binary <b>cross-entropy</b>.',
    `<b>Class weighting</b>: spam is weighted by $\\alpha = ${DS.splits.train.ham}/${DS.splits.train.spam} \\approx ${posW.toFixed(1)}$ so both classes contribute equally; otherwise “always legitimate” would already have a low loss.`,
    `<b>Regularisation</b>: dropout and early stopping on the validation loss limit overfitting; the table lists every setting.`],
  fig:x => setupTable(x.fb),
  eq:{ title:'Objective', tex:R`\mathcal{L} = -\frac{1}{N} \sum_{i=1}^{N} \Big[\, \alpha\, y_i \log ${cls('out', R`\hat y_i`)} + (1 - y_i) \log\big(1 - ${cls('out', R`\hat y_i`)}\big) \Big]`,
    where:'$y_i \\in \\{0, 1\\}$: label (1 for spam); $\\hat y_i$: prediction; $N$: messages in a mini-batch.' } },
{ id:'algorithm', sec:'Training', title:'Training algorithm: mini-batch gradient descent', at:'all',
  pts:['<b>Gradient descent</b>: the loss is a function of all weights $\\theta$; its gradient points uphill, so a small step against it lowers the loss.',
    `<b>Mini-batches</b> (stochastic gradient descent): the gradient is estimated on ${hyper.batch_size} shuffled messages instead of all ${nf(nTrain)}, giving ${perEpoch(nTrain)} cheap, noisy steps per epoch instead of one exact step; the noise also helps generalisation.`,
    `<b>Backpropagation</b> computes every layer's gradient with the chain rule, from the output back to the embedding (through time inside the LSTM); <b>Adam</b> [4] adapts the step of each weight using running averages of its gradient.`],
  fig:loopFigure,
  eq:{ title:'Update rule (Adam)', tex:R`\begin{gathered} \mathbf{g} = \nabla_\theta \mathcal{L}_{\text{batch}}, \quad \mathbf{m} \leftarrow \beta_1 \mathbf{m} + (1 - \beta_1)\,\mathbf{g}, \quad \mathbf{v} \leftarrow \beta_2 \mathbf{v} + (1 - \beta_2)\,\mathbf{g}^2 \\ \theta \leftarrow \theta - ${cls('out', R`\eta`)}\, \frac{\hat{\mathbf{m}}}{\sqrt{\hat{\mathbf{v}}} + \epsilon} \end{gathered}`,
    where:'$\\eta = 10^{-3}$: learning rate; $\\beta_1 = 0.9$, $\\beta_2 = 0.999$; $\\hat{\\mathbf m}, \\hat{\\mathbf v}$: bias-corrected averages (momentum, gradient size).' } },
{ id:'training', sec:'Training', title:'Epochs and training curves', at:'all',
  pts:[`An <b>epoch</b> is one full pass over the training split: ${perEpoch(nTrain)} mini-batch updates. Each epoch fits the training data more closely.`,
    '<b>Generalisation</b>: the training loss (dashed) keeps falling, while the validation loss (solid) reaches its minimum after a few epochs and then rises: <b>overfitting</b>, the network starts to memorise.',
    `<b>Early stopping</b> waits ${hyper.patience} epochs (the <i>patience</i>) after that minimum, then restores the best weights; the shaded epochs are discarded.`],
  fig:'training' },
{ id:'epochs', sec:'Training', title:'How many epochs?', at:'all',
  pts:[`The number of epochs is not fixed in advance: too few <b>underfit</b>, too many <b>overfit</b>. Each run is allowed ${hyper.epochs} and stops itself on the validation loss.`,
    `Every run stopped after ${runRange(1)[0]}–${runRange(1)[1]} epochs; the kept weights come from epoch ${runRange(0)[0]}–${runRange(0)[1]}. The seed changes the initial weights and the batch order, hence small differences.`,
    `With disguised copies the split doubles (${nf(nAug)} messages, ${perEpoch(nAug)} updates per epoch): the word network reaches its best weights within the first epoch.`],
  fig:epochsFigure,
  eq:{ title:'Early stopping', tex:R`e^* = \arg\min_{e \le E}\, \mathcal{L}_{\text{val}}\big(\theta^{(e)}\big), \qquad \text{stop at the first } E \text{ with } E - e^* = ${cls('out', 'p')}`,
    where:`$p = ${hyper.patience}$: patience; the weights $\\theta^{(e^*)}$ are restored. Naive Bayes needs no epochs: one counting pass.` } },
{ id:'nb', sec:'Baseline', title:'Baseline: TF-IDF and Naive Bayes', lane:'nb', ex:true,
  pts:['A <b>generative</b> classifier: model how each class produces words, $P(\\mathbf{x} \\mid c)$, and invert it with <b>Bayes\' rule</b>.',
    'The <b>naive</b> assumption (features independent given the class) turns the log-odds into a sum of per-feature evidence: a linear model [5].',
    `Features: words and word pairs weighted by <b>TF-IDF</b>; no learned representation, trains in ${X.variants.naive_bayes.train_s.toFixed(2)} s.`],
  fig:'nb',
  eq:{ tex:R`\log \frac{P(\text{spam} \mid \mathbf{x})}{P(\text{ham} \mid \mathbf{x})} = \beta_0 + \sum_j ${cls('tok', R`\mathrm{tfidf}_j(\mathbf{x})`)}\, ${cls('nb', R`\log \frac{\theta_{\text{spam},j}}{\theta_{\text{ham},j}}`)}`,
    where:'$\\beta_0$: log ratio of class frequencies; $\\theta_{c,j}$: smoothed frequency of feature $j$ in class $c$.' } },
{ id:'disguise', sec:'Robustness', title:'Disguised words and sub-words', at:'tokens',
  pts:['<b>Distribution shift</b>: spammers disguise words (<span class="tt">FR33</span>, <span class="tt">c.l.a.i.m</span>, look-alike characters) so that filters stop recognising them.',
    'With a word vocabulary every disguised word is out of vocabulary and becomes <b>unknown</b>: its evidence disappears.',
    `<b>Byte-pair encoding</b> [6] learns ${nf(VOCAB.bpe)} sub-words by repeatedly merging frequent pairs; an unseen word still splits into known pieces.`],
  fig:'disguise' },
{ id:'robust', sec:'Robustness', title:'Robustness to disguise',
  pts:[`Robustness test: a growing share of the words in the ${nf(nTest)} test messages is disguised, and every trained model is scored again.`,
    '<b>Data augmentation</b>: each training message is added once more with 30 % of its words disguised, so the network can learn invariance to disguise.'],
  fig:'robust' },
{ id:'results', sec:'Results', title:'Results',
  pts:[`Test split (${nf(nTest)} messages), mean of three seeds. Two questions: do learned representations help on clean text, and do they survive disguise?`],
  fig:'results' },
{ id:'conclusion', sec:'Results', title:'Conclusions', kind:'text',
  pts:[`On clean text the sub-word network with disguised training <b>ties</b> the baseline (F$_1$ ${f1('cnn_lstm_bpe_aug').toFixed(2)}).`,
    `Under heavy disguise the baseline degrades least (${f50('naive_bayes').toFixed(2)} at 50 %); the best network reaches ${f50('cnn_lstm_bpe_aug').toFixed(2)}.`,
    `Sub-words alone lose precision (${metric('cnn_lstm_bpe', .5).precision.mean.toFixed(2)} at 50 %): fragments of disguised legitimate messages look like spam.`,
    `Short messages with strong lexical cues leave little for learned representations to add, at about ${Math.round(X.variants.cnn_lstm_bpe_aug.train_s / X.variants.naive_bayes.train_s)} times the training time.`] },
{ id:'impl', sec:'Appendix', title:'Implementation',
  pts:[`The architecture follows a Keras text-classification tutorial, rebuilt in PyTorch. All numbers come from one run (<span class="tt">${F.run_id}</span>).`],
  fig:x => implTable(x.fb) },
{ id:'refs', sec:'Appendix', title:'References', kind:'refs' },
];

// ---------- frame building: every revealable part carries data-step="n" ----------
const seen = new Set(), state = {};
let cur = Math.max(0, SLIDES.findIndex(p => p.id === q.get('slide'))), beat = 0, steps = 1, figInfo = null;
const stepEl = (el, n) => { el.dataset.step = n; return el; };
function goId(id) { const i = SLIDES.findIndex(p => p.id === id); if (i >= 0) { cur = i; render(false); } }
function jump(id) { goId(id); }   // used by the workflow strip and the overview figure

// corners instead of bars: the section in small capitals (top left), the frame number and the theme switch (top right)
function corners(pg, P) {
  const l = h('div', 'cornl', P.sec || ''); if (P.sec) l.onclick = () => goId('outline');
  const r = h('div', 'cornr'), tb = h('button', 'tbtn', theme === 'dark' ? 'light (T)' : 'dark (T)');
  tb.onclick = () => { toggleTheme(); tb.blur(); }; r.append(h('span', null, `${cur + 1} / ${SLIDES.length}`), tb); pg.append(l, r);
}
function buildTitle(pg) {
  const tp = h('div', 'tp');
  tp.append(stepEl(h('h1', null, 'Detecting SMS spam with a<br>convolutional–recurrent network'), 0));
  tp.append(stepEl(h('div', 'au', 'and a comparison with a probabilistic baseline'), 0));
  tp.append(stepEl(h('div', 'meta', 'Deep Learning, project 4.6 · December 2026'), 0));
  pg.append(tp); figInfo = { fb:null }; return 1;
}
function buildOutline(pg, P) {
  pg.append(h('div', 'ftitle', `<h1 class="t">${P.title}</h1>`));
  const ol = h('ol', 'toc');
  SECS.forEach((s, i) => { const li = stepEl(h('li', null, `<span class="n">${i + 1}</span><span class="s">${s}</span><span class="d">${SECDESC[s]}</span>`), 0); li.onclick = () => goId(SLIDES.find(z => z.sec === s).id); ol.append(li); });
  pg.append(ol); figInfo = { fb:null }; return 1;
}
function buildRefs(pg, P) {
  pg.append(h('div', 'ftitle', `<h1 class="t">${P.title}</h1>`));
  const ol = h('ol', 'refs'); REFS.forEach(([, s]) => ol.append(stepEl(h('li', null, s), 0))); pg.append(ol); figInfo = { fb:null }; return 1;
}
function buildText(pg, P) {   // a frame of bullets only, revealed one by one
  const ft = h('div', 'ftitle', `<h1 class="t">${P.title}</h1>`); pg.append(ft);
  const ul = h('ul', 'pts big'); P.pts.forEach((s, i) => ul.append(stepEl(h('li', null, md(s)), i))); pg.append(ul);
  figInfo = { fb:null }; return P.pts.length;
}
function buildContent(pg, P) {
  const ft = h('div', 'ftitle'); ft.append(h('h1', 't', P.title)); pg.append(ft);
  const hasEq = !!P.eq; const S = { fig:1, eq:hasEq ? 2 : null, obs:hasEq ? 3 : 2 };
  const ul = h('ul', 'pts'); P.pts.forEach((s, i) => ul.append(stepEl(h('li', null, md(s)), i ? S.fig : 0))); pg.append(ul);
  const fg = h('figure'), fb = h('div', 'figbody'), ctl = h('div', 'ctrl'); fg.append(fb, ctl); pg.append(stepEl(fg, S.fig));
  const bottom = h('div', 'bottom'); pg.append(bottom);
  // underneath the figure: the formula (with a "where" line for its terms) and the observation on the example
  if (hasEq) { const b = h('div', 'eqcol'); b.innerHTML = `<div class="lab">${P.eq.title || 'Formally'}</div><div class="eqbox">${tex(P.eq.tex, true)}</div>` + (P.eq.where ? `<div class="where">where ${md(P.eq.where)}</div>` : ''); bottom.append(stepEl(b, S.eq)); }
  const ob = h('div', 'obs'); ob.body = h('span'); ob.append(h('span', 'k', P.ex ? `Example: ${msg.toLowerCase()}` : 'Observation'), ob.body); bottom.append(stepEl(ob, S.obs));
  const ctx = { fb, ctl, state, slider:null, note:s => ob.body.innerHTML = s };
  const r = (typeof P.fig === 'function' ? P.fig(ctx) : FIGLIB.find(z => z.id === P.fig).fig(ctx)) || {};
  if (!ctl.children.length) ctl.style.display = 'none';
  if (!ob.body.innerHTML) ob.style.display = 'none';
  figInfo = { fb, play:r.play, end:r.end, dur:r.dur, ctx, S };
  return S.obs + 1;
}

function applyBeat(pg) { pg.querySelectorAll('[data-step]').forEach(e => e.classList.toggle('off', +e.dataset.step > beat)); }
function fit() { const pg = document.querySelector('.page'); if (pg) pg.style.transform = `scale(${Math.min(innerWidth / 1600, innerHeight / 900)})`; }
function render(keepBeat) {
  clearTimers();
  const P = SLIDES[cur], st = document.getElementById('stage'), pg = h('div', 'page instant' + (P.kind === 'title' ? ' titlepage' : ''));
  st.replaceChildren(pg); fit();
  if (P.kind !== 'title') corners(pg, P);
  const body = h('div', 'fbody'); pg.append(body);
  steps = P.kind === 'title' ? buildTitle(body) : P.kind === 'outline' ? buildOutline(body, P) : P.kind === 'refs' ? buildRefs(body, P) : P.kind === 'text' ? buildText(body, P) : buildContent(body, P);
  const key = P.id + '|' + msg + '|' + theme, first = !seen.has(key);
  if (keepBeat === true) beat = Math.min(beat, steps - 1); else if (keepBeat === 'end' || q.get('full')) beat = steps - 1; else beat = 0;
  if (!first || beat >= figStep()) seen.add(key);
  applyBeat(pg); fit();
  requestAnimationFrame(() => pg.classList.remove('instant'));
  if (figInfo.end && (keepBeat || !first)) figInfo.end();
  bar(); setURL();
}
function figStep() { return figInfo && figInfo.S ? figInfo.S.fig : 99; }
function revealTo(b) {
  const pg = document.querySelector('.page'), key = SLIDES[cur].id + '|' + msg + '|' + theme, was = beat; beat = b; applyBeat(pg);
  if (was < figStep() && beat >= figStep() && !seen.has(key)) { seen.add(key); const d = figInfo.dur || 1100; drawOn(figInfo.fb, d); if (figInfo.play) later(figInfo.play, d + 150); }
}
function next() { if (beat < steps - 1) revealTo(beat + 1); else if (cur < SLIDES.length - 1) { cur++; render(false); } }
function prev() { if (beat > 0) { beat--; applyBeat(document.querySelector('.page')); } else if (cur > 0) { cur--; render('end'); } }
function toggleTheme() { applyTheme(theme === 'dark' ? 'light' : 'dark'); render(true); }
function setURL() { const u = new URL(location.href); u.searchParams.set('slide', SLIDES[cur].id); u.searchParams.set('theme', theme); u.searchParams.set('msg', msg); u.searchParams.delete('full'); history.replaceState(null, '', u); }
function bar() {
  const pb = document.getElementById('pbar'); if (!pb) return;
  pb.innerHTML = `<span>PROTOTYPE · round 14 · frame ${cur + 1}/${SLIDES.length} · example ${Object.keys(F.presets).indexOf(msg) + 1}/${Object.keys(F.presets).length} (M) · T theme · H hide</span>`;
}

addEventListener('resize', fit);
addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') { cur = 0; render(false); }
  else if (e.key === 'End') { cur = SLIDES.length - 1; render(false); }
  else if (e.key === 'a' || e.key === 'A') { clearTimers(); revealTo(steps - 1); if (figInfo.end) figInfo.end(); }
  else if (e.key === 'r' || e.key === 'R') { if (!figInfo.fb) {} else if (beat < figStep()) revealTo(figStep()); else { clearTimers(); const d = figInfo.dur || 1100; drawOn(figInfo.fb, d); if (figInfo.play) later(figInfo.play, d + 150); } }
  else if (e.key === 'm' || e.key === 'M') { const ks = Object.keys(F.presets); msg = ks[(ks.indexOf(msg) + 1) % ks.length]; filt = null; render(true); }
  else if (e.key === 't' || e.key === 'T') toggleTheme();
  else if (e.key === '[' || e.key === ']') { const s = figInfo.ctx && figInfo.ctx.slider; if (s) s(e.key === ']' ? 1 : -1); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nobar');
}, true);   // capture: a focused slider must not swallow the presenter's arrow keys
document.addEventListener('input', e => { if (e.target.type === 'range') later(() => e.target.blur(), 0); });

Promise.all(['24px "CMU Serif"', 'italic 24px "CMU Serif"', '700 24px "CMU Serif"', '24px KaTeX_Main', '24px "CMU Typewriter"', '24px Excalifont'].map(f => document.fonts.load(f)))
  .catch(() => {}).then(() => render(false));
