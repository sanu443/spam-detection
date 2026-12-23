// The talk: an interactive presentation of the SMS spam project (served by `spamdet explore`, or opened from disk).
// One idea per frame: two short points, one hand-drawn figure that draws itself and can be stepped through, then the
// formula with its terms and an observation on the running example. Every number and every figure value comes from
// data.js, a snapshot of the trained models' real outputs (`spamdet explore --export`); when the page is served by
// `spamdet explore`, "your message" scores a typed message live through /api/trace.
// Keys: → / Space / PageDown next step, ← / PageUp back, Home / End, O outline, A whole frame, R replay the figure,
// M next example message, L your own message (live), T theme, [ ] figure slider, F fullscreen, ? keys.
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
let theme = THEMES[q.get('theme')] ? q.get('theme') : (localStorage.getItem('spamdet-theme') || 'dark');
function applyTheme(name) {
  theme = THEMES[name] ? name : 'dark';
  for (const k of Object.keys(T)) delete T[k];
  Object.assign(T, THEMES[theme]);
  Object.assign(C, T, { tok:T.purple, emb:T.teal, conv:T.yellow, pool:T.orange, lstm:T.green, out:T.gold, nb:T.pink, spam:T.red, ham:T.blue, pos:T.teal, neg:T.pink });
  for (const k of ['bg', 'ink', 'mute', 'faint', 'note', 'tok', 'emb', 'conv', 'pool', 'lstm', 'out', 'nb', 'spam', 'ham'])
    document.documentElement.style.setProperty('--' + k, C[k]);
  document.body.classList.remove('theme-dark', 'theme-light'); document.body.classList.add('theme-' + theme);
  try { localStorage.setItem('spamdet-theme', theme); } catch (_) {}
}
applyTheme(theme);
const MODELS = [
  { k:'naive_bayes', name:'Naive Bayes', ck:'nb', mk:'square' },
  { k:'cnn_lstm_word', name:'CNN-LSTM, words', ck:'lstm', mk:'circle' },
  { k:'cnn_lstm_bpe', name:'CNN-LSTM, sub-words', ck:'emb', mk:'tri' },
  { k:'cnn_lstm_bpe_aug', name:'CNN-LSTM, sub-words + disguised training', ck:'out', mk:'diamond' },
].map(m => ({ ...m, get c() { return C[m.ck]; } }));
const MK = Object.fromEntries(MODELS.map(m => [m.k, m]));

// ---------- small helpers ----------
const fix = s => s;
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
    rows.forEach((r, i) => { const y = top + i * rh, g = K.g({ cls:'hov er', data:{ i } });
      K.within(g, () => {
        K.text(lw - 16, y + 22, esc(toks[i].text), { a:'end', fs:Math.min(23, (lw - 24) / Math.max(1, toks[i].text.length) / .55), font:'tt', c:toks[i].known ? T.ink : C.spam });
        r.forEach((v, k) => { const a = Math.min(1, Math.abs(v) / mx * 1.4); K.crisp(lw + k * cw + 1.5, y + 1.5, cw - 3, rh - 3, mix(T.bg, v >= 0 ? C.pos : C.neg, a), { rx:3 }); });
        K.text(lw + nd * cw + 34, y + 22, '', { fs:21, a:'start', cls:'cos' });
      }); });
    K.rect(lw - 4, top - 4, nd * cw + 8, n * rh + 8, { c:C.emb, sw:2, rough:1 });
    put(x.fb, K.svg, false);
    const o0 = `${n} rows $\\mathbf{e}_t$ (teal positive, pink negative); the ${s0} padding rows are zero.`;
    x.note(md(o0), null, true);
    const norm = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0)), cos = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0) / (norm(a) * norm(b) + 1e-9);
    const gs = [];   // no hover: a cosine over the 24 shown dimensions would suggest more than it measures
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
          K.text(cx, 92, `step ${k + 1}`, { fs:Math.min(21, bw * .26), c:on ? T.bg : T.ink });
          K.text(cx - bw / 2 + 4, 134, esc(labs[k]), { fs:Math.min(20, cw * .4), font:'tt', rot:28, a:'start', c:T.mute }); });
        if (k < J - 1) K.arrow(cx + bw / 2 + 2, 84, cx + cw - bw / 2 - 4, 84, { sw:1.4, rough:.5, hl:9 }); }
      const ax = K.axes({ x:L, y:290, w:W, h:220, xmin:0, xmax:J, ymin:0, ymax:1, yt:[[0, '0'], [.5, '0.5'], [1, '1']] });
      K.line(L, ax.Y(.5), L + W, ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 }); K.text(L + W - 6, ax.Y(.5) - 12, 'decision threshold', { fs:20, a:'end', mute:true });
      K.text(L - 70, ax.Y(.5) + 8, 'P(spam) so far', { fs:22, rot:-90 });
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
    K.text(x0 + 32 * bw, 18, `(a) what each of the ${Nu} units adds to z, sorted`, { fs:22, mute:true });
    K.line(x0 - 6, y0, x0 + Nu * bw + 6, y0, { c:T.mute, sw:1.4, rough:.3 });
    order.forEach(([v, i], k) => { const g = K.g({ cls:'hov du', data:{ i } }), col = v >= 0 ? C.spam : C.ham;
      K.within(g, () => { const hh = Math.max(1.5, Math.abs(v) * sc); K.rect(x0 + k * bw + 1, v >= 0 ? y0 - hh : y0, bw - 2, hh, { c:col, fill:col, fs:'solid', sw:1, rough:.5 });
        K.crisp(x0 + k * bw, y0 - 160, bw, 320, 'transparent'); }); });
    const sp = push.reduce((a, c) => a + c, 0);
    K.text(x0 + 32 * bw, 400, `sum ${sp.toFixed(2)}  +  bias ${b < 0 ? '−' : ''}${Math.abs(b).toFixed(2)}  =  z = ${z.toFixed(2)}`, { fs:24 });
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
      const a = K.axes({ x:330, y:50, w:720, h:280, xmin:.5, xmax:Math.max(n, 5) + .5, ymin:0, ymax:mxL, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[mxL / 2, (mxL / 2).toFixed(2)], [mxL, mxL.toFixed(2)]], xl:'epoch', yl:'weighted loss' });
      const xb = a.X(Hs[best].epoch);
      if (best < n - 1) K.rect(xb, a.Y(mxL), a.X(Hs[n - 1].epoch) - xb + 10, a.Y(0) - a.Y(mxL), { c:'none', fill:T.mute, gap:12, fw:.7, sw:.1, op:.35 });
      K.line(xb, a.Y(0), xb, a.Y(mxL), { c:C.out, sw:2, dash:[8, 6], rough:.4 });
      K.text(xb + 10, 34, `best epoch ${Hs[best].epoch}: these weights are kept`, { a:'start', fs:21, c:C.out });
      if (best < n - 1) K.text((xb + a.X(Hs[n - 1].epoch)) / 2 + 5, a.Y(mxL * .62), 'discarded', { fs:20, mute:true });
      const P = (ax, key) => Hs.map(e => [ax.X(e.epoch), ax.Y(e[key])]);
      K.poly(P(a, 'train_loss'), { c, sw:2.2, dash:[9, 7], rough:.5 }); P(a, 'train_loss').forEach(([px, py]) => K.mark('circle', px, py, T.bg, 5, { c }));
      K.poly(P(a, 'val_loss'), { c, sw:2.6, rough:.5 }); P(a, 'val_loss').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
      K.line(1110, 150, 1150, 150, { c, sw:2.2, dash:[9, 7], rough:.3 }); K.text(1162, 157, 'training', { a:'start', fs:21 });
      K.line(1110, 190, 1150, 190, { c, sw:2.6, rough:.3 }); K.text(1162, 197, 'validation', { a:'start', fs:21 });
      put(x.fb, K.svg);
      const e = Hs[best];
      x.note(`${MK[mk].name}, first seed: minimum validation loss at epoch ${e.epoch} (${e.val_loss.toFixed(3)}); training stopped after epoch ${Hs[n - 1].epoch}. The training loss is averaged over the epoch with dropout on, so it starts higher. Mean training time ${X.variants[mk].train_s.toFixed(1)} s per run.`,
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
    K.svg.querySelectorAll('.nr').forEach(g => { const r = rows[+g.dataset.i]; g.onmouseenter = () => x.note(r.prior ? `Log prior ratio β₀ = ${Nb.prior_logit.toFixed(2)}, from the ${(DS.splits.train.spam_ratio * 100).toFixed(1)} % spam share of the training split.` : `<span class="tt">${esc(r.feature)}</span>: tf-idf ${r.tfidf.toFixed(2)} × log-ratio ${r.weight.toFixed(2)} = ${r.contribution.toFixed(2)}; θ<sub>spam</sub>/θ<sub>ham</sub> = ${(r.p_spam / r.p_ham).toFixed(r.p_spam > r.p_ham ? 0 : 3)}.`); g.onmouseleave = () => x.note(o0, null, true); });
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
    const types = ['clean', 'swap', 'leet', 'separator', 'drop_vowels', 'homoglyph', 'mixed'], tl = { clean:'clean', swap:'swap', leet:'leet', separator:'s.e.p.', drop_vowels:'vowels', homoglyph:'homoglyph', mixed:'mixed' };
    const hx = 700, hy = 70, cwid = 78, rh = 64;
    K.text(hx + 3.5 * cwid + 110, 26, 'F₁ at 50 % by perturbation type', { fs:22, mute:true });
    types.forEach((t, j) => K.text(hx + 140 + j * cwid + cwid / 2, hy + 6, tl[t], { fs:19, font:'tt', rot:-35, a:'start', c:T.mute }));
    MODELS.forEach((m, i) => { const lg = K.g({ cls:'hov lg', data:{ k:m.k } }); K.within(lg, () => { K.text(hx + 100, hy + 50 + i * rh, m.name.replace('CNN-LSTM, sub-words + disguised training', '+ disguised').replace('CNN-LSTM, ', ''), { a:'end', fs:20, c:m.c }); K.mark(m.mk, hx + 120, hy + 43 + i * rh, m.c, 6); K.crisp(hx - 110, hy + 20 + i * rh, 245, rh - 8, 'transparent'); });
      types.forEach((t, j) => { const v = X.per_type[m.k][t].mean, g = K.g({ cls:'hov cell', data:{ m:m.k, t } });
        K.within(g, () => { K.crisp(hx + 140 + j * cwid + 2, hy + 16 + i * rh + 2, cwid - 4, rh - 4, mix(T.bg, v < .6 ? C.spam : C.green, v < .6 ? Math.min(1, (.6 - v) * 2.2 + .25) : Math.min(1, (v - .6) * 2.4)), { rx:4 });
          K.text(hx + 140 + j * cwid + cwid / 2, hy + 16 + i * rh + rh / 2 + 8, v.toFixed(2), { fs:21 }); }); }); });
    K.rect(hx + 140, hy + 16, types.length * cwid, MODELS.length * rh, { c:T.mute, sw:1.3, rough:.6 });
    put(x.fb, K.svg, false);
    const f = k => metric(k, .5).f1.mean;
    const o0 = `At 50 %: Naive Bayes ${f('naive_bayes').toFixed(2)}, sub-words with disguised training ${f('cnn_lstm_bpe_aug').toFixed(2)}, words ${f('cnn_lstm_word').toFixed(2)}, sub-words alone ${f('cnn_lstm_bpe').toFixed(2)}. Separators are the hardest perturbation for every network.`;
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
    const notes = [`Naive Bayes ${V.naive_bayes.metrics.f1.mean.toFixed(3)} and sub-words with disguised training ${V.cnn_lstm_bpe_aug.metrics.f1.mean.toFixed(3)} are tied on clean text; both CNN-LSTMs without augmentation trail at ${V.cnn_lstm_word.metrics.f1.mean.toFixed(2)}.`,
      'Naive Bayes loses least under perturbation; the plain sub-word network loses most.',
      `Sub-words alone: precision ${metric('cnn_lstm_bpe', .5).precision.mean.toFixed(2)}. Most of its alarms at 50 % are perturbed ham.`,
      'Recall at 50 % is highest for the sub-word network with disguised training.',
      `Naive Bayes trains about ${Math.round(X.variants.cnn_lstm_word.train_s / X.variants.naive_bayes.train_s)} times faster than the word CNN-LSTM.`,
      'Per message, every model classifies in well under a millisecond.',
      `Sub-words shrink the embedding from ${nf(VOCAB.word * Hd)} to ${nf(VOCAB.bpe * Hd)} parameters.`];
    const o0 = `Naive Bayes ties on clean text (F₁ ${V.naive_bayes.metrics.f1.mean.toFixed(2)}) and is best at 50 % (${fN('naive_bayes').toFixed(2)}); sub-words with disguised training is the best network (${fN('cnn_lstm_bpe_aug').toFixed(2)}).`;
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
    K.within(g, () => { K.rect(xs[i], y, bw, bh, { c, sw:2.4 }); K.text(xs[i] + bw / 2, y + 34, nm, { fs:24, c }); K.text(xs[i] + bw / 2, y + 62, sub, { fs:19 }); });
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
  K.within(g, () => { K.rect(xs[1], ny, wb, 64, { c:C.tok, sw:2.2 }); K.text(xs[1] + wb / 2, ny + 28, 'count words and word pairs', { fs:21 }); K.text(xs[1] + wb / 2, ny + 52, 'weighted by rarity', { fs:18 });
    K.rect(xs[3], ny, wb, 64, { c:C.nb, sw:2.2 }); K.text(xs[3] + wb / 2, ny + 28, 'add up the evidence per feature', { fs:21 }); K.text(xs[3] + wb / 2, ny + 52, 'features independent given the class', { fs:18 }); });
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
const EPOCHS = X.epochs
  ? Object.fromEntries(Object.entries(X.epochs).map(([k, runs]) => [k, Object.values(runs).map(r => [r.best_epoch, r.epochs_run])]))
  : { cnn_lstm_word:[[2, 5], [3, 6], [2, 5]], cnn_lstm_bpe:[[2, 5], [3, 6], [3, 6]],
      cnn_lstm_word_aug:[[1, 4], [1, 4], [1, 4]], cnn_lstm_bpe_aug:[[2, 5], [2, 5], [4, 7]] };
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
    .forEach(([g, tip], i) => { g.onmouseenter = () => { x.note(tip); x.hl([1, 1, 2, 3, 4, 5][i]); }; g.onmouseleave = () => { x.note(o0); x.hl(-1); }; });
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
      K.text(X0(run) + 12, yy + 7, `kept ${best} of ${run}`, { a:'start', fs:18, mute:true });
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

// =====================================================================================================
// live frames: the page calls the project's real code through the server (`spamdet explore`) while the audience
// watches; opened from disk they show the stored values of the same quantities instead
// =====================================================================================================
const shortName = m => m.name.replace('CNN-LSTM, ', '');
const jget = (url, body) => fetch(url, body ? { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) } : undefined)
  .then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); return j; });
const HOWLIVE = 'Start the page with <span class="tt">uv run spamdet explore</span> to run this live.';

// one message, four models: optionally disguised by the project's obfuscation function, scored by the trained models
function compareFigure(x) {
  const st = x.state.cmp || (x.state.cmp = {});
  const base = fix(F.presets[msg].text);
  if (st.base !== base) Object.assign(st, { base, text:base, strength:0, ms:null, err:null, busy:false,
    probs:Object.fromEntries(MODELS.map(m => [m.k, F.presets[msg].predict[m.k][0]])) });
  const btns = [];
  const draw = () => {
    const K = sketch(1400, 420, 83), x0 = 480, w = 700, words = st.text.split(/\s+/), lines = [''];
    words.forEach(wd => { const cand = (lines[lines.length - 1] + ' ' + wd).trim(); if (tw(cand, 25) > 1210 && lines.length < 2) lines.push(wd); else lines[lines.length - 1] = cand; });
    if (tw(lines[lines.length - 1], 25) > 1210) { let t = lines[lines.length - 1]; while (tw(t + ' …', 25) > 1210) t = t.slice(0, -1); lines[lines.length - 1] = t + ' …'; }
    K.rect(70, 4, 1260, 92, { c:T.mute, sw:1.4, rough:.6 });
    lines.forEach((ln, i) => K.text(96, (lines.length === 1 ? 59 : 41) + i * 34, esc(ln), { a:'start', fs:25, font:'tt' }));
    const top = 128, rowH = 62;
    K.line(x0 + w / 2, top - 6, x0 + w / 2, top + 4 * rowH + 4, { c:T.mute, sw:1.5, dash:[7, 6], rough:.3 });
    K.text(x0 + w / 2, top + 4 * rowH + 30, 'decision threshold 0.5', { fs:19, mute:true });
    K.text(x0, top + 4 * rowH + 30, '0', { fs:19, mute:true }); K.text(x0 + w, top + 4 * rowH + 30, '1', { fs:19, mute:true });
    MODELS.forEach((m, i) => { const y = top + i * rowH, pr = st.probs[m.k], c = pr >= .5 ? C.spam : C.ham;
      K.text(x0 - 22, y + 33, shortName(m), { a:'end', fs:23, c:m.c });
      K.line(x0, y + 46, x0 + w, y + 46, { c:T.faint, sw:1.2, rough:.3 });
      K.rect(x0, y + 8, Math.max(3, pr * w), 36, { c, fill:c, gap:6, sw:1.8 });
      K.text(x0 + w + 20, y + 34, pct(pr), { a:'start', fs:23, c });
      K.text(1392, y + 34, pr >= .5 ? 'spam' : 'legitimate', { a:'end', fs:21, mute:true }); });
    put(x.fb, K.svg);
    btns.forEach(([b, sv]) => { b.disabled = !LIVE || st.busy; b.classList.toggle('sel', sv === st.strength); });
    const flagged = MODELS.filter(m => st.probs[m.k] >= .5).length;
    x.note(st.err ? esc(st.err) : (st.ms != null
      ? `Scored just now by the trained models in ${Math.round(st.ms)} ms${st.strength ? `, after the project's obfuscation function disguised ${st.strength * 100} % of the words` : ''}: ${flagged} of 4 models flag it.`
      : `${flagged} of 4 models flag this message (stored scores). ` + (LIVE ? 'Choose a share of words to disguise: the text is rewritten and scored again, live.' : HOWLIVE)), null, true);
  };
  const run = sv => { if (!LIVE || st.busy) return; st.busy = true; st.err = null; draw();
    const t0 = performance.now();
    (sv ? jget(`api/obfuscate?strength=${sv}&seed=0&text=${encodeURIComponent(st.base)}`).then(j => j.text) : Promise.resolve(st.base))
      .then(text => jget('api/predict', { texts:[text] }).then(pr => { Object.assign(st, { text, strength:sv, ms:performance.now() - t0, probs:Object.fromEntries(MODELS.map(m => [m.k, pr[m.k][0]])) }); }))
      .catch(e => { st.err = e.message || 'The server did not answer.'; })
      .then(() => { st.busy = false; if (st.redraw) st.redraw(); }); };
  x.ctl.append(h('span', 'lab', 'words disguised'));
  [0, .3, .5, .75].forEach(sv => { const b = h('button', 'dz', sv * 100 + ' %'); b.onclick = () => { run(sv); b.blur(); }; btns.push([b, sv]); x.ctl.append(b); });
  st.redraw = draw; draw();
}

// train the network now: every point is an epoch reported by the real training loop, then Naive Bayes on the same data
function liveTrainFigure(x) {
  const st = x.state.lt || (x.state.lt = { k:'cnn_lstm_word', ep:[], info:null, done:null, nb:null, running:false, err:null });
  let btn, sel;
  const draw = () => {
    const live = st.running || st.ep.length > 0, m = MK[st.k], c = m.c;
    const stored = ((X.history || {})[st.k] || [{}])[0].history || V[st.k].history, Hs = live ? st.ep : stored;
    const K = sketch(1400, 420, 91), nmax = Math.max(7, Hs.length), mxL = Math.max(.7, ...Hs.flatMap(e => [e.train_loss, e.val_loss])) * 1.08;
    const a = K.axes({ x:100, y:36, w:600, h:290, xmin:.5, xmax:nmax + .5, ymin:0, ymax:mxL, xt:Array.from({ length:nmax }, (_, i) => [i + 1, i + 1]),
      yt:[[mxL / 2, (mxL / 2).toFixed(2)], [mxL, mxL.toFixed(2)]], xl:'epoch', yl:'weighted loss' });
    const P = key => Hs.map(e => [a.X(e.epoch), a.Y(e[key])]), op = live ? 1 : .4;
    if (Hs.length > 1) { K.poly(P('train_loss'), { c, sw:2.2, dash:[9, 7], rough:.5, op }); K.poly(P('val_loss'), { c, sw:2.6, rough:.5, op }); }
    P('train_loss').forEach(([px, py]) => K.mark('circle', px, py, T.bg, 5, { c, op })); P('val_loss').forEach(([px, py]) => K.mark('circle', px, py, c, 6, { op }));
    const bestE = live ? (st.done && st.done.best_epoch) : stored.reduce((b, e) => e.val_loss < b.val_loss ? e : b, stored[0]).epoch;
    if (bestE) { K.line(a.X(bestE), a.Y(0), a.X(bestE), a.Y(mxL), { c:C.out, sw:2, dash:[8, 6], rough:.4, op }); K.text(a.X(bestE) + 8, 24, `best epoch ${bestE}`, { a:'start', fs:20, c:C.out }); }
    K.line(250, 410, 290, 410, { c, sw:2.2, dash:[9, 7], rough:.3 }); K.text(300, 417, 'training', { a:'start', fs:20 });
    K.line(430, 410, 470, 410, { c, sw:2.6, rough:.3 }); K.text(480, 417, 'validation', { a:'start', fs:20 });
    if (!live) K.text(400, 150, 'stored run, first seed', { fs:21, mute:true });
    // the comparison: this run against the stored one
    const E0 = ((X.epochs || {})[st.k] || [])[0] || {}, NB0 = ((X.seeds || {}).naive_bayes || [])[0] || {}, d = st.done, nb = st.nb, f2 = v => v == null ? '—' : v.toFixed(3), sec = v => v == null ? '—' : v.toFixed(2) + ' s';
    const rows = [
      ['epochs run', live ? (d ? d.epochs_run : st.ep.length + ' …') : '—', E0.epochs_run ?? stored.length],
      ['kept epoch', d ? d.best_epoch : '—', E0.best_epoch ?? bestE],
      ['training time', sec(d && d.seconds), sec(E0.train_s ?? X.variants[st.k].train_s)],
      ['test F₁', f2(d && d.test.f1), f2(E0.test_f1 ?? V[st.k].metrics.f1.mean)],
      ['Naive Bayes: time', sec(nb && nb.seconds), sec(NB0.train_s ?? X.variants.naive_bayes.train_s)],
      ['Naive Bayes: test F₁', f2(nb && nb.test.f1), f2(NB0.test_f1 ?? V.naive_bayes.metrics.f1.mean)]];
    const tx = 810, c1 = 1150, c2 = 1340;
    K.text(c1, 40, 'live, now', { a:'end', fs:22, c:T.note }); K.text(c2, 40, 'stored run', { a:'end', fs:22, mute:true });
    K.line(tx, 54, c2 + 10, 54, { c:T.mute, sw:1.3, rough:.4 });
    rows.forEach(([lab, lv, sv], i) => { const y = 92 + i * 44 + (i > 3 ? 14 : 0);
      K.text(tx, y, lab, { a:'start', fs:22 }); K.text(c1, y, lv, { a:'end', fs:23, c:lv === '—' ? T.mute : T.note }); K.text(c2, y, sv, { a:'end', fs:22, mute:true }); });
    K.line(tx, 92 + 3 * 44 + 22, c2 + 10, 92 + 3 * 44 + 22, { c:T.faint, sw:1.2, rough:.4 });
    K.text(c2 + 10, 392, live && st.info ? `same seed as the stored run; now on ${st.info.device === 'cuda' ? 'the GPU' : 'the CPU'}` : 'stored run: first of the three seeds', { a:'end', fs:18, mute:true });
    put(x.fb, K.svg);
    if (btn) { btn.disabled = !LIVE || st.running; btn.textContent = st.running ? 'training…' : 'train now'; } if (sel) sel.disabled = st.running;
    const I = st.info;
    x.note(st.err ? esc(st.err) : st.running && !d ? `Training ${shortName(m)} on ${I ? nf(I.train) : nf(nTrain)} messages: epoch ${st.ep.length + 1} of at most ${hyper.epochs}` + (I && I.updates_per_epoch ? `, ${I.updates_per_epoch} weight updates each.` : '.')
      : d ? `Trained in front of you in ${d.seconds.toFixed(1)} s: stopped after ${d.epochs_run} epochs and kept epoch ${d.best_epoch}.` + (nb ? ` Naive Bayes, on the same data: ${nb.seconds.toFixed(2)} s.` : ' Now Naive Bayes on the same data…')
      : 'The curve is the stored first-seed run. ' + (LIVE ? '<b>Train now</b> runs the same training code again and draws each epoch as it finishes.' : HOWLIVE), null, true);
  };
  const again = () => { if (st.redraw) st.redraw(); };
  const stream = (variant, on, fail) => { const es = new EventSource(`api/train?variant=${variant}&seed=0`); let closed = false;
    const end = () => { closed = true; es.close(); };
    es.onmessage = ev => { const j = JSON.parse(ev.data); if (j.type === 'error') { end(); fail(j.error); } else on(j, end); };
    es.onerror = () => { if (!closed) { end(); fail('The connection to the server was lost.'); } }; };
  const start = () => { if (!LIVE || st.running) return;
    Object.assign(st, { ep:[], info:null, done:null, nb:null, err:null, running:true }); again();
    const fail = e => { st.err = e; st.running = false; again(); };
    stream(st.k, (j, end) => { if (j.type === 'start') st.info = j; else if (j.type === 'epoch') st.ep.push(j);
      else if (j.type === 'done') { end(); st.done = j;
        stream('naive_bayes', (n, endNb) => { if (n.type === 'done') { endNb(); st.nb = n; st.running = false; again(); } }, fail); }
      again(); }, fail); };
  sel = h('select'); MODELS.slice(1).forEach(mm => sel.append(new Option(mm.name, mm.k, false, mm.k === st.k)));
  sel.onchange = () => { Object.assign(st, { k:sel.value, ep:[], info:null, done:null, nb:null, err:null }); sel.blur(); again(); };
  btn = h('button', null, 'train now'); btn.onclick = () => { start(); btn.blur(); };
  x.ctl.append(h('span', 'lab', 'model'), sel, btn);
  st.redraw = draw; draw();
}

const R = String.raw;
const SECS = ['Overview', 'Data', 'Network', 'Training', 'Baseline', 'Robustness', 'Results', 'Appendix'];
const SECDESC = { Overview:'from a message to a probability', Data:'the task; training, validation and test data', Network:'tokens, embedding, convolution, pooling, LSTM, output',
  Training:'the algorithm, epochs and early stopping', Baseline:'Naive Bayes', Robustness:'disguised words and sub-words',
  Results:'test scores and conclusions', Appendix:'training setup, implementation, references' };
const f1 = k => V[k].metrics.f1.mean, f50 = k => metric(k, .5).f1.mean;
const spamShare = (DS.splits.train.spam + DS.splits.val.spam + DS.splits.test.spam) / DS.messages;

const SLIDES = [
{ id:'title', kind:'title', sec:null },
{ id:'outline', kind:'outline', sec:null, title:'Outline' },
{ id:'overview', sec:'Overview', title:'From a message to a probability', at:'all',
  pts:['A <b>classifier</b> $f_\\theta$ maps a message to $P(\\text{spam})$; its weights $\\theta$ are learned from labelled examples.',
    'Each layer builds a new <b>representation</b>: symbols → vectors → local patterns → an order-aware summary → a probability.'],
  fig:overviewFigure, ex:true },
{ id:'data', sec:'Data', title:'Task and data',
  pts:[`<b>Data</b>: the SMS Spam Collection [1], ${nf(DS.messages)} distinct messages, of which only ${(spamShare * 100).toFixed(1)} % are spam.`,
    `Answering “legitimate” every time is already ${(100 - spamShare * 100).toFixed(1)} % accurate, so we report <b>precision</b>, <b>recall</b> and <b>F$_1$</b> on the spam class.`],
  fig:'data',
  eq:{ title:'Evaluation', tex:R`P = \frac{\mathrm{TP}}{\mathrm{TP} + \mathrm{FP}}, \qquad R = \frac{\mathrm{TP}}{\mathrm{TP} + \mathrm{FN}}, \qquad F_1 = \frac{2PR}{P + R}`,
    where:'TP: spam flagged; FP: legitimate flagged; FN: spam missed.' } },
{ id:'splits', sec:'Data', title:'Training, validation and test data',
  pts:['<b>Training</b> data is the only data that changes the weights. <b>Validation</b> data never does: it only decides when training stops.',
    '<b>Test</b> data is used once, at the end. Nothing is tuned on it, so only the test score is an unbiased estimate.'],
  fig:splitsFigure,
  eq:{ tex:R`\hat\theta = \theta^{(e^*)}, \quad e^* = \arg\min_{e}\, \mathcal{L}\big(\theta^{(e)};\, ${cls('out', R`D_{\text{val}}`)}\big), \qquad \text{reported: } F_1\big(f_{\hat\theta};\, ${cls('tok', R`D_{\text{test}}`)}\big)`,
    where:'$\\theta^{(e)}$: weights after epoch $e$, learned from $D_{\\text{train}}$ only; the three sets share no message.' } },
{ id:'tokens', sec:'Network', title:'Tokens', at:'tokens', ex:true,
  pts:['A network computes with numbers: the text is cut into <b>tokens</b>, and each token becomes an integer id from a fixed <b>vocabulary</b>.',
    `The ${nf(VOCAB.word - 2)} most frequent training words get an id; all others share the id <b>unknown</b>. Every message is <b>padded</b> on the left, or cut, to $T = ${Tlen}$ positions.`],
  fig:'tokens',
  eq:{ tex:R`\mathbf{x} = (\underbrace{0, \dots, 0}_{\text{padding}},\; ${cls('tok', R`x_s, \dots, x_T`)}), \qquad x_t \in \{0, 1, \dots, ${VOCAB.word - 1}\}`,
    where:'id 0 is padding, id 1 an unknown word.' } },
{ id:'embed', sec:'Network', title:'Embedding', at:'embed', ex:true,
  pts:[`Ids are arbitrary labels. An <b>embedding</b> gives every id a learned vector in $\\mathbb{R}^{${Hd}}$.`,
    'The table starts random and is trained only by the classification loss: its vectors carry whatever helps to separate spam from legitimate messages.'],
  fig:'embed',
  eq:{ tex:R`${cls('emb', R`\mathbf{e}_t`)} = ${cls('emb', 'E')}\,[\,${cls('tok', 'x_t')}\,], \qquad ${cls('emb', 'E')} \in \mathbb{R}^{${VOCAB.word} \times ${Hd}}`,
    where:'$x_t$: id at position $t$; $\\mathbf{e}_t$: its row of the table $E$.' } },
{ id:'conv', sec:'Network', title:'Convolution', at:'conv', ex:true,
  pts:['The evidence for spam is often <b>local</b>: short phrases such as <span class="tt">you have won</span> or <span class="tt">call now</span>.',
    `A <b>convolution</b> slides one learned filter over every window of ${Ks} word vectors: a soft phrase detector [2]. The network learns ${Nf} such filters.`],
  fig:'conv',
  eq:{ tex:R`${cls('conv', R`c^{(k)}_t`)} = \max\Big(0,\; \sum_{\tau=-${(Ks - 1) / 2}}^{${(Ks - 1) / 2}} ${cls('conv', R`W^{(k)}_{\tau}`)} \cdot ${cls('emb', R`\mathbf{e}_{t+\tau}`)} + b^{(k)}\Big)`,
    where:'$W^{(k)}$: filter $k$, the same at every position $t$; $b^{(k)}$: its bias; $\\mathbf{e}_t = \\mathbf{0}$ outside the message.' } },
{ id:'pool', sec:'Network', title:'Max-pooling', at:'pool', ex:true,
  pts:['Of every two neighbouring positions, keep the <b>stronger</b> response of each filter.',
    `The sequence shrinks from ${Tlen} to ${Jlen} steps, and a small shift of a phrase inside a window does not change the features.`],
  fig:'pool',
  eq:{ tex:R`${cls('pool', R`m^{(k)}_j`)} = \max\big(${cls('conv', R`c^{(k)}_{2j-1}`)},\; ${cls('conv', R`c^{(k)}_{2j}`)}\big), \qquad j = 1, \dots, ${Jlen}`, where:null } },
{ id:'lstm', sec:'Network', title:'Reading in order: LSTM', at:'lstm', ex:true,
  pts:['A <b>recurrent</b> layer reads the sequence in order and keeps a state $\\mathbf{h}_t$: a summary of everything read so far.',
    'The <b>LSTM</b> [3] protects that state with <b>gates</b>, so early evidence is not forgotten. The curve applies the output layer to every state $\\mathbf{h}_t$: a running estimate of $P(\\text{spam})$.'],
  fig:'lstm',
  eq:{ tex:R`${cls('lstm', R`\mathbf{c}_t`)} = ${cls('lstm', R`\mathbf{f}_t`)} \odot \mathbf{c}_{t-1} + ${cls('lstm', R`\mathbf{i}_t`)} \odot ${cls('lstm', R`\tilde{\mathbf{c}}_t`)}, \qquad ${cls('lstm', R`\mathbf{h}_t`)} = ${cls('lstm', R`\mathbf{o}_t`)} \odot \tanh(\mathbf{c}_t)`,
    where:'$\\mathbf{f}_t, \\mathbf{i}_t, \\mathbf{o}_t \\in (0,1)$: forget, input and output gates; $\\tilde{\\mathbf{c}}_t$: the new candidate content.' } },
{ id:'dense', sec:'Network', title:'From a vector to a probability', at:'dense', ex:true,
  pts:['The last layer is a <b>logistic regression</b> on the learned summary $\\mathbf{h}_T$.',
    'The <b>sigmoid</b> turns the score $z$ into a probability; above 0.5 the message is flagged as spam.'],
  fig:'dense',
  eq:{ tex:R`${cls('out', R`\hat y`)} = \sigma(z) = \frac{1}{1 + e^{-z}}, \qquad z = ${cls('out', R`\mathbf{w}^{\top}`)}\, ${cls('lstm', R`\mathbf{h}_T`)} + b`, where:null } },
{ id:'algorithm', sec:'Training', title:'The training algorithm', at:'all',
  pts:[`<b>Loss</b>: the cross-entropy between prediction and label; spam counts $\\alpha \\approx ${posW.toFixed(1)}$ times, to offset the imbalance.`,
    `<b>Mini-batch gradient descent</b>: for ${hyper.batch_size} messages at a time, <b>backpropagation</b> computes the gradient of every weight and <b>Adam</b> [4] takes a small step against it.`],
  fig:loopFigure,
  algo:{ title:'Algorithm 1 · one training run', lines:[
    [0, R`\textbf{for } e = 1, \dots, ${hyper.epochs} \textbf{ do}`, 'one epoch'],
    [1, R`\text{shuffle } D_{\text{train}};\ \textbf{for each } \text{mini-batch } B \text{ of } ${hyper.batch_size} \textbf{ do}`, ''],
    [2, R`\hat{\mathbf y} \leftarrow f_\theta(B)`, 'forward pass'],
    [2, R`\mathbf g \leftarrow \nabla_\theta\, \mathcal{L}(\hat{\mathbf y}, \mathbf y)`, 'backpropagation'],
    [2, R`\theta \leftarrow \mathrm{Adam}(\theta, \mathbf g)`, 'update'],
    [1, R`\textbf{if } \mathcal{L}(\theta;\, D_{\text{val}}) \text{ has not improved for } ${hyper.patience} \text{ epochs } \textbf{then stop}`, ''],
    [0, R`\textbf{return } \theta \text{ with the lowest validation loss}`, '']] },
  eq:{ title:'Loss and update', tex:R`\begin{gathered} \mathcal{L} = -\frac{1}{N} \sum_{i=1}^{N} \Big[\, \alpha\, y_i \log ${cls('out', R`\hat y_i`)} + (1 - y_i) \log\big(1 - ${cls('out', R`\hat y_i`)}\big) \Big] \\ \theta \leftarrow \theta - ${cls('lstm', R`\eta`)}\, \frac{\hat{\mathbf{m}}}{\sqrt{\hat{\mathbf{v}}} + \epsilon} \end{gathered}`,
    where:'$y_i$: label (1 for spam); $\\eta = 10^{-3}$: learning rate; $\\hat{\\mathbf m}, \\hat{\\mathbf v}$: Adam\'s running averages of the gradient and of its square.' } },
{ id:'training', sec:'Training', title:'Epochs and early stopping', at:'all',
  pts:[`An <b>epoch</b> is one full pass over the training data: ${perEpoch(nTrain)} weight updates.`,
    'The training loss (dashed) keeps falling. The validation loss (solid) stops improving once the network starts to memorise: <b>overfitting</b>.',
    `<b>Early stopping</b>: wait ${hyper.patience} more epochs after the best validation loss, then restore those weights.`],
  fig:'training' },
{ id:'epochs', sec:'Training', title:'How many epochs did each run need?', at:'all',
  pts:[`Each run may use ${hyper.epochs} epochs. All of them stopped after ${runRange(1)[0]}–${runRange(1)[1]}, and the kept weights come from epoch ${runRange(0)[0]}–${runRange(0)[1]}.`,
    'Every network is trained with three <b>seeds</b>: the seed sets the initial weights, the order of the mini-batches and the dropout masks.'],
  fig:epochsFigure,
  eq:{ title:'Early stopping', tex:R`e^* = \arg\min_{e}\, \mathcal{L}_{\text{val}}\big(\theta^{(e)}\big), \qquad \text{stop when } e - e^* = ${cls('out', 'p')}`,
    where:`$p = ${hyper.patience}$: the patience, counted from the best epoch so far (at most ${hyper.epochs} epochs); the weights $\\theta^{(e^*)}$ are restored.` } },
{ id:'livetrain', sec:'Training', title:'Live: training the network now', at:'all', live:true,
  pts:['The training code behind the results, started from this page: each point is one <b>epoch</b>, drawn as it finishes.',
    'Then the baseline is trained on the same messages, and both are scored on the <b>test</b> split. Same seed, so the stored numbers should come back.'],
  fig:liveTrainFigure },
{ id:'nb', sec:'Baseline', title:'Baseline: Naive Bayes', lane:'nb', ex:true,
  pts:['The <b>baseline</b> learns no representation: for every word and word pair it adds up how much weight it has in spam and in legitimate messages.',
    `<b>Bayes' rule</b>, with the <i>naive</i> assumption that features are independent given the class, turns these sums into per-feature evidence [5]. One pass over the data, no epochs: ${X.variants.naive_bayes.train_s.toFixed(2)} s.`],
  fig:'nb',
  eq:{ tex:R`\log \frac{P(\text{spam} \mid \mathbf{x})}{P(\text{ham} \mid \mathbf{x})} = \beta_0 + \sum_j ${cls('tok', R`\mathrm{tfidf}_j(\mathbf{x})`)}\, ${cls('nb', R`\log \frac{\theta_{\text{spam},j}}{\theta_{\text{ham},j}}`)}`,
    where:'$\\beta_0$: log ratio of the class frequencies; $\\theta_{c,j}$: smoothed share of class $c$\'s TF-IDF weight on feature $j$ (a word or a word pair).' } },
{ id:'disguise', sec:'Robustness', title:'Disguised words and sub-words', at:'tokens',
  pts:['Spammers <b>disguise</b> words (<span class="tt">FR33</span>, <span class="tt">c.l.a.i.m</span>). A word vocabulary no longer sees the word: it becomes <b>unknown</b> or falls apart into single letters.',
    `<b>Byte-pair encoding</b> [6] learns ${nf(VOCAB.bpe)} frequent sub-words, so an unseen word still splits into known pieces.`],
  fig:'disguise' },
{ id:'robust', sec:'Robustness', title:'Robustness to disguise',
  pts:[`We disguise a growing share of the words in the ${nf(nTest)} test messages and score every model again.`,
    '<b>Augmentation</b>: models are also trained on the training data plus one disguised copy of it (30 % of the words); the sub-word network is shown.'],
  fig:'robust' },
{ id:'livecompare', sec:'Robustness', title:'Live: one message, four models', live:true, ex:true,
  pts:['The trained models score the running example; the project\'s obfuscation function can disguise it first.',
    'Watch which models still flag a spam message, and which start to flag a legitimate one.'],
  fig:compareFigure },
{ id:'results', sec:'Results', title:'Results',
  pts:[`Test split, ${nf(nTest)} messages, mean of three seeds. Do learned representations help on clean text, and do they survive disguise?`],
  fig:'results' },
{ id:'conclusion', sec:'Results', title:'Conclusions', kind:'text',
  pts:[`On clean text the best network <b>ties</b> the baseline: F$_1$ ${f1('cnn_lstm_bpe_aug').toFixed(2)} against ${f1('naive_bayes').toFixed(2)}.`,
    `Under heavy disguise the baseline degrades least: ${f50('naive_bayes').toFixed(2)} at 50 %, against ${f50('cnn_lstm_bpe_aug').toFixed(2)} for the best network.`,
    `Sub-words alone are not enough (precision ${metric('cnn_lstm_bpe', .5).precision.mean.toFixed(2)} at 50 %): the network must also <b>see</b> disguised text during training.`,
    `Short messages with strong word cues leave little for a deep model to add, at about ${Math.round(X.variants.cnn_lstm_bpe_aug.train_s / X.variants.naive_bayes.train_s)} times the training time (network on the GPU, baseline on the CPU).`] },
{ id:'setup', sec:'Appendix', title:'Training setup',
  pts:['Every setting of the reported run; the configuration file in the repository reproduces it exactly.'],
  fig:x => setupTable(x.fb) },
{ id:'impl', sec:'Appendix', title:'Implementation',
  pts:[`The architecture follows a Keras text-classification tutorial, rebuilt in PyTorch. All numbers on these slides come from one run (<span class="tt">${F.run_id}</span>).`],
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
  tp.append(stepEl(h('div', 'meta', 'Deep Learning · project 4.6'), 0));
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
  const hasEq = !!P.eq, more = P.pts.length > 1 ? 1 : 0; const S = { fig:0, eq:hasEq ? more + 1 : null, obs:more + (hasEq ? 2 : 1) };
  const ul = h('ul', 'pts'); P.pts.forEach((s, i) => ul.append(stepEl(h('li', null, md(s)), i ? 1 : 0))); pg.append(ul);
  const fg = h('figure'), fb = h('div', 'figbody'), ctl = h('div', 'ctrl'); fg.append(fb, ctl); pg.append(stepEl(fg, S.fig));
  const bottom = h('div', 'bottom'); pg.append(bottom);
  // underneath the figure: the formula (with a "where" line for its terms) and the observation on the example
  if (hasEq) { const b = h('div', 'eqcol'); b.innerHTML = `<div class="lab">${P.eq.title || 'Formally'}</div><div class="eqbox">${tex(P.eq.tex, true)}</div>` + (P.eq.where ? `<div class="where">where ${md(P.eq.where)}</div>` : ''); bottom.append(stepEl(b, S.eq)); }
  const ob = h('div', 'obs'); ob.body = h('span'); ob.append(h('span', 'k', P.algo ? P.algo.title : P.ex ? `Example: ${msg.toLowerCase()}` : 'Observation'), ob.body); bottom.append(stepEl(ob, S.obs));
  const ctx = { fb, ctl, state, slider:null, note:s => ob.body.innerHTML = s, hl:() => {} };
  if (P.algo) {   // pseudocode instead of the observation: numbered lines, indented, with comments; the figure lights the line it shows
    ob.classList.add('algo');
    ob.body.innerHTML = P.algo.lines.map(([ind, t, cm], i) => `<div class="al" style="--ind:${ind}"><span class="ln">${i + 1}</span><span class="code">${tex(t)}</span>${cm ? `<span class="cm">▷ ${cm}</span>` : ''}</div>`).join('');
    ctx.note = () => {}; ctx.hl = i => ob.body.querySelectorAll('.al').forEach((e, j) => e.classList.toggle('on', j === i));
  }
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
  else if (first && keepBeat === false && figInfo.fb && figStep() === 0 && !q.get('full')) { const d = figInfo.dur || 1100; drawOn(figInfo.fb, d); if (figInfo.play) later(figInfo.play, d + 150); }
  bar(); setURL();
}
function figStep() { return figInfo && figInfo.S ? figInfo.S.fig : 99; }
function revealTo(b) {
  const pg = document.querySelector('.page'), key = SLIDES[cur].id + '|' + msg + '|' + theme, was = beat; beat = b; applyBeat(pg);
  if (was < figStep() && beat >= figStep() && !seen.has(key)) { seen.add(key); const d = figInfo.dur || 1100; drawOn(figInfo.fb, d); if (figInfo.play) later(figInfo.play, d + 150); }
}
function next() { if (beat < steps - 1) { revealTo(beat + 1); bar(); } else if (cur < SLIDES.length - 1) { cur++; render(false); } }
function prev() { if (beat > 0) { beat--; applyBeat(document.querySelector('.page')); bar(); } else if (cur > 0) { cur--; render('end'); } }
function toggleTheme() { applyTheme(theme === 'dark' ? 'light' : 'dark'); render(true); }
function setURL() { const u = new URL(location.href); u.searchParams.set('slide', SLIDES[cur].id); u.searchParams.set('theme', theme); u.searchParams.set('msg', msg); u.searchParams.delete('full'); history.replaceState(null, '', u); }
function nextMsg() { const ks = Object.keys(F.presets); msg = ks[(ks.indexOf(msg) + 1) % ks.length]; filt = null; render(true); }
function bar() {
  const pb = document.getElementById('pbar'); if (!pb) return;
  pb.replaceChildren();
  const mk = (id, txt, title, fn) => { const b = h('button', 'nav', txt); b.id = id; b.title = title; b.onclick = () => { fn(); b.blur(); }; pb.append(b); return b; };
  mk('btn-prev', '‹', 'Back (←)', prev).disabled = cur === 0 && beat === 0;
  mk('btn-next', '›', 'Next step (→)', next).disabled = cur === SLIDES.length - 1 && beat >= steps - 1;
  mk('btn-outline', 'outline', 'Outline (O)', () => goId('outline'));
  mk('btn-msg', 'example', 'Next example message (M)', nextMsg);
  if (LIVE) mk('btn-live', 'your message', 'Score your own message with the trained models (L)', openLive);
  mk('btn-help', '?', 'Keys (?)', toggleHelp);
  const pr = document.getElementById('prog'); if (pr) pr.style.width = (cur / (SLIDES.length - 1) * 100) + '%';
}

// ---------- overlays: the key list, and a typed message scored live by the trained models ----------
let LIVE = false;
const KEYS = [['→  Space', 'next step'], ['←', 'back'], ['O', 'outline (click a section to jump)'], ['A', 'show the whole frame'], ['R', 'replay the figure'],
  ['M', 'next example message'], ['L', 'your own message, scored live'], ['[  ]', 'move the figure\'s slider'], ['T', 'light / dark'], ['F', 'fullscreen'], ['Esc', 'close']];
function closeOverlay() { const o = document.getElementById('overlay'); if (o) o.remove(); }
function overlay(cls) { closeOverlay(); const o = h('div', 'overlay'), box = h('div', 'obox ' + cls); o.id = 'overlay'; o.append(box); o.onclick = e => { if (e.target === o) closeOverlay(); }; document.body.append(o); return box; }
function toggleHelp() {
  if (document.querySelector('#overlay .help')) return closeOverlay();
  const box = overlay('help');
  box.innerHTML = '<h2>Keys</h2><table>' + KEYS.map(([k, d]) => `<tr><td class="k">${k}</td><td>${d}</td></tr>`).join('') + '</table>';
}
function openLive() {
  if (!LIVE) return;
  const box = overlay('live');
  box.innerHTML = '<h2>Your message</h2><p>Typed text is scored by the trained models; every figure then follows this message.</p>'
    + '<form><input id="live-text" type="text" maxlength="200" autocomplete="off" placeholder="e.g. Congrats! You won a free ticket, reply WIN now"><button id="live-go" type="submit">score</button></form><div class="err" id="live-err"></div>';
  const inp = box.querySelector('input'), err = box.querySelector('.err'); inp.focus();
  box.querySelector('form').onsubmit = e => {
    e.preventDefault(); const text = inp.value.trim(); if (!text) return;
    err.textContent = 'scoring…';
    fetch('api/trace?text=' + encodeURIComponent(text)).then(r => r.json()).then(j => {
      if (j.error) { err.textContent = j.error; return; }
      if (!j.cnn.cnn_lstm_word.slots.some(Boolean)) { err.textContent = 'No token of this message is known to the tokenizer; try another one.'; return; }
      F.presets['Your message'] = j; msg = 'Your message'; filt = null; closeOverlay(); render(true);
    }).catch(() => { err.textContent = 'The server did not answer. Start it with: uv run spamdet explore'; });
  };
}
if (location.protocol.startsWith('http'))
  fetch('api/info').then(r => r.ok ? r.json() : null).then(j => { if (j && j.run_id) { LIVE = true; bar(); if (SLIDES[cur].live) render(true); } }).catch(() => {});

addEventListener('resize', fit);
addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') return closeOverlay();
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;      // typing a message
  if (document.getElementById('overlay')) closeOverlay();
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') { cur = 0; render(false); }
  else if (e.key === 'End') { cur = SLIDES.length - 1; render(false); }
  else if (e.key === 'a' || e.key === 'A') { clearTimers(); revealTo(steps - 1); if (figInfo.end) figInfo.end(); }
  else if (e.key === 'r' || e.key === 'R') { if (!figInfo.fb) {} else if (beat < figStep()) revealTo(figStep()); else { clearTimers(); const d = figInfo.dur || 1100; drawOn(figInfo.fb, d); if (figInfo.play) later(figInfo.play, d + 150); } }
  else if (e.key === 'm' || e.key === 'M') nextMsg();
  else if (e.key === 'o' || e.key === 'O') goId('outline');
  else if (e.key === 'l' || e.key === 'L') { e.preventDefault(); openLive(); }
  else if (e.key === '?') toggleHelp();
  else if (e.key === 't' || e.key === 'T') toggleTheme();
  else if (e.key === '[' || e.key === ']') { const s = figInfo.ctx && figInfo.ctx.slider; if (s) s(e.key === ']' ? 1 : -1); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
}, true);   // capture: a focused slider must not swallow the presenter's arrow keys
document.addEventListener('input', e => { if (e.target.type === 'range') later(() => e.target.blur(), 0); });

Promise.all(['24px "CMU Serif"', 'italic 24px "CMU Serif"', '700 24px "CMU Serif"', '24px KaTeX_Main', '24px "CMU Typewriter"', '24px Excalifont'].map(f => document.fonts.load(f)))
  .catch(() => {}).then(() => render(false));
window.DECK = { ids:SLIDES.map(s => s.id), go:goId, get cur() { return cur; }, get beat() { return beat; }, get steps() { return steps; }, get msg() { return msg; } };   // read by the browser tests
