// seletor-cor.js — seletor de cor próprio do AFE (substitui o diálogo nativo do navegador, que falha em webviews).
// Intercepta qualquer <input type="color"> da tela e abre um painel escuro com quadrado de saturação/brilho,
// barra de matiz, código hex, conta-gotas (quando disponível), paleta rápida e cores recentes.
import { ouvir } from './base.js';
import { abrirGesto, fecharGesto } from './doc.js';

const PALETA = ['#ffffff', '#000000', '#ff3b30', '#ff4d82', '#ff9500', '#ffd73d',
  '#34c759', '#3df5ff', '#10a6ff', '#5856d6', '#d501e8', '#8a8aa0'];
const CHAVE_RECENTES = 'afe:cores';
const MAX_RECENTES = 8;

let el = null, alvo = null, inicial = '#ffffff', atual = '#ffffff';
let hsv = { h: 0, s: 1, v: 1 };
let arrasto = null;                                         // 'quad' | 'matiz' | null
let pegandoGota = false;

// ── conversões de cor ──
function normalizarHex(s) {
  const m = String(s || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return '#' + h;
}
function hexParaHsv(hex) {
  const n = parseInt((normalizarHex(hex) || '#ffffff').slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s: max ? d / max : 0, v: max };
}
function hsvParaHex(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const hex2 = (u) => Math.round((u + m) * 255).toString(16).padStart(2, '0');
  return '#' + hex2(r) + hex2(g) + hex2(b);
}

// ── cores recentes (localStorage) ──
function lerRecentes() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAVE_RECENTES) || '[]');
    return Array.isArray(raw) ? raw.map(normalizarHex).filter(Boolean).slice(0, MAX_RECENTES) : [];
  } catch { return []; }
}
function salvarRecente(hex) {
  const cor = normalizarHex(hex);
  if (!cor) return;
  try {
    const lista = [cor, ...lerRecentes().filter((c) => c !== cor)].slice(0, MAX_RECENTES);
    localStorage.setItem(CHAVE_RECENTES, JSON.stringify(lista));
  } catch { /* sem armazenamento */ }
}

// ── sincronização com a tela e com o campo original ──
function atualizarInterface(atualizarHex = true) {
  if (!el) return;
  const quad = el.querySelector('.sc-quad');
  const ponto = el.querySelector('.sc-ponto');
  const pino = el.querySelector('.sc-pino');
  const amostraAtual = el.querySelector('.sc-atual');
  const hexIn = el.querySelector('.sc-hex');
  quad.style.backgroundColor = `hsl(${hsv.h.toFixed(1)}, 100%, 50%)`;
  ponto.style.left = (hsv.s * 100).toFixed(2) + '%';
  ponto.style.top = ((1 - hsv.v) * 100).toFixed(2) + '%';
  pino.style.left = ((hsv.h / 360) * 100).toFixed(2) + '%';
  amostraAtual.style.background = atual;
  if (atualizarHex) hexIn.value = atual;
}
function aplicar(hex, atualizarHex = true) {
  if (!alvo || !alvo.isConnected) { fechar(); return; }
  atual = hex;
  alvo.value = hex;
  atualizarInterface(atualizarHex);
  alvo.dispatchEvent(new Event('input', { bubbles: true }));
}
function posicionar() {
  if (!el || !alvo) return;
  const r = alvo.getBoundingClientRect(), er = el.getBoundingClientRect();
  let x = r.left;
  let y = r.bottom + 6;
  if (y + er.height > innerHeight - 6) y = r.top - er.height - 6;
  x = Math.max(6, Math.min(x, innerWidth - er.width - 6));
  y = Math.max(6, Math.min(y, innerHeight - er.height - 6));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}

// ── arrasto do quadrado e da barra de matiz ──
function moverPorPonteiro(ev) {
  if (!el || !arrasto) return;
  if (arrasto === 'quad') {
    const r = el.querySelector('.sc-quad').getBoundingClientRect();
    hsv.s = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    hsv.v = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));
  } else if (arrasto === 'matiz') {
    const r = el.querySelector('.sc-matiz').getBoundingClientRect();
    hsv.h = Math.max(0, Math.min(359.9, ((ev.clientX - r.left) / r.width) * 360));
  }
  aplicar(hsvParaHex(hsv.h, hsv.s, hsv.v));
}
function soltarArrasto() {
  if (!arrasto) return;
  arrasto = null;
  fecharGesto();
  document.body.classList.remove('arrastando');
}

export function fechar() {
  soltarArrasto();
  if (alvo && alvo.isConnected && atual !== inicial) {
    alvo.dispatchEvent(new Event('change', { bubbles: true }));
    salvarRecente(atual);
  }
  if (el) { el.remove(); el = null; }
  alvo = null;
}

export function abrir(campo) {
  if (!campo || campo.disabled) return;
  const mesmo = alvo === campo && el;
  fechar();
  if (mesmo) return;

  alvo = campo;
  inicial = normalizarHex(campo.value) || '#ffffff';
  atual = inicial;
  hsv = hexParaHsv(atual);

  const recentes = lerRecentes();
  const temGota = typeof window.EyeDropper === 'function';
  el = document.createElement('div');
  el.className = 'seletor-cor';
  el.innerHTML = `
    <div class="sc-quad"><span class="sc-ponto"></span></div>
    <div class="sc-matiz"><span class="sc-pino"></span></div>
    <div class="sc-linha">
      <div class="sc-amostra">
        <button type="button" class="sc-orig" style="background:${inicial}" title="Voltar à cor anterior (${inicial})"></button>
        <span class="sc-atual" style="background:${atual}"></span>
      </div>
      <input type="text" class="sc-hex" maxlength="7" spellcheck="false" value="${atual}" title="Código hexadecimal da cor">
      ${temGota ? '<button type="button" class="sc-gota" title="Pegar cor da tela"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 2.5a2.1 2.1 0 0 1 0 3l-1.4 1.4 1.1 1.1-1.1 1.1-1.1-1.1-5.3 5.3-3 .7.7-3 5.3-5.3-1.1-1.1 1.1-1.1 1.1 1.1 1.4-1.4a2.1 2.1 0 0 1 3 0z"/></svg></button>' : ''}
    </div>
    <div class="sc-paleta">${PALETA.map((c) => `<button type="button" data-cor="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>
    ${recentes.length ? `<div class="sc-rec-wrap"><span class="sc-rec-rot">Recentes</span><div class="sc-recentes">${recentes.map((c) => `<button type="button" data-cor="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div></div>` : ''}`;

  document.body.append(el);
  atualizarInterface(true);
  posicionar();

  const quad = el.querySelector('.sc-quad');
  const matiz = el.querySelector('.sc-matiz');
  const hexIn = el.querySelector('.sc-hex');
  const btnOrig = el.querySelector('.sc-orig');
  const btnGota = el.querySelector('.sc-gota');

  quad.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    arrasto = 'quad';
    abrirGesto();
    document.body.classList.add('arrastando');
    moverPorPonteiro(ev);
  });
  matiz.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    arrasto = 'matiz';
    abrirGesto();
    document.body.classList.add('arrastando');
    moverPorPonteiro(ev);
  });

  btnOrig.addEventListener('click', () => {
    hsv = hexParaHsv(inicial);
    aplicar(inicial);
  });

  hexIn.addEventListener('input', () => {
    const limpo = hexIn.value.trim().replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(limpo)) return;
    const hex = '#' + limpo.toLowerCase();
    hsv = hexParaHsv(hex);
    aplicar(hex, false);
  });
  const confirmarHex = () => {
    const hex = normalizarHex(hexIn.value);
    if (hex) {
      hsv = hexParaHsv(hex);
      aplicar(hex, true);
    } else {
      hexIn.value = atual;
    }
  };
  hexIn.addEventListener('change', confirmarHex);
  hexIn.addEventListener('blur', confirmarHex);
  hexIn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); confirmarHex(); hexIn.blur(); }
  });

  if (btnGota) {
    btnGota.addEventListener('click', async () => {
      pegandoGota = true;
      try {
        const res = await new window.EyeDropper().open();
        const hex = normalizarHex(res && res.sRGBHex);
        if (hex && el && alvo && alvo.isConnected) {
          hsv = hexParaHsv(hex);
          aplicar(hex, true);
        }
      } catch { /* cancelado pelo usuário */ } finally {
        pegandoGota = false;
      }
    });
  }

  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-cor]');
    if (!b) return;
    const hex = normalizarHex(b.dataset.cor);
    if (!hex) return;
    hsv = hexParaHsv(hex);
    aplicar(hex, true);
  });
}

// ── interceptação global de <input type="color"> ──
document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (!t || t.tagName !== 'INPUT' || t.type !== 'color' || t.disabled) return;
  ev.preventDefault();
  abrir(t);
}, true);

document.addEventListener('keydown', (ev) => {
  if (el && ev.key === 'Escape') {
    ev.preventDefault();
    ev.stopPropagation();
    fechar();
    return;
  }
  const t = ev.target;
  if (t && t.tagName === 'INPUT' && t.type === 'color' && !t.disabled && (ev.key === 'Enter' || ev.key === ' ')) {
    ev.preventDefault();
    abrir(t);
  }
}, true);

document.addEventListener('mousedown', (ev) => {
  if (!el || pegandoGota) return;
  if (el.contains(ev.target) || ev.target === alvo) return;
  fechar();
}, true);

addEventListener('mousemove', (ev) => {
  if (!arrasto) return;
  if (!(ev.buttons & 1)) { soltarArrasto(); return; }
  moverPorPonteiro(ev);
});
addEventListener('mouseup', soltarArrasto);
addEventListener('resize', fechar);
addEventListener('blur', () => { if (!pegandoGota && !arrasto) fechar(); });

ouvir(['selecao', 'arte', 'aba', 'modo'], fechar);
ouvir('doc', () => { if (el && (!alvo || !alvo.isConnected)) fechar(); });
