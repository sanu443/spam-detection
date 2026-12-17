// PROTOTYPE round 8 engine, throwaway. Message-first: one SMS travels through the pipeline, one idea per step,
// meaning first and the formula last. Each variant file sets window.R8 = {variant:'A'|'B'|'C'}:
//   A stage only · B stage + the real spamdet source typed beside it · C stage + a Python console typing the
//   real calls and their outputs for this message. Code excerpts come from code.js (make_code.py), values from
//   ../fixture.js and ../round7/extra.js (run full-20261212-161324, first seed, word tokenizer).
// Keys: → / Space next, ← back, A whole page, R replay, M next message, T light/dark, [ ] slider, F fullscreen, H bar.
'use strict';
const F = window.FIXTURE, X = window.EXTRA, V = F.results.variants, CODE = window.CODE, CFG = window.R8;
const q = new URLSearchParams(location.search);
const NS = 'http://www.w3.org/2000/svg';

// ---------- themes: colours are read at draw time, so a toggle re-renders the page ----------
const THEMES = {
  dark: { bg:'#111113', ink:'#ECEAE4', mute:'#8D8C93', faint:'#34343B', note:'#F4D345',
    blue:'#58C4DD', teal:'#5CD0B3', green:'#83C167', yellow:'#F4D345', gold:'#F0AC5F', red:'#FC6255', purple:'#B58CD6', pink:'#E07AD0', orange:'#FF8A3D' },
  light: { bg:'#FCFBF8', ink:'#1A1A1A', mute:'#6B6A66', faint:'#DAD6CC', note:'#A8361A',
    blue:'#1F6FA8', teal:'#178A72', green:'#3F7F22', yellow:'#9A7600', gold:'#B85E12', red:'#C42F25', purple:'#6E46A0', pink:'#A12E87', orange:'#C2560F' },
};
const T = {}, C = {};
let theme = THEMES[q.get('theme')] ? q.get('theme') : (localStorage.getItem('r8-theme') || 'dark');
function applyTheme(name) {
  theme = THEMES[name] ? name : 'dark'; Object.assign(T, THEMES[theme]);
  Object.assign(C, T, { tok:T.purple, num:T.orange, emb:T.teal, conv:T.yellow, pool:T.yellow, lstm:T.green, out:T.gold, nb:T.pink, spam:T.red, ham:T.blue, pos:T.teal, neg:T.pink });
  for (const k of ['bg', 'ink', 'mute', 'faint', 'note', 'purple', 'teal', 'gold', 'green', 'tok', 'num', 'emb', 'conv', 'lstm', 'out', 'nb', 'spam', 'ham'])
    document.documentElement.style.setProperty('--' + k, C[k]);
  document.body.classList.remove('theme-dark', 'theme-light'); document.body.classList.add('theme-' + theme);
  try { localStorage.setItem('r8-theme', theme); } catch (_) {}
}
applyTheme(theme);
document.body.classList.add('v-' + CFG.variant);
const MODELS = [
  { k:'naive_bayes', name:'Naive Bayes', ck:'nb', mk:'square' },
  { k:'cnn_lstm_word', name:'Network, whole words', ck:'lstm', mk:'circle' },
  { k:'cnn_lstm_bpe', name:'Network, sub-words', ck:'emb', mk:'tri' },
  { k:'cnn_lstm_bpe_aug', name:'Sub-words + disguised training', ck:'out', mk:'diamond' },
];
const MK = Object.fromEntries(MODELS.map(m => [m.k, m]));

// ---------- helpers ----------
const fix = s => s.replace(/�/g, '£');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const pct = p => (p * 100).toFixed(p > .995 || p < .005 ? 2 : 1) + ' %';
const nf = n => n.toLocaleString('en');
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const tex = (s, display) => katex.renderToString(s, { displayMode:!!display, throwOnError:false, strict:false, trust:c => c.command === '\\htmlClass' });
const cl = (c, s) => `\\htmlClass{c-${c}}{${s}}`;
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const mix = (a, b, t) => { const p = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const timers = new Set();
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); return id; };
const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
const mctx = document.createElement('canvas').getContext('2d');
const tw = (s, px, fam = 'CMU Typewriter') => { mctx.font = `${px}px "${fam}"`; return mctx.measureText(s).width; };
const metric = (k, st) => V[k].robustness.find(r => Math.abs(r.strength - st) < 1e-9).metrics;
const reflow = e => e.getBoundingClientRect();

// ---------- sketch kit (rough.js in SVG, fixed seeds) ----------
function sketch(w, hh, seed0 = 11) {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${w} ${hh}`); svg.classList.add('sk');
  const rc = rough.svg(svg); let seed = seed0, target = svg;
  const opt = o => ({ roughness:o.rough ?? 1.05, bowing:o.bow ?? .7, stroke:o.c || T.ink, strokeWidth:o.sw || 1.9,
    fill:o.fill && o.fill[0] === '#' && (o.fs || 'hachure') !== 'solid' ? mix(T.bg, o.fill, o.fmix ?? .55) : o.fill, fillStyle:o.fs || 'hachure', hachureGap:o.gap || 6.5, hachureAngle:o.ang ?? -41, fillWeight:o.fw || 1.3,
    seed:seed++, strokeLineDash:o.dash, disableMultiStroke:!!o.single });
  const add = (el, o = {}) => { if (o.cls) el.setAttribute('class', o.cls); if (o.data) Object.assign(el.dataset, o.data); if (o.op != null) el.setAttribute('opacity', o.op); (o.into || target).appendChild(el); return el; };
  const K = {
    svg, w, h:hh,
    g(o = {}) { return add(document.createElementNS(NS, 'g'), o); },
    within(g, fn) { const t = target; target = g; try { fn(); } finally { target = t; } return g; },
    rect:(x, y, ww, hh2, o = {}) => add(rc.rectangle(x, y, ww, hh2, opt(o)), o),
    line:(x1, y1, x2, y2, o = {}) => add(rc.line(x1, y1, x2, y2, opt(o)), o),
    circle:(cx, cy, d, o = {}) => add(rc.circle(cx, cy, d, opt(o)), o),
    path:(d, o = {}) => add(rc.path(d, opt(o)), o),
    curve:(pts, o = {}) => add(rc.curve(pts, opt(o)), o),
    poly:(pts, o = {}) => add(rc.linearPath(pts, opt(o)), o),
    polygon:(pts, o = {}) => add(rc.polygon(pts, opt(o)), o),
    crisp(x, y, ww, hh2, fill, o = {}) { const r = document.createElementNS(NS, 'rect'); Object.entries({ x, y, width:ww, height:hh2, fill, rx:o.rx || 0 }).forEach(([a, v]) => r.setAttribute(a, v)); return add(r, o); },
    head(x, y, ang, o = {}) { const L = o.hl || 13, a1 = ang + Math.PI - .45, a2 = ang + Math.PI + .45;
      K.line(x, y, x + L * Math.cos(a1), y + L * Math.sin(a1), { ...o, rough:.5 }); K.line(x, y, x + L * Math.cos(a2), y + L * Math.sin(a2), { ...o, rough:.5 }); },
    arrow(x1, y1, x2, y2, o = {}) { const g = K.g(o.g || {}); K.within(g, () => { K.line(x1, y1, x2, y2, o); K.head(x2, y2, Math.atan2(y2 - y1, x2 - x1), o); }); return g; },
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
    axes(o) {
      const Xs = v => o.x + (v - o.xmin) / (o.xmax - o.xmin) * o.w, Ys = v => o.y + o.h - (v - o.ymin) / (o.ymax - o.ymin) * o.h;
      K.arrow(o.x, o.y + o.h, o.x + o.w + 22, o.y + o.h, { sw:1.7, rough:.7 }); K.arrow(o.x, o.y + o.h, o.x, o.y - 20, { sw:1.7, rough:.7 });
      (o.xt || []).forEach(([v, lab]) => { const x = Xs(v); K.line(x, o.y + o.h - 5, x, o.y + o.h + 5, { sw:1.4, rough:.3 }); K.text(x, o.y + o.h + 30, lab, { fs:20, mute:true }); });
      (o.yt || []).forEach(([v, lab]) => { const y = Ys(v); K.line(o.x - 5, y, o.x + 5, y, { sw:1.4, rough:.3 }); K.text(o.x - 13, y + 7, lab, { fs:20, a:'end', mute:true }); });
      if (o.xl) K.text(o.x + o.w / 2, o.y + o.h + 64, o.xl, { fs:22 });
      if (o.yl) K.text(o.x - 70, o.y + o.h / 2, o.yl, { fs:22, rot:-90 });
      return { X:Xs, Y:Ys };
    },
  };
  return K;
}
// fit the viewBox to the drawing (union with the previous one when replacing, so redraws do not jump)
function put(fb, svg, replace = true) {
  if (replace) fb.replaceChildren(svg); else fb.append(svg);
  let b; try { b = svg.getBBox(); } catch (_) { return svg; }
  if (!b.width) return svg;
  const pad = 16, u = fb._bb && replace ? fb._bb : null;
  const x0 = Math.min(b.x, u ? u[0] : 1e9), y0 = Math.min(b.y, u ? u[1] : 1e9), x1 = Math.max(b.x + b.width, u ? u[2] : -1e9), y1 = Math.max(b.y + b.height, u ? u[3] : -1e9);
  fb._bb = [x0, y0, x1, y1]; svg.setAttribute('viewBox', `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`);
  return svg;
}
// strokes draw themselves once; fills and text fade in behind them
function drawOn(root, dur = 1000) {
  const els = [...root.querySelectorAll('svg.sk path, svg.sk text, svg.sk rect')], n = els.length || 1;
  els.forEach((e, i) => {
    const d = (i / n) * dur * .7;
    if (e.tagName === 'path' && e.getAttribute('stroke') && e.getAttribute('stroke') !== 'none') {
      let L = 0; try { L = e.getTotalLength(); } catch (_) {}
      if (!L) return; e.style.strokeDasharray = L; e.style.strokeDashoffset = L;
      reflow(e); e.style.transition = `stroke-dashoffset ${dur * .55}ms ease-out ${d}ms`; e.style.strokeDashoffset = 0;
      later(() => { e.style.strokeDasharray = ''; e.style.strokeDashoffset = ''; e.style.transition = ''; }, dur * .55 + d + 50);
    } else { e.style.opacity = 0; reflow(e); e.style.transition = `opacity 450ms ease ${d + 180}ms`; e.style.opacity = '';
      later(() => e.style.transition = '', d + 700); }
  });
}
function flow(items, maxW, gapX, gapY, rowH) {
  let x = 0, y = 0; const out = [];
  items.forEach(w => { if (x && x + w > maxW) { x = 0; y += rowH + gapY; } out.push({ x, y, w }); x += w + gapX; });
  const rows = {}; out.forEach(p => { (rows[p.y] = rows[p.y] || []).push(p); });
  Object.values(rows).forEach(r => { const last = r[r.length - 1], off = (maxW - (last.x + last.w)) / 2; r.forEach(p => p.x += off); });
  return { pos:out, height:y + rowH };
}
// groups that appear at step s: <g class="fade" data-s=s>; show(i) hides the later ones
const stepper = K => ({ at:s => K.g({ cls:'fade', data:{ s } }), show:i => K.svg.querySelectorAll('g.fade[data-s]').forEach(g => g.classList.toggle('off', +g.dataset.s > i)) });
// move an SVG group from (dx, dy) to its place, once
function slideIn(g, dx, dy, delay = 0, ms = 900) {
  g.style.transition = 'none'; g.style.transform = `translate(${dx}px, ${dy}px)`; reflow(g);
  later(() => { g.style.transition = `transform ${ms}ms cubic-bezier(.4,.1,.2,1)`; g.style.transform = ''; }, delay + 20);
}

// ---------- the travelling message ----------
let msg = F.presets[q.get('msg')] ? q.get('msg') : 'Clear spam';
let filt = null;
function D() {
  const P = F.presets[msg], Cw = P.cnn.cnn_lstm_word, s0 = Cw.slots.findIndex(Boolean);
  return { P, Cw, s0, toks:Cw.slots.slice(s0), tk:P.tokens.cnn_lstm_word.tokens, j0:Math.floor(s0 / 2), text:fix(P.text), L:Cw.slots.length, J:Cw.readout.length };
}
const topFilters = (Cw, s0) => Cw.conv.map((r, f) => [f, Math.max(...r.slice(s0))]).sort((a, b) => b[1] - a[1]).slice(0, 4);
const DS = F.dataset, hyper = X.variants.cnn_lstm_word.hyper, RUN = F.run_id;
const nTrain = DS.splits.train.messages, nVal = DS.splits.val.messages, nTest = DS.splits.test.messages;
const PARAMS = X.variants.cnn_lstm_word.params;

// ---------- Python formatting for the console ----------
const pyS = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const pyL = a => '[' + a.join(', ') + ']';
const npArr = a => { const w = Math.max(...a.map(v => String(v).length)); return 'array([' + a.map(v => String(v).padStart(w)).join(', ') + '])'; };
const tens = (a, d = 3) => 'tensor([' + a.map(v => v.toFixed(d)).join(', ') + '])';
const shortMsg = (s, n = 46) => s.length > n ? s.slice(0, n - 1) + '…' : s;

// ---------- pages ----------
// subs: one subtitle line per figure step (strings or functions of D()). fig(ctx) returns {go(i, anim), play?, end?}.
// formula: {tex, sub} shown last. code: {key, at:{beat:[entry]}}; entry = {find:[substring | 'Block:substring'],
// val:d=>text (B: value under the source line), py:d=>[[input, output], …] (C: console)}.
const PAGES = [
{ id:'why', at:null, title:'Is this message spam?',
  subs:[d => `A phone receives this text message. Should it reach the inbox, or go to the spam folder?`,
    'A filter can be wrong in two ways. Missed spam lets a scam through; a false alarm hides a real message. Normal, wanted messages are called <b class="term">ham</b>.',
    'We follow this one message through a neural network, step by step, until it reaches a verdict.'],
  fig(x) {
    const d = D(), K = sketch(1400, 560, 7), S = stepper(K), W = 1000, fs = 30;
    const words = d.text.split(/(\s+)/), lines = [''];
    words.forEach(w => { const l = lines[lines.length - 1]; if (tw(l + w, fs) > W - 80 && l.trim()) lines.push(w.trimStart()); else lines[lines.length - 1] = l + w; });
    const bx = 200, by = 30, bh = lines.length * 44 + 40;
    K.rect(bx, by, W, bh, { c:C.ink, sw:2.2, fill:C.mute, gap:14, fw:.6, fmix:.18 });
    K.path(`M${bx + 40},${by + bh} l-10,34 l46,-34`, { c:C.ink, sw:2.2 });
    lines.forEach((l, i) => K.text(bx + 40, by + 52 + i * 44, esc(l), { a:'start', fs, font:'tt' }));
    const yc = by + bh + 70;
    K.within(S.at(1), () => {
      [[200, C.spam, 'missed spam', 'a scam reaches the reader:', 'lost money, stolen data'], [740, C.conv, 'false alarm', 'a real message is hidden:', 'a bank code, a friend']].forEach(([x0, c, t, l1, l2]) => {
        K.rect(x0, yc, 460, 150, { c, fill:c, gap:10, fw:.9, sw:2.2 }); K.text(x0 + 230, yc + 46, t, { fs:32, c });
        K.text(x0 + 230, yc + 92, l1, { fs:23 }); K.text(x0 + 230, yc + 124, l2, { fs:23, mute:true }); });
    });
    K.within(S.at(2), () => {
      const st = STAGES.nn, bw = 150, gap = 38, x0 = 700 - (st.length * bw + (st.length - 1) * gap) / 2;
      st.forEach(([, nm, ck], i) => { const xx = x0 + i * (bw + gap);
        K.rect(xx, yc + 30, bw, 70, { c:C[ck], sw:2.4, fill:ck === 'ink' ? undefined : C[ck], gap:9, fw:.9 }); K.text(xx + bw / 2, yc + 74, nm, { fs:25 });
        if (i) K.arrow(xx - gap + 4, yc + 65, xx - 6, yc + 65, { c:C.mute, sw:1.8, hl:10 }); });
      K.text(700, yc + 150, 'the same message at every step', { fs:23, mute:true });
    });
    put(x.fb, K.svg, false);
    return { go(i) { S.show(i); if (i >= 2) K.svg.querySelector('g[data-s="1"]').classList.add('off'); } };
  },
  code:{ key:'verdict', at:{
    0:[{ py:d => [['from spamdet.classifiers import load_classifier', null], [`model = load_classifier("results/${RUN}/models/cnn_lstm_word/seed0")`, null], [`message = ${pyS(shortMsg(d.text, 60))}`, null]] }],
    2:[{ find:['CnnLstmClassifier.predict_proba:def predict_proba', 'return torch.sigmoid(self._logits'], val:d => `→ ${d.Cw.prob.toFixed(4)} for this message`,
      py:d => [['model.predict_proba([message])', `array([${d.Cw.prob.toFixed(6)}])`]] }] } } },

{ id:'words', at:'words', title:'Cut the message into words',
  subs:['A computer cannot read a sentence. The first step cuts the text into pieces.',
    d => `Every run of letters or digits becomes one piece, called a <b class="term">token</b>. Spaces and punctuation are dropped.`,
    'Capitals are made small, so “WINNER” and “winner” count as the same word.'],
  fig(x) {
    const d = D(), txt = d.text, tk = d.tk, W = 1240, fs = 28, K = sketch(1320, 520, 21), S = stepper(K);
    const pieces = []; let last = 0; tk.forEach((t, i) => { if (t.start > last) pieces.push([txt.slice(last, t.start), -1]); pieces.push([txt.slice(t.start, t.end), i]); last = t.end; }); if (last < txt.length) pieces.push([txt.slice(last), -1]);
    const lines = [[]]; let lx = 0;
    pieces.forEach(([s, i]) => { const w = tw(s, fs); if (lx + w > W - 80 && i >= 0) { lines.push([]); lx = 0; } lines[lines.length - 1].push([s, i, lx]); lx += w; });
    const pos = {};
    K.rect(20, 10, W, lines.length * 46 + 30, { c:T.mute, sw:1.5, rough:.8 });
    lines.forEach((ln, r) => { const t = K.text(60, 54 + r * 46, '', { a:'start', fs, font:'tt' });
      t.innerHTML = ln.map(([s, i, x0]) => { if (i >= 0) pos[i] = [60 + x0 + tw(s, fs) / 2, 54 + r * 46 - 10]; return `<tspan${i < 0 ? ' class="punct"' : ''}>${esc(s).replace(/ /g, '&#160;')}</tspan>`; }).join(''); });
    const y0 = lines.length * 46 + 120, cf = 27, ws = tk.map(t => tw(t.text, cf) + 30), fl = flow(ws, W, 16, 26, 50), chips = [];
    tk.forEach((t, i) => { const p = fl.pos[i], g = S.at(1); g.classList.add('chip'); chips.push(g);
      K.within(g, () => { K.rect(20 + p.x, y0 + p.y, p.w, 46, { c:C.tok, fill:C.tok, gap:9, fw:1 });
        K.text(20 + p.x + p.w / 2, y0 + p.y + 32, esc(txt.slice(t.start, t.end)), { fs:cf, font:'tt', cls:'ct' }); });
      g._c = [20 + p.x + p.w / 2, y0 + p.y + 23]; });
    put(x.fb, K.svg, false);
    const dropped = [...new Set(pieces.filter(p => p[1] < 0).map(p => p[0]).join('').replace(/\s/g, ''))].join(' ');
    x.note(`${tk.length} tokens.` + (dropped ? ` Dropped: <span class="tt">${esc(dropped)}</span>.` : ''));
    const punct = [...K.svg.querySelectorAll('tspan.punct')];
    return { go(i, anim) {
      S.show(i); punct.forEach(s => s.style.opacity = i >= 1 ? .3 : '');
      chips.forEach((g, k) => g.querySelector('.ct').textContent = i >= 2 ? tk[k].text : txt.slice(tk[k].start, tk[k].end));
      if (anim && i === 1) chips.forEach((g, k) => slideIn(g, pos[k][0] - g._c[0], pos[k][1] - g._c[1], k * 40));
    } };
  },
  code:{ key:'words', at:{
    1:[{ find:['WORD_RE = re.compile'], val:d => `→ matches ${pyS(d.text.slice(d.tk[0].start, d.tk[0].end))}, ${pyS(d.text.slice(d.tk[1].start, d.tk[1].end))}, …`,
      py:d => [['import re', null], ['re.findall(r"\\w+", message)', pyL(d.tk.map(t => pyS(d.text.slice(t.start, t.end))))]] }],
    2:[{ find:['def words(text', 'return WORD_RE.findall(text.lower())'], val:d => `→ ${pyL(d.tk.slice(0, 6).map(t => pyS(t.text)))[0]}${d.tk.slice(0, 6).map(t => pyS(t.text)).join(', ')}, …]`,
      py:d => [['tok = model.tokenizer', null], ['tok.words(message)', pyL(d.tk.map(t => pyS(t.text)))]] }] } } },

{ id:'numbers', at:'numbers', title:'Turn each word into a number',
  subs:['The network can only do arithmetic, so every word has to become a number.',
    d => { const k = d.tk.filter(t => t.known).sort((a, b) => a.id - b.id)[0]; return `A dictionary lists the ${nf(4998)} most common words of the training messages. A word’s number is its place in that list: “${esc(k.text)}” is ${k.id}, the ${ord(k.id - 1)} most common.`; },
    d => { const u = d.tk.filter(t => !t.known); return u.length ? `“${esc(u[0].text)}” is not in the dictionary, so it gets the number 1, which means <i>unknown</i>. The network learns nothing from it.` : 'Every word of this message is in the dictionary. A word that is not would get the number 1, meaning <i>unknown</i>.'; },
    d => `The network always reads exactly ${d.L} numbers, so a short message is filled with zeros at the front.`],
  fig(x) {
    const d = D(), tk = d.tk, W = 1260, K = sketch(1320, 540, 31), S = stepper(K), cf = 26;
    const ws = tk.map(t => Math.max(tw(t.text, cf) + 30, 70)), fl = flow(ws, W, 18, 62, 46);
    tk.forEach((t, i) => { const p = fl.pos[i], cx = 30 + p.x + p.w / 2, g = K.g({ cls:'hov chip', data:{ i } });
      K.within(g, () => { K.rect(30 + p.x, 10 + p.y, p.w, 46, { c:C.tok, fill:C.tok, gap:9, fw:1 }); K.text(cx, 42 + p.y, esc(t.text), { fs:cf, font:'tt' }); });
      K.within(S.at(1), () => { K.line(cx, 60 + p.y, cx, 74 + p.y, { c:T.mute, sw:1.3, rough:.3 }); K.text(cx, 98 + p.y, t.known ? String(t.id) : '1', { fs:25, font:'tt', c:t.known ? C.num : C.spam, b:true }); });
      if (!t.known) K.within(S.at(2), () => { K.rect(24 + p.x, 4 + p.y, p.w + 12, 104, { c:C.spam, sw:2.4, dash:[7, 5], rough:.8 }); }); });
    const y3 = 10 + fl.height + 92, L = d.L, cw = Math.min(38, W / L);
    K.within(S.at(3), () => {
      K.text(30 + W / 2, y3 - 22, `what the network receives: ${L} numbers`, { fs:22, mute:true });
      d.Cw.slots.forEach((s, j) => { const g = K.g({ cls:'slot' }); K.within(g, () => {
        K.crisp(30 + (W - L * cw) / 2 + j * cw + 1.5, y3, cw - 3, 40, s ? mix(T.bg, s.known ? C.num : C.spam, .28) : mix(T.bg, T.mute, .12), { rx:3 });
        K.text(30 + (W - L * cw) / 2 + j * cw + cw / 2, y3 + 26, s ? (s.known ? String(s.id) : '1') : '0', { fs:s && s.id > 999 ? 11.5 : 14, font:'tt', c:s ? T.ink : T.mute }); }); });
      K.text(30 + (W - L * cw) / 2, y3 + 66, `← ${d.s0} zeros of filling`, { a:'start', fs:20, mute:true });
    });
    put(x.fb, K.svg, false);
    const u = tk.filter(t => !t.known);
    x.note(`${tk.length} words become ${tk.length} numbers; ` + (u.length ? `${u.length} unknown (<span class="tt">${esc(u.map(t => t.text).join(', '))}</span>).` : 'none is unknown.'));
    K.svg.querySelectorAll('.chip').forEach(g => g.onclick = () => { const t = tk[+g.dataset.i];
      x.act({ find:['ids:return [self.vocab.get(w, UNK_ID)'], val:() => `→ vocab.get(${pyS(t.text)}, 1) = ${t.known ? t.id : 1}`, py:() => [[`tok.vocab.get(${pyS(t.text)}, 1)`, String(t.known ? t.id : 1)]] }); });
    const slots = [...K.svg.querySelectorAll('.slot')];
    return { go(i, anim) { S.show(i); if (anim && i === 3) slots.forEach((g, j) => { g.style.opacity = 0; later(() => { g.style.transition = 'opacity .35s'; g.style.opacity = ''; }, 30 + j * 35); }); } };
  },
  formula:{ tex:`\\underbrace{${cl('num', 'x_1,\\; x_2,\\; \\dots,\\; x_{33}')}}_{\\text{one number per slot}} \\qquad ${cl('num', 'x_t')} \\in \\{\\underbrace{0}_{\\text{empty}},\\; \\underbrace{1}_{\\text{unknown}},\\; 2, \\dots, 4999\\}`,
    sub:'Written as maths: the message is a list of 33 numbers <i>x</i>, each between 0 and 4,999.' },
  code:{ key:'vocab', at:{
    1:[{ find:['def _fit_vocab', 'counts = Counter', 'ranked = sorted', 'self.vocab = {w: i + 2'], val:d => { const k = d.tk.filter(t => t.known).sort((a, b) => a.id - b.id)[0]; return `→ vocab[${pyS(k.text)}] = ${k.id}`; },
      py:d => { const k = d.tk.filter(t => t.known).sort((a, b) => a.id - b.id)[0]; return [['len(tok.vocab)', '4998'], [`tok.vocab[${pyS(k.text)}]`, String(k.id)]]; } }],
    2:[{ find:['PAD_ID, UNK_ID = 0, 1', 'def ids(self, text)', 'return [self.vocab.get(w, UNK_ID)'], val:d => `→ ${pyL(d.tk.map(t => t.known ? t.id : 1))}`,
      py:d => [['tok.ids(message)', pyL(d.tk.map(t => t.known ? t.id : 1))]] }],
    3:[{ find:['def encode(self, texts', 'out = np.full(', 'out[row, self.max_len - len(ids):] = ids'], val:d => `→ ${d.s0} zeros, then the ${d.tk.length} ids`,
      py:d => [['tok.max_len', String(d.L)], ['tok.encode([message])', 'array([' + npArr(d.Cw.slots.map(s => s ? (s.known ? s.id : 1) : 0)).slice(6, -1) + '])']] }] } } },

{ id:'vectors', at:'vectors', title:'Give every number a meaning',
  subs:['A bare number carries no meaning: word 12 is not “twice” word 6.',
    `So each number picks one row of a learned table: ${hyper.embedding_dim} numbers per word, drawn here as colours (the first 24). This row is the word’s <b class="term">embedding</b>.`,
    'Training puts words that appear in similar messages on similar rows: similar colours, similar use.'],
  fig(x) {
    const d = D(), rows = d.Cw.embedding.slice(d.s0), toks = d.toks, n = rows.length, mx = Math.max(...rows.flat().map(Math.abs));
    const lw = 250, idw = 90, cw = 34, rh = 30, top = 50, K = sketch(lw + idw + 24 * cw + 160, top + n * rh + 20, 41), S = stepper(K);
    const norm = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0)), cos = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0) / (norm(a) * norm(b) + 1e-9);
    let best = [-2, 0, 1];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (toks[i].text !== toks[j].text && toks[i].known && toks[j].known) { const c = cos(rows[i], rows[j]); if (c > best[0]) best = [c, i, j]; }
    K.within(S.at(1), () => K.text(lw + idw + 12 * cw, top - 18, `the first 24 of ${hyper.embedding_dim} numbers in each row`, { fs:21, mute:true }));
    const strips = [];
    rows.forEach((r, i) => { const y = top + i * rh, g = K.g({ cls:'hov er', data:{ i } });
      K.within(g, () => {
        K.text(lw - 16, y + 22, esc(toks[i].text), { a:'end', fs:Math.min(23, (lw - 24) / Math.max(1, toks[i].text.length) / .55), font:'tt', c:toks[i].known ? T.ink : C.spam });
        K.text(lw + idw - 20, y + 22, toks[i].known ? String(toks[i].id) : '1', { a:'end', fs:19, font:'tt', c:C.num });
        const sg = S.at(1); strips.push(sg); K.within(sg, () => r.forEach((v, k) => K.crisp(lw + idw + k * cw + 1.5, y + 1.5, cw - 3, rh - 3, mix(T.bg, v >= 0 ? C.pos : C.neg, Math.min(1, Math.abs(v) / mx * 1.4)), { rx:3 })));
        K.text(lw + idw + 24 * cw + 24, y + 22, '', { fs:21, a:'start', cls:'cos' });
      }); });
    put(x.fb, K.svg, false);
    const gs = [...K.svg.querySelectorAll('.er')];
    const focus = (i, partner) => { gs.forEach((o, j) => { const c = cos(rows[i], rows[j]); o.querySelector('.cos').textContent = j === i ? '' : c.toFixed(2); o.style.opacity = j === i || j === partner ? 1 : .22 + .5 * Math.max(0, c); }); };
    const clear = () => gs.forEach(o => { o.style.opacity = ''; o.querySelector('.cos').textContent = ''; });
    let stepNow = 0;
    const auto = () => { if (stepNow >= 2) focus(best[1], best[2]); else clear(); };
    x.note(`“${esc(toks[best[1]].text)}” and “${esc(toks[best[2]].text)}” have the most similar rows in this message (similarity ${best[0].toFixed(2)} out of 1). Click a word to compare.`);
    gs.forEach(g => { const i = +g.dataset.i;
      g.onmouseenter = () => { let b = [-2, -1]; gs.forEach((o, j) => { const c = cos(rows[i], rows[j]); if (j !== i && c > b[0] && toks[j].text !== toks[i].text) b = [c, j]; }); focus(i, b[1]); };
      g.onmouseleave = auto;
      g.onclick = () => { let b = [-2, -1]; gs.forEach((o, j) => { const c = cos(rows[i], rows[j]); if (j !== i && c > b[0] && toks[j].text !== toks[i].text) b = [c, j]; });
        if (b[1] >= 0) x.act({ find:['x = self.embedding(ids)'], val:() => `→ similarity(${pyS(toks[i].text)}, ${pyS(toks[b[1]].text)}) = ${b[0].toFixed(2)}`,
          py:() => [[`torch.cosine_similarity(e[0, ${d.s0 + i}], e[0, ${d.s0 + b[1]}], dim=0)  # ${toks[i].text} vs ${toks[b[1]].text}`, `tensor(${b[0].toFixed(4)})`]] }); }; });
    return { go(i, anim) { stepNow = i; S.show(i); auto();
      if (anim && i === 1) strips.forEach((g, k) => { g.style.transformBox = 'fill-box'; g.style.transformOrigin = 'left center'; g.style.transition = 'none'; g.style.transform = 'scaleX(0)'; reflow(g);
        later(() => { g.style.transition = 'transform .8s cubic-bezier(.4,.1,.2,1)'; g.style.transform = ''; }, 40 + k * 45); }); } };
  },
  formula:{ tex:`\\underbrace{${cl('emb', '\\mathbf{e}_t')}}_{\\text{the word's row}} = \\underbrace{${cl('emb', 'E')}}_{\\text{learned table, } 5000 \\times 128}\\big[\\, \\underbrace{${cl('num', 'x_t')}}_{\\text{the word's number}} \\,\\big]`,
    sub:'Written as maths: row <i>x<sub>t</sub></i> of the table <i>E</i> is the vector <b>e</b><sub><i>t</i></sub>. Training adjusts every entry of <i>E</i>.' },
  code:{ key:'net', at:{
    1:[{ find:['self.embedding = nn.Embedding', 'def forward', 'x = self.embedding(ids)'], val:d => `→ shape (1, ${d.L}, ${hyper.embedding_dim}): one row per slot`,
      py:d => [['x = torch.tensor(tok.encode([message]))', null], ['e = model.net.embedding(x)', null], ['e.shape', `torch.Size([1, ${d.L}, ${hyper.embedding_dim}])`], [`e[0, ${d.s0}, :4]  # "${d.toks[0].text}", rounded`, tens(d.Cw.embedding[d.s0].slice(0, 4))]] }] } } },

{ id:'patterns', at:'patterns', title:'Look for telling phrases',
  subs:['Next, the network looks for short phrases. A <b class="term">detector</b> reads five neighbouring words at a time.',
    'It slides along the message and gives a score at each place: a high score means “this looks like my pattern”.',
    d => { const tops = topFilters(d.Cw, d.s0), f = tops[0][0], r = d.Cw.conv[f].slice(d.s0), t = r.indexOf(Math.max(...r)); return `There are ${hyper.filters} detectors, each tuned in training to a different pattern. This one fires most at “${esc(d.toks.slice(Math.max(0, t - 2), t + 3).map(z => z.text).join(' '))}”.`; }],
  fig(x) {
    const d = D(), Cw = d.Cw, s0 = d.s0, toks = d.toks, tops = topFilters(Cw, s0); if (filt === null || !tops.some(t => t[0] === filt)) filt = tops[0][0];
    const n = toks.length, W = 1300, L = 60, cw = W / n; let t = 0, phase = 0, sweep = false;
    const best = () => { const r = Cw.conv[filt].slice(s0); return r.indexOf(Math.max(...r)); };
    const draw = () => {
      const r = Cw.conv[filt].slice(s0), mx = Math.max(...r, 1e-6), K = sketch(1380, 500, 31);
      const a = Math.max(0, t - 2), b = Math.min(n - 1, t + 2), win = phase >= 1;
      toks.forEach((tk, i) => { const cx = L + i * cw + cw / 2, inW = win && i >= a && i <= b;
        K.text(cx + 4, 108, esc(tk.text), { fs:Math.min(22, 150 / Math.max(3, tk.text.length) * 1.4), font:'tt', rot:-38, a:'start', c:tk.known ? (inW || !win ? T.ink : T.mute) : C.spam });
        K.rect(cx - cw / 2 + 4, 120, cw - 8, 34, { c:inW ? C.conv : C.emb, fill:inW ? C.conv : C.emb, gap:5, sw:inW ? 2 : 1.3, fmix:inW ? .55 : .25, rough:.8 }); });
      if (win) { K.rect(L + a * cw - 3, 112, (b - a + 1) * cw + 6, 50, { c:C.conv, sw:3.4, rough:1.2 }); K.text(L + a * cw + (b - a + 1) * cw / 2, 190, `detector ${filt}`, { fs:21, c:C.conv }); }
      const ax = K.axes({ x:L, y:240, w:W, h:190, xmin:0, xmax:n, ymin:0, ymax:mx * 1.15, yt:[[0, '0'], [mx, mx.toFixed(1)]] });
      K.text(L - 30, 230, 'score', { fs:21, mute:true, a:'start' });
      if (win) {
        r.forEach((v, i) => { if (sweep && i > t) return; if (v <= 0) { K.line(ax.X(i) + cw * .2, ax.Y(0) - 1, ax.X(i) + cw * .8, ax.Y(0) - 1, { c:T.mute, sw:1.4, rough:.3 }); return; }
          K.rect(ax.X(i) + cw * .2, ax.Y(v), cw * .6, ax.Y(0) - ax.Y(v), { c:C.conv, fill:C.conv, fs:i === t ? 'solid' : 'hachure', gap:5, sw:1.6, rough:.8 }); });
        K.line(ax.X(t + .5), 162, ax.X(t + .5), ax.Y(r[t]) - 4, { dash:[4, 6], c:T.mute, sw:1.4, rough:.3 });
        K.text(ax.X(t + .5) + cw * .45 + 8, ax.Y(r[t]) - 10, r[t].toFixed(2), { fs:24, a:'start', c:C.conv });
      }
      put(x.fb, K.svg);
    };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = n - 1; sl.value = 0;
    const tell = () => { const r = Cw.conv[filt]; x.act({ find:['x = self.pool(torch.relu(self.conv(x)))'], val:() => `→ detector ${filt} at “${toks[t].text}”: ${r[s0 + t].toFixed(2)}`, py:() => [[`c[0, ${filt}, ${s0 + t}]  # window around "${toks[t].text}"`, `tensor(${r[s0 + t].toFixed(4)})`]] }); };
    sl.oninput = () => { t = +sl.value; sweep = false; phase = Math.max(phase, 1); draw(); tell(); };
    const fs = h('select'); tops.forEach(([f, m]) => fs.append(new Option(`detector ${f}`, f, false, f === filt))); fs.onchange = () => { filt = +fs.value; t = best(); sl.value = t; draw(); fs.blur(); tell(); };
    const pb = h('button', null, 'slide once');
    const play = () => { pb.disabled = true; phase = Math.max(phase, 1); sweep = true; for (let i = 0; i < n; i++) later(() => { t = i; sl.value = i; draw(); if (i === n - 1) later(() => { sweep = false; t = best(); sl.value = t; draw(); pb.disabled = false; }, 500); }, i * 170); };
    pb.onclick = play; x.slider = dd => { t = Math.max(0, Math.min(n - 1, t + dd)); sl.value = t; sweep = false; phase = Math.max(phase, 1); draw(); tell(); };
    x.ctl.append(h('span', 'lab', 'place'), sl, fs, pb);
    x.note(`Detector ${filt} scores highest, ${Math.max(...Cw.conv[filt].slice(s0)).toFixed(2)}, around “${esc(toks[best()].text)}”. Choose another detector or drag the place.`);
    t = best(); draw();
    return { go(i, anim) { phase = i; if (i === 0) { t = best(); draw(); } else if (i === 1 && anim) play(); else { t = best(); sl.value = t; sweep = false; draw(); } } };
  },
  formula:{ tex:`${cl('conv', 'c_t')} = \\max\\Big(0,\\; \\underbrace{\\mathbf{w} \\cdot [\\,${cl('emb', '\\mathbf{e}_{t-2}')}; \\dots; ${cl('emb', '\\mathbf{e}_{t+2}')}\\,] + b}_{\\text{how well five words match the detector}}\\Big)`,
    sub:'The detector is a list of weights <b>w</b> (and an offset <i>b</i>) multiplied with the five rows; max(0, ·) turns negative scores into 0. The code calls it a convolution filter.' },
  code:{ key:'net', at:{
    1:[{ find:['self.conv = nn.Conv1d', 'x = self.pool(torch.relu(self.conv(x)))'], val:d => `→ ${hyper.filters} detectors × ${d.L} places, window ${hyper.kernel_size}`,
      py:d => [['c = torch.relu(model.net.conv(e.transpose(1, 2)))', null], ['c.shape', `torch.Size([1, ${hyper.filters}, ${d.L}])`]] }],
    2:[{ find:[], py:d => { const f = topFilters(d.Cw, d.s0)[0][0], r = d.Cw.conv[f]; const m = Math.max(...r); return [[`c[0, ${f}].argmax()`, `tensor(${r.indexOf(m)})`], [`c[0, ${f}].max()`, `tensor(${m.toFixed(4)})`]]; } }] } } },

{ id:'pool', at:'patterns', title:'Keep the strongest signal',
  subs:['Where exactly a phrase occurs matters less than whether it occurs at all.',
    d => `So neighbouring scores are taken in pairs and only the larger one is kept: ${d.L} places become ${d.J}, half as many to read.`],
  fig(x) {
    const d = D(), Cw = d.Cw, j0 = d.j0, tops = topFilters(Cw, d.s0); if (filt === null) filt = tops[0][0];
    const J = Cw.pooled[filt].length - j0, L = 40, cw = 1300 / (2 * J), K = sketch(1380, 420, 51), S = stepper(K), fsz = Math.min(22, cw * .5);
    let jmax = 0;
    for (let jj = 0; jj < J; jj++) { const j = j0 + jj; if (Cw.pooled[filt][j] > Cw.pooled[filt][j0 + jmax]) jmax = jj;
      [2 * j, 2 * j + 1].forEach((sl, u) => { if (sl >= Cw.slots.length) return; const cx = L + (2 * jj + u) * cw + cw / 2, tk = Cw.slots[sl], win = sl === Cw.pool_from[filt][j];
        if (tk) K.text(cx + 2, 94, esc(tk.text), { fs:Math.min(21, fsz * 1.1), font:'tt', rot:-38, a:'start', c:T.mute });
        K.rect(cx - cw / 2 + 3, 108, cw - 6, 44, { c:tk ? C.conv : T.faint, sw:1.4, dash:tk ? undefined : [4, 4], rough:.7 });
        K.text(cx, 137, tk ? Cw.conv[filt][sl].toFixed(1) : '–', { fs:fsz, c:tk ? T.ink : T.mute });
        K.within(S.at(1), () => { if (win && tk) K.rect(cx - cw / 2 + 1, 106, cw - 2, 48, { c:C.conv, sw:3, rough:.7 });
          if (tk) K.arrow(cx, 160, L + (2 * jj + 1) * cw + (u ? 6 : -6), 240, { c:win ? C.conv : T.faint, sw:win ? 2 : 1.2, dash:win ? undefined : [5, 5], rough:.6, hl:10 }); }); });
      K.within(S.at(1), () => { K.rect(L + 2 * jj * cw + 6, 248, 2 * cw - 12, 50, { c:C.conv, fill:C.conv, gap:6, sw:2 }); K.text(L + (2 * jj + 1) * cw, 282, Cw.pooled[filt][j].toFixed(2), { fs:Math.min(24, cw * .55) }); }); }
    K.within(S.at(1), () => K.text(L + 650, 350, `${2 * J} scores → ${J} kept (detector ${filt})`, { fs:22, mute:true }));
    put(x.fb, K.svg, false);
    x.note(`${2 * J} scores become ${J}; the strongest, ${Math.max(...Cw.pooled[filt]).toFixed(2)}, survives.`);
    return { go(i) { S.show(i); } };
  },
  formula:{ tex:`${cl('conv', 'm_j')} = \\max\\big(\\underbrace{${cl('conv', 'c_{2j}')},\\; ${cl('conv', 'c_{2j+1}')}}_{\\text{two neighbouring scores}}\\big)`,
    sub:'This is called <b class="term">max-pooling</b>: of each pair, keep the maximum.' },
  code:{ key:'net', at:{
    1:[{ find:['self.pool = nn.MaxPool1d', 'x = self.pool(torch.relu(self.conv(x)))'], val:d => `→ ${d.L} places → ${d.J}`,
      py:d => [['m = model.net.pool(c)', null], ['m.shape', `torch.Size([1, ${hyper.filters}, ${d.J}])`]] }] } } },

{ id:'memory', at:'memory', title:'Read it in order, with a memory',
  subs:[d => `Now the network reads the ${d.J} summaries from left to right, like a person reading, and keeps a <b class="term">memory</b> of what it has seen.`,
    'After every step it could already guess: how spammy does the message look so far?',
    d => { const ys = d.Cw.readout.slice(d.j0); let big = 1; ys.forEach((v, k) => { if (k && v - ys[k - 1] > ys[big] - ys[big - 1]) big = k; }); const s = [2 * (d.j0 + big), 2 * (d.j0 + big) + 1].map(j => d.Cw.slots[j]).filter(Boolean).map(t => t.text).join(' '); return `The guess jumps most at “${esc(s)}”: that part carries the evidence. The memory reader is called an <b class="term">LSTM</b>.`; }],
  fig(x) {
    const d = D(), Cw = d.Cw, j0 = d.j0, ys = Cw.readout.slice(j0), J = ys.length, G = Cw.lstm, mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const labs = ys.map((_, k) => [2 * (j0 + k), 2 * (j0 + k) + 1].map(s => Cw.slots[s]).filter(Boolean).map(t => t.text).join(' '));
    const L = 80, W = 1260, cw = W / J; let t = J - 1, upto = -1, big = 1;
    ys.forEach((v, k) => { if (k && v - ys[k - 1] > ys[big] - ys[big - 1]) big = k; });
    const draw = () => {
      const K = sketch(1380, 540, 61), bw = Math.min(96, cw - 20);
      K.line(L, 30, L + W, 30, { c:C.lstm, sw:3, rough:.8 }); K.text(L + W + 14, 38, 'memory', { fs:22, a:'start', c:C.lstm });
      for (let k = 0; k < J; k++) { const cx = L + k * cw + cw / 2, on = k === t && upto >= 0, vis = k <= upto || upto < 0, g = K.g({ cls:'hov lc', data:{ k }, op:vis ? 1 : .25 });
        K.within(g, () => { K.line(cx, 30, cx, 58, { c:C.lstm, sw:1.6, rough:.4 });
          K.rect(cx - bw / 2, 58, bw, 52, { c:C.lstm, fill:C.lstm, fs:on ? 'solid' : 'hachure', gap:6, sw:on ? 3 : 1.8 });
          K.text(cx - bw / 2 + 4, 134, esc(labs[k]), { fs:Math.min(20, cw * .4), font:'tt', rot:28, a:'start', c:T.mute }); });
        if (k < J - 1) K.arrow(cx + bw / 2 + 2, 84, cx + cw - bw / 2 - 4, 84, { sw:1.4, rough:.5, hl:9 }); }
      if (upto >= 0) {
        const ax = K.axes({ x:L, y:280, w:W, h:200, xmin:0, xmax:J, ymin:0, ymax:1, yt:[[0, '0 %'], [.5, '50 %'], [1, '100 %']] });
        K.line(L, ax.Y(.5), L + W, ax.Y(.5), { dash:[8, 7], c:T.mute, sw:1.3, rough:.3 }); K.text(L + 10, ax.Y(.5) - 12, 'spam above this line', { fs:20, a:'start', mute:true });
        K.text(L + 10, 262, 'spam so far', { fs:21, a:'start', mute:true });
        const pts = ys.slice(0, upto + 1).map((v, k) => [ax.X(k + .5), ax.Y(v)]);
        if (pts.length > 1) K.poly(pts, { sw:2.2, rough:.6 });
        pts.forEach(([px, py], k) => K.mark('circle', px, py, ys[k] >= .5 ? C.spam : C.ham, k === t ? 9 : 6));
        K.text(ax.X(t + .5) + 14, ax.Y(ys[t]) - 14, pct(ys[t]), { a:'start', fs:23, c:ys[t] >= .5 ? C.spam : C.ham });
      }
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.lc').forEach(g => g.onclick = () => { t = +g.dataset.k; upto = Math.max(upto, t); sl.value = t; draw(); tell(); });
    };
    const tell = () => { const j = j0 + t; x.act({ find:['_, (h, _) = self.lstm(x)'], val:() => `→ after “${labs[t]}”: forget ${mean(G.forget[j]).toFixed(2)}, write ${mean(G.input[j]).toFixed(2)}, spam so far ${pct(ys[t])}`,
      py:() => [[`trace["readout"][${j}]  # after "${labs[t]}"`, String(Cw.readout[j])], [`trace["lstm"]["forget"][${j}][:4]`, pyL(G.forget[j].slice(0, 4).map(v => v.toFixed(3)))]] }); };
    const sl = h('input'); sl.type = 'range'; sl.min = 0; sl.max = J - 1; sl.value = t; sl.oninput = () => { t = +sl.value; upto = Math.max(upto, t); draw(); tell(); };
    const pb = h('button', null, 'read once');
    const play = () => { pb.disabled = true; for (let k = 0; k < J; k++) later(() => { t = upto = k; sl.value = k; draw(); if (k === J - 1) pb.disabled = false; }, k * 300); };
    pb.onclick = play; x.slider = dd => { t = Math.max(0, Math.min(J - 1, t + dd)); upto = Math.max(upto, t); sl.value = t; draw(); tell(); };
    x.ctl.append(h('span', 'lab', 'step'), sl, pb);
    x.note(`Final guess after the whole message: ${pct(ys[J - 1])}. Click a step to see how the guess stood there.`);
    draw();
    return { go(i, anim) { if (i === 0) { upto = -1; t = J - 1; draw(); } else if (i === 1 && anim) { upto = 0; play(); } else { upto = J - 1; t = i >= 2 ? big : J - 1; sl.value = t; draw(); } } };
  },
  formula:{ tex:`${cl('lstm', '\\mathbf{c}_t')} = \\underbrace{\\mathbf{f}_t \\odot ${cl('lstm', '\\mathbf{c}_{t-1}')}}_{\\text{keep part of the old memory}} \\;+\\; \\underbrace{\\mathbf{i}_t \\odot \\tilde{\\mathbf{c}}_t}_{\\text{write what is new}}`,
    sub:'At each step two “gates” <b>f</b> and <b>i</b>, numbers between 0 and 1, decide how much of the memory <b>c</b> to keep and how much new information to write.' },
  code:{ key:'net', at:{
    1:[{ find:['self.lstm = nn.LSTM', '_, (h, _) = self.lstm(x)'], val:() => `→ final memory h: ${hyper.lstm_units} numbers`,
      py:() => [['_, (h, _) = model.net.lstm(m.transpose(1, 2))', null], ['h.shape', `torch.Size([1, 1, ${hyper.lstm_units}])`]] }],
    2:[{ find:[], py:d => [['from spamdet import explain', null], ['trace = explain.cnn_trace(model, message)', null], ['trace["readout"]', pyL(d.Cw.readout.map(String))]] }] } } },

{ id:'verdict', at:'verdict', title:'The verdict',
  subs:['The final memory is turned into one number between 0 % and 100 %: how likely this message is spam.',
    d => `For this message the network says ${pct(d.Cw.prob)}.`,
    'Above 50 % the message goes to the spam folder; below, to the inbox.'],
  fig(x) {
    const d = D(), p = d.Cw.prob, K = sketch(1380, 430, 71), S = stepper(K), x0 = 150, W = 1080, y0 = 150;
    K.rect(x0, y0, W / 2, 60, { c:C.ham, fill:C.ham, gap:12, fw:.8, sw:2 }); K.rect(x0 + W / 2, y0, W / 2, 60, { c:C.spam, fill:C.spam, fs:'cross-hatch', gap:14, fw:.8, sw:2 });
    [[0, '0 %'], [.5, '50 %'], [1, '100 %']].forEach(([v, l]) => { K.line(x0 + v * W, y0 + 60, x0 + v * W, y0 + 74, { sw:1.5, rough:.3 }); K.text(x0 + v * W, y0 + 102, l, { fs:22, mute:true }); });
    K.text(x0 + W / 4, y0 - 20, 'inbox', { fs:26, c:C.ham }); K.text(x0 + 3 * W / 4, y0 - 20, 'spam folder', { fs:26, c:C.spam });
    const needle = S.at(1);
    K.within(needle, () => { K.line(x0, y0 - 6, x0, y0 + 66, { c:T.ink, sw:4, rough:.4 }); K.polygon([[x0, y0 + 2], [x0 - 11, y0 - 18], [x0 + 11, y0 - 18]], { c:T.ink, fill:T.ink, fs:'solid', sw:1 });
      K.text(x0, y0 - 30, pct(p), { fs:30, b:true }); });
    K.within(S.at(2), () => { K.line(x0 + W / 2, y0 - 50, x0 + W / 2, y0 + 120, { c:C.out, sw:2.6, dash:[8, 6], rough:.4 });
      const sp = p >= .5, c = sp ? C.spam : C.ham, lab = sp ? 'SPAM' : 'INBOX', sw = tw(lab, 54, 'Excalifont') + 70, sx = 690 - sw / 2;
      K.rect(sx, 300, sw, 92, { c, sw:4, rough:1.6 }); K.text(690, 366, lab, { fs:54, c, b:true }); });
    put(x.fb, K.svg, false);
    const nb = d.P.nb.prob, agree = (p >= .5) === (nb >= .5);
    x.note(`Network: ${pct(p)}, so <b>${p >= .5 ? 'spam' : 'inbox'}</b>.` + (agree ? '' : ` The simpler Naive Bayes model, shown later, disagrees (${pct(nb)}).`));
    return { go(i, anim) { S.show(i); const g = needle;
      if (anim && i === 1) { g.style.transition = 'none'; g.style.transform = 'translate(0px, 0px)'; reflow(g); later(() => { g.style.transition = 'transform 1.4s cubic-bezier(.3,.1,.2,1)'; g.style.transform = `translate(${p * W}px, 0px)`; }, 60); }
      else { g.style.transition = 'none'; g.style.transform = `translate(${p * W}px, 0px)`; } } };
  },
  formula:{ tex:`${cl('out', '\\hat y')} = \\underbrace{\\sigma}_{\\text{squash into } 0\\ldots 1}\\Big(\\underbrace{\\mathbf{w}^{\\top} ${cl('lstm', '\\mathbf{h}')} + b}_{\\text{weighted vote of the memory}}\\Big)`,
    sub:'Each of the 64 memory numbers <b>h</b> votes with a learned weight; the function σ squeezes the total into a probability <i>ŷ</i>.' },
  code:{ key:'verdict', at:{
    1:[{ find:['return self.out(self.dropout(h[-1])).squeeze(-1)', 'return torch.sigmoid(self._logits'], val:d => `→ score ${d.Cw.logit.toFixed(2)} → ${d.Cw.prob.toFixed(4)}`,
      py:d => [['z = model.net.out(h[-1])', null], ['z', `tensor([[${d.Cw.logit.toFixed(4)}]])`], ['torch.sigmoid(z)', `tensor([[${d.Cw.prob.toFixed(4)}]])`]] }],
    2:[{ find:['THRESHOLD = 0.5'], val:d => `→ ${d.Cw.prob >= .5 ? 'spam' : 'ham'}`, py:d => [['model.predict_proba([message]) >= 0.5', `array([${d.Cw.prob >= .5 ? ' True' : 'False'}])`]] }] } } },

{ id:'learning', at:'all', title:'Where do the numbers come from?',
  subs:[`The rows, the detectors and the memory rules are all numbers: ${nf(PARAMS)} of them. Before training they are random.`,
    `Training shows the network all ${nf(nTrain)} training messages, measures its mistakes, and nudges every number to make fewer. One full pass is an <b class="term">epoch</b>.`,
    `After each epoch it is checked on ${nf(nVal)} messages it never trains on. When its mistakes there stop shrinking for ${hyper.patience} epochs, training stops and keeps the epoch with the fewest.`],
  fig(x) {
    const Hs = V.cnn_lstm_word.history, n = Hs.length, best = Hs.reduce((b, e, i) => e.val_loss < Hs[b].val_loss ? i : b, 0), c = C.lstm;
    let upto = -1, showBest = false;
    const mxL = Math.max(...Hs.flatMap(e => [e.train_loss, e.val_loss])) * 1.1;
    const draw = () => {
      const K = sketch(1380, 440, 81);
      const a = K.axes({ x:110, y:50, w:520, h:280, xmin:.5, xmax:n + .5, ymin:0, ymax:mxL, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[mxL / 2, (mxL / 2).toFixed(2)], [mxL, mxL.toFixed(2)]], xl:'epoch', yl:'mistakes (loss)' });
      K.text(370, 0, 'mistakes: lower is better', { fs:22, mute:true });
      const b = K.axes({ x:820, y:50, w:520, h:280, xmin:.5, xmax:n + .5, ymin:.5, ymax:1, xt:Hs.map(e => [e.epoch, e.epoch]), yt:[[.5, '0.5'], [.75, '0.75'], [1, '1']], xl:'epoch', yl:'spam caught (F₁)' });
      K.text(1080, 0, 'check on unseen messages', { fs:22, mute:true });
      if (showBest) [a, b].forEach((ax, i) => { const xb = ax.X(Hs[best].epoch), y0 = i ? b.Y(.5) : a.Y(0), y1 = i ? b.Y(1) : a.Y(mxL);
        if (best < n - 1) K.rect(xb, y1, ax.X(Hs[n - 1].epoch) - xb + 10, y0 - y1, { c:'none', fill:T.mute, gap:12, fw:.7, sw:.1, op:.35 });
        K.line(xb, y0, xb, y1, { c:C.out, sw:2, dash:[8, 6], rough:.4 }); K.text(xb + 8, y1 + 20, i ? '' : `best: epoch ${Hs[best].epoch}`, { a:'start', fs:20, c:C.out }); });
      const sub = Hs.slice(0, upto + 1), P = (ax, key) => sub.map(e => [ax.X(e.epoch), ax.Y(e[key])]);
      if (sub.length) {
        if (sub.length > 1) { K.poly(P(a, 'train_loss'), { c, sw:2.2, dash:[9, 7], rough:.5 }); K.poly(P(a, 'val_loss'), { c, sw:2.6, rough:.5 }); K.poly(P(b, 'val_f1'), { c, sw:2.6, rough:.5 }); }
        P(a, 'train_loss').forEach(([px, py]) => K.mark('circle', px, py, T.bg, 5, { c })); P(a, 'val_loss').forEach(([px, py]) => K.mark('circle', px, py, c, 6)); P(b, 'val_f1').forEach(([px, py]) => K.mark('circle', px, py, c, 6));
        const e = sub[sub.length - 1]; K.text(b.X(e.epoch), b.Y(e.val_f1) - 18, e.val_f1.toFixed(2), { fs:20, c });
      }
      K.line(420, 432, 460, 432, { c, sw:2.2, dash:[9, 7], rough:.3 }); K.text(472, 439, 'on training messages', { a:'start', fs:21 });
      K.line(760, 432, 800, 432, { c, sw:2.6, rough:.3 }); K.text(812, 439, 'on unseen messages', { a:'start', fs:21 });
      put(x.fb, K.svg);
    };
    const e = Hs[best];
    x.note(`Kept: epoch ${e.epoch} of ${n}, the fewest mistakes on unseen messages. All of training took ${X.variants.cnn_lstm_word.train_s.toFixed(1)} s on a laptop GPU.`);
    draw();
    return { go(i, anim) { showBest = i >= 2;
      if (i === 0) { upto = -1; draw(); }
      else if (i === 1 && anim) { for (let k = 0; k < n; k++) later(() => { upto = k; draw(); x.act({ find:['optimizer.step()'], val:() => `→ epoch ${k + 1}: nudged ${nf(PARAMS)} numbers`, py:() => [[null, `    epoch ${String(Hs[k].epoch).padStart(2)}: train loss ${Hs[k].train_loss.toFixed(4)}, val loss ${Hs[k].val_loss.toFixed(4)}, val acc ${Hs[k].val_accuracy.toFixed(4)}, val F1 ${Hs[k].val_f1.toFixed(4)}`]], keep:true }); }, 300 + k * 650); }
      else { upto = n - 1; draw(); } } };
  },
  formula:{ tex:`\\mathcal{L} = -\\frac{1}{N} \\sum_{i} \\Big[\\, \\underbrace{\\alpha\\, ${cl('spam', 'y_i')} \\log ${cl('out', '\\hat y_i')}}_{\\text{penalty for missed spam}} + \\underbrace{(1 - ${cl('spam', 'y_i')}) \\log (1 - ${cl('out', '\\hat y_i')})}_{\\text{penalty for a false alarm}} \\Big]`,
    sub:`The “mistakes” number <i>L</i>: confident wrong answers cost most. Spam is rare, so a missed spam counts α ≈ ${(DS.splits.train.ham / DS.splits.train.spam).toFixed(1)} times more.` },
  code:{ key:'fit', at:{
    0:[{ find:['def fit(self, train, val'], py:() => [['# config and splits as in runner.run_experiment', null], ['fresh = build_classifier(config["variants"][1], seed=0)  # cnn_lstm_word', null], ['fresh.fit(splits.train, splits.val, log=print)', null]] }],
    1:[{ find:['pos_weight = ', 'optimizer = torch.optim.Adam', 'for epoch in range', 'logits = self.net(xb)', 'loss = loss_fn(logits, yb)', 'loss.backward()', 'optimizer.step()'], val:() => `→ ${nf(PARAMS)} numbers nudged per batch of ${hyper.batch_size}` }],
    2:[{ find:['if val_loss < best_loss', 'if waited >= p["patience"]', 'self.net.load_state_dict(best_state)'], val:() => `→ stopped after ${V.cnn_lstm_word.history.length} epochs, kept epoch ${X.variants.cnn_lstm_word.best_epoch}`,
      py:() => [['fresh.best_epoch', String(X.variants.cnn_lstm_word.best_epoch)]] }] } } },

{ id:'nb', at:'evidence', lane:'nb', title:'A simpler rival: counting words',
  subs:['For comparison, a much older and simpler method: <b class="term">Naive Bayes</b>. It ignores word order completely.',
    'Counting the training messages gives every word a weight: how much more often it appears in spam than in ham.',
    d => `Adding up the weights of this message’s words gives ${pct(d.P.nb.prob)} spam.`],
  fig(x) {
    const d = D(), Nb = d.P.nb, fs = [...Nb.features].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 8);
    const rows = [{ feature:'spam is rare', contribution:Nb.prior_logit, prior:true }, ...fs], mx = Math.max(...rows.map(r => Math.abs(r.contribution)), 2) * 1.08;
    const rh = 42, K = sketch(1380, rows.length * rh + 150, 91), S = stepper(K), L = 330, W = 900, Xs = v => L + (v + mx) / (2 * mx) * W;
    K.line(Xs(0), 10, Xs(0), rows.length * rh + 30, { c:T.mute, sw:1.5, rough:.4 });
    K.text(Xs(-mx / 2), rows.length * rh + 62, '← towards ham', { fs:22, c:C.ham }); K.text(Xs(mx / 2), rows.length * rh + 62, 'towards spam →', { fs:22, c:C.spam });
    const bars = [];
    rows.forEach((r, i) => { const y = 20 + i * rh, c = r.contribution, col = r.prior ? T.mute : c >= 0 ? C.spam : C.ham, g = r.prior ? K.g({ cls:'hov nr', data:{ i } }) : S.at(1);
      if (!r.prior) { g.classList.add('hov', 'nr'); g.dataset.i = i; bars.push(g); }
      K.within(g, () => { K.text(L - 18, y + 26, esc(r.feature), { a:'end', fs:23, font:r.prior ? '' : 'tt', it:r.prior });
        K.rect(Xs(Math.min(0, c)), y + 5, Math.abs(Xs(c) - Xs(0)), 30, { c:col, fill:col, gap:6, sw:1.7, rough:.8 });
        K.text(c >= 0 ? Xs(c) + 10 : Xs(c) - 10, y + 28, (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(2), { a:c >= 0 ? 'start' : 'end', fs:21, mute:true }); }); });
    K.within(S.at(2), () => K.text(690, rows.length * rh + 116, `total ${Nb.logit >= 0 ? '+' : '−'}${Math.abs(Nb.logit).toFixed(2)}  →  ${pct(Nb.prob)} spam`, { fs:30, c:Nb.prob >= .5 ? C.spam : C.ham }));
    put(x.fb, K.svg, false);
    x.note(`Naive Bayes: ${pct(Nb.prob)}; the network said ${pct(d.Cw.prob)}.` + (Nb.unknown && Nb.unknown.length ? ` ${Nb.unknown.length} word${Nb.unknown.length > 1 ? 's are' : ' is'} unknown to it and count${Nb.unknown.length > 1 ? '' : 's'} for nothing.` : ''));
    K.svg.querySelectorAll('.nr').forEach(g => g.onclick = () => { const r = rows[+g.dataset.i]; if (r.prior) return;
      x.act({ find:['return self.model.predict_proba(self.vectorizer.transform'], val:() => `→ “${r.feature}”: ${r.contribution.toFixed(2)}, ${r.p_spam > r.p_ham ? `${(r.p_spam / r.p_ham).toFixed(0)}× more frequent in spam` : `${(r.p_ham / r.p_spam).toFixed(0)}× more frequent in ham`}`,
        py:() => [[`[f for f in explain.nb_explain(nb, message)["features"] if f["feature"] == ${pyS(r.feature)}][0]["contribution"]`, String(r.contribution)]] }); });
    return { go(i, anim) { S.show(i); if (anim && i === 1) bars.forEach((g, k) => { g.style.opacity = 0; later(() => { g.style.transition = 'opacity .4s'; g.style.opacity = ''; }, 40 + k * 160); }); } };
  },
  formula:{ tex:`\\underbrace{\\log \\frac{P(${cl('spam', '\\text{spam}')} \\mid \\text{msg})}{P(${cl('ham', '\\text{ham}')} \\mid \\text{msg})}}_{\\text{evidence for spam}} = \\underbrace{\\beta_0}_{\\text{spam is rare}} + \\sum_{\\text{words}} \\underbrace{${cl('nb', 'w_i')}}_{\\text{weight of each word}}`,
    sub:'Each word adds its weight (scaled by how often it occurs in the message) to a starting value that says spam is rare.' },
  code:{ key:'nb', at:{
    1:[{ find:['self.vectorizer = TfidfVectorizer', 'self.model = MultinomialNB', 'self.model.fit(self.vectorizer.fit_transform'], val:() => `→ trains in ${X.variants.naive_bayes.train_s.toFixed(2)} s`,
      py:() => [[`nb = load_classifier("results/${RUN}/models/naive_bayes/seed0")`, null]] }],
    2:[{ find:['return self.model.predict_proba(self.vectorizer.transform'], val:d => `→ ${d.P.nb.prob.toFixed(4)}`, py:d => [['nb.predict_proba([message])', `array([${d.P.nb.prob.toFixed(6)}])`]] }] } } },

{ id:'disguise', at:'words', title:'Spammers disguise their words',
  subs:['Spammers know about filters, so they change letters: <span class="tt">pr1ze</span>, <span class="tt">c.l.a.i.m</span>, <span class="tt">FR33</span>.',
    () => { const t = F.presets['Obfuscated spam'].tokens.cnn_lstm_word.tokens; return `To the word dictionary these are new words: ${t.filter(z => !z.known).length} of ${t.length} become <i>unknown</i>, and the network loses them.`; },
    'A <b class="term">sub-word</b> tokenizer instead cuts an unknown word into smaller known pieces, learned from the training messages. The disguised word still leaves a trace.'],
  fig(x) {
    const O = F.presets['Obfuscated spam'], words = O.bpe.words.filter(w => /\w/.test(w.word)), wtk = O.tokens.cnn_lstm_word.tokens;
    let wi = x.state.bpeWord ?? Math.max(0, words.findIndex(w => w.word === 'pr1ze')), k = 99, phase = 0;
    const draw = () => {
      const K = sketch(1380, 560, 101), fsz = 23;
      K.text(690, 30, esc(fix(O.text)), { fs:26, font:'tt' });
      if (phase >= 1) {
        K.text(130, 96, 'words', { a:'end', fs:22, mute:true });
        const ws = wtk.map(t => tw(t.known ? t.text : 'unknown', fsz) + 22), fl = flow(ws, 1150, 10, 12, 40);
        wtk.forEach((t, i) => { const p = fl.pos[i]; K.rect(160 + p.x, 70 + p.y, p.w, 38, { c:t.known ? C.tok : C.spam, fill:t.known ? C.tok : undefined, gap:9, fw:.9, dash:t.known ? undefined : [6, 5], sw:1.7, rough:.8 });
          K.text(160 + p.x + p.w / 2, 96 + p.y, esc(t.known ? t.text : 'unknown'), { fs:fsz, font:'tt', c:t.known ? T.ink : C.spam }); });
        var y1 = 70 + fl.height + 40;
      }
      if (phase >= 2) {
        K.text(130, y1 + 24, 'sub-words', { a:'end', fs:22, mute:true });
        const wws = words.map(w => tw(w.word, fsz) + 20), fl2 = flow(wws, 1150, 10, 12, 36);
        words.forEach((w, i) => { const p = fl2.pos[i], g = K.g({ cls:'hov bw', data:{ i } });
          K.within(g, () => { K.rect(160 + p.x, y1 + p.y, p.w, 34, { c:i === wi ? C.emb : T.mute, sw:i === wi ? 2.6 : 1.2, rough:.7, fill:i === wi ? C.emb : undefined, gap:7, fw:.8 });
            K.text(160 + p.x + p.w / 2, y1 + p.y + 24, esc(w.word), { fs:fsz, font:'tt' }); }); });
        const w = words[wi], steps = w.steps, si = Math.min(k, steps.length - 1), s = steps[si], y2 = y1 + fl2.height + 50;
        const pw = s.pieces.map(p => tw(p, 26) + 18), tot = pw.reduce((a, b) => a + b, 0) + (pw.length - 1) * 8; let px = 690 - tot / 2;
        K.text(690, y2 - 12, si === 0 ? 'start from single characters' : si === steps.length - 1 ? `after ${steps.length - 1} learned merges` : `merge ${si} of ${steps.length - 1}`, { fs:21, mute:true });
        s.pieces.forEach(p => { const merged = si > 0 && s.pair && p === s.pair[0] + s.pair[1].replace(/^##/, '');
          K.rect(px, y2, pw.shift(), 52, { c:merged ? C.emb : T.mute, sw:merged ? 2.4 : 1.3, rough:.6, fill:C.emb, fmix:merged ? .5 : .15, gap:6, fw:.8 });
          K.text(px + (tw(p, 26) + 18) / 2, y2 + 35, esc(p), { fs:26, font:'tt' }); px += tw(p, 26) + 18 + 8; });
      }
      put(x.fb, K.svg);
      K.svg.querySelectorAll('.bw').forEach(g => g.onclick = () => { wi = x.state.bpeWord = +g.dataset.i; k = 99; draw(); const ww = words[wi];
        x.act({ find:['BpeTokenizer.split:return [(t, t != "[UNK]")'], val:() => `→ ${pyS(ww.word)} → ${ww.final.join(' ')}`, py:() => [[`bpe.tokenizer.split(${pyS(ww.word)})`, pyL(ww.final.map(p => `(${pyS(p)}, True)`))]] }); });
    };
    const pb = h('button', null, 'merge once');
    const play = () => { pb.disabled = true; phase = 2; const n = words[wi].steps.length; for (let i = 0; i < n; i++) later(() => { k = i; draw(); if (i === n - 1) pb.disabled = false; }, i * 380); };
    pb.onclick = play; x.ctl.append(pb);
    const w0 = words[wi];
    x.note(`<span class="tt">${esc(w0.word)}</span> → <span class="tt">${esc(w0.final.join(' '))}</span>: pieces the sub-word network knows, where the word dictionary has only <i>unknown</i>. Click another word.`);
    draw();
    return { go(i, anim) { phase = i; if (i === 2 && anim) play(); else { k = 99; draw(); } } };
  },
  code:{ key:'disguise', at:{
    0:[{ find:['LEET = str.maketrans', 'def _separator', 'def _perturb_word'], val:() => '→ five kinds: swap, leet, separator, drop vowels, homoglyph',
      py:() => [['from spamdet import obfuscation', null], ['obfuscation.TYPES', "('swap', 'leet', 'separator', 'drop_vowels', 'homoglyph')"], [`disguised = ${pyS(shortMsg(fix(F.presets['Obfuscated spam'].text), 58))}`, null]] }],
    1:[{ find:['WordTokenizer.split:def split', 'return [(w, w in self.vocab)'], val:() => '→ ' + F.presets['Obfuscated spam'].tokens.cnn_lstm_word.tokens.filter(t => !t.known).length + ' words unknown',
      py:() => [['model.tokenizer.split(disguised)[:4]', pyL(F.presets['Obfuscated spam'].tokens.cnn_lstm_word.tokens.slice(0, 4).map(t => `(${pyS(t.text)}, ${t.known ? 'True' : 'False'})`))]] }],
    2:[{ find:['BpeTokenizer.split:def split', 'return [(t, t != "[UNK]")'], val:() => '→ every piece is known',
      py:() => [[`bpe = load_classifier("results/${RUN}/models/cnn_lstm_bpe/seed0")`, null]] }] } } },

{ id:'robust', at:'all', title:'How much does disguise hurt?',
  subs:[`To measure it, a growing share of the words in all ${nf(nTest)} test messages is disguised and every model is scored again. A score (F₁) of 1 means every spam caught and no false alarm.`,
    'The whole-word network falls fast: its disguised words become <i>unknown</i>.',
    'Sub-words alone do not save it: the score falls too, for a different reason (next page).',
    'Trained on disguised copies as well, the sub-word network recovers most of the loss. Yet plain word counting, Naive Bayes, stays on top.'],
  fig(x) {
    const K = sketch(1380, 520, 111), S = stepper(K), st = F.results.strengths;
    const ax = K.axes({ x:150, y:30, w:900, h:380, xmin:0, xmax:Math.max(...st), ymin:.2, ymax:1, xt:st.map(v => [v, Math.round(v * 100) + ' %']), yt:[.4, .6, .8, 1].map(v => [v, v.toFixed(1)]), xl:'share of words disguised', yl:'score (F₁)' });
    const order = ['naive_bayes', 'cnn_lstm_word', 'cnn_lstm_bpe', 'cnn_lstm_bpe_aug'];
    order.forEach((k, i) => { const m = MK[k], c = C[m.ck], pts = V[k].robustness.map(r => [ax.X(r.strength), ax.Y(r.metrics.f1.mean)]);
      K.within(S.at(i), () => { K.poly(pts, { c, sw:2.8, rough:.6 }); pts.forEach(([px, py]) => K.mark(m.mk, px, py, c, 7)); const [lx, ly] = pts[pts.length - 1]; K.text(lx + 18, ly + 7, m.name, { a:'start', fs:21, c }); }); });
    put(x.fb, K.svg, false);
    const f = k => metric(k, .5).f1.mean;
    x.note(`At 50 % disguise: Naive Bayes ${f('naive_bayes').toFixed(2)}, whole words ${f('cnn_lstm_word').toFixed(2)}, sub-words ${f('cnn_lstm_bpe').toFixed(2)}, sub-words + disguised training ${f('cnn_lstm_bpe_aug').toFixed(2)} (mean of 3 runs).`);
    return { go(i) { S.show(i); } };
  },
  code:{ key:'robust', at:{
    0:[{ find:['attacked = {s: obfuscate_all('], val:() => `→ strengths ${pyL(F.results.strengths.map(String))}`, py:() => [['config["obfuscation"]["strengths"]', pyL(F.results.strengths.map(String))]] }],
    1:[{ find:['for strength, texts in attacked.items()', 'attacked_probs = probs if strength == 0', 'robustness.append('], val:() => `→ whole words at 50 %: F₁ ${metric('cnn_lstm_word', .5).f1.mean.toFixed(3)}`,
      py:() => { const m = metric('cnn_lstm_word', .5).f1; return [['record = reporting.load_record("results")', null], ['record["variants"]["cnn_lstm_word"]["aggregate"]["robustness"][4]["metrics"]["f1"]', `{'mean': ${m.mean}, 'std': ${m.std}, 'n': ${m.n}}`]]; } }],
    2:[{ find:[], py:() => { const m = metric('cnn_lstm_bpe', .5).f1; return [['record["variants"]["cnn_lstm_bpe"]["aggregate"]["robustness"][4]["metrics"]["f1"]', `{'mean': ${m.mean}, 'std': ${m.std}, 'n': ${m.n}}`]]; } }],
    3:[{ find:[], py:() => { const m = metric('cnn_lstm_bpe_aug', .5).f1; return [['record["variants"]["cnn_lstm_bpe_aug"]["aggregate"]["robustness"][4]["metrics"]["f1"]', `{'mean': ${m.mean}, 'std': ${m.std}, 'n': ${m.n}}`]]; } }] } } },

{ id:'errors', at:'all', title:'Which mistakes, exactly?',
  subs:[`Back to the two costs from the start. On normal text, the whole-word network makes few mistakes of either kind (${nf(nTest)} test messages).`,
    'With half the words disguised, the plain sub-word network still catches most spam, but sends many normal messages to the spam folder.'],
  fig(x) {
    const nS = DS.splits.test.spam, nH = DS.splits.test.ham, K = sketch(1380, 470, 121), S = stepper(K);
    const counts = (mk, cond) => { if (cond === 'clean') { const [[tn, fp], [fn, tp]] = X.variants[mk].confusion_seed0; return { tn, fp, fn, tp, approx:false }; }
      const m = metric(mk, .5), tp = Math.round(m.recall.mean * nS), fp = Math.round(tp * (1 / m.precision.mean - 1)); return { tp, fn:nS - tp, fp, tn:nH - fp, approx:true }; };
    const x0 = 330, y0 = 70, cw = 250, ch = 150;
    K.text(x0 + cw, 26, 'the model said', { fs:23, mute:true }); K.text(x0 + cw / 2, 58, 'inbox', { fs:23, c:C.ham }); K.text(x0 + 1.5 * cw, 58, 'spam', { fs:23, c:C.spam });
    K.text(x0 - 150, y0 + ch, 'really was', { fs:23, mute:true, rot:-90 }); K.text(x0 - 24, y0 + ch / 2 + 8, 'ham', { a:'end', fs:23, c:C.ham }); K.text(x0 - 24, y0 + 1.5 * ch + 8, 'spam', { a:'end', fs:23, c:C.spam });
    const cells = [[0, 0, 'tn', 'correct: inbox', C.ham, 'hachure'], [0, 1, 'fp', 'false alarm', C.conv, 'cross-hatch'], [1, 0, 'fn', 'missed spam', C.conv, 'cross-hatch'], [1, 1, 'tp', 'spam caught', C.spam, 'hachure']];
    cells.forEach(([i, j, , nm, col, style]) => { K.rect(x0 + j * cw + 6, y0 + i * ch + 6, cw - 12, ch - 12, { c:col, fill:col, fs:style, gap:10, fw:.9, sw:2.2 }); K.text(x0 + j * cw + cw / 2, y0 + i * ch + ch - 22, nm, { fs:21, mute:true }); });
    [['clean', 'cnn_lstm_word', 0], ['d50', 'cnn_lstm_bpe', 1]].forEach(([cond, mk, s]) => { const v = counts(mk, cond);
      K.within(S.at(s), () => {
        cells.forEach(([i, j, key]) => K.text(x0 + j * cw + cw / 2, y0 + i * ch + ch / 2 - 2, (v.approx ? '≈ ' : '') + v[key], { fs:44, cls:'n' + s }));
        K.text(1130, 150, s ? 'sub-words, 50 % disguised' : 'whole words, normal text', { fs:24, a:'start', c:s ? C.emb : C.lstm });
        K.text(1130, 200, `${v.fp} false alarm${v.fp === 1 ? '' : 's'}`, { fs:24, a:'start' }); K.text(1130, 240, `${v.fn} missed spam`, { fs:24, a:'start' });
        K.text(1130, 280, `of ${v.tp + v.fp} flagged, ${Math.round(v.tp / (v.tp + v.fp) * 100)} % are spam`, { fs:21, a:'start', mute:true }); }); });
    put(x.fb, K.svg, false);
    const v1 = counts('cnn_lstm_bpe', 'd50');
    x.note(`Under disguise the plain sub-word model raises about ${v1.fp} false alarms on ${nf(nH)} normal messages: precision ${metric('cnn_lstm_bpe', .5).precision.mean.toFixed(2)}, recall ${metric('cnn_lstm_bpe', .5).recall.mean.toFixed(2)}.`);
    const g0 = K.svg.querySelector('g[data-s="0"]');
    return { go(i) { S.show(i); g0.classList.toggle('off', i >= 1); } };
  },
  formula:{ tex:`\\text{precision} = \\frac{\\text{spam caught}}{\\text{spam caught} + \\text{false alarms}} \\qquad \\text{recall} = \\frac{\\text{spam caught}}{\\text{spam caught} + \\text{missed spam}}`,
    sub:'Precision: of the messages flagged, how many really are spam. Recall: of all spam, how much was caught. F₁ combines the two.' },
  code:{ key:'metrics', at:{
    0:[{ find:['preds = (np.asarray(probs) >= threshold)', 'precision, recall, f1, _ = precision_recall_fscore_support('], val:() => { const [[tn, fp], [fn, tp]] = X.variants.cnn_lstm_word.confusion_seed0; return `→ ${tp} caught, ${fp} false alarms, ${fn} missed`; },
      py:() => { const [[tn, fp], [fn, tp]] = X.variants.cnn_lstm_word.confusion_seed0, w = Math.max(...[tn, fp, fn, tp].map(v => String(v).length)), p = v => String(v).padStart(w); return [['confusion_matrix(labels, probs >= 0.5)', `array([[${p(tn)}, ${p(fp)}],\n       [${p(fn)}, ${p(tp)}]])`]]; } }],
    1:[{ find:['return {"accuracy": _r(accuracy_score(labels, preds)), "precision": _r(precision)'], val:() => { const m = metric('cnn_lstm_bpe', .5); return `→ precision ${m.precision.mean.toFixed(2)}, recall ${m.recall.mean.toFixed(2)}`; },
      py:() => { const m = metric('cnn_lstm_bpe', .5); return [['r = record["variants"]["cnn_lstm_bpe"]["aggregate"]["robustness"][4]["metrics"]', null], ['r["precision"]["mean"], r["recall"]["mean"]', `(${m.precision.mean}, ${m.recall.mean})`]]; } }] } } },

{ id:'practice', at:'all', title:'Which model would you use?',
  subs:[`All four models on the same ${nf(nTest)} test messages, averaged over three training runs.`,
    'On this data, the simple Naive Bayes is the most accurate, on normal and on disguised text, and trains in a fraction of a second. If a network is used, give it sub-words and disguised training examples.'],
  fig(x) {
    const cols = [['spam caught, normal text (F₁)', k => V[k].metrics.f1.mean, 'max'], ['with 50 % disguise (F₁)', k => metric(k, .5).f1.mean, 'max'], ['training time', k => X.variants[k].train_s, 'min', v => v.toFixed(2) + ' s'], ['size (numbers)', k => X.variants[k].params, null, v => v ? nf(v) : 'small']];
    const best = cols.map(([, g, m]) => m ? Math[m](...MODELS.map(r => g(r.k))) : null);
    const wrap = h('div'); wrap.style.cssText = `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${CFG.variant === 'A' ? 34 : 12}px;width:100%`;
    const tb = h('table', 'bt'), sw = m => `<svg width="34" height="16" viewBox="0 0 34 16"><line x1="1" y1="8" x2="33" y2="8" stroke="${C[m.ck]}" stroke-width="3"/></svg>`;
    tb.innerHTML = `<thead><tr><th>model</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>` +
      MODELS.map(m => `<tr><td>${sw(m)}${m.name}</td>${cols.map(([, g, , fmt], i) => `<td class="${best[i] != null && Math.abs(g(m.k) - best[i]) < 1e-9 ? 'b' : ''}">${fmt ? fmt(g(m.k)) : g(m.k).toFixed(2)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    const K = sketch(1300, 160, 131), S = stepper(K);
    K.within(S.at(1), () => { [[20, C.nb, 'use: Naive Bayes', `F₁ ${V.naive_bayes.metrics.f1.mean.toFixed(2)} normal · ${metric('naive_bayes', .5).f1.mean.toFixed(2)} at 50 % disguise · ${X.variants.naive_bayes.train_s.toFixed(2)} s`], [670, C.out, 'if a network: sub-words + disguise', `F₁ ${V.cnn_lstm_bpe_aug.metrics.f1.mean.toFixed(2)} normal · ${metric('cnn_lstm_bpe_aug', .5).f1.mean.toFixed(2)} at 50 % disguise · ${X.variants.cnn_lstm_bpe_aug.train_s.toFixed(1)} s`]].forEach(([x0, c, t, l]) => {
      K.rect(x0, 10, 610, 130, { c, fill:c, gap:10, fw:.9, sw:2.2 }); K.text(x0 + 305, 62, t, { fs:32, c }); K.text(x0 + 305, 108, l, { fs:22 }); }); });
    wrap.append(tb); x.fb.append(wrap); const kd = h('div'); kd.style.cssText = `width:100%;height:${CFG.variant === 'A' ? 170 : 120}px;display:flex`; wrap.append(kd); put(kd, K.svg, false);
    x.note(`Bigger is not better here: ${nf(PARAMS)} learned numbers do not beat word counting on short text messages.`);
    return { go(i) { S.show(i); } };
  },
  code:{ key:'robust', at:{
    0:[{ find:['for variant in config["variants"]', 'for seed in config["seeds"]', 'record["variants"][variant["name"]] = {"seeds": runs, "aggregate": aggregate(runs)}'], val:() => '→ 4 models × 3 seeds, one results.json',
      py:() => [['# every number on this page comes from one command:', null], [null, `$ uv run spamdet run configs/full.toml --report`], [null, `[${RUN}] results record: results/${RUN}/results.json`]] }] } } },
];

// ---------- the pipeline strip ----------
const STAGES = {
  nn:[['message', 'message', 'ink'], ['words', 'words', 'tok'], ['numbers', 'numbers', 'num'], ['vectors', 'vectors', 'emb'], ['patterns', 'patterns', 'conv'], ['memory', 'memory', 'lstm'], ['verdict', 'verdict', 'out']],
  nb:[['message', 'message', 'ink'], ['words', 'words', 'tok'], ['evidence', 'word weights', 'nb'], ['verdict', 'verdict', 'out']],
};
function strip(P) {
  const s = h('div', 'strip' + (P.at ? '' : ' hide')), lane = P.lane || 'nn', st = STAGES[lane], idx = st.findIndex(z => z[0] === P.at);
  s.append(h('span', 'lane', lane === 'nb' ? 'naive bayes' : 'neural network'));
  st.forEach(([k, nm, ck], i) => { if (i) s.append(h('span', 'ar'));
    const b = h('span', 'b' + (i === idx ? ' on' : (P.at === 'all' || i < idx ? ' done' : '')), nm); b.style.setProperty('--c', C[ck]); s.append(b); });
  return s;
}

// ---------- the code panel: B types the real source lines, C types console calls and outputs ----------
const codeP = { el:null, scroll:null, done:-1, page:null, queue:[], typing:false, lastAct:null };
function codeBuild(P, root) {
  if (CFG.variant === 'A') return;
  const el = h('div', 'code'), hd = h('div', 'hd'), body = h('div', 'body'), sc = h('div', 'scroll');
  const files = P.code ? [...new Set(CODE[P.code.key].map(b => b.file))].join(', ') : '';
  hd.innerHTML = CFG.variant === 'B' ? `<b>source</b><span>${esc(files) || 'no code on this page'}</span>` : `<b>python</b><span>${P.code ? 'the same steps, run on this message' : ''}</span>`;
  body.append(sc); el.append(hd, body); root.append(el);
  Object.assign(codeP, { el, scroll:sc, body, done:-1, page:P, queue:[], typing:false, lastFile:null, lastNo:null, lastAct:null });
  if (CFG.variant === 'C' && P.id !== 'why') addLine('cm', `# message = ${pyS(shortMsg(D().text, 70))}`, null, false);
}
const stageColour = P => { const lane = STAGES[P.lane || 'nn'], s = lane.find(z => z[0] === P.at); return s ? C[s[2]] : C.note; };
function findLines(key, pats) {
  const out = [];
  CODE[key].forEach(b => b.lines.forEach((l, i) => { if (pats.some(p => { const [bn, sub] = p.includes(':') && !p.startsWith('return') && /^[A-Za-z_.]+:/.test(p) ? [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)] : [null, p];
    return (!bn || b.name === bn || b.name.endsWith('.' + bn)) && l.includes(sub); })) out.push({ file:b.file, no:b.start + i, text:l }); }));
  return out;
}
function hl(s) {   // light syntax colouring for typed source
  const i = s.indexOf('  #'), code = i >= 0 ? s.slice(0, i) : s, cm = i >= 0 ? s.slice(i) : '';
  return esc(code).replace(/\b(def|return|for|in|if|else|class|import|from|self|with|not|and|or)\b/g, '<span class="k1">$1</span>') + (cm ? `<span class="cmt">${esc(cm)}</span>` : '');
}
function addLine(kind, text, no, type, colour) {
  const ln = h('div', 'ln ' + kind); if (colour) ln.style.setProperty('--c', colour);
  const num = h('span', 'no', no != null ? String(no) : ''), tx = h('span', 'tx');
  if (CFG.variant === 'B') ln.append(num); ln.append(tx);
  codeP.scroll.append(ln);
  const full = kind === 'in' ? '<span class="p">&gt;&gt;&gt; </span>' + esc(text) : kind === 'src' || kind === 'cur' ? hl(text) : esc(text);
  if (type) { codeP.queue.push({ tx, text, full, kind }); pump(); } else tx.innerHTML = full;
  keepInView(); return ln;
}
function pump() {
  if (codeP.typing || !codeP.queue.length) return;
  const it = codeP.queue.shift(); codeP.typing = true; it.tx.classList.add('caret');
  const prefix = it.kind === 'in' ? '<span class="p">&gt;&gt;&gt; </span>' : '', n = it.text.length, per = Math.max(6, Math.min(28, 700 / Math.max(1, n)));
  if (it.kind === 'out' || it.kind === 'val') { it.tx.innerHTML = it.full; it.tx.classList.remove('caret'); codeP.typing = false; keepInView(); return later(pump, 90); }
  let k = 0; const tick = () => { k = Math.min(n, k + 1); it.tx.innerHTML = prefix + esc(it.text.slice(0, k)); keepInView();
    if (k < n) later(tick, per); else { it.tx.innerHTML = it.full; it.tx.classList.remove('caret'); codeP.typing = false; later(pump, 60); } };
  tick();
}
function flushTyping() { codeP.queue.forEach(it => it.tx.innerHTML = it.full); codeP.queue = []; codeP.typing = false; codeP.scroll && codeP.scroll.querySelectorAll('.caret').forEach(e => e.classList.remove('caret')); }
function keepInView() { const b = codeP.body, s = codeP.scroll; if (!b || CFG.variant !== 'B') return; const over = s.offsetHeight - b.clientHeight; s.style.top = over > 0 ? -over + 'px' : '0'; }
function emit(entry, type) {
  if (CFG.variant === 'A' || !codeP.scroll) return;
  const P = codeP.page, d = D(), col = stageColour(P);
  codeP.scroll.querySelectorAll('.ln.cur').forEach(e => e.classList.remove('cur'));
  const made = [];
  if (CFG.variant === 'B') {
    const lines = findLines(P.code.key, entry.find || []);
    lines.forEach(L => {
      if (L.file !== codeP.lastFile) { made.push(addLine('file', L.file, null, false)); codeP.lastNo = null; codeP.lastFile = L.file; }
      else if (codeP.lastNo != null && L.no !== codeP.lastNo + 1) made.push(addLine('gap', '⋮', null, false));
      if (L.no === codeP.lastNo) return;
      const ln = addLine('src', L.text, L.no, type, col); ln.classList.add('cur'); made.push(ln); codeP.lastNo = L.no;
    });
    if (entry.val) { const ln = addLine('val', '  ' + entry.val(d), null, type, col); ln.classList.add('cur'); made.push(ln); }
  } else if (entry.py) {
    entry.py(d).forEach(([inp, out]) => { if (inp != null) { const ln = addLine('in', inp, null, type, col); ln.classList.add('cur'); made.push(ln); }
      if (out != null) out.split('\n').forEach(o => { const ln = addLine('out', o, null, type, col); ln.classList.add('cur'); made.push(ln); }); });
  }
  return made;
}
function codeTo(b, type) {
  const P = codeP.page; if (CFG.variant === 'A' || !P || !P.code) return;
  if (b < codeP.done) { const root = codeP.el.parentNode; codeP.el.remove(); codeBuild(P, root); }
  for (let i = codeP.done + 1; i <= b; i++) (P.code.at[i] || []).forEach(e => emit(e, type && i === b));
  codeP.done = Math.max(codeP.done, b);
}
function act(entry) {   // an interaction on the stage: show its code (replacing the previous interaction's lines)
  if (CFG.variant === 'A' || !codeP.page || !codeP.page.code) return;
  if (codeP.lastAct && !entry.keep) { flushTyping(); codeP.lastAct.forEach(e => e.remove()); }
  codeP.lastAct = emit(entry, true) || null; if (entry.keep) codeP.lastAct = null;
}

// ---------- page building ----------
const seen = new Set(), state = {};
let cur = Math.max(0, PAGES.findIndex(p => p.id === q.get('stage'))), beat = 0, steps = 1, view = null;
function render(keepBeat) {
  clearTimers(); flushTyping();
  const P = PAGES[cur], st = document.getElementById('stage'), pg = h('div', 'page instant'), main = h('div', 'main');
  pg.append(main); st.replaceChildren(pg); fit();
  const tb = h('button', 'tbtn', theme === 'dark' ? 'light (T)' : 'dark (T)'); tb.onclick = () => toggleTheme(); pg.append(tb);
  main.append(strip(P));
  const ml = h('div', 'msgline'); ml.innerHTML = `message <span class="q">“${esc(shortMsg(D().text, CFG.variant === 'B' ? 52 : 80))}”</span>`;
  const sel = h('select'); Object.keys(F.presets).forEach(k => sel.append(new Option(k.toLowerCase(), k, false, k === msg))); sel.onchange = () => { msg = sel.value; filt = null; sel.blur(); render(true); };
  ml.append(sel); if (P.id === 'disguise') ml.style.visibility = 'hidden'; main.append(ml);
  main.append(h('h1', 't', P.title));
  const fg = h('figure'), fb = h('div', 'figbody'), fo = h('div', 'formula'); fg.append(fb, fo); main.append(fg);
  const ctl = h('div', 'ctrl'); main.append(ctl);
  const sub = h('div', 'sub'); main.append(sub);
  codeBuild(P, pg);
  let note = '';
  const ctx = { fb, ctl, state, slider:null, note:html => { note = html; const o = sub.querySelector('.obs'); if (o) o.innerHTML = '<span class="k">Observation.</span> ' + html; }, act };
  const d = D(), subs = P.subs.map(s => typeof s === 'function' ? s(d) : s);
  const figr = P.fig(ctx) || {};
  if (P.formula) fo.innerHTML = tex(P.formula.tex, true);
  const lines = [...subs]; const obsAt = note ? lines.length : -1; if (note) lines.push('<span class="k">Observation.</span> ' + note);
  const fAt = P.formula ? lines.length : -1; if (P.formula) lines.push(P.formula.sub);
  lines.forEach((s, i) => { const e = h('div', 'gone' + (i === obsAt ? ' obs' : ''), s); sub.append(e); });
  steps = lines.length;
  view = { P, fg, fb, sub, figr, ctx, nSubs:subs.length, fAt };
  const key = P.id + '|' + msg, first = !seen.has(key);
  beat = keepBeat === true ? Math.min(beat, steps - 1) : keepBeat === 'end' ? steps - 1 : 0;
  seen.add(key);
  applyBeat(false);
  if (first && beat === 0) drawOn(fb);
  requestAnimationFrame(() => pg.classList.remove('instant'));
  bar();
}
function applyBeat(anim) {
  const v = view; if (!v) return;
  [...v.sub.children].forEach((e, i) => e.classList.toggle('gone', i !== beat));
  v.fg.classList.toggle('formula-on', beat === v.fAt);
  if (v.figr.go) v.figr.go(Math.min(beat, v.nSubs - 1), anim && beat < v.nSubs);
  codeTo(Math.min(beat, v.nSubs - 1), anim && beat < v.nSubs);
}
function next() { if (beat < steps - 1) { flushTyping(); beat++; applyBeat(true); } else if (cur < PAGES.length - 1) { cur++; render(false); } }
function prev() { if (beat > 0) { clearTimers(); flushTyping(); beat--; applyBeat(false); } else if (cur > 0) { cur--; render('end'); } }
function toggleTheme() { applyTheme(theme === 'dark' ? 'light' : 'dark'); render(true); }
function fit() { const pg = document.querySelector('.page'); if (pg) pg.style.transform = `scale(${Math.min(innerWidth / 1600, innerHeight / 900)})`; }
function bar() {
  const pb = document.getElementById('pbar'); if (!pb) return;
  const qs = `?stage=${PAGES[cur].id}&msg=${encodeURIComponent(msg)}`;
  pb.innerHTML = `<span>PROTOTYPE · round 8 · page ${cur + 1}/${PAGES.length}</span>` + [['A', 'A-stage.html', 'Stage'], ['B', 'B-source.html', 'Source beside'], ['C', 'C-console.html', 'Console below']]
    .map(([k, f, nm]) => `<a class="${k === CFG.variant ? 'on' : ''}" href="${f}${qs}">${k} · ${nm}</a>`).join('');
}

addEventListener('resize', fit);
addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT' && ['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') { cur = 0; render(false); }
  else if (e.key === 'End') { cur = PAGES.length - 1; render(false); }
  else if (e.key === 'a' || e.key === 'A') { clearTimers(); flushTyping(); beat = steps - 1; applyBeat(false); }
  else if (e.key === 'r' || e.key === 'R') { clearTimers(); flushTyping(); const b = beat; seen.delete(PAGES[cur].id + '|' + msg); render(false); drawOn(view.fb); for (let i = 1; i <= b; i++) later(() => { beat = i; applyBeat(true); }, 1100 * i); }
  else if (e.key === 'm' || e.key === 'M') { const ks = Object.keys(F.presets); msg = ks[(ks.indexOf(msg) + 1) % ks.length]; filt = null; render(true); }
  else if (e.key === 't' || e.key === 'T') toggleTheme();
  else if (e.key === '[' || e.key === ']') { const s = view && view.ctx.slider; if (s) s(e.key === ']' ? 1 : -1); }
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nobar');
}, true);
document.addEventListener('input', e => { if (e.target.type === 'range') later(() => e.target.blur(), 0); });

Promise.all(['24px "CMU Serif"', 'italic 24px "CMU Serif"', '24px "CMU Typewriter"', '24px Excalifont'].map(f => document.fonts.load(f)))
  .catch(() => {}).then(() => render(q.get('full') ? 'end' : false));
