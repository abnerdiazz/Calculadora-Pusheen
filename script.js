(() => {
'use strict';
const hadSW = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
const $ = s => document.querySelector(s);
const elMain = $('#main'), elExpr = $('#expr'), elSticker = $('#sticker');
const bMem = $('#bMem'), bAng = $('#bAng'), app = $('#app');

// ---------- estado ----------
let tokens = [];            // {t:'n',v} {t:'o',v} {t:'('} {t:')'}
let cur = '0';              // número que se ve en pantalla (texto)
let entered = true;         // cur es un operando todavía no agregado a tokens
let fresh = true;           // el siguiente dígito reemplaza a cur
let done = false;           // se acaba de presionar =
let err = false;
let exprText = '';
let second = false;
let angle = 'deg';
let mem = 0;
let lastRepeat = null;
let history = [];

const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const leer = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
mem = leer('pc_mem', 0); angle = leer('pc_ang', 'deg'); history = leer('pc_hist', []);

// ---------- matemática ----------
const cl = (x, p = 14) => isFinite(x) ? Number(x.toPrecision(p)) : x;
const toRad = v => angle === 'deg' ? v * Math.PI / 180 : v;
const fromRad = r => angle === 'deg' ? r * 180 / Math.PI : r;
const mod360 = v => ((v % 360) + 360) % 360;
const tiny = r => Math.abs(r) < 1e-15 ? 0 : r;

function gamma(z) {                       // Lanczos, para x! con decimales
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1;
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
function fact(v) {
  if (v < 0 && Number.isInteger(v)) return NaN;
  if (Number.isInteger(v)) { if (v > 170) return Infinity; let r = 1; for (let i = 2; i <= v; i++) r *= i; return r; }
  return gamma(v + 1);
}
const F = {
  sq: v => v * v, cube: v => v * v * v, inv: v => 1 / v, sqrt: v => Math.sqrt(v), cbrt: v => Math.cbrt(v),
  ln: v => Math.log(v), log10: v => Math.log10(v), log2: v => Math.log2(v),
  exp: v => Math.exp(v), tenpow: v => Math.pow(10, v), twopow: v => Math.pow(2, v), fact,
  sin: v => { if (angle === 'deg') { const m = mod360(v); if (m === 0 || m === 180) return 0; if (m === 90) return 1; if (m === 270) return -1; } return tiny(Math.sin(toRad(v))); },
  cos: v => { if (angle === 'deg') { const m = mod360(v); if (m === 90 || m === 270) return 0; if (m === 0) return 1; if (m === 180) return -1; } return tiny(Math.cos(toRad(v))); },
  tan: v => { if (angle === 'deg') { const m = mod360(v) % 180; if (m === 90) return NaN; if (m === 0) return 0; } const c = Math.cos(toRad(v)); if (Math.abs(c) < 1e-15) return NaN; return tiny(Math.sin(toRad(v)) / c); },
  asin: v => fromRad(Math.asin(v)), acos: v => fromRad(Math.acos(v)), atan: v => fromRad(Math.atan(v)),
  sinh: v => Math.sinh(v), cosh: v => Math.cosh(v), tanh: v => Math.tanh(v),
  asinh: v => Math.asinh(v), acosh: v => Math.acosh(v), atanh: v => Math.atanh(v),
};
const BIN = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b,
  '^': (a, b) => Math.pow(a, b), 'ypow': (a, b) => Math.pow(b, a),
  'root': (a, b) => (a < 0 && Number.isInteger(b) && b % 2 !== 0) ? -Math.pow(-a, 1 / b) : Math.pow(a, 1 / b),
  'log': (a, b) => Math.log(a) / Math.log(b),
};
const POWERS = new Set(['^', 'ypow', 'root', 'log']);
const SYM = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^', 'ypow': 'ʸˣ', 'root': 'ʸ√', 'log': 'logᵧ' };

function evalTokens(tk) {
  let i = 0;
  const pk = () => tk[i];
  const isO = (o) => pk() && pk().t === 'o' && o.includes(pk().v);
  function expr() { let a = term(); while (isO(['+', '-'])) { const o = tk[i++].v; a = cl(BIN[o](a, term()), 15); } return a; }
  function term() { let a = power(); while (isO(['*', '/'])) { const o = tk[i++].v; a = cl(BIN[o](a, power()), 15); } return a; }
  function power() { const a = prim(); if (pk() && pk().t === 'o' && POWERS.has(pk().v)) { const o = tk[i++].v; return cl(BIN[o](a, power()), 15); } return a; }
  function prim() {
    const t = tk[i++]; if (!t) throw 0;
    if (t.t === 'n') return t.v;
    if (t.t === '(') { const v = expr(); if (pk() && pk().t === ')') i++; return v; }
    throw 0;
  }
  const r = expr(); if (i < tk.length) throw 0; return r;
}

// ---------- formato ----------
function numToStr(n) {
  if (!isFinite(n)) return 'Error';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-9) return Number(n.toPrecision(12)).toExponential().replace('e+', 'e');
  return String(Number(n.toPrecision(12)));
}
function fmtStr(s) {
  if (s === 'Error') return s;
  let neg = s.startsWith('-'); if (neg) s = s.slice(1);
  let [m, e] = s.split('e');
  let [i, d] = m.split('.');
  i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let out = i + (d !== undefined ? '.' + d : '');
  if (e !== undefined) out += 'E' + e.replace('+', '');
  return (neg ? '-' : '') + out;
}
const value = () => { const v = parseFloat(cur); return isNaN(v) ? 0 : v; };
function tokText(t) {
  if (t.t === 'n') return t.v < 0 ? '(' + fmtStr(numToStr(t.v)).replace('-', '−') + ')' : fmtStr(numToStr(t.v));
  if (t.t === 'o') return SYM[t.v];
  return t.t;
}
const tokensText = tk => tk.map(tokText).join(' ');

// ---------- pantalla ----------
function fit() {
  const box = elMain.parentElement;
  const avail = box.clientWidth - 32;
  elMain.style.fontSize = '';
  const base = parseFloat(getComputedStyle(elMain).fontSize);
  const w = elMain.scrollWidth;
  if (w > avail) elMain.style.fontSize = Math.max(18, base * avail / w) + 'px';
}
const BTN = {};      // referencias a botones por id
function render() {
  elMain.textContent = err ? 'Error' : fmtStr(cur);
  elMain.classList.toggle('error', err);
  elExpr.innerHTML = '';
  const sp = document.createElement('span'); sp.textContent = done ? exprText : tokensText(tokens); elExpr.appendChild(sp);
  bMem.hidden = mem === 0; bAng.textContent = angle === 'deg' ? 'DEG' : 'RAD';
  const hayEntrada = !err && (cur !== '0' || (!done && tokens.length > 0)) && entered && !fresh;
  if (BTN.ac) BTN.ac.textContent = (!done && hayEntrada) ? 'C' : 'AC';
  document.querySelectorAll('.k.op').forEach(b => b.classList.remove('sel'));
  const last = tokens[tokens.length - 1];
  if (!entered && last && last.t === 'o' && BTN['o' + last.v]) BTN['o' + last.v].classList.add('sel');
  if (BTN.mr) { BTN.mr.classList.toggle('has', mem !== 0); BTN.mc.classList.toggle('has', mem !== 0); }
  fit();
}

// ---------- acciones ----------
function resetAll() { tokens = []; cur = '0'; entered = true; fresh = true; done = false; err = false; exprText = ''; }
function setErr() { err = true; cur = 'Error'; tokens = []; done = false; entered = true; fresh = true; }
function guard() { if (err) { resetAll(); } }
function pushOperand(t) {
  const l = tokens[tokens.length - 1];
  if (l && (l.t === 'n' || l.t === ')')) tokens.push({ t: 'o', v: '*' });
  tokens.push(t);
}
const opens = () => tokens.reduce((n, t) => n + (t.t === '(' ? 1 : t.t === ')' ? -1 : 0), 0);

function digit(d) {
  guard();
  if (done) resetAll();
  if (!entered || fresh) {
    cur = ''; entered = true; fresh = false;
  }
  if (cur === '0') cur = d;
  else if (cur === '-0') cur = '-' + d;
  else if (cur.replace(/[^0-9]/g, '').length < 16) cur += d;
  render();
}
function dot() {
  guard();
  if (done) resetAll();
  if (!entered || fresh) { cur = '0.'; entered = true; fresh = false; }
  else if (!cur.includes('.') && !cur.includes('e')) cur += '.';
  render();
}
function operator(o) {
  guard();
  if (done) { done = false; tokens = []; entered = true; }
  const l = tokens[tokens.length - 1];
  if (!entered) {
    if (l && l.t === 'o') { l.v = o; render(); return; }
    if (l && l.t === '(') { render(); return; }
  } else {
    pushOperand({ t: 'n', v: value() });
  }
  tokens.push({ t: 'o', v: o });
  entered = false; fresh = false;
  render();
}
function unary(name) {
  guard();
  if (done) { done = false; tokens = []; }
  const v = value(); let r;
  try { r = F[name](v); } catch (e) { r = NaN; }
  if (typeof r !== 'number' || isNaN(r) || !isFinite(r)) { setErr(); render(); return; }
  cur = numToStr(cl(r, 12)); entered = true; fresh = true;
  render();
}
function constant(v) {
  guard(); if (done) { done = false; tokens = []; }
  cur = numToStr(v); entered = true; fresh = true; render();
}
function negate() {
  guard();
  if (cur.includes('e')) { cur = /e-/.test(cur) ? cur.replace('e-', 'e') : cur.replace(/e\+?/, 'e-'); }
  else cur = cur.startsWith('-') ? cur.slice(1) : '-' + cur;
  if (!entered) { entered = true; fresh = true; }
  render();
}
function percent() {
  guard();
  if (done) { done = false; tokens = []; }
  const v = value(); let r = v / 100;
  const l = tokens[tokens.length - 1];
  if (l && l.t === 'o' && (l.v === '+' || l.v === '-') && tokens.length >= 2) {
    try { r = cl(evalTokens(tokens.slice(0, -1)) * v / 100, 14); } catch (e) {}
  }
  cur = numToStr(cl(r, 12)); entered = true; fresh = true; render();
}
function ee() {
  guard(); if (done) { done = false; tokens = []; }
  if (!entered || fresh) { if (!entered || cur === '0' || fresh) { cur = fresh && cur !== '0' ? cur : '1'; entered = true; fresh = false; } }
  if (!cur.includes('e')) cur += 'e';
  render();
}
function parenOpen() {
  guard();
  if (done) { done = false; tokens = []; entered = true; cur = '0'; fresh = true; }
  if (entered && !(cur === '0' && fresh)) pushOperand({ t: 'n', v: value() });
  const l = tokens[tokens.length - 1];
  if (l && (l.t === 'n' || l.t === ')')) tokens.push({ t: 'o', v: '*' });
  tokens.push({ t: '(' });
  entered = false; cur = '0'; fresh = true; render();
}
function parenClose() {
  guard();
  if (opens() <= 0 || done) return;
  const l = tokens[tokens.length - 1];
  if (entered) pushOperand({ t: 'n', v: value() });
  else if (l && (l.t === 'o' || l.t === '(')) tokens.push({ t: 'n', v: value() });
  tokens.push({ t: ')' });
  // valor del grupo cerrado
  let depth = 0, start = -1;
  for (let i = tokens.length - 1; i >= 0; i--) { if (tokens[i].t === ')') depth++; if (tokens[i].t === '(') { depth--; if (depth === 0) { start = i; break; } } }
  try { cur = numToStr(evalTokens(tokens.slice(start))); } catch (e) {}
  entered = false; fresh = true; render();
}
function equals() {
  guard();
  if (done) {
    if (!lastRepeat) return;
    tokens = [{ t: 'n', v: value() }, { t: 'o', v: lastRepeat.op }, { t: 'n', v: lastRepeat.n }];
  } else {
    const l = tokens[tokens.length - 1];
    if (entered) pushOperand({ t: 'n', v: value() });
    else if (l && (l.t === 'o' || l.t === '(')) tokens.push({ t: 'n', v: value() });
    for (let n = opens(); n > 0; n--) tokens.push({ t: ')' });
    if (!tokens.length) return;
  }
  exprText = tokensText(tokens) + ' =';
  let r;
  try { r = evalTokens(tokens); } catch (e) { r = NaN; }
  if (typeof r !== 'number' || isNaN(r) || !isFinite(r)) { setErr(); render(); return; }
  // repetir la última operación con =
  lastRepeat = null;
  const n = tokens.length;
  if (n >= 3 && tokens[n - 1].t === 'n' && tokens[n - 2].t === 'o') {
    let d = 0; for (let i = 0; i < n - 2; i++) { if (tokens[i].t === '(') d++; if (tokens[i].t === ')') d--; }
    if (d === 0) lastRepeat = { op: tokens[n - 2].v, n: tokens[n - 1].v };
  }
  const txt = numToStr(r);
  history.unshift({ e: exprText, r: txt }); history = history.slice(0, 60); guardar('pc_hist', history);
  tokens = []; cur = txt; entered = true; fresh = true; done = true;
  render(); celebrar();
}
function clearKey() {
  if (err) { resetAll(); render(); return; }
  if (BTN.ac && BTN.ac.textContent === 'C') { cur = '0'; entered = true; fresh = true; render(); }
  else { resetAll(); render(); }
}
function backspace() {
  if (err || done || !entered || fresh) return;
  cur = cur.slice(0, -1); if (cur === '' || cur === '-') cur = '0';
  render();
}

// ---------- memoria / modos ----------
function memory(k) {
  guard();
  if (k === 'mc') mem = 0;
  else if (k === 'm+') { mem = cl(mem + value(), 14); entered = true; fresh = true; }
  else if (k === 'm-') { mem = cl(mem - value(), 14); entered = true; fresh = true; }
  else if (k === 'mr') { if (done) { done = false; tokens = []; } cur = numToStr(mem); entered = true; fresh = true; }
  guardar('pc_mem', mem); render();
}
function setSecond(v) { second = v; BTN.sec.classList.toggle('act', second); document.querySelectorAll('.k.sc[data-b]').forEach(b => { b.innerHTML = '<span>' + (second ? b.dataset.b : b.dataset.a) + '</span>'; }); }
function toggleAngle() { angle = angle === 'deg' ? 'rad' : 'deg'; guardar('pc_ang', angle); BTN.ang.textContent = angle === 'deg' ? 'Deg' : 'Rad'; render(); }

// ---------- definición de teclas ----------
const sci = [
  [['(', () => parenOpen(), 'par'], [')', () => parenClose(), 'par'], ['mc', () => memory('mc'), 'mem'], ['m+', () => memory('m+'), 'mem'], ['m−', () => memory('m-'), 'mem'], ['mr', () => memory('mr'), 'mem']],
  [['2nd', () => setSecond(!second), 'sec'], ['x<sup>2</sup>', () => unary('sq')], ['x<sup>3</sup>', () => unary('cube')], ['x<sup>y</sup>', () => operator('^')],
    ['e<sup>x</sup>', () => second ? operator('ypow') : unary('exp'), null, 'y<sup>x</sup>'], ['10<sup>x</sup>', () => second ? unary('twopow') : unary('tenpow'), null, '2<sup>x</sup>']],
  [['<sup>1</sup>⁄<sub>x</sub>', () => unary('inv')], ['<sup>2</sup>√x', () => unary('sqrt')], ['<sup>3</sup>√x', () => unary('cbrt')], ['<sup>y</sup>√x', () => operator('root')],
    ['ln', () => second ? operator('log') : unary('ln'), null, 'log<sub>y</sub>'], ['log<sub>10</sub>', () => second ? unary('log2') : unary('log10'), null, 'log<sub>2</sub>']],
  [['x!', () => unary('fact')], ['sin', () => unary(second ? 'asin' : 'sin'), null, 'sin<sup>−1</sup>'], ['cos', () => unary(second ? 'acos' : 'cos'), null, 'cos<sup>−1</sup>'], ['tan', () => unary(second ? 'atan' : 'tan'), null, 'tan<sup>−1</sup>'],
    ['e', () => constant(Math.E)], ['EE', () => ee()]],
  [['Deg', () => toggleAngle(), 'ang'], ['sinh', () => unary(second ? 'asinh' : 'sinh'), null, 'sinh<sup>−1</sup>'], ['cosh', () => unary(second ? 'acosh' : 'cosh'), null, 'cosh<sup>−1</sup>'], ['tanh', () => unary(second ? 'atanh' : 'tanh'), null, 'tanh<sup>−1</sup>'],
    ['π', () => constant(Math.PI)], ['Rand', () => constant(Math.random())]],
];
const basic = [
  ['AC', clearKey, 'fn ac'], ['+/−', negate, 'fn'], ['%', percent, 'fn'], ['÷', () => operator('/'), 'op', 'o/'],
  ['7', () => digit('7')], ['8', () => digit('8')], ['9', () => digit('9')], ['×', () => operator('*'), 'op', 'o*'],
  ['4', () => digit('4')], ['5', () => digit('5')], ['6', () => digit('6')], ['−', () => operator('-'), 'op', 'o-'],
  ['1', () => digit('1')], ['2', () => digit('2')], ['3', () => digit('3')], ['+', () => operator('+'), 'op', 'o+'],
  ['0', () => digit('0'), 'cero'], ['.', dot], ['=', equals, 'eq'],
];
function mk(label, fn, cls, id, alt) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'k ' + (cls || '');
  b.innerHTML = '<span>' + label + '</span>'; b.addEventListener('click', () => { fn(); if (navigator.vibrate) navigator.vibrate(6); });
  if (id) BTN[id] = b; if (alt) { b.dataset.a = label; b.dataset.b = alt; }
  return b;
}
const gSci = $('#sci'), gBas = $('#basic');
sci.forEach(row => row.forEach(([l, fn, kind, alt]) => {
  const b = mk(l, fn, 'sc' + (kind === 'mem' ? ' mem' : ''), kind === 'sec' ? 'sec' : kind === 'ang' ? 'ang' : (kind === 'mem' ? l : null), alt);
  if (l === 'mc') BTN.mc = b; if (l === 'mr') BTN.mr = b;
  gSci.appendChild(b);
}));
basic.forEach(([l, fn, cls, id]) => {
  const b = mk(l, fn, cls, id); if (l === 'AC') BTN.ac = b; gBas.appendChild(b);
});
BTN.ang.textContent = angle === 'deg' ? 'Deg' : 'Rad';

// ---------- extras: historial, stickers, teclado, deslizar ----------
const hist = $('#hist'), lista = $('#histLista');
function pintarHist() {
  lista.innerHTML = '';
  if (!history.length) { const li = document.createElement('li'); li.className = 'vacio'; li.textContent = 'Aquí aparecerán sus cuentas 🐾'; lista.appendChild(li); return; }
  history.forEach(h => {
    const li = document.createElement('li');
    li.innerHTML = '<div class="he"></div><div class="hr"></div>';
    li.firstChild.textContent = h.e; li.lastChild.textContent = fmtStr(h.r);
    li.addEventListener('click', () => { resetAll(); cur = h.r; entered = true; fresh = true; render(); cerrarHist(); });
    lista.appendChild(li);
  });
}
function abrirHist() { pintarHist(); hist.classList.add('abierto'); hist.setAttribute('aria-hidden', 'false'); }
function cerrarHist() { hist.classList.remove('abierto'); hist.setAttribute('aria-hidden', 'true'); }
$('#btnHist').addEventListener('click', abrirHist);
$('#histCerrar').addEventListener('click', cerrarHist);
$('#histBorrar').addEventListener('click', () => { history = []; guardar('pc_hist', history); pintarHist(); });
$('#btnSci').addEventListener('click', () => { app.classList.toggle('sci'); guardar('pc_sci', app.classList.contains('sci')); setTimeout(fit, 50); });
if (leer('pc_sci', false)) app.classList.add('sci');

const STICKERS = ['pusheen-corazon', 'pusheen-corazon-manos', 'pusheen-patitas', 'pusheen-globos', 'pusheen-familia', 'pusheen-desayuno',
  'pusheen-cupcake', 'pusheen-pareja-corazon', 'pusheen-lentes', 'pusheen-carta', 'pusheen-regalo', 'pusheen-flores', 'pusheen-maceta'];
STICKERS.forEach(n => { const i = new Image(); i.src = `img/${n}.png`; });
let ultimoSticker = 0;
function celebrar() {
  let n; do { n = Math.floor(Math.random() * STICKERS.length); } while (n === ultimoSticker); ultimoSticker = n;
  elSticker.src = `img/${STICKERS[n]}.png`;
  elSticker.classList.remove('salta'); void elSticker.offsetWidth; elSticker.classList.add('salta');
  const r = elMain.getBoundingClientRect();
  for (let i = 0; i < 3; i++) {
    const h = document.createElement('span'); h.className = 'corazon-flota'; h.textContent = ['💗', '🐾', '💖'][i];
    h.style.left = (r.right - 30 - i * 26) + 'px'; h.style.top = (r.top - 4) + 'px'; h.style.animationDelay = (i * 0.12) + 's';
    document.body.appendChild(h); setTimeout(() => h.remove(), 1500);
  }
}

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey) return;
  const k = e.key;
  if (/^[0-9]$/.test(k)) digit(k);
  else if (k === '.' || k === ',') dot();
  else if (k === '+' || k === '-' || k === '*' || k === '/') operator(k);
  else if (k === 'x' || k === 'X') operator('*');
  else if (k === '^') operator('^');
  else if (k === 'Enter' || k === '=') { e.preventDefault(); equals(); }
  else if (k === 'Backspace') backspace();
  else if (k === 'Escape') { if (hist.classList.contains('abierto')) cerrarHist(); else { resetAll(); render(); } }
  else if (k === '%') percent();
  else if (k === '(') parenOpen();
  else if (k === ')') parenClose();
  else if (k === '!') unary('fact');
  else return;
});
// deslizar sobre la pantalla para borrar el último dígito
let sx = null;
const pan = $('#pantalla');
pan.addEventListener('pointerdown', e => { sx = e.clientX; });
pan.addEventListener('pointerup', e => { if (sx !== null && Math.abs(e.clientX - sx) > 40) backspace(); sx = null; });
addEventListener('resize', fit);
// Sin zoom ni deslizamiento (iPhone ignora user-scalable, por eso se bloquea aquí también)
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
document.addEventListener('touchmove', e => { if (!e.target.closest('#histLista')) e.preventDefault(); }, { passive: false });
document.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

render();
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  let recargado = false;                       // al salir una versión nueva, se recarga sola una vez
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (recargado || !hadSW) return; recargado = true; location.reload(); });
}
})();
