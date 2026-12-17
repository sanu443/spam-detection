// PROTOTYPE round 9 engine, throwaway. The round-7 "D · Stage" look (centred title, equation, one large hand-drawn
// figure, one subtitle line at a time) with content for a deep-learning audience: a layer strip with tensor shapes,
// equations whose terms are labelled with \underbrace in the colour of the matching figure part, and the real
// intermediate values of the trained model (first seed, word tokenizer) for one travelling message.
// Data: ../fixture.js and ../round7/extra.js (run full-20261212-161324). No code is shown on screen.
// Keys: → / Space / PageDown next step, ← / PageUp back, A whole page, R replay the figure, M next message,
// T light/dark, [ ] move the figure's slider, F fullscreen, H hide the prototype bar.
'use strict';
const F = window.FIXTURE, X = window.EXTRA, V = F.results.variants;
const q = new URLSearchParams(location.search);
const NS = 'http://www.w3.org/2000/svg';

// ---------- themes (round 7's palette; colours are read at draw time, so T re-renders the page) ----------
const THEMES = {
  dark: { bg:'#111113', ink:'#ECEAE4', mute:'#8D8C93', faint:'#2B2B31', note:'#F4D345',
    blue:'#58C4DD', teal:'#5CD0B3', green:'#83C167', yellow:'#F4D345', gold:'#F0AC5F', red:'#FC6255', purple:'#B58CD6', pink:'#E07AD0', orange:'#FF8A3D' },
  light: { bg:'#FCFBF8', ink:'#1A1A1A', mute:'#6B6A66', faint:'#DAD6CC', note:'#A8361A',
    blue:'#1F6FA8', teal:'#178A72', green:'#3F7F22', yellow:'#9A7600', gold:'#B85E12', red:'#C42F25', purple:'#6E46A0', pink:'#A12E87', orange:'#C2560F' },
};
const T = {}, C = {};
let theme = THEMES[q.get('theme')] ? q.get('theme') : (localStorage.getItem('r9-theme') || 'dark');
function applyTheme(name) {
  theme = THEMES[name] ? name : 'dark'; Object.assign(T, THEMES[theme]);
  // one colour per idea, the same in the strip, the equations (KaTeX classes) and the figures
  Object.assign(C, T, { tok:T.purple, emb:T.teal, conv:T.yellow, pool:T.orange, lstm:T.green, out:T.gold, nb:T.pink, spam:T.red, ham:T.blue, pos:T.teal, neg:T.pink });
  for (const k of ['bg', 'ink', 'mute', 'faint', 'note', 'tok', 'emb', 'conv', 'pool', 'lstm', 'out', 'nb', 'spam', 'ham'])
    document.documentElement.style.setProperty('--' + k, C[k]);
  document.body.classList.remove('theme-dark', 'theme-light'); document.body.classList.add('theme-' + theme, 'layout-stage');
  try { localStorage.setItem('r9-theme', theme); } catch (_) {}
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
  const opt = o => ({ roughness:o.rough ?? 1.05, bowing:o.bow ?? .7, stroke:o.c || T.ink, strokeWidth:o.sw || 1.9,
    fill:o.fill && o.fill[0] === '#' && (o.fs || 'hachure') !== 'solid' && !o.full ? mix(T.bg, o.fill, o.fmix ?? .55) : o.fill, fillStyle:o.fs || 'hachure', hachureGap:o.gap || 6.5, hachureAngle:o.ang ?? -41, fillWeight:o.fw || 1.3,
    seed:seed++, strokeLineDash:o.dash, disableMultiStroke:!!o.single, preserveVertices:!!o.pv });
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

// ---------- the layer strip: the real stages with their output shapes; the current one is lit ----------
const STAGES = {
  nn:[['tokens', 'Tokenizer', `${Tlen} ids`, 'tok'], ['embed', 'Embedding', `${Tlen}×${Hd}`, 'emb'], ['conv', 'Conv1D + ReLU', `${Tlen}×${Nf}`, 'conv'], ['pool', 'MaxPool1D', `${Jlen}×${Nf}`, 'pool'], ['lstm', 'LSTM', `${Nu}`, 'lstm'], ['dense', 'Dense + σ', '1', 'out']],
  nb:[['tfidf', 'TF-IDF', '1–2-grams', 'tok'], ['mnb', 'MultinomialNB', 'α = 0.1', 'nb'], ['post', 'σ(log-odds)', '1', 'out']],
};
function strip(P) {
  const lane = P.lane || 'nn', st = STAGES[lane], idx = st.findIndex(z => z[0] === P.at), s = h('div', 'strip' + (P.at ? '' : ' hide'));
  s.append(h('span', 'lane', lane === 'nb' ? 'baseline' : 'CNN-LSTM'));
  st.forEach(([k, nm, sh, ck], i) => { if (i) s.append(h('span', 'ar'));
    const b = h('span', 'b' + (i === idx ? ' on' : (P.at === 'all' || i < idx ? ' done' : '')), `${nm}<small>${sh}</small>`); b.style.setProperty('--c', C[ck]);
    if (lane === 'nn' && PAGES.some(p => p.id === k)) { b.classList.add('go'); b.onclick = () => goId(k); }
    s.append(b); });
  return s;
}

// ---------- pages ----------
// Each content page: title, at (lit stage), lane, lead (one subtitle line per step, $…$ for maths), eq (LaTeX or
// null), fig(ctx) that draws into ctx.fb. ctx: fb (figure body), ctl (controls row), note(html, anchor) for the
// observation line, slider for [ ].
const PAGES = [
{ id:'title', title:'Overview', titlePage:true },
{ id:'stack', title:'Technology stack', at:null,
  lead:['Python 3.12, with the environment and lock file managed by uv.',
    'The Keras tutorial model was ported to PyTorch (CUDA 12.8), because TensorFlow has no GPU support on native Windows; training runs on a GTX 1650 Ti.',
    'One configuration file drives every run, and every number in this presentation is read from the run’s results file.'],
  eq:null,
  fig(x) { stackFigure(x.fb); x.note('Report, notebook and dashboard read the same results record, so they cannot disagree.', null, true); } },
{ id:'data', title:'Data', at:null,
  lead:[`UCI SMS Spam Collection: ${nf(total)} labelled messages, ${nf(DS.messages)} after removing ${DS.duplicates_removed} case- and whitespace-insensitive duplicates.`,
    `One stratified split with a fixed seed: ${nf(DS.splits.train.messages)} / ${nf(DS.splits.val.messages)} / ${nf(nTest)} for training, validation and test.`,
    `Spam is the minority class (${((DS.splits.train.spam + DS.splits.val.spam + DS.splits.test.spam) / DS.messages * 100).toFixed(1)} %), so models are compared by F$_1$ on the spam class, not by accuracy.`],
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
  lead:[`A Conv1D–LSTM hybrid: the convolution extracts local n-gram features, the LSTM models their order, and a dense unit with a sigmoid gives $P(\\text{spam} \\mid \\mathbf{x})$.`,
    `${nf(X.variants.cnn_lstm_word.params)} trainable parameters with the word vocabulary; ${nf(X.variants.cnn_lstm_bpe.params)} with BPE, whose embedding has ${nf(VOCAB.bpe)} rows instead of ${nf(VOCAB.word)}.`,
    'The baseline replaces the whole network with TF-IDF features and a multinomial Naive Bayes classifier.'],
  eq:`\\hat y = ${cls('out', '\\sigma')}\\big(\\mathbf{w}^{\\top} ${cls('lstm', '\\mathrm{LSTM}')}\\big(${cls('pool', '\\mathrm{MaxPool}')}\\big(\\mathrm{ReLU}(${cls('conv', '\\mathrm{Conv1D}')}(${cls('emb', 'E')}[${cls('tok', '\\mathbf{x}')}]))\\big)\\big)_{T'} + b\\big)`,
  fig(x) { archFigure(x.fb); x.note(`The embedding holds ${Math.round(PW.embed / sumP(PW) * 100)} % of the parameters; Conv1D, LSTM and the dense unit together hold ${nf(PW.conv + PW.lstm + PW.dense)}. Click a layer to open its page.`, null, true); } },
{ id:'tokens', title:'Tokenizer', at:'tokens',
  lead:[`Lower-casing and a \\w+ regular expression split the text into words; each word maps to its frequency rank in a ${nf(VOCAB.word)}-word vocabulary fitted on the training split only.`,
    'Out-of-vocabulary words map to UNK = 1.',
    `Sequences are left-padded with 0 (or truncated at the end) to T = ${Tlen}.`],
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
  lead:[`A table lookup: id $x_t$ selects row $x_t$ of a trainable matrix $E$, giving a ${Tlen}×${Hd} input matrix for the convolution.`,
    `$E$ is randomly initialised and learned end to end from the classification loss; it holds ${nf(PW.embed)} of the ${nf(sumP(PW))} parameters.`,
    'The padding row (id 0) is fixed at zero.'],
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
{ id:'conv', title:'Conv1D + ReLU', at:'conv',
  lead:[`${Nf} kernels of width ${Ks} slide along the sequence over all ${Hd} embedding channels, with “same” padding, so the output keeps ${Tlen} positions.`,
    `Each kernel responds to one learned ${Ks}-gram pattern; ReLU keeps only positive responses, giving a ${Tlen}×${Nf} feature map.`,
    `Layer parameters: ${Ks}·${Hd}·${Nf} weights + ${Nf} biases = ${nf(PW.conv)}.`],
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
      K.text(L + a * cw + (b - a + 1) * cw / 2, 205, `kernel k = ${filt}`, { fs:21, c:C.conv });
      const ax = K.axes({ x:L, y:250, w:W, h:200, xmin:0, xmax:n, ymin:0, ymax:mx * 1.15, yt:[[0, '0'], [mx, mx.toFixed(1)]] });
      K.text(L - 40, 360, `c<tspan font-size="16" dy="7">t</tspan>`, { fs:26, it:true, font:'serif' });
      r.forEach((v, i) => { if (sweep && i > t) return; if (v <= 0) { K.line(ax.X(i) + cw * .2, ax.Y(0) - 1, ax.X(i) + cw * .8, ax.Y(0) - 1, { c:T.mute, sw:1.4, rough:.3 }); return; }
        K.rect(ax.X(i) + cw * .2, ax.Y(v), cw * .6, ax.Y(0) - ax.Y(v), { c:C.conv, fill:C.conv, fs:i === t ? 'solid' : 'hachure', gap:5, sw:1.6, rough:.8 }); });
      K.line(ax.X(t + .5), 216, ax.X(t + .5), ax.Y(r[t]) - 4, { dash:[4, 6], c:T.mute, sw:1.4, rough:.3 });
      K.text(ax.X(t + .5) + cw * .45 + 8, ax.Y(r[t]) - 10, r[t].toFixed(2), { fs:24, a:'start', c:C.conv });
      put(x.fb, K.svg);
      const win = toks.slice(a, b + 1).map(z => z.text).join(' '), zero = r.filter(v => v <= 0).length;
      x.note(`Kernel ${filt} on <span class="tt">${esc(win)}</span>: c = ${r[t].toFixed(2)}` + (t === best() ? `, its maximum over this message; ReLU zeroes ${zero} of ${n} positions.` : '.'), { svg:K.svg });
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = n - 1; sl.value = 0; sl.oninput = () => { t = +sl.value; sweep = false; draw(); };
    const fs = h('select'); tops.forEach(([f, m]) => fs.append(new Option(`kernel ${f} (max ${m.toFixed(2)})`, f, false, f === filt))); fs.onchange = () => { filt = +fs.value; t = best(); sl.value = t; draw(); fs.blur(); };
    const pb = h('button', null, 'slide once');
    const play = () => { pb.disabled = true; sweep = true; for (let i = 0; i < n; i++) later(() => { t = i; sl.value = i; draw(); if (i === n - 1) later(() => { sweep = false; t = best(); sl.value = t; draw(); pb.disabled = false; }, 500); }, i * 200); };
    pb.onclick = play; x.slider = d => { t = Math.max(0, Math.min(n - 1, t + d)); sl.value = t; sweep = false; draw(); };
    x.ctl.append(h('span', 'lab', 'position t'), sl, fs, pb);
    t = best(); draw();
    return { play, end:() => { t = best(); sl.value = t; sweep = false; draw(); } };
  }},
{ id:'pool', title:'MaxPool1D', at:'pool',
  lead:[`Non-overlapping windows of size 2 and stride 2, with ceil mode: ${Tlen} positions become ${Jlen} per channel, a ${Jlen}×${Nf} matrix.`,
    'Pooling halves the number of LSTM steps and makes each feature tolerant to a shift of one position.',
    'It has no parameters; the gradient flows only through the larger input of each pair.'],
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
  lead:[`${Nu} LSTM units read the ${Jlen} pooled vectors left to right, carrying a cell state $\\mathbf{c}_t$ and a hidden state $\\mathbf{h}_t$.`,
    'Each gate is a sigmoid of $[\\mathbf{h}_{t-1}; \\mathbf{m}_t]$, so its entries lie in (0, 1); only the last hidden state $\\mathbf{h}_T$ is passed on.',
    `The lower plot applies the output layer to every $\\mathbf{h}_t$, as a probe of what the state encodes so far.`],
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
{ id:'dense', title:'Dense + σ', at:'dense',
  lead:[`Dropout (p = ${hyper.dropout}, active only in training) is applied to $\\mathbf{h}_T$, then one linear unit gives the logit $z$.`,
    `The logit is the sum of ${Nu} per-unit contributions $w_i h_{T,i}$ plus a bias; the sigmoid maps it to $\\hat y \\in (0, 1)$.`,
    'The message is labelled spam when $\\hat y > 0.5$, that is, when $z > 0$.'],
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
{ id:'training', title:'Training', at:'all',
  lead:[`Adam with learning rate $10^{-3}$, mini-batches of ${hyper.batch_size}, at most ${hyper.epochs} epochs; dropout ${hyper.dropout} before the output unit.`,
    `Class-weighted binary cross-entropy on the logits: each spam example is weighted by $N_\\text{ham}/N_\\text{spam} \\approx ${posW.toFixed(1)}$.`,
    `Early stopping on the validation loss with patience ${hyper.patience}; the weights of the best epoch are restored.`],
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
      x.note(`${MK[mk].name}, first seed: minimum validation loss at epoch ${e.epoch} (${e.val_loss.toFixed(3)}, F₁ ${e.val_f1.toFixed(3)}); training stopped after epoch ${Hs[n - 1].epoch}. Mean training time ${X.variants[mk].train_s.toFixed(1)} s on the GTX 1650 Ti.`,
        { svg:K.svg }, true);
    };
    const sel = h('select'); MODELS.slice(1).forEach(m => sel.append(new Option(m.name, m.k, false, m.k === mk)));
    sel.onchange = () => { mk = x.state.trainModel = sel.value; draw(); sel.blur(); };
    x.ctl.append(h('span', 'lab', 'model'), sel);
    draw();
  }},
{ id:'nb', title:'Naive Bayes baseline', at:'mnb', lane:'nb',
  lead:['TF-IDF features over unigrams and bigrams with sublinear term frequency; word order beyond bigrams is ignored.',
    'Multinomial Naive Bayes with additive smoothing α = 0.1: the log-odds are a class prior plus one weighted log-likelihood ratio per feature.',
    `Training takes ${X.variants.naive_bayes.train_s.toFixed(2)} s on the CPU, against ${X.variants.cnn_lstm_word.train_s.toFixed(1)} s for the word CNN-LSTM on the GPU.`],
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
{ id:'disguise', title:'Extensions: disguise and BPE', at:'tokens',
  lead:['Extension 1 perturbs words of the test set in five ways: character swaps, leetspeak (<span class="tt">FR33</span>), separators (<span class="tt">c.l.a.i.m</span>), dropped vowels and homoglyphs.',
    'With the word vocabulary, every perturbed word becomes UNK and its embedding carries no information.',
    `Extension 2 replaces the tokenizer with byte-pair encoding: ${nf(VOCAB.bpe)} sub-words whose merges are learned by our own deterministic trainer and applied with Hugging Face tokenizers.`],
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
  lead:[`The ${nf(nTest)} test messages are perturbed at a growing share of words, and every model is scored again (mean of three seeds).`,
    'The table breaks the 50 % level down by perturbation type.',
    'Augmented training adds disguised copies of the training messages; the test perturbations use a different seed.'],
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
  lead:[`Extension 3: accuracy and cost on the ${nf(nTest)} test messages, mean of three seeds; training and inference times on the GTX 1650 Ti (Naive Bayes on the CPU).`,
    'At 50 % perturbation the plain BPE network keeps its recall but loses its precision: it raises false alarms on perturbed ham.',
    'Disguise-augmented training restores the precision of the BPE network.'],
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
    const o0 = `Clean text: Naive Bayes and BPE with disguised training tie (F₁ ${V.naive_bayes.metrics.f1.mean.toFixed(2)}). At 50 %, Naive Bayes is best (${fN('naive_bayes').toFixed(2)}), ahead of BPE with disguised training (${fN('cnn_lstm_bpe_aug').toFixed(2)}), at a fraction of the training time.`;
    x.note(o0, null, true);
    tb.querySelectorAll('th.click').forEach(th => th.onclick = () => { const c = th.dataset.c, on = th.classList.contains('sel'); tb.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); if (!on) { tb.querySelectorAll(`[data-c="${c}"]`).forEach(e => e.classList.add('sel')); x.note(notes[c]); } else x.note(o0, null, true); });
  }},
];

// ---------- the title figure: the task and the brief's three extensions ----------
function titleFigure(fb) {
  const K = sketch(1400, 330, 3), pr = F.presets['Obfuscated spam'].bpe.words.find(w => w.word === 'pr1ze');
  const pieces = pr ? pr.final.map(p => p.replace(/^##/, '')).join(' · ') : 'pr · 1 · ze';
  K.rect(160, 10, 1080, 70, { c:T.ink, sw:2, rough:.8 });
  K.text(700, 54, 'SMS → hybrid CNN-LSTM (Keras tutorial, ported to PyTorch) → spam | ham', { fs:24 });
  const ex = [['1', 'robustness to disguised words', 'pr1ze · c.l.a.i.m · FR33', C.spam],
    ['2', 'sub-word (BPE) tokenization', `pr1ze → ${pieces}`, C.tok],
    ['3', 'time and accuracy vs. Naive Bayes', 'TF-IDF + MultinomialNB', C.nb]];
  ex.forEach(([n, a, b, c], i) => { const x0 = 40 + i * 450, w = 420;
    K.arrow(700, 84, x0 + w / 2, 156, { sw:1.8, rough:.6, c:T.mute });
    K.rect(x0, 166, w, 150, { c, fill:c, gap:9, fw:1, sw:2.2, fmix:.35 });
    K.text(x0 + 22, 204, n, { fs:32, a:'start', c });
    K.text(x0 + w / 2, 244, a, { fs:24 });
    K.text(x0 + w / 2, 290, esc(b), { fs:22, font:'tt' }); });
  put(fb, K.svg, false);
}

// ---------- the stack figure: config → runner → results → consumers, with the libraries that do the work ----------
function stackFigure(fb) {
  const K = sketch(1400, 560, 5), bx = (x, y, w, hh, t1, t2, c, o = {}) => { K.rect(x, y, w, hh, { c, fill:o.fill === false ? undefined : c, gap:10, fw:.9, sw:2.2, dash:o.dash, fmix:.3 });
    K.text(x + w / 2, y + (t2 ? hh / 2 - 2 : hh / 2 + 8), t1, { fs:25, font:o.tt ? 'tt' : '' }); if (t2) K.text(x + w / 2, y + hh / 2 + 28, t2, { fs:19 }); };
  bx(30, 70, 210, 84, 'config.toml', 'variants · seeds', T.mute, { tt:true, fill:false });
  bx(330, 70, 230, 84, 'runner', 'split · train · score', C.out);
  bx(650, 70, 240, 84, 'results.json', 'one record per run', C.out, { tt:true });
  K.arrow(244, 112, 324, 112, { sw:2 }); K.arrow(564, 112, 644, 112, { sw:2 });
  [['report', 'tables · figures (matplotlib)'], ['notebook', 'Jupyter · Colab'], ['dashboard', 'Streamlit']].forEach(([a, b], i) => { const y = 8 + i * 96;
    bx(1010, y, 340, 80, a, b, C.ham); K.arrow(894, 112, 1004, y + 40, { sw:1.8, rough:.6 }); });
  // the engines the runner calls, per variant and seed
  K.text(445, 222, 'per variant × seed', { fs:20, mute:true });
  const eng = [['PyTorch · CUDA 12.8', 'CNN-LSTM on the GTX 1650 Ti', C.lstm], ['scikit-learn', 'TF-IDF + MultinomialNB', C.nb], ['HF tokenizers', 'BPE, own deterministic merges', C.tok]];
  eng.forEach(([a, b, c], i) => { const x0 = 30 + i * 330; bx(x0, 250, 315, 92, a, b, c); K.line(445, 158, x0 + 157, 246, { sw:1.5, dash:[6, 6], c:T.mute, rough:.4 }); });
  // the foundation
  K.rect(30, 382, 975, 56, { c:T.mute, fill:T.mute, gap:12, fw:.8, sw:1.6, fmix:.35 });
  K.text(517, 418, 'Python 3.12 · uv · NumPy · pandas', { fs:25 });
  put(fb, K.svg, false);
}

// ---------- the architecture figure: layers, output shapes and parameter counts ----------
function archFigure(fb) {
  const K = sketch(1400, 380), P = PW;
  const st = [['Tokenizer', `${Tlen}`, '—', C.tok, 'tokens'], ['Embedding', `${Tlen}×${Hd}`, nf(P.embed), C.emb, 'embed'], ['Conv1D', `${Tlen}×${Nf}`, nf(P.conv), C.conv, 'conv'],
    ['MaxPool1D', `${Jlen}×${Nf}`, '—', C.pool, 'pool'], ['LSTM', `${Nu}`, nf(P.lstm), C.lstm, 'lstm'], ['Dense + σ', '1', nf(P.dense), C.out, 'dense']];
  K.text(40, 92, 'x', { a:'start', fs:32, font:'serif', it:true });
  let x = 84; const xs = [];
  K.text(66, 150, 'shape', { a:'end', fs:19, mute:true }); K.text(66, 178, 'params', { a:'end', fs:19, mute:true });
  st.forEach(([nm, sh, pa, c, go], i) => { const w = 162, g = K.g({ cls:'hov', data:{ go } }); xs.push([x, w]);
    K.within(g, () => { K.rect(x, 50, w, 64, { c, fill:c, gap:8, fw:1, sw:2.2 }); K.text(x + w / 2, 90, nm, { fs:24 }); K.text(x + w / 2, 150, sh, { fs:20, font:'tt' }); K.text(x + w / 2, 178, pa, { fs:19, mute:true }); });
    K.arrow((i ? xs[i - 1][0] + xs[i - 1][1] : 62) + 4, 82, x - 6, 82, { sw:2, rough:.6 }); x += w + 36; });
  K.arrow(x - 32, 82, x - 4, 82, { sw:2, rough:.6 }); K.text(x + 6, 92, 'ŷ', { a:'start', fs:32, font:'serif', it:true });
  K.text(xs[5][0] + 81, 30, `dropout ${hyper.dropout}`, { fs:18, mute:true });
  const nbY = 290, tf = xs[0][0], nbx = xs[1][0] + 20, nbw = xs[3][0] + 162 - nbx, g = K.g({ cls:'hov', data:{ go:'nb' } });
  K.text(40, nbY + 10, 'x', { a:'start', fs:32, font:'serif', it:true }); K.arrow(66, nbY, tf - 6, nbY, { sw:2, rough:.6 });
  K.within(g, () => { K.rect(tf, nbY - 32, 162, 64, { c:C.tok, fill:C.tok, gap:8, fw:1, sw:2.2 }); K.text(tf + 81, nbY + 8, 'TF-IDF', { fs:24 });
    K.rect(nbx, nbY - 32, nbw, 64, { c:C.nb, fill:C.nb, gap:8, fw:1, sw:2.2 }); K.text(nbx + nbw / 2, nbY + 8, 'Multinomial Naive Bayes, α = 0.1', { fs:24 }); });
  K.arrow(tf + 166, nbY, nbx - 6, nbY, { sw:2, rough:.6 }); K.arrow(nbx + nbw + 4, nbY, nbx + nbw + 60, nbY, { sw:2, rough:.6 });
  K.text(nbx + nbw + 70, nbY + 10, 'ŷ<tspan font-size="20" dy="7">NB</tspan>', { a:'start', fs:32, font:'serif', it:true });
  K.text(tf, nbY + 62, 'baseline: uni- and bigrams, no learned representation', { a:'start', fs:20, mute:true });
  put(fb, K.svg, false);
  K.svg.querySelectorAll('[data-go]').forEach(g => g.onclick = () => goId(g.dataset.go));
}

// ---------- page building: every revealable part carries data-step="n"; subtitles carry data-only ----------
const seen = new Set(); const state = {};
let cur = Math.max(0, PAGES.findIndex(p => p.id === q.get('stage'))), beat = 0, steps = 1, figInfo = null, noteHook = null;
function stepEl(el, n) { el.dataset.step = n; return el; }
function themeButton(pg) { const tb = h('button', 'tbtn', theme === 'dark' ? 'light (T)' : 'dark (T)'); tb.onclick = () => { toggleTheme(); tb.blur(); }; pg.append(tb); }

function buildTitle(pg) {
  const tp = h('div', 'tp'), fg = h('figure'), fb = h('div', 'figbody');
  tp.append(stepEl(h('div', null, '<h1>Detecting SMS spam<br>with a hybrid CNN-LSTM</h1><div class="au" style="text-align:center">and a Naive Bayes baseline</div>'), 0));
  pg.append(tp); fg.style.flex = '1.1'; fg.append(fb); pg.append(stepEl(fg, 1));
  const sub = h('div', 'sub'); pg.append(sub);
  const s1 = h('div', null, 'Deep Learning, project 4.6 · December 2026'); s1.dataset.step = 0; s1.dataset.only = 0; sub.append(s1);
  const s2 = h('div', null, 'Binary classification of SMS with a Conv1D–LSTM network on the UCI SMS Spam Collection, plus the brief’s three extensions.'); s2.dataset.step = 1; s2.dataset.only = 1; sub.append(s2);
  titleFigure(fb);
  figInfo = { fb, play:null };
  return 2;
}

function buildContent(pg, P) {
  const fg = h('figure'), fb = h('div', 'figbody'), ctl = h('div', 'ctrl'), obs = h('div', 'obs');
  const hasEq = !!P.eq; let n = 0; const S = { text:n++, eq:hasEq ? n++ : null, fig:n++, obs:n++ };
  pg.append(strip(P));
  pg.append(stepEl(h('h1', 't', P.title), S.text));
  pg.append(stepEl(h('div', 'eqbox', hasEq ? tex(P.eq, true) : ''), hasEq ? S.eq : S.text));
  fg.append(fb, ctl); pg.append(stepEl(fg, S.fig));
  const sub = h('div', 'sub'); pg.append(sub);
  // subtitles: one sentence per step, like round 7's D; the observation takes the last step and stays
  const per = [S.text, hasEq ? S.eq : S.text, S.fig], lead = P.lead.map(md), groups = {};
  lead.forEach((s, i) => { const k = per[Math.min(i, per.length - 1)]; (groups[k] = groups[k] || []).push(s); });
  if (!hasEq && groups[S.text] && groups[S.text].length > 1) { const [a, ...rest] = groups[S.text]; groups[S.text] = [a]; groups[S.fig] = [...rest, ...(groups[S.fig] || [])]; }
  Object.entries(groups).forEach(([k, ss]) => { const d = h('div', null, ss.join(' ')); d.dataset.step = k; d.dataset.only = k; sub.append(d); });
  obs.dataset.step = S.obs; obs.dataset.only = S.obs; sub.append(obs);
  const ctx = { fb, ctl, state, note:null, slider:null };
  ctx.note = (html, anchor, isDefault) => { obs.innerHTML = '<span class="k">Observation.</span> ' + html; if (noteHook) noteHook(anchor, isDefault); };
  const r = P.fig(ctx) || {};
  if (!ctl.children.length) ctl.style.display = 'none';
  figInfo = { fb, play:r.play, end:r.end, slider:() => ctx.slider, obs, S };
  return n;
}

function applyBeat(pg) {
  const onlyMax = new Map();   // subtitles (data-only): show just the latest one reached in each container
  pg.querySelectorAll('[data-only]').forEach(e => { const n = +e.dataset.step, p = e.parentNode; if (n <= beat && n > (onlyMax.get(p) ?? -1)) onlyMax.set(p, n); });
  pg.querySelectorAll('[data-step]').forEach(e => { const n = +e.dataset.step; e.classList.toggle('off', !(e.dataset.only != null ? n === onlyMax.get(e.parentNode) : n <= beat)); });
}
function fit() { const pg = document.querySelector('.page'); if (pg) pg.style.transform = `scale(${Math.min(innerWidth / 1600, innerHeight / 900)})`; }

function render(keepBeat) {
  clearTimers();
  const P = PAGES[cur], st = document.getElementById('stage'), pg = h('div', 'page instant');
  themeButton(pg);
  st.replaceChildren(pg); fit();
  noteHook = null; figInfo = null;
  steps = P.titlePage ? buildTitle(pg) : buildContent(pg, P);
  const key = P.id + '|' + msg, first = !seen.has(key);
  if (keepBeat === true) beat = Math.min(beat, steps - 1); else if (keepBeat === 'end') beat = steps - 1; else beat = 0;
  if (!first || beat >= figStep()) seen.add(key);
  applyBeat(pg); fit();
  // hovering the figure before the observation step brings the observation in
  noteHook = (anchor, isDefault) => { if (!isDefault && window.event && /mouse|pointer|click/.test(window.event.type) && figInfo.S && beat >= figInfo.S.fig && beat < figInfo.S.obs) { beat = figInfo.S.obs; applyBeat(pg); } };
  requestAnimationFrame(() => pg.classList.remove('instant'));
  if (figInfo.end && (keepBeat || !first)) figInfo.end();
  bar();
}
function figStep() { return PAGES[cur].titlePage ? 1 : figInfo.S.fig; }
function revealTo(b) {
  const pg = document.querySelector('.page'), key = PAGES[cur].id + '|' + msg, was = beat; beat = b; applyBeat(pg);
  if (was < figStep() && beat >= figStep() && !seen.has(key)) { seen.add(key); drawOn(figInfo.fb); if (figInfo.play) later(figInfo.play, 1250); }
}
function next() { if (beat < steps - 1) revealTo(beat + 1); else if (cur < PAGES.length - 1) { cur++; render(false); } }
function prev() { if (beat > 0) { beat--; applyBeat(document.querySelector('.page')); } else if (cur > 0) { cur--; render('end'); } }
function goId(id) { cur = PAGES.findIndex(p => p.id === id); render(false); }
function toggleTheme() { applyTheme(theme === 'dark' ? 'light' : 'dark'); render(true); }

function bar() {
  const pb = document.getElementById('pbar'); if (!pb) return;
  pb.innerHTML = `<span>PROTOTYPE · round 9 · page ${cur + 1}/${PAGES.length} · message ${Object.keys(F.presets).indexOf(msg) + 1}/${Object.keys(F.presets).length} (M)</span>`;
}

addEventListener('resize', fit);
addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') { cur = 0; render(false); }
  else if (e.key === 'End') { cur = PAGES.length - 1; render(false); }
  else if (e.key === 'a' || e.key === 'A') { clearTimers(); revealTo(steps - 1); if (figInfo.end) figInfo.end(); }
  else if (e.key === 'r' || e.key === 'R') { if (beat < figStep()) revealTo(figStep()); else { clearTimers(); drawOn(figInfo.fb); if (figInfo.play) later(figInfo.play, 1250); } }
  else if (e.key === 'm' || e.key === 'M') { const ks = Object.keys(F.presets); msg = ks[(ks.indexOf(msg) + 1) % ks.length]; filt = null; render(true); }
  else if (e.key === 't' || e.key === 'T') toggleTheme();
  else if (e.key === '[' || e.key === ']') { const s = figInfo.slider && figInfo.slider(); if (s) s(e.key === ']' ? 1 : -1); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nobar');
}, true);   // capture: a focused slider must not swallow the presenter's arrow keys
document.addEventListener('input', e => { if (e.target.type === 'range') later(() => e.target.blur(), 0); });

Promise.all(['24px "CMU Serif"', 'italic 24px "CMU Serif"', '700 24px "CMU Serif"', '24px "CMU Typewriter"', '24px Excalifont'].map(f => document.fonts.load(f)))
  .catch(() => {}).then(() => render(q.get('full') ? 'end' : false));
