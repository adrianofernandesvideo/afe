// painel-texto.js — aba "Texto": fonte, tamanho, cor, peso, itálico, maiúsculas, alinhamento,
// altura da linha e espaço entre letras. Também dá acesso rápido à edição de trechos (várias cores num mesmo texto).
import { S, $, esc, r1, ouvir, soDe } from './base.js';
import { entrada, mudar } from './doc.js';
import { visivel } from './paineis.js';
import { iniciarTexto, podeTexto } from './texto.js';
import { lerCor, corCss } from './css-valores.js';

const caixa = $('pn-texto');
const MEUS = ['selecao', 'doc', 'arte', 'aba', 'modo'];
const FONTES_BASE = [
  ['Impact, "Arial Black", sans-serif', 'Impact'],
  ['"Arial Black", Arial, sans-serif', 'Arial Black'],
  ['Arial, Helvetica, sans-serif', 'Arial'],
  ['"Segoe UI", system-ui, sans-serif', 'Sistema (sans)'],
  ['Georgia, serif', 'Georgia (serifa)'],
  ['"Courier New", ui-monospace, monospace', 'Courier (mono)'],
];
const PESOS = [
  ['', 'Original'],
  ['300', 'Fino (300)'],
  ['400', 'Normal (400)'],
  ['500', 'Médio (500)'],
  ['600', 'Semi-negrito (600)'],
  ['700', 'Negrito (700)'],
  ['800', 'Extra-negrito (800)'],
  ['900', 'Black (900)'],
];

let visto = '';
const estilo = () => S.w.getComputedStyle(S.sel);
const chave = (cs, e) => [S.selCaminho, cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle,
  cs.textAlign, cs.lineHeight, cs.letterSpacing, cs.textTransform, cs.color,
  e.ff || '', e.fs ?? '', e.fw ?? '', e.fsty || '', e.ta || '', e.lh ?? '', e.ls ?? '', e.tt || ''].join('§');

// lista as fontes carregadas na própria arte (sem hardcodar nomes de nenhum projeto) + opções padrão
function fontesDaArte() {
  const achadas = [], vistas = new Set();
  const add = (val, rot) => {
    const k = rot.toLowerCase();
    if (!rot || vistas.has(k)) return;
    vistas.add(k);
    achadas.push([val, rot]);
  };
  try {
    if (S.d && S.d.fonts) {
      for (const f of S.d.fonts) {
        const limpo = String(f.family || '').replace(/^["']|["']$/g, '').trim();
        if (limpo) add(`"${limpo}", sans-serif`, limpo + ' (da arte)');
      }
    }
  } catch { /* sem FontFaceSet */ }
  // inclui também a primeira família computada do elemento selecionado, se não estiver na lista
  if (S.sel) {
    const primeira = (estilo().fontFamily || '').split(',')[0].replace(/^["']|["']$/g, '').trim();
    if (primeira && !vistas.has(primeira.toLowerCase())) add(`"${primeira}", sans-serif`, primeira);
  }
  for (const [val, rot] of FONTES_BASE) add(val, rot);
  return achadas;
}

function desenhar() {
  if (!S.sel) { caixa.innerHTML = '<div class="vazio">Selecione um texto na arte para editar a fonte.</div>'; visto = ''; return; }
  if (!podeTexto(S.sel)) { caixa.innerHTML = '<div class="vazio">Esta camada não é um texto (ex.: imagem ou canvas).</div>'; visto = ''; return; }
  const cs = estilo(), e = entrada();
  visto = chave(cs, e);

  const fs = r1(parseFloat(cs.fontSize) || 32);
  const lhPx = parseFloat(cs.lineHeight);
  const lh = e.lh != null ? +e.lh : (Number.isFinite(lhPx) && fs > 0 ? +(lhPx / fs).toFixed(2) : 1.2);
  const ls = e.ls != null ? +e.ls : r1(parseFloat(cs.letterSpacing) || 0);
  const cor = lerCor(cs.color);
  const fw = String(e.fw ?? '');
  const fsty = e.fsty || cs.fontStyle || 'normal';
  const tt = e.tt || cs.textTransform || 'none';
  const ta = e.ta || cs.textAlign || 'left';
  const fontes = fontesDaArte();
  const ffAtual = e.ff || '';
  const temCustomFf = ffAtual && !fontes.some(([v]) => v === ffAtual);
  const negritoAtivo = (+(e.fw || cs.fontWeight) >= 700) || cs.fontWeight === 'bold';

  caixa.innerHTML = `
    <div class="botoes">
      <button type="button" data-acao="editar" class="ativo" title="Abre o texto para editar e colorir apenas trechos selecionados">✎ Editar / colorir trecho</button>
    </div>
    <p class="dica">No duplo clique, selecione só uma palavra (ex.: “2 anos”) e use a barra flutuante para colorir ou separar em camada.</p>

    <h4>Fonte</h4>
    <div class="ajuste">Família
      <select data-t="ff">
        <option value="" ${!ffAtual ? 'selected' : ''}>Original da arte</option>
        ${temCustomFf ? `<option value="${esc(ffAtual)}" selected>${esc(ffAtual.split(',')[0].replace(/["']/g, ''))}</option>` : ''}
        ${fontes.map(([v, r]) => `<option value="${esc(v)}" ${v === ffAtual ? 'selected' : ''}>${esc(r)}</option>`).join('')}
      </select>
    </div>
    <div class="ajuste">Tamanho
      <input type="range" data-t="fs" data-padrao="original" min="10" max="220" step="1" value="${Math.round(fs)}" title="Tamanho da letra (duplo clique volta ao original)">
      <input type="number" data-t="fs" min="6" max="500" step="1" value="${Math.round(fs)}">
    </div>
    <div class="ajuste">Cor
      <input type="color" data-t="cor" value="${cor.cor}">
      <button type="button" class="txt-reset" data-acao="reset-cor" title="Voltar cor ao original">↺</button>
    </div>

    <h4>Peso e estilo</h4>
    <div class="ajuste">Peso
      <select data-t="fw">${PESOS.map(([v, r]) => `<option value="${v}" ${v === fw ? 'selected' : ''}>${r}</option>`).join('')}</select>
    </div>
    <div class="botoes txt-toggles">
      <button type="button" data-acao="negrito" class="${negritoAtivo ? 'ativo' : ''}" title="Negrito"><b>N</b></button>
      <button type="button" data-acao="italico" class="${fsty === 'italic' ? 'ativo' : ''}" title="Itálico"><i>I</i></button>
      <button type="button" data-acao="tt" data-v="uppercase" class="${tt === 'uppercase' ? 'ativo' : ''}" title="Tudo maiúsculo">AA</button>
      <button type="button" data-acao="tt" data-v="lowercase" class="${tt === 'lowercase' ? 'ativo' : ''}" title="Tudo minúsculo">aa</button>
      <button type="button" data-acao="tt" data-v="none" class="${e.tt === 'none' ? 'ativo' : ''}" title="Caixa normal (tira maiúsculas automáticas)">Aa</button>
    </div>

    <h4>Alinhamento</h4>
    <div class="botoes txt-toggles">
      <button type="button" data-acao="ta" data-v="left" class="${ta === 'left' || ta === 'start' ? 'ativo' : ''}" title="Alinhar à esquerda">⟸ Esq</button>
      <button type="button" data-acao="ta" data-v="center" class="${ta === 'center' ? 'ativo' : ''}" title="Centralizar">⇔ Centro</button>
      <button type="button" data-acao="ta" data-v="right" class="${ta === 'right' || ta === 'end' ? 'ativo' : ''}" title="Alinhar à direita">Dir ⟹</button>
      <button type="button" data-acao="ta" data-v="justify" class="${ta === 'justify' ? 'ativo' : ''}" title="Justificar">☰</button>
    </div>

    <h4>Espaçamento</h4>
    <div class="ajuste">Linha
      <input type="range" data-t="lh" data-padrao="original" min="0.7" max="2.4" step="0.05" value="${lh}" title="Altura da linha (duplo clique volta ao original)">
      <input type="number" data-t="lh" min="0.5" max="4" step="0.05" value="${lh}">
    </div>
    <div class="ajuste">Letras
      <input type="range" data-t="ls" data-padrao="original" min="-6" max="30" step="0.5" value="${ls}" title="Espaço entre letras em px (duplo clique volta ao original)">
      <input type="number" data-t="ls" min="-20" max="100" step="0.5" value="${ls}">
    </div>

    <div class="botoes" style="margin-top:12px">
      <button type="button" data-acao="reset-tudo" title="Remove todas as edições de fonte desta camada">↺ Voltar fonte ao original</button>
    </div>`;
}

ouvir(MEUS, (lote) => {
  if (!visivel('texto')) return;
  if (soDe(lote, MEUS, 'doc', 'texto')) return;
  if (S.sel && !lote.has('aba') && !lote.has('modo') && chave(estilo(), entrada()) === visto) return;
  desenhar();
});

caixa.addEventListener('dblclick', (ev) => {
  const t = ev.target;
  if (t.type !== 'range' || !['fs', 'lh', 'ls'].includes(t.dataset.t)) return;
  const k = t.dataset.t;
  mudar((e) => { delete e[k]; }, { em: 'principal', lote: 'texto-' + k });
  desenhar();
});

caixa.addEventListener('input', (ev) => {
  const t = ev.target, k = t.dataset.t;
  if (!k || !S.sel) return;
  const linha = t.closest('.ajuste');
  if (linha && (t.type === 'range' || t.type === 'number')) {
    linha.querySelectorAll(`[data-t="${k}"]`).forEach((x) => { if (x !== t) x.value = t.value; });
  }
  mudar((e) => {
    if (k === 'ff') { if (t.value) e.ff = t.value; else delete e.ff; }
    else if (k === 'fw') { if (t.value) e.fw = t.value; else delete e.fw; }
    else if (k === 'fs') e.fs = Math.max(6, +t.value || 16);
    else if (k === 'lh') e.lh = Math.max(0.5, +t.value || 1.2);
    else if (k === 'ls') e.ls = +t.value || 0;
    else if (k === 'cor') e.cor = corCss({ cor: t.value, a: 1 });
  }, { em: 'principal', lote: 'texto-' + k, origem: 'texto' });
  visto = chave(estilo(), entrada());
});

caixa.addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-acao]');
  if (!b || !S.sel) return;
  const ac = b.dataset.acao;
  if (ac === 'editar') { iniciarTexto(S.sel); return; }
  if (ac === 'reset-cor') {
    mudar((e) => { delete e.cor; }, { em: 'principal' });
    desenhar(); return;
  }
  if (ac === 'reset-tudo') {
    mudar((e) => { for (const k of ['ff', 'fs', 'fw', 'fsty', 'ta', 'lh', 'ls', 'tt']) delete e[k]; }, { em: 'principal' });
    desenhar(); return;
  }
  if (ac === 'negrito') {
    const cs = estilo(), eAtual = entrada();
    const era = (+(eAtual.fw || cs.fontWeight) >= 700) || cs.fontWeight === 'bold';
    mudar((e) => { e.fw = era ? '400' : '700'; }, { em: 'principal' });
    desenhar(); return;
  }
  if (ac === 'italico') {
    const cs = estilo(), eAtual = entrada();
    const era = (eAtual.fsty || cs.fontStyle) === 'italic';
    mudar((e) => { e.fsty = era ? 'normal' : 'italic'; }, { em: 'principal' });
    desenhar(); return;
  }
  if (ac === 'tt') {
    const v = b.dataset.v;
    mudar((e) => { if (e.tt === v) delete e.tt; else e.tt = v; }, { em: 'principal' });
    desenhar(); return;
  }
  if (ac === 'ta') {
    const v = b.dataset.v;
    mudar((e) => { if (e.ta === v) delete e.ta; else e.ta = v; }, { em: 'principal' });
    desenhar(); return;
  }
});
