// PROTOTYPE round 7 engine, throwaway. Shared by the four variant files; each sets window.R7 = {variant, theme, layout}.
// Real model outputs from ../fixture.js (first seed, word tokenizer) and extra.js (timings, confusion, per-attack F1).
// Keys: → / Space / PageDown next step, ← / PageUp previous, A show the whole page, R replay the figure,
// M next message, [ ] move the figure's slider, F fullscreen, H hide the prototype bar.
'use strict';
const F = window.FIXTURE, X = window.EXTRA, V = F.results.variants, CFG = window.R7;
const q = new URLSearchParams(location.search);
const NS = 'http://www.w3.org/2000/svg';

// ---------- theme ----------
const THEMES = {
  dark: { bg:'#111113', ink:'#ECEAE4', mute:'#8D8C93', faint:'#2B2B31', note:'#F4D345',
    blue:'#58C4DD', teal:'#5CD0B3', green:'#83C167', yellow:'#F4D345', gold:'#F0AC5F', red:'#FC6255', purple:'#B58CD6', pink:'#E07AD0', orange:'#FF8A3D' },
  light: { bg:'#FBF9F3', ink:'#1C1C1C', mute:'#6E6C66', faint:'#E6E2D8', note:'#B5431F',
    blue:'#2470A0', teal:'#22917A', green:'#4C8A2E', yellow:'#B08A00', gold:'#C2681A', red:'#CC3B30', purple:'#7B4FA0', pink:'#A8338F', orange:'#D0601A' },
};
const T = THEMES[CFG.theme];
// one colour per idea, used in equations (KaTeX classes) and in figures
const C = { ...T, tok:T.purple, emb:T.teal, conv:T.yellow, pool:T.orange, lstm:T.green, out:T.gold, nb:T.pink, spam:T.red, ham:T.blue, pos:T.teal, neg:T.pink };
const MODELS = [
  { k:'naive_bayes', name:'Naive Bayes', c:C.pink, mk:'square' },
  { k:'cnn_lstm_word', name:'CNN-LSTM, words', c:C.green, mk:'circle' },
  { k:'cnn_lstm_bpe', name:'CNN-LSTM, sub-words', c:C.teal, mk:'tri' },
  { k:'cnn_lstm_bpe_aug', name:'Sub-words + disguised training', c:C.yellow, mk:'diamond' },
];
const MK = Object.fromEntries(MODELS.map(m => [m.k, m]));
for (const [k, v] of Object.entries({ bg:T.bg, ink:T.ink, mute:T.mute, faint:T.faint, note:T.note, tok:C.tok, emb:C.emb, conv:C.conv, pool:C.pool, lstm:C.lstm, out:C.out, nb:C.nb, spam:C.spam, ham:C.ham }))
  document.documentElement.style.setProperty('--' + k, v);
document.body.classList.add('theme-' + CFG.theme, 'layout-' + CFG.layout);

// ---------- small helpers ----------
const fix = s => s.replace(/�/g, '£');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const pct = p => (p * 100).toFixed(p > .995 || p < .005 ? 2 : 1) + ' %';
const f2 = v => v.toFixed(2), f3 = v => v.toFixed(3);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const tex = (s, display) => katex.renderToString(s, { displayMode:!!display, throwOnError:false, strict:false, trust:c => c.command === '\\htmlClass' });
const md = s => s.replace(/\$([^$]+)\$/g, (_, t) => tex(t));             // inline $…$ maths in prose
const cls = (c, s) => `\\htmlClass{c-${c}}{${s}}`;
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
  const rows = []; out.forEach(p => { (rows[p.y] = rows[p.y] || []).push(p); });
  Object.values(rows).forEach(r => { const last = r[r.length - 1], off = (maxW - (last.x + last.w)) / 2; r.forEach(p => p.x += off); });   // centre each row
  return { pos:out, height:y + rowH };
}

// ---------- data access for the selected message ----------
let msg = F.presets[q.get('msg')] ? q.get('msg') : 'Clear spam';
let filt = null;
function D() { const P = F.presets[msg], Cw = P.cnn.cnn_lstm_word, s0 = Cw.slots.findIndex(Boolean); return { P, Cw, s0, toks:Cw.slots.slice(s0), j0:Math.floor(s0 / 2) }; }
const topFilters = (Cw, s0) => Cw.conv.map((r, f) => [f, Math.max(...r.slice(s0))]).sort((a, b) => b[1] - a[1]).slice(0, 4);
const DS = F.dataset, total = DS.messages + DS.duplicates_removed;
const hyper = X.variants.cnn_lstm_word.hyper;

// ---------- pages ----------
// Each content page: title, lead (2–3 sentences, $…$ for maths), eq (LaTeX or null), fig(ctx) that draws into ctx.fb.
// ctx: fb (figure body), ctl (controls row), cap(html), note(html, anchor) for the live observation.
const PAGES = [
{ id:'title', title:'Overview', titlePage:true },
{ id:'data', title:'Data',
  lead:[`The SMS Spam Collection holds ${total.toLocaleString('en')} labelled messages; after ${DS.duplicates_removed} duplicates are removed, ${DS.messages.toLocaleString('en')} remain.`,
    'They are split once into training, validation and test sets, each with the same share of spam.',
    `Spam is the minority class (${((DS.splits.train.spam + DS.splits.val.spam + DS.splits.test.spam) / DS.messages * 100).toFixed(1)} %), so a model is judged by its F$_1$ score rather than by accuracy.`],
  eq:`F_1 = \\frac{2\\,P\\,R}{P + R}`,
  fig(x) {
    const S = DS.splits, K = sketch(1380, 420), mx = S.train.messages;
    K.text(300, 26, '(a) three splits', { fs:22, mute:true });
    [['train', 'training'], ['val', 'validation'], ['test', 'test']].forEach(([k, nm], i) => {
      const y = 62 + i * 82, w = S[k].messages / mx * 380, ws = w * S[k].spam_ratio;
      K.text(150, y + 33, nm, { a:'end', fs:24 });
      K.rect(170, y, w - ws, 48, { c:C.ham, fill:C.ham, gap:8 }); K.rect(170 + w - ws, y, ws, 48, { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:6 });
      K.text(186 + w, y + 33, S[k].messages.toLocaleString('en'), { a:'start', fs:23 });
    });
    K.rect(170, 330, 30, 22, { c:C.ham, fill:C.ham, gap:6 }); K.text(210, 349, 'ham', { a:'start', fs:22 });
    K.rect(290, 330, 30, 22, { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:5 }); K.text(330, 349, 'spam', { a:'start', fs:22 });
    const H = DS.length_histogram, e = H.bin_edges_words, th = H.ham.reduce((a, b) => a + b), ts = H.spam.reduce((a, b) => a + b);
    const ax = K.axes({ x:790, y:50, w:540, h:270, xmin:0, xmax:55, ymin:0, ymax:.6, xt:[0, 10, 20, 30, 40, 50].map(v => [v, v]), yt:[.2, .4, .6].map(v => [v, v * 100 + '%']), xl:'message length (words)', yl:'share of class' });
    K.text(1060, 26, '(b) length by class', { fs:22, mute:true });
    let peak = 0; H.spam.forEach((c, i) => { if (c > H.spam[peak]) peak = i; });
    H.ham.forEach((c, i) => { const x0 = ax.X(e[i]) + 3, w = (ax.X(e[i + 1]) - ax.X(e[i])) / 2 - 3, g = K.g({ cls:'hov bin', data:{ i } });
      K.within(g, () => { if (c) K.rect(x0, ax.Y(c / th), w, ax.Y(0) - ax.Y(c / th), { c:C.ham, fill:C.ham, gap:5, sw:1.5 });
        if (H.spam[i]) K.rect(x0 + w, ax.Y(H.spam[i] / ts), w, ax.Y(0) - ax.Y(H.spam[i] / ts), { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:5, sw:1.5 });
        K.crisp(x0, ax.Y(.6), 2 * w, ax.Y(0) - ax.Y(.6), 'transparent'); }); });
    put(x.fb, K.svg, false);
    const L = DS.length, o0 = `Median spam is ${L.spam.words.p50} words long and median ham ${L.ham.words.p50}: length alone is already a strong cue.`;
    const anchor = { svg:K.svg, x:ax.X((e[peak] + e[peak + 1]) / 2) + 10, y:ax.Y(H.spam[peak] / ts) };
    x.note(o0, anchor, true);
    x.cap('<b>Figure 2:</b> (a) Split sizes; cross-hatched = spam. (b) Message length per class. Hover a bar.');
    K.svg.querySelectorAll('.bin').forEach(g => { const i = +g.dataset.i;
      g.onmouseenter = () => x.note(`${e[i]}–${e[i + 1]} words: ${H.ham[i]} ham (${(H.ham[i] / th * 100).toFixed(1)} %), ${H.spam[i]} spam (${(H.spam[i] / ts * 100).toFixed(1)} %).`, { svg:K.svg, x:ax.X((e[i] + e[i + 1]) / 2), y:ax.Y(Math.max(H.ham[i] / th, H.spam[i] / ts)) });
      g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'tokens', title:'Tokenization',
  lead:['The network reads numbers, not letters.', 'The message is lower-cased and split into words, and each word is replaced by its rank in a 5,000-word vocabulary learned from the training set.',
    'Unseen words share the id UNK = 1, and the sequence is padded on the left with zeros to a fixed length $T = 33$.'],
  eq:`${cls('tok', '\\mathbf{x}')} = (x_1, \\dots, x_T), \\qquad x_t \\in \\{0, 1, \\dots, 4\\,999\\}`,
  fig(x) {
    const { P, s0 } = D(), tk = P.tokens.cnn_lstm_word.tokens, txt = fix(P.text), W = 1040, K = sketch(1080, 500);
    // the message, wrapped, with each token as its own tspan so hovering a chip can light it up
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
    const o0 = `${tk.length} tokens; ` + (unk.length ? `${unk.length} unknown (<span class="tt">${esc(unk.join(', '))}</span>), so the network cannot use ${unk.length > 1 ? 'them' : 'it'}.` : 'every one is in the vocabulary.');
    x.note(o0, null, true);
    x.cap('<b>Figure 3:</b> The message as the network receives it. Hover a token to find it in the text; dashed red = unknown word.');
    K.svg.querySelectorAll('.chip').forEach(g => { const i = +g.dataset.i, t = tk[i], span = K.svg.querySelector(`tspan[data-i="${i}"]`);
      g.onmouseenter = () => { if (span) { span.style.fill = t.known ? C.tok : C.spam; span.setAttribute('text-decoration', 'underline'); }
        x.note(`“${esc(t.text)}” → ` + (t.known ? `id ${t.id}: the ${ord(t.id - 1)} most frequent word in the training set.` : 'not in the vocabulary, so it becomes UNK.')); };
      g.onmouseleave = () => { if (span) { span.style.fill = ''; span.removeAttribute('text-decoration'); } x.note(o0, null, true); }; });
  }},
{ id:'embed', title:'Embedding',
  lead:[`Each id selects one row of a learned matrix $E$: a vector of ${hyper.embedding_dim} numbers.`, 'Training moves the rows so that words used in similar messages lie close together.', 'The convolution reads these vectors, not the ids.'],
  eq:`${cls('emb', '\\mathbf{e}_t')} = E_{[${cls('tok', 'x_t')}]}, \\qquad E \\in \\mathbb{R}^{5000 \\times ${hyper.embedding_dim}}`,
  fig(x) {
    const { Cw, s0, toks } = D(), rows = Cw.embedding.slice(s0), n = rows.length, mx = Math.max(...rows.flat().map(Math.abs));
    const lw = 250, cw = 36, rh = 30, top = 56, K = sketch(lw + 24 * cw + 200, top + n * rh + 20);
    K.path(`M${lw},${top - 12} q0,-12 12,-12 L${lw + 12 * cw - 10},${top - 24} q10,0 10,-10 q0,10 10,10 L${lw + 24 * cw - 12},${top - 24} q12,0 12,12`, { sw:1.6, c:T.mute, rough:.6 });
    K.text(lw + 12 * cw, top - 42, `the first 24 of ${hyper.embedding_dim} numbers`, { fs:21, mute:true });
    K.text(lw + 24 * cw + 34, top - 14, 'cos', { fs:21, mute:true, a:'start' });
    rows.forEach((r, i) => { const y = top + i * rh, g = K.g({ cls:'hov er', data:{ i } });
      K.within(g, () => {
        K.text(lw - 16, y + 22, esc(toks[i].text), { a:'end', fs:Math.min(23, (lw - 24) / Math.max(1, toks[i].text.length) / .55), font:'tt', c:toks[i].known ? T.ink : C.spam });
        r.forEach((v, k) => { const a = Math.min(1, Math.abs(v) / mx * 1.4); K.crisp(lw + k * cw + 1.5, y + 1.5, cw - 3, rh - 3, mix(T.bg, v >= 0 ? C.pos : C.neg, a), { rx:3 }); });
        K.text(lw + 24 * cw + 34, y + 22, '', { fs:21, a:'start', cls:'cos' });
      }); });
    K.rect(lw - 4, top - 4, 24 * cw + 8, n * rh + 8, { c:C.emb, sw:2, rough:1 });
    put(x.fb, K.svg, false);
    const o0 = 'Each row is the network’s picture of one word. Hover a word to compare it with the others.';
    x.note(o0, null, true);
    x.cap(`<b>Figure 4:</b> The embedding row of every token (<span class="c-emb">teal</span> positive, <span class="c-nb">pink</span> negative). Hover a word: <i>cos</i> is its similarity to every other row.`);
    const norm = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0)), cos = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0) / (norm(a) * norm(b) + 1e-9);
    const gs = [...K.svg.querySelectorAll('.er')];
    gs.forEach(g => { const i = +g.dataset.i; g.onmouseenter = () => { let best = [-2, -1];
        gs.forEach((o, j) => { const c = cos(rows[i], rows[j]); o.querySelector('.cos').textContent = j === i ? '—' : c.toFixed(2); o.style.opacity = j === i ? 1 : .3 + .7 * Math.max(0, c); if (j !== i && c > best[0] && toks[j].text !== toks[i].text) best = [c, j]; });
        x.note(best[1] >= 0 ? `“${esc(toks[i].text)}” is closest to “${esc(toks[best[1]].text)}” in this message (cos ${best[0].toFixed(2)}).` : o0); };
      g.onmouseleave = () => { gs.forEach(o => { o.style.opacity = ''; o.querySelector('.cos').textContent = ''; }); x.note(o0, null, true); }; });
  }},
{ id:'conv', title:'Convolution',
  lead:[`A one-dimensional convolution slides ${hyper.filters} learned filters along the sequence.`, `Each filter reads ${hyper.kernel_size} neighbouring tokens and returns one score per position; a high score means the window matches the pattern the filter has learned.`, 'Negative scores are cut to zero.'],
  eq:`${cls('conv', 'c^{(k)}_t')} = \\max\\!\\big(0,\\; \\mathbf{w}^{(k)} \\cdot [\\,${cls('emb', '\\mathbf{e}_{t-2}')}; \\dots; ${cls('emb', '\\mathbf{e}_{t+2}')}\\,] + b^{(k)}\\big)`,
  fig(x) {
    const { Cw, s0, toks } = D(), tops = topFilters(Cw, s0); if (filt === null || !tops.some(t => t[0] === filt)) filt = tops[0][0];
    const n = toks.length, W = 1300, L = 60, cw = W / n; let t = 0, sweep = false;
    const best = () => { const r = Cw.conv[filt].slice(s0); return r.indexOf(Math.max(...r)); };
    const draw = () => {
      const r = Cw.conv[filt].slice(s0), mx = Math.max(...r, 1e-6), K = sketch(1380, 520, 31);
      const a = Math.max(0, t - 2), b = Math.min(n - 1, t + 2);
      toks.forEach((tk, i) => { const cx = L + i * cw + cw / 2, inW = i >= a && i <= b;
        K.text(cx + 4, 118, esc(tk.text), { fs:Math.min(22, 150 / Math.max(3, tk.text.length) * 1.4), font:'tt', rot:-38, a:'start', c:tk.known ? (inW ? T.ink : T.mute) : C.spam });
        K.rect(cx - cw / 2 + 4, 130, cw - 8, 34, { c:inW ? C.conv : T.mute, fill:inW ? C.conv : undefined, gap:5, sw:inW ? 2 : 1.3, dash:tk.known ? undefined : [5, 4], rough:.8 }); });
      K.rect(L + a * cw - 2, 122, (b - a + 1) * cw + 4, 50, { c:C.conv, sw:3.2, rough:1.2 });
      K.text(L + a * cw + (b - a + 1) * cw / 2, 205, `filter ${filt}`, { fs:21, c:C.conv });
      const ax = K.axes({ x:L, y:250, w:W, h:200, xmin:0, xmax:n, ymin:0, ymax:mx * 1.15, yt:[[0, '0'], [mx, mx.toFixed(1)]] });
      K.text(L - 40, 360, 'c', { fs:26, it:true, font:'serif' });
      r.forEach((v, i) => { if (sweep && i > t) return; if (v <= 0) { K.line(ax.X(i) + cw * .2, ax.Y(0) - 1, ax.X(i) + cw * .8, ax.Y(0) - 1, { c:T.mute, sw:1.4, rough:.3 }); return; }
        K.rect(ax.X(i) + cw * .2, ax.Y(v), cw * .6, ax.Y(0) - ax.Y(v), { c:C.conv, fill:C.conv, fs:i === t ? 'solid' : 'hachure', gap:5, sw:1.6, rough:.8 }); });
      K.line(ax.X(t + .5), 172, ax.X(t + .5), ax.Y(r[t]) - 4, { dash:[4, 6], c:T.mute, sw:1.4, rough:.3 });
      K.text(ax.X(t + .5) + cw * .45 + 8, ax.Y(r[t]) - 10, r[t].toFixed(2), { fs:24, a:'start', c:C.conv });
      put(x.fb, K.svg);
      const win = toks.slice(a, b + 1).map(z => z.text).join(' ');
      x.note(`Filter ${filt} scores the window “${esc(win)}” at ${r[t].toFixed(2)}` + (t === best() ? ': its strongest match in this message.' : '.'), { svg:K.svg, x:ax.X(t + .5), y:ax.Y(r[t]) - 30 });
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = n - 1; sl.value = 0; sl.oninput = () => { t = +sl.value; sweep = false; draw(); };
    const fs = h('select'); tops.forEach(([f, m]) => fs.append(new Option(`filter ${f} (max ${m.toFixed(2)})`, f, false, f === filt))); fs.onchange = () => { filt = +fs.value; t = best(); sl.value = t; draw(); fs.blur(); };
    const pb = h('button', null, 'slide once');
    const play = () => { pb.disabled = true; sweep = true; for (let i = 0; i < n; i++) later(() => { t = i; sl.value = i; draw(); if (i === n - 1) later(() => { sweep = false; t = best(); sl.value = t; draw(); pb.disabled = false; }, 500); }, i * 200); };
    pb.onclick = play; x.slider = d => { t = Math.max(0, Math.min(n - 1, t + d)); sl.value = t; sweep = false; draw(); };
    x.ctl.append(h('span', 'lab', 'position'), sl, fs, pb);
    x.cap('<b>Figure 5:</b> One filter’s window sliding over the message (top) and its score at each position (bottom). Drag the position or choose another filter.');
    t = best(); draw();
    return { play, end:() => { t = best(); sl.value = t; sweep = false; draw(); } };
  }},
{ id:'pool', title:'Max-pooling',
  lead:['Max-pooling takes the positions in pairs and keeps the larger score.', 'The evidence that a pattern occurred survives while its exact position is blurred, and the recurrent layer has half as many steps to read.'],
  eq:`${cls('pool', 'm^{(k)}_j')} = \\max\\!\\big(${cls('conv', 'c^{(k)}_{2j}')},\\; ${cls('conv', 'c^{(k)}_{2j+1}')}\\big)`,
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
    K.text(L + 650, 370, `${2 * J} positions → ${J} pooled steps (filter ${filt})`, { fs:22, mute:true });
    put(x.fb, K.svg, false);
    const anchor = { svg:K.svg, x:L + (2 * jmax + 1) * cw, y:318 };
    const o0 = `${2 * J} scores become ${J}; the strongest, ${Math.max(...Cw.pooled[filt]).toFixed(2)}, survives.`;
    x.note(o0, anchor, true);
    x.cap(`<b>Figure 6:</b> Filter ${filt}: pairs of scores (top, the larger framed in <span class="c-conv">yellow</span>) and the value kept (bottom). Hover a kept value.`);
    K.svg.querySelectorAll('.pj').forEach(g => { const j = j0 + +g.dataset.j; g.onmouseenter = () => { const w = Cw.slots[Cw.pool_from[filt][j]]; x.note(`Kept ${Cw.pooled[filt][j].toFixed(2)}, from the window at “${esc(w ? w.text : 'pad')}”.`, { svg:K.svg, x:L + (2 * +g.dataset.j + 1) * cw, y:318 }); }; g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'lstm', title:'LSTM',
  lead:['A long short-term memory layer reads the pooled sequence from left to right while carrying a memory vector $\\mathbf{c}_t$.', 'At each step, three gates with values between 0 and 1 decide what to forget, what to write and what to expose.', 'The final state $\\mathbf{h}_T$ summarises the message.'],
  eq:`${cls('lstm', '\\mathbf{c}_t')} = \\mathbf{f}_t \\odot ${cls('lstm', '\\mathbf{c}_{t-1}')} + \\mathbf{i}_t \\odot \\tilde{\\mathbf{c}}_t, \\qquad ${cls('lstm', '\\mathbf{h}_t')} = \\mathbf{o}_t \\odot \\tanh(${cls('lstm', '\\mathbf{c}_t')})`,
  fig(x) {
    const { Cw, j0 } = D(), ys = Cw.readout.slice(j0), J = ys.length, G = Cw.lstm, mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const labs = ys.map((_, k) => [2 * (j0 + k), 2 * (j0 + k) + 1].map(s => Cw.slots[s]).filter(Boolean).map(t => t.text).join(' '));
    const L = 80, W = 1260, cw = W / J; let t = J - 1, upto = J - 1;
    let big = 1; ys.forEach((v, k) => { if (k && v - ys[k - 1] > ys[big] - ys[big - 1]) big = k; });
    const draw = () => {
      const K = sketch(1380, 560, 51), bw = Math.min(96, cw - 20);
      K.line(L, 30, L + W, 30, { c:C.lstm, sw:3, rough:.8 }); K.text(L + W + 14, 38, 'c', { fs:28, it:true, font:'serif', a:'start', c:C.lstm });
      for (let k = 0; k < J; k++) { const cx = L + k * cw + cw / 2, on = k === t, vis = k <= upto, g = K.g({ cls:'hov lc', data:{ k }, op:vis ? 1 : .22 });
        K.within(g, () => { K.line(cx, 30, cx, 58, { c:C.lstm, sw:1.6, rough:.4 });
          K.rect(cx - bw / 2, 58, bw, 52, { c:C.lstm, fill:C.lstm, fs:on ? 'solid' : 'hachure', gap:6, sw:on ? 3 : 1.8 });
          K.text(cx, 92, 'LSTM', { fs:Math.min(21, bw * .26), c:on ? T.bg : T.ink });
          K.text(cx - bw / 2 + 4, 134, esc(labs[k]), { fs:Math.min(20, cw * .4), font:'tt', rot:28, a:'start', c:T.mute }); });
        if (k < J - 1) K.arrow(cx + bw / 2 + 2, 84, cx + cw - bw / 2 - 4, 84, { sw:1.4, rough:.5, hl:9 }); }
      const ax = K.axes({ x:L, y:290, w:W, h:220, xmin:0, xmax:J, ymin:0, ymax:1, yt:[[0, '0'], [.5, '0.5'], [1, '1']] });
      K.line(L, ax.Y(.5), L + W, ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 }); K.text(L + W - 6, ax.Y(.5) - 12, 'spam above', { fs:20, a:'end', mute:true });
      K.text(L - 72, ax.Y(.5) + 8, 'ŷ', { fs:28, it:true, font:'serif' });
      const pts = ys.slice(0, upto + 1).map((v, k) => [ax.X(k + .5), ax.Y(v)]);
      if (pts.length > 1) K.poly(pts, { sw:2.2, rough:.6 });
      pts.forEach(([px, py], k) => K.mark('circle', px, py, ys[k] >= .5 ? C.spam : C.ham, k === t ? 9 : 6));
      K.line(ax.X(t + .5), ax.Y(ys[t]) + 10, ax.X(t + .5), ax.Y(0), { dash:[3, 5], sw:1.2, c:T.mute, rough:.2 });
      K.text(ax.X(t + .5) + 14, ax.Y(ys[t]) - 14, pct(ys[t]), { a:'start', fs:23, c:ys[t] >= .5 ? C.spam : C.ham });
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.lc').forEach(g => g.onclick = () => { t = +g.dataset.k; upto = Math.max(upto, t); sl.value = t; draw(); });
      const j = j0 + t, dp = t ? ys[t] - ys[t - 1] : 0;
      x.note(`After “${esc(labs[t])}”: forget gate ${mean(G.forget[j]).toFixed(2)}, input gate ${mean(G.input[j]).toFixed(2)} (mean of ${hyper.lstm_units} cells); spam so far ${pct(ys[t])}` + (t ? ` (${dp >= 0 ? '+' : '−'}${Math.abs(dp * 100).toFixed(1)} points).` : '.'),
        { svg:K.svg, x:ax.X(t + .5), y:ax.Y(ys[t]) - 12 }, t === J - 1);
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = J - 1; sl.value = t; sl.oninput = () => { t = +sl.value; upto = Math.max(upto, t); draw(); };
    const pb = h('button', null, 'read once');
    const play = () => { pb.disabled = true; for (let k = 0; k < J; k++) later(() => { t = upto = k; sl.value = k; draw(); if (k === J - 1) pb.disabled = false; }, k * 360); };
    pb.onclick = play; x.slider = d => { t = Math.max(0, Math.min(J - 1, t + d)); upto = Math.max(upto, t); sl.value = t; draw(); };
    x.ctl.append(h('span', 'lab', 'step'), sl, pb);
    x.cap(`<b>Figure 7:</b> The LSTM unrolled over the pooled steps (top) and the spam probability it would give if the message ended there (bottom). Largest rise at “${esc(labs[big])}”.`);
    draw();
    return { play, end:() => { t = upto = J - 1; sl.value = t; draw(); } };
  }},
{ id:'decision', title:'Decision',
  lead:['A weighted sum reduces the final state to one score $z$, and the logistic function maps the score to a probability.', 'A message is labelled spam when $\\hat y > 0.5$.', 'Naive Bayes ends the same way, from its own score.'],
  eq:`\\hat y = \\sigma(z) = \\frac{1}{1 + e^{-z}}, \\qquad z = \\mathbf{w}^{\\top} ${cls('lstm', '\\mathbf{h}_T')} + b`,
  fig(x) {
    const { P, Cw } = D(), K = sketch(1380, 470), sg = z => 1 / (1 + Math.exp(-z));
    const ax = K.axes({ x:150, y:40, w:1000, h:320, xmin:-12, xmax:12, ymin:0, ymax:1, xt:[-12, -8, -4, 0, 4, 8, 12].map(v => [v, v]), yt:[[.5, '0.5'], [1, '1']], xl:'score z', yl:'ŷ' });
    K.rect(ax.X(0), ax.Y(1), ax.X(12) - ax.X(0), ax.Y(.5) - ax.Y(1), { c:'none', fill:C.spam, gap:14, fw:.8, sw:.1, rough:.6, op:.45 });
    K.text(ax.X(11.6), ax.Y(.5) - 16, 'spam', { a:'end', fs:24, c:C.spam }); K.text(ax.X(-11.6), ax.Y(.5) + 34, 'ham', { a:'start', fs:24, c:C.ham });
    K.line(ax.X(-12), ax.Y(.5), ax.X(12), ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 });
    const pts = []; for (let z = -12; z <= 12.001; z += .5) pts.push([ax.X(z), ax.Y(sg(z))]); K.curve(pts, { sw:2.6, rough:.5, c:C.out });
    const M = [['CNN-LSTM', Cw.logit, Cw.prob, 'circle', C.lstm], ['Naive Bayes', P.nb.logit, P.nb.prob, 'square', C.nb]];
    M.forEach(([nm, z, p, mk, c]) => { const zc = Math.max(-11.8, Math.min(11.8, z)), g = K.g({ cls:'hov pt', data:{ n:nm } });
      K.within(g, () => { K.line(ax.X(zc), ax.Y(p) + 10, ax.X(zc), ax.Y(0), { dash:[3, 5], c, sw:1.5, rough:.2 }); K.mark(mk, ax.X(zc), ax.Y(p), c, 10); }); });
    K.rect(1180, 70, 190, 92, { c:T.mute, sw:1.3, rough:.6 });
    K.mark('circle', 1206, 100, C.lstm, 8); K.text(1224, 108, 'CNN-LSTM', { a:'start', fs:22 });
    K.mark('square', 1206, 136, C.nb, 8); K.text(1224, 144, 'Naive Bayes', { a:'start', fs:22 });
    put(x.fb, K.svg, false);
    const lab = p => p >= .5 ? 'spam' : 'ham', agree = lab(Cw.prob) === lab(P.nb.prob);
    const o0 = `CNN-LSTM: z = ${Cw.logit.toFixed(2)}, ŷ = ${pct(Cw.prob)}. Naive Bayes: z = ${P.nb.logit.toFixed(2)}, ŷ = ${pct(P.nb.prob)}. ` + (agree ? `Both label the message <b>${lab(Cw.prob)}</b>.` : `The models <b>disagree</b>: the network says ${lab(Cw.prob)}, Naive Bayes ${lab(P.nb.prob)}.`);
    const anchor = { svg:K.svg, x:ax.X(Math.max(-11.8, Math.min(11.8, Cw.logit))), y:ax.Y(Cw.prob) - 16 };
    x.note(o0, anchor, true);
    x.cap('<b>Figure 8:</b> The logistic function with both models’ scores for this message. Hover a point.');
    K.svg.querySelectorAll('.pt').forEach(g => { const m = M.find(z => z[0] === g.dataset.n); g.onmouseenter = () => x.note(`${m[0]}: z = ${m[1].toFixed(2)}, so ŷ = ${pct(m[2])}${Math.abs(m[1]) > 12 ? ' (beyond the plotted range)' : ''}.`, { svg:K.svg, x:ax.X(Math.max(-11.8, Math.min(11.8, m[1]))), y:ax.Y(m[2]) - 16 }); g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'training', title:'Training',
  lead:[`The network is trained with Adam (learning rate $10^{-3}$, batches of ${hyper.batch_size}) on a class-weighted cross-entropy, so that the rare spam class counts as much in total as ham.`,
    `Training stops once the validation loss has not improved for ${hyper.patience} epochs, and the weights of the best epoch are kept; dropout of ${hyper.dropout} guards against over-fitting.`],
  eq:`\\mathcal{L} = -\\frac{1}{N} \\sum_{i} \\Big[\\, \\alpha\\, ${cls('spam', 'y_i')} \\log \\hat y_i + (1 - ${cls('spam', 'y_i')}) \\log (1 - \\hat y_i) \\Big], \\qquad \\alpha = \\frac{N_{\\text{ham}}}{N_{\\text{spam}}} \\approx ${(DS.splits.train.ham / DS.splits.train.spam).toFixed(1)}`,
  fig(x) {
    let mk = x.state.trainModel || 'cnn_lstm_word';
    const draw = () => {
      const Hs = V[mk].history, n = Hs.length, best = Hs.reduce((b, e, i) => e.val_loss < Hs[b].val_loss ? i : b, 0), K = sketch(1380, 440, 71), c = MK[mk].c;
      const mxL = Math.max(...Hs.flatMap(e => [e.train_loss, e.val_loss])) * 1.1;
      const a = K.axes({ x:110, y:50, w:520, h:280, xmin:.5, xmax:Math.max(n, 5) + .5, ymin:0, ymax:mxL, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[mxL / 2, (mxL / 2).toFixed(2)], [mxL, mxL.toFixed(2)]], xl:'epoch', yl:'loss' });
      K.text(370, -10, '(a) loss', { fs:22, mute:true });
      const b = K.axes({ x:800, y:50, w:520, h:280, xmin:.5, xmax:Math.max(n, 5) + .5, ymin:.5, ymax:1, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[.5, '0.5'], [.75, '0.75'], [1, '1']], xl:'epoch', yl:'F₁ (validation)' });
      K.text(1060, -10, '(b) validation F₁', { fs:22, mute:true });
      [a, b].forEach((ax, i) => { const xb = ax.X(Hs[best].epoch), y0 = i ? b.Y(.5) : a.Y(0), y1 = i ? b.Y(1) : a.Y(mxL);
        if (best < n - 1) K.rect(xb, y1, ax.X(Hs[n - 1].epoch) - xb + 10, y0 - y1, { c:'none', fill:T.mute, gap:12, fw:.7, sw:.1, op:.35 });
        K.line(xb, y0, xb, y1, { c:C.out, sw:2, dash:[8, 6], rough:.4 }); });
      K.text(a.X(Hs[best].epoch) + 8, 34, `best epoch ${Hs[best].epoch}: weights kept`, { a:'start', fs:20, c:C.out });
      const P = (ax, key) => Hs.map(e => [ax.X(e.epoch), ax.Y(e[key])]);
      K.poly(P(a, 'train_loss'), { c, sw:2.2, dash:[9, 7], rough:.5 }); P(a, 'train_loss').forEach(([px, py]) => K.mark('circle', px, py, T.bg, 5, { c }));
      K.poly(P(a, 'val_loss'), { c, sw:2.6, rough:.5 }); P(a, 'val_loss').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
      K.poly(P(b, 'val_f1'), { c, sw:2.6, rough:.5 }); P(b, 'val_f1').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
      K.line(500, 430, 540, 430, { c, sw:2.2, dash:[9, 7], rough:.3 }); K.text(552, 437, 'training', { a:'start', fs:21 });
      K.line(700, 430, 740, 430, { c, sw:2.6, rough:.3 }); K.text(752, 437, 'validation', { a:'start', fs:21 });
      put(x.fb, K.svg);
      const e = Hs[best];
      x.note(`${MK[mk].name}: the validation loss is lowest at epoch ${e.epoch} (${e.val_loss.toFixed(3)}, F₁ ${e.val_f1.toFixed(3)}); ${n - 1 - best} more epoch${n - 2 === best ? '' : 's'} without improvement stopped training after ${X.variants[mk].train_s.toFixed(1)} s on average.`,
        { svg:K.svg, x:b.X(e.epoch) + 6, y:b.Y(e.val_f1) + 12 }, true);
    };
    const sel = h('select'); MODELS.slice(1).forEach(m => sel.append(new Option(m.name, m.k, false, m.k === mk)));
    sel.onchange = () => { mk = x.state.trainModel = sel.value; draw(); sel.blur(); };
    x.ctl.append(h('span', 'lab', 'model'), sel);
    x.cap('<b>Figure 9:</b> (a) Loss per epoch on the training data (dashed) and on the validation data (solid); (b) validation F<sub>1</sub>. Shaded epochs ran after the best one. First seed.');
    draw();
  }},
{ id:'nb', title:'Naive Bayes',
  lead:['The baseline ignores word order.', 'It weighs every word and word pair, as TF-IDF features, by how much more often it occurs in spam than in ham, and adds this evidence to a prior that reflects how rare spam is.', `It trains in ${X.variants.naive_bayes.train_s.toFixed(2)} s.`],
  eq:`\\log \\frac{P(${cls('spam', '\\text{spam}')} \\mid x)}{P(${cls('ham', '\\text{ham}')} \\mid x)} = ${cls('mute', '\\beta_0')} + \\sum_i \\mathrm{tfidf}_i(x)\\, w_i`,
  fig(x) {
    const { P } = D(), Nb = P.nb, fs = [...Nb.features].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 9);
    const rows = [{ feature:'prior β₀', contribution:Nb.prior_logit, prior:true }, ...fs], mx = Math.max(...rows.map(r => Math.abs(r.contribution)), 2) * 1.08;
    const rh = 40, K = sketch(1380, rows.length * rh + 150), L = 330, W = 900, Xs = v => L + (v + mx) / (2 * mx) * W;
    K.line(Xs(0), 10, Xs(0), rows.length * rh + 30, { c:T.mute, sw:1.5, rough:.4 });
    K.text(Xs(-mx / 2), rows.length * rh + 62, '← towards ham', { fs:22, c:C.ham }); K.text(Xs(mx / 2), rows.length * rh + 62, 'towards spam →', { fs:22, c:C.spam });
    rows.forEach((r, i) => { const y = 20 + i * rh, c = r.contribution, col = r.prior ? T.mute : c >= 0 ? C.spam : C.ham, g = K.g({ cls:'hov nr', data:{ i } });
      K.within(g, () => { K.text(L - 18, y + 25, esc(r.feature), { a:'end', fs:23, font:r.prior ? 'serif' : 'tt', it:r.prior });
        K.rect(Xs(Math.min(0, c)), y + 5, Math.abs(Xs(c) - Xs(0)), 28, { c:col, fill:col, gap:6, sw:1.7, rough:.8 });
        const out = c >= 0 || Xs(c) - 80 > L; K.text(out ? (c >= 0 ? Xs(c) + 10 : Xs(c) - 10) : Xs(0) + 10, y + 27, (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(2), { a:out && c < 0 ? 'end' : 'start', fs:21, mute:true }); }); });
    K.text(690, rows.length * rh + 112, `sum = ${Nb.logit.toFixed(2)}  →  ŷ = ${pct(Nb.prob)}`, { fs:27, c:Nb.prob >= .5 ? C.spam : C.ham });
    put(x.fb, K.svg, false);
    const o0 = `The evidence adds up to ${Nb.logit.toFixed(2)}, so ŷ = ${pct(Nb.prob)}` + (Nb.unknown.length ? `; ${Nb.unknown.length} word${Nb.unknown.length > 1 ? 's are' : ' is'} unknown and count${Nb.unknown.length > 1 ? '' : 's'} for nothing (<span class="tt">${esc(Nb.unknown.join(', '))}</span>).` : '.');
    x.note(o0, null, true);
    x.cap(`<b>Figure 10:</b> The largest contributions (${fs.length} of ${Nb.features.length} features) to the log-odds of spam. Hover a row.`);
    K.svg.querySelectorAll('.nr').forEach(g => { const r = rows[+g.dataset.i]; g.onmouseenter = () => x.note(r.prior ? 'The prior: before any word is read, about one message in eight is spam, so the score starts negative.' : `“${esc(r.feature)}”: tf-idf ${r.tfidf.toFixed(2)} × weight ${r.weight.toFixed(2)} = ${r.contribution.toFixed(2)}; ${r.p_spam > r.p_ham ? `${(r.p_spam / r.p_ham).toFixed(0)} times more frequent in spam` : `${(r.p_ham / r.p_spam).toFixed(0)} times more frequent in ham`}.`); g.onmouseleave = () => x.note(o0, null, true); });
  }},
{ id:'disguise', title:'Disguised words',
  lead:['Spammers alter words to slip past filters: <span class="tt">pr1ze</span>, <span class="tt">c.l.a.i.m</span>, <span class="tt">FR33</span>.', 'A word tokenizer maps every altered word to UNK, so the network loses it.', 'A sub-word tokenizer (byte-pair encoding, BPE) instead splits an unknown word into known pieces by applying learned merges in order.'],
  eq:null,
  fig(x) {
    const O = F.presets['Obfuscated spam'], words = O.bpe.words.filter(w => /\w/.test(w.word));
    let wi = x.state.bpeWord ?? Math.max(0, words.findIndex(w => w.word === 'pr1ze')), k = 99, playing = false;
    const draw = () => {
      const K = sketch(1380, 540, 91), wtk = O.tokens.cnn_lstm_word.tokens, fsz = 22;
      K.text(20, 34, 'words', { a:'start', fs:22, mute:true });
      const ws = wtk.map(t => tw(t.known ? t.text : 'UNK', fsz) + 22), fl = flow(ws, 880, 10, 14, 40);
      wtk.forEach((t, i) => { const p = fl.pos[i]; K.rect(150 + p.x, 12 + p.y, p.w, 38, { c:t.known ? C.tok : C.spam, fill:t.known ? C.tok : undefined, gap:9, fw:.9, dash:t.known ? undefined : [6, 5], sw:1.7, rough:.8 });
        K.text(150 + p.x + p.w / 2, 38 + p.y, esc(t.known ? t.text : 'UNK'), { fs:fsz, font:'tt', c:t.known ? T.ink : C.spam }); });
      const y1 = 12 + fl.height + 34;
      K.text(20, y1 + 22, 'click a word', { a:'start', fs:20, mute:true });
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
        K.text(200, y + rh * .62, si === 0 ? 'characters' : `merge #${s.rank}`, { a:'end', fs:20, c:si === 0 ? T.mute : C.emb });
        s.pieces.forEach((p, pi) => { const hit = next && next.pair && pi < s.pieces.length - 1 && s.pieces[pi] === next.pair[0] && s.pieces[pi + 1] === next.pair[1] && si === shown.length - 1 && k < steps.length - 1;
          const merged = si > 0 && s.pair && p === s.pair[0] + s.pair[1].replace(/^##/, '');
          K.rect(px, y + 4, pw[pi], rh - 10, { c:merged ? C.emb : hit ? C.conv : T.mute, sw:merged ? 2.2 : 1.2, rough:.6, fill:merged ? C.emb : undefined, gap:6, fw:.8 });
          K.text(px + pw[pi] / 2, y + rh * .62, esc(p), { fs:24, font:'tt' }); px += pw[pi] + 6; }); });
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.bw').forEach(g => g.onclick = () => { wi = x.state.bpeWord = +g.dataset.i; k = 99; draw(); });
      const fin = w.final;
      x.note(`<span class="tt">${esc(w.word)}</span> → <span class="tt">${esc(fin.join(' '))}</span>: ${steps.length - 1} merges, ${fin.length} piece${fin.length > 1 ? 's' : ''} the network knows, where the word tokenizer has only UNK.`, null, true);
    };
    const pb = h('button', null, 'merge once');
    const play = () => { pb.disabled = true; playing = true; const n = words[wi].steps.length; for (let i = 0; i < n; i++) later(() => { k = i; draw(); if (i === n - 1) { pb.disabled = false; playing = false; } }, i * 420); };
    pb.onclick = play; x.ctl.append(pb);
    x.cap('<b>Figure 11:</b> The disguised message as the word tokenizer sees it (top) and the BPE merges that rebuild one disguised word from its characters (bottom).');
    draw();
    return { play, end:() => { k = 99; draw(); } };
  }},
{ id:'robust', title:'Robustness', wide:true,
  lead:['Five kinds of disguise are applied to a growing share of the words in the test set.', 'The plot follows each model’s F$_1$ score as the disguise grows; the table breaks the 50 % level down by kind of disguise.'],
  eq:null,
  fig(x) {
    const K = sketch(1380, 500), st = F.results.strengths;
    const ax = K.axes({ x:110, y:30, w:560, h:360, xmin:0, xmax:Math.max(...st), ymin:.2, ymax:1, xt:st.map(v => [v, Math.round(v * 100) + '%']), yt:[.4, .6, .8, 1].map(v => [v, v.toFixed(1)]), xl:'share of words disguised', yl:'F₁' });
    MODELS.forEach((m, i) => { const pts = V[m.k].robustness.map(r => [ax.X(r.strength), ax.Y(r.metrics.f1.mean)]), g = K.g({ cls:'ln', data:{ k:m.k } });
      K.within(g, () => { K.poly(pts, { c:m.c, sw:2.6, rough:.6 }); pts.forEach(([px, py]) => K.mark(m.mk, px, py, m.c, 7)); }); });
    const lx = 132, ly = 228; K.rect(lx, ly, 360, 148, { c:T.mute, sw:1.2, rough:.5, fill:T.bg, fs:'solid' });
    MODELS.forEach((m, i) => { const g = K.g({ cls:'hov lg', data:{ k:m.k } }); K.within(g, () => { K.line(lx + 14, ly + 26 + i * 33, lx + 52, ly + 26 + i * 33, { c:m.c, sw:2.6, rough:.3 }); K.mark(m.mk, lx + 33, ly + 26 + i * 33, m.c, 6); K.text(lx + 64, ly + 33 + i * 33, m.name, { a:'start', fs:20 }); K.crisp(lx + 6, ly + 10 + i * 33, 348, 32, 'transparent'); }); });
    const types = ['clean', 'swap', 'leet', 'separator', 'drop_vowels', 'homoglyph', 'mixed'], tl = { clean:'clean', swap:'swap', leet:'leet', separator:'s.e.p', drop_vowels:'drp vwls', homoglyph:'homoglyph', mixed:'mixed' };
    const hx = 700, hy = 70, cwid = 78, rh = 64;
    K.text(hx + 3.5 * cwid + 110, 26, 'F₁ at 50 % disguise, by kind', { fs:22, mute:true });
    types.forEach((t, j) => K.text(hx + 140 + j * cwid + cwid / 2, hy + 6, tl[t], { fs:19, font:'tt', rot:-35, a:'start', c:T.mute }));
    MODELS.forEach((m, i) => { K.text(hx + 126, hy + 50 + i * rh, m.name.replace('Sub-words + disguised training', 'Sub-w. + disg.').replace('CNN-LSTM, ', ''), { a:'end', fs:20, c:m.c });
      types.forEach((t, j) => { const v = X.per_type[m.k][t].mean, g = K.g({ cls:'hov cell', data:{ m:m.k, t } });
        K.within(g, () => { K.crisp(hx + 140 + j * cwid + 2, hy + 16 + i * rh + 2, cwid - 4, rh - 4, mix(T.bg, v < .6 ? C.spam : C.green, v < .6 ? Math.min(1, (.6 - v) * 2.2 + .25) : Math.min(1, (v - .6) * 2.4)), { rx:4 });
          K.text(hx + 140 + j * cwid + cwid / 2, hy + 16 + i * rh + rh / 2 + 8, v.toFixed(2), { fs:21 }); }); }); });
    K.rect(hx + 140, hy + 16, types.length * cwid, MODELS.length * rh, { c:T.mute, sw:1.3, rough:.6 });
    put(x.fb, K.svg, false);
    const f = k => metric(k, .5).f1.mean;
    const o0 = `At 50 %, the word model falls to F₁ = ${f('cnn_lstm_word').toFixed(2)}; training the sub-word model on disguised copies keeps it at ${f('cnn_lstm_bpe_aug').toFixed(2)}. Separators (<span class="tt">c.l.a.i.m</span>) hurt every network most.`;
    const anchor = { svg:K.svg, x:ax.X(.5), y:ax.Y(f('cnn_lstm_word')) + 12 };
    x.note(o0, anchor, true);
    x.cap('<b>Figure 12:</b> Left: test F<sub>1</sub> as the disguise grows (mean of 3 seeds); hover a legend entry. Right: F<sub>1</sub> per kind of disguise at 50 %; hover a cell.');
    const lns = [...K.svg.querySelectorAll('.ln')];
    K.svg.querySelectorAll('.lg').forEach(g => { g.onmouseenter = () => { lns.forEach(l => l.classList.toggle('dim', l.dataset.k !== g.dataset.k)); const m = metric(g.dataset.k, .5); x.note(`${MK[g.dataset.k].name} at 50 %: F₁ ${m.f1.mean.toFixed(3)}, precision ${m.precision.mean.toFixed(2)}, recall ${m.recall.mean.toFixed(2)}.`, { svg:K.svg, x:ax.X(.5), y:ax.Y(m.f1.mean) + 12 }); };
      g.onmouseleave = () => { lns.forEach(l => l.classList.remove('dim')); x.note(o0, anchor, true); }; });
    K.svg.querySelectorAll('.cell').forEach(g => { g.onmouseenter = () => { const p = X.per_type[g.dataset.m][g.dataset.t]; x.note(`${MK[g.dataset.m].name}, ${g.dataset.t.replace('_', ' ')}: F₁ ${p.mean.toFixed(3)} ± ${p.std.toFixed(3)} over seeds.`); }; g.onmouseleave = () => x.note(o0, anchor, true); });
  }},
{ id:'evaluation', title:'Precision and recall',
  lead:['F$_1$ hides which errors a model makes.', 'Precision is the share of flagged messages that really are spam; recall is the share of spam that gets flagged.', 'At 50 % disguise the plain sub-word model keeps its recall but loses its precision: it flags disguised ham.'],
  eq:`P = \\frac{${cls('spam', 'TP')}}{${cls('spam', 'TP')} + ${cls('conv', 'FP')}}, \\qquad R = \\frac{${cls('spam', 'TP')}}{${cls('spam', 'TP')} + ${cls('conv', 'FN')}}`,
  fig(x) {
    let mk = x.state.evalModel || 'cnn_lstm_bpe', cond = x.state.evalCond || 'clean';
    const nS = DS.splits.test.spam, nH = DS.splits.test.ham;
    const draw = () => {
      let tn, fp, fn, tp, approx = false;
      if (cond === 'clean') [[tn, fp], [fn, tp]] = X.variants[mk].confusion_seed0;
      else { const m = metric(mk, .5); tp = Math.round(m.recall.mean * nS); fn = nS - tp; fp = Math.round(tp * (1 / m.precision.mean - 1)); tn = nH - fp; approx = true; }
      const K = sketch(1380, 470, 101), x0 = 300, y0 = 70, cw = 230, ch = 150;
      K.text(x0 + cw, 26, 'predicted', { fs:23, mute:true }); K.text(x0 + cw / 2, 58, 'ham', { fs:23, c:C.ham }); K.text(x0 + 1.5 * cw, 58, 'spam', { fs:23, c:C.spam });
      K.text(x0 - 120, y0 + ch, 'actual', { fs:23, mute:true, rot:-90 }); K.text(x0 - 24, y0 + ch / 2 + 8, 'ham', { a:'end', fs:23, c:C.ham }); K.text(x0 - 24, y0 + 1.5 * ch + 8, 'spam', { a:'end', fs:23, c:C.spam });
      const cell = (i, j, v, nm, col, style) => { const g = K.g({ cls:'hov cm', data:{ nm } }); K.within(g, () => {
        K.rect(x0 + j * cw + 6, y0 + i * ch + 6, cw - 12, ch - 12, { c:col, fill:col, fs:style, gap:style === 'cross-hatch' ? 10 : 9, fw:.9, sw:2.2 });
        K.text(x0 + j * cw + cw / 2, y0 + i * ch + ch / 2 + 6, (approx ? '≈ ' : '') + v, { fs:44 }); K.text(x0 + j * cw + cw / 2, y0 + i * ch + ch / 2 + 40, nm, { fs:20, mute:true }); }); };
      cell(0, 0, tn, 'TN', C.ham, 'hachure'); cell(0, 1, fp, 'FP', C.conv, 'cross-hatch'); cell(1, 0, fn, 'FN', C.conv, 'cross-hatch'); cell(1, 1, tp, 'TP', C.spam, 'hachure');
      const P = tp / (tp + fp), R = tp / (tp + fn), rx = 880;
      K.text(rx, 150, 'precision', { a:'start', fs:26 }); K.text(rx + 150, 150, `= ${tp} / (${tp} + ${fp}) = ${P.toFixed(2)}`, { a:'start', fs:26 });
      K.text(rx, 250, 'recall', { a:'start', fs:26 }); K.text(rx + 150, 250, `= ${tp} / (${tp} + ${fn}) = ${R.toFixed(2)}`, { a:'start', fs:26 });
      [[P, 175], [R, 275]].forEach(([v, y]) => { K.rect(rx, y, 400, 22, { c:T.mute, sw:1.1, rough:.4 }); K.rect(rx, y, 400 * v, 22, { c:v < .5 ? C.spam : C.green, fill:v < .5 ? C.spam : C.green, fs:'solid', sw:1, rough:.6 }); });
      K.text(rx, 350, `F₁ = 2PR / (P + R) = ${(2 * P * R / (P + R)).toFixed(2)}`, { a:'start', fs:26, mute:true });
      put(x.fb, K.svg);
      const msgs = { TN:'ham correctly let through', FP:'ham wrongly flagged as spam: a false alarm', FN:'spam that slipped through', TP:'spam correctly caught' };
      const o0 = `${MK[mk].name}, ${cond === 'clean' ? 'clean test set (first seed)' : '50 % disguise (expected counts from the mean precision and recall)'}: ${fp} false alarm${fp === 1 ? '' : 's'} and ${fn} missed spam${fn === 1 ? '' : 's'}.` + (P < .5 ? ' Most flagged messages are ham.' : '');
      const anchor = { svg:K.svg, x:x0 + 1.5 * cw, y:y0 + 6 };
      x.note(o0, anchor, true);
      K.svg.querySelectorAll('.cm').forEach(g => { g.onmouseenter = () => x.note(`${g.dataset.nm}: ${msgs[g.dataset.nm]}.`); g.onmouseleave = () => x.note(o0, anchor, true); });
    };
    const sel = h('select'); MODELS.forEach(m => sel.append(new Option(m.name, m.k, false, m.k === mk))); sel.onchange = () => { mk = x.state.evalModel = sel.value; draw(); sel.blur(); };
    const cs = h('select'); [['clean', 'clean text'], ['d50', '50 % disguised']].forEach(([v, l]) => cs.append(new Option(l, v, false, v === cond))); cs.onchange = () => { cond = x.state.evalCond = cs.value; draw(); cs.blur(); };
    x.ctl.append(h('span', 'lab', 'model'), sel, h('span', 'lab', 'test set'), cs);
    x.cap('<b>Figure 13:</b> Confusion matrix on the 1,032 test messages; <span class="c-conv">yellow</span> cells are errors. Choose a model and a test set; hover a cell.');
    draw();
  }},
{ id:'results', title:'Results', wide:true,
  lead:['All models were trained with three seeds and scored once on the 1,032 test messages.', 'On clean text the simple baseline is the most accurate and by far the cheapest.', 'Under disguise, the sub-word network keeps finding spam but raises false alarms, unless it is also trained on disguised copies.'],
  eq:null,
  fig(x) {
    const cols = [['F<sub>1</sub> clean', k => V[k].metrics.f1.mean, 'max'], ['F<sub>1</sub> at 50 %', k => metric(k, .5).f1.mean, 'max'], ['Precision at 50 %', k => metric(k, .5).precision.mean, 'max'], ['Recall at 50 %', k => metric(k, .5).recall.mean, 'max'],
      ['Training', k => X.variants[k].train_s, 'min', v => v.toFixed(2) + ' s'], ['Parameters', k => X.variants[k].params, null, v => v ? v.toLocaleString('en') : '—']];
    const best = cols.map(([, g, m]) => m ? Math[m](...MODELS.map(r => g(r.k))) : null);
    const tb = h('table', 'bt');
    const sw = m => `<svg width="34" height="16" viewBox="0 0 34 16"><line x1="1" y1="8" x2="33" y2="8" stroke="${m.c}" stroke-width="3"/></svg>`;
    tb.innerHTML = `<thead><tr><th>Model</th>${cols.map((c, i) => `<th class="click" data-c="${i}">${c[0]}</th>`).join('')}</tr></thead><tbody>` +
      MODELS.map(m => `<tr><td>${sw(m)}${m.name}</td>${cols.map(([, g, , fmt], i) => `<td class="${best[i] != null && Math.abs(g(m.k) - best[i]) < 1e-9 ? 'b' : ''}" data-c="${i}">${fmt ? fmt(g(m.k)) : g(m.k).toFixed(3)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    const wrap = h('div'); wrap.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%'; wrap.append(tb); x.fb.append(wrap);
    x.cap('<b>Table 1:</b> Test-set results, mean of three seeds; best value per column in bold. Training time on a GTX 1650 Ti. Click a column header.');
    const notes = ['F₁ balances missed spam against false alarms; on clean text Naive Bayes is best.', 'Disguising half of the words costs Naive Bayes little, the word network much and the plain sub-word network most.', 'Precision collapses for plain sub-words: it flags disguised ham as spam.', 'Recall stays high for sub-words: they still find disguised spam.', `Naive Bayes trains about ${Math.round(X.variants.cnn_lstm_word.train_s / X.variants.naive_bayes.train_s)} times faster than the word network.`, 'The sub-word network is smaller: 4,000 sub-words against 5,000 words in the embedding.'];
    const o0 = 'For clean SMS, Naive Bayes suffices; robustness to disguise needs sub-words <em>and</em> disguised training data.';
    x.note(o0, null, true);
    tb.querySelectorAll('th.click').forEach(th => th.onclick = () => { const c = th.dataset.c, on = th.classList.contains('sel'); tb.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); if (!on) { tb.querySelectorAll(`[data-c="${c}"]`).forEach(e => e.classList.add('sel')); x.note(notes[c]); } else x.note(o0, null, true); });
  }},
];

// ---------- the architecture figure (title page) ----------
function archFigure(fb) {
  const K = sketch(1400, 330), st = [['SMS', 'raw text', T.ink, null], ['Tokenizer', '33 ids', C.tok, 'tokens'], ['Embedding', '33 × 128', C.emb, 'embed'], ['Conv1D', '33 × 64', C.conv, 'conv'], ['MaxPool', '17 × 64', C.pool, 'pool'], ['LSTM', '64', C.lstm, 'lstm'], ['Dense + σ', '1', C.out, 'decision']];
  let x = 40; const xs = [];
  st.forEach(([nm, sh, c, go], i) => { const w = i ? 150 : 92, g = K.g({ cls:go ? 'hov' : '', data:go ? { go } : {} }); xs.push([x, w]);
    K.within(g, () => { K.rect(x, 50, w, 64, { c, fill:i ? c : undefined, gap:8, fw:1, sw:2.2 }); K.text(x + w / 2, 90, nm, { fs:24 }); if (i) K.text(x + w / 2, 144, sh, { fs:20, mute:true }); });
    if (i) K.arrow(xs[i - 1][0] + xs[i - 1][1] + 4, 82, x - 6, 82, { sw:2, rough:.6 }); x += w + 36; });
  K.arrow(x - 32, 82, x - 4, 82, { sw:2, rough:.6 }); K.text(x + 6, 92, 'ŷ', { a:'start', fs:32, font:'serif', it:true });
  const nbY = 250, tf = xs[1][0], nbx = xs[2][0], nbw = xs[3][0] + 150 - nbx, g = K.g({ cls:'hov', data:{ go:'nb' } });
  K.carrow(40 + 46, 118, tf - 8, nbY, .25, { sw:2, rough:.6 });
  K.within(g, () => { K.rect(tf, nbY - 32, 150, 64, { c:C.nb, fill:C.nb, gap:8, fw:1, sw:2.2 }); K.text(tf + 75, nbY + 8, 'TF-IDF', { fs:24 });
    K.rect(nbx, nbY - 32, nbw, 64, { c:C.nb, fill:C.nb, gap:8, fw:1, sw:2.2 }); K.text(nbx + nbw / 2, nbY + 8, 'Multinomial Naive Bayes', { fs:24 }); });
  K.arrow(tf + 154, nbY, nbx - 6, nbY, { sw:2, rough:.6 }); K.arrow(nbx + nbw + 4, nbY, nbx + nbw + 60, nbY, { sw:2, rough:.6 });
  K.text(nbx + nbw + 70, nbY + 10, 'ŷ<tspan font-size="20" dy="7">NB</tspan>', { a:'start', fs:32, font:'serif', it:true });
  K.text(40, 26, 'the network', { a:'start', fs:22, mute:true }); K.text(tf, nbY + 64, 'the baseline', { a:'start', fs:22, mute:true });
  put(fb, K.svg, false);
  K.svg.querySelectorAll('[data-go]').forEach(g => g.onclick = () => goId(g.dataset.go));
  return K.svg;
}

// ---------- layouts: build one page into DOM; every revealable part carries data-step="n" ----------
const seen = new Set(); const state = {};
let cur = Math.max(0, PAGES.findIndex(p => p.id === q.get('stage'))), beat = 0, steps = 1, figInfo = null, noteHook = null;
const eqNo = P => PAGES.filter(p => p.eq).indexOf(P) + 1;
function msgSelect(c) { const sel = h('select', 'msgsel ' + (c || '')); Object.keys(F.presets).forEach(k => sel.append(new Option(k.toLowerCase(), k, false, k === msg))); sel.onchange = () => { msg = sel.value; filt = null; sel.blur(); render(true); }; return sel; }
function stepEl(el, n) { el.dataset.step = n; return el; }

function buildTitle(pg) {
  const abs = 'We classify text messages as <em>spam</em> or <em>ham</em> with a convolutional-recurrent network and compare it with multinomial Naive Bayes on the SMS Spam Collection. Each step of the network is shown on a real message with the model’s actual intermediate values. We then disguise spam words and measure how the F<sub>1</sub> score degrades with whole-word and sub-word tokenization.';
  const tp = h('div', 'tp'); const fg = h('figure'), fb = h('div', 'figbody');
  if (CFG.layout === 'article') {
    tp.append(stepEl(h('div', null, '<h1>Detecting SMS Spam with a Hybrid CNN-LSTM<br>and a Naive Bayes Baseline</h1><div class="au">Deep Learning · Project 4.6</div><div class="au" style="font-size:20px;margin-top:6px">December 2026</div>'), 0),
      stepEl(h('div', 'abs', `<h3>Abstract</h3><p>${abs}</p>`), 1));
    pg.append(tp); fg.style.marginTop = '18px'; fg.append(fb, h('figcaption', null, '<b>Figure 1:</b> The two models compared. Click a block to open its page.')); pg.append(stepEl(fg, 2));
  } else if (CFG.layout === 'notes') {
    tp.append(stepEl(h('div', null, '<h1>Detecting SMS spam with a<br>hybrid CNN-LSTM</h1><div class="au">and a Naive Bayes baseline &nbsp;·&nbsp; Deep Learning, project 4.6 &nbsp;·&nbsp; December 2026</div>'), 0), stepEl(h('div', 'abs', abs), 1));
    pg.append(tp); fg.append(fb); pg.append(stepEl(fg, 2));
  } else {
    tp.append(stepEl(h('div', null, '<h1>Detecting SMS spam<br>with a hybrid CNN-LSTM</h1><div class="au" style="text-align:center">and a Naive Bayes baseline</div>'), 0));
    pg.append(tp); fg.style.flex = '1.4'; fg.append(fb); pg.append(stepEl(fg, 1));
    const sub = h('div', 'sub'); sub.append(stepEl(h('div', null, 'Deep Learning, project 4.6 · December 2026'), 0)); pg.append(sub); sub.querySelector('div').dataset.only = 0;
    const s2 = h('div', null, 'Two models read the same text message: a convolutional-recurrent network and a Naive Bayes baseline.'); s2.dataset.step = 1; s2.dataset.only = 1; sub.append(s2);
  }
  archFigure(fb);
  figInfo = { fb, play:null };
  return CFG.layout === 'stage' ? 2 : 3;
}

function buildContent(pg, P) {
  const fg = h('figure'), fb = h('div', 'figbody'), ctl = h('div', 'ctrl'), cap = h('figcaption'), obs = h('div', 'obs');
  const hasEq = !!P.eq; let n = 0; const S = { text:n++, eq:hasEq ? n++ : null, fig:n++, obs:n++ };
  const eqHtml = hasEq ? tex(P.eq, true) : '';
  const lead = P.lead.map(md);
  if (CFG.layout === 'article') {
    pg.append(stepEl(h('h2', null, P.title), S.text), stepEl(h('p', 'lead', lead.join(' ')), S.text));
    if (hasEq) pg.append(stepEl(h('div', 'eqrow', `<div class="eqbox">${eqHtml}</div><span class="no">(${eqNo(P)})</span>`), S.eq));
    fg.append(fb, ctl, cap); pg.append(stepEl(fg, S.fig)); fg.append(stepEl(obs, S.obs));
  } else if (CFG.layout === 'notes') {
    pg.append(stepEl(h('h1', 't', P.title), S.text));
    const ul = document.createElementNS(NS, 'svg'); ul.classList.add('ul'); ul.setAttribute('width', 1420); ul.setAttribute('height', 16);
    const rc = rough.svg(ul); ul.append(rc.line(0, 8, Math.min(1400, tw(P.title, 54, 'CMU Serif') * 1.06 + 20), 8, { stroke:T.note, strokeWidth:3, roughness:1.6, bowing:2, seed:cur + 3 }));
    pg.append(stepEl(ul, S.text));
    const top = h('div', 'top'); top.append(stepEl(h('p', 'lead', lead.join(' ')), S.text)); if (hasEq) top.append(stepEl(h('div', 'eqbox', eqHtml), S.eq)); else top.style.gridTemplateColumns = '1fr';
    pg.append(top); fg.append(fb, ctl);
    const row = h('div', 'figrow' + (P.wide ? ' wide' : '')), col = h('div', 'notecol'); col.append(stepEl(obs, S.obs)); row.append(stepEl(fg, S.fig), col); pg.append(row);
    const arr = document.createElementNS(NS, 'svg'); arr.classList.add('arrows'); arr.setAttribute('viewBox', '0 0 1600 900'); arr.dataset.step = S.obs; pg.append(arr);
  } else {
    pg.append(stepEl(h('h1', 't', P.title), S.text));
    pg.append(stepEl(h('div', 'eqbox', eqHtml), hasEq ? S.eq : S.text));
    fg.append(fb, ctl); pg.append(stepEl(fg, S.fig));
    const sub = h('div', 'sub'); pg.append(sub);
    // narration: the lead's sentences arrive one per step, like subtitles; the observation takes the last step
    const per = [S.text, hasEq ? S.eq : S.text, S.fig];
    const groups = {}; lead.forEach((s, i) => { const k = per[Math.min(i, per.length - 1)]; (groups[k] = groups[k] || []).push(s); });
    Object.entries(groups).forEach(([k, ss]) => { const d = h('div', null, ss.join(' ')); d.dataset.step = k; d.dataset.only = k; sub.append(d); });
    obs.dataset.step = S.obs; obs.dataset.only = S.obs; sub.append(obs);
  }
  const ctx = { fb, ctl, state, cap:html => cap.innerHTML = html, note:null, slider:null };
  let lastAnchor = null;
  ctx.note = (html, anchor, isDefault) => { obs.innerHTML = (CFG.layout === 'article' ? '<span class="k">Observation.</span> ' : CFG.layout === 'stage' ? '<span class="k">Observation.</span> ' : '') + html; lastAnchor = anchor || null; if (noteHook) noteHook(anchor, isDefault); };
  const r = P.fig(ctx) || {};
  if (!ctl.children.length) ctl.style.display = CFG.layout === 'article' ? 'none' : 'none';
  if (CFG.layout !== 'article') cap.remove();
  figInfo = { fb, play:r.play, end:r.end, slider:() => ctx.slider, obs, anchor:() => lastAnchor, S };
  return n;
}

// layout A: the handwritten note sits in the right margin, level with what it points at, with a hand-drawn arrow
function placeNote(pg) {
  if (CFG.layout !== 'notes' || !figInfo || !figInfo.obs) return;
  const obs = figInfo.obs, arr = pg.querySelector('svg.arrows'), col = obs.parentNode; if (!arr || !col) return;
  const pgR = pg.getBoundingClientRect(), sc = pgR.width / 1600, toPg = (cx, cy) => [(cx - pgR.left) / sc, (cy - pgR.top) / sc];
  const a = figInfo.anchor(); arr.innerHTML = '';
  let ax = null;
  if (a && a.svg && a.svg.isConnected) { const pt = a.svg.createSVGPoint(); pt.x = a.x; pt.y = a.y; const m = a.svg.getScreenCTM(); if (m) { const p = pt.matrixTransform(m); ax = toPg(p.x, p.y); } }
  const wide = col.parentNode.classList.contains('wide');
  if (!wide) { const cR = col.getBoundingClientRect(), [, cy0] = toPg(cR.left, cR.top), [, cy1] = toPg(cR.right, cR.bottom), oh = obs.getBoundingClientRect().height / sc;
    const want = ax ? ax[1] - oh / 2 - cy0 : (cy1 - cy0 - oh) / 2;
    obs.style.marginTop = Math.max(0, Math.min(cy1 - cy0 - oh, want)) + 'px'; }
  if (!ax) return;
  const oR = obs.getBoundingClientRect(), [ox0, oy0] = toPg(oR.left, oR.top), [ox1, oy1] = toPg(oR.right, oR.bottom);
  const sx = wide ? Math.min(ox1 - 20, Math.max(ox0 + 20, ax[0] + 160)) : ox0 - 12, sy = wide ? oy0 - 8 : Math.min(oy1 - 10, Math.max(oy0 + 10, ax[1])), rc = rough.svg(arr);
  const dx = ax[0] - sx, dy = ax[1] - sy, len = Math.hypot(dx, dy) || 1, ex = ax[0] - dx / len * 12, ey = ax[1] - dy / len * 12;
  const cx = (sx + ex) / 2, cyy = wide ? (sy + ey) / 2 : Math.min(sy, ey) - 40 - Math.abs(ex - sx) * .12, ang = Math.atan2(ey - cyy, ex - cx);
  const o = { stroke:T.note, strokeWidth:2.4, roughness:1.1, bowing:1, seed:5 };
  arr.append(rc.path(`M${sx},${sy} Q${cx},${cyy} ${ex},${ey}`, o), rc.line(ex, ey, ex + 16 * Math.cos(ang + Math.PI - .5), ey + 16 * Math.sin(ang + Math.PI - .5), o), rc.line(ex, ey, ex + 16 * Math.cos(ang + Math.PI + .5), ey + 16 * Math.sin(ang + Math.PI + .5), o));
}

function applyBeat(pg) {
  const onlyMax = new Map();   // narration lines (data-only): show just the latest one reached in each container
  pg.querySelectorAll('[data-only]').forEach(e => { const n = +e.dataset.step, p = e.parentNode; if (n <= beat && n > (onlyMax.get(p) ?? -1)) onlyMax.set(p, n); });
  pg.querySelectorAll('[data-step]').forEach(e => { const n = +e.dataset.step; e.classList.toggle('off', !(e.dataset.only != null ? n === onlyMax.get(e.parentNode) : n <= beat)); });
}
function fit() { const pg = document.querySelector('.page'); if (pg) pg.style.transform = `scale(${Math.min(innerWidth / 1600, innerHeight / 900)})`; if (pg) placeNote(pg); }

function render(keepBeat) {
  clearTimers();
  const P = PAGES[cur], st = document.getElementById('stage'), pg = h('div', 'page instant');
  if (CFG.layout === 'article') { const rh = h('div', 'rh', '<span class="sc">SMS Spam Detection</span>'); const r = h('span'); r.append(msgSelect()); rh.append(r); pg.append(rh); }
  else { const c = h('div', 'msgcorner'); c.append(h('span', null, 'message: '), msgSelect()); pg.append(c); }
  st.replaceChildren(pg); fit();
  noteHook = null; figInfo = null;
  steps = P.titlePage ? buildTitle(pg) : buildContent(pg, P);
  const key = P.id + '|' + msg, first = !seen.has(key);
  if (keepBeat === true) beat = Math.min(beat, steps - 1); else if (keepBeat === 'end') beat = steps - 1; else beat = 0;
  if (!first || beat >= (figInfo.S ? figInfo.S.fig : 1)) seen.add(key);
  applyBeat(pg); fit();
  noteHook = (anchor, isDefault) => { if (CFG.layout === 'notes') requestAnimationFrame(() => placeNote(pg));
    if (CFG.layout === 'stage' && !isDefault && window.event && /mouse|pointer|click/.test(window.event.type) && figInfo.S && beat >= figInfo.S.fig && beat < figInfo.S.obs) { beat = figInfo.S.obs; applyBeat(pg); } };
  requestAnimationFrame(() => { pg.classList.remove('instant'); placeNote(pg); });
  if (figInfo.end && (keepBeat || !first)) figInfo.end();
  bar();
}
function figStep() { const P = PAGES[cur]; return P.titlePage ? (CFG.layout === 'stage' ? 1 : 2) : figInfo.S.fig; }
function revealTo(b) {
  const pg = document.querySelector('.page'), P = PAGES[cur], key = P.id + '|' + msg, was = beat; beat = b; applyBeat(pg);
  if (was < figStep() && beat >= figStep() && !seen.has(key)) { seen.add(key); drawOn(figInfo.fb); if (figInfo.play) later(figInfo.play, 1250); }
  requestAnimationFrame(() => placeNote(pg));
}
function next() { if (beat < steps - 1) revealTo(beat + 1); else if (cur < PAGES.length - 1) { cur++; render(false); } }
function prev() { if (beat > 0) { beat--; applyBeat(document.querySelector('.page')); } else if (cur > 0) { cur--; render('end'); } }
function goId(id) { cur = PAGES.findIndex(p => p.id === id); render(false); }

// prototype bar: jump between the four variants, keeping the page and message
function bar() {
  const pb = document.getElementById('pbar'); if (!pb) return;
  const qs = `?stage=${PAGES[cur].id}&msg=${encodeURIComponent(msg)}`;
  pb.innerHTML = '<span>PROTOTYPE · round 7</span>' + [['A', 'A-blackboard.html', 'Blackboard'], ['B', 'B-dark-article.html', 'Dark article'], ['C', 'C-paper-ink.html', 'Paper & ink'], ['D', 'D-stage.html', 'Stage']]
    .map(([k, f, nm]) => `<a class="${k === CFG.variant ? 'on' : ''}" href="${f}${qs}">${k} · ${nm}</a>`).join('');
}

addEventListener('resize', fit);
addEventListener('keydown', e => {
  const tag = e.target.tagName;
  if (tag === 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') { cur = 0; render(false); }
  else if (e.key === 'End') { cur = PAGES.length - 1; render(false); }
  else if (e.key === 'a' || e.key === 'A') { clearTimers(); revealTo(steps - 1); if (figInfo.end) figInfo.end(); }
  else if (e.key === 'r' || e.key === 'R') { if (beat < figStep()) revealTo(figStep()); else { drawOn(figInfo.fb); if (figInfo.play) later(figInfo.play, 1250); } }
  else if (e.key === 'm' || e.key === 'M') { const ks = Object.keys(F.presets); msg = ks[(ks.indexOf(msg) + 1) % ks.length]; filt = null; render(true); }
  else if (e.key === '[' || e.key === ']') { const s = figInfo.slider && figInfo.slider(); if (s) s(e.key === ']' ? 1 : -1); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nobar');
}, true);   // capture: a focused slider must not swallow the presenter's arrow keys
document.addEventListener('input', e => { if (e.target.type === 'range') later(() => e.target.blur(), 0); });

Promise.all(['24px "CMU Serif"', 'italic 24px "CMU Serif"', '700 24px "CMU Serif"', '24px "CMU Typewriter"', '24px Excalifont'].map(f => document.fonts.load(f)))
  .catch(() => {}).then(() => render(q.get('full') ? 'end' : false));
