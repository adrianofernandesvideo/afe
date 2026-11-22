// texto.js — editar o texto de um elemento direto na arte (duplo clique ou botão "✎ Texto"),
// com minibarra flutuante para colorir um trecho na mesma camada ou "✂ Separar" o trecho em
// camadas independentes dentro de um grupo (ou subgrupo).
// O texto novo vira a edição "html" da camada; em item acrescentado (★) ele fica guardado no próprio item.
import { S, $, avisar, aviso, ouvir } from './base.js';
import { caminho, achar, raiz, visual } from './arte.js';
import { pag, entrada, foto, guardarFoto, editar, reaplicar, ganchos } from './doc.js';

let antes = null;                                           // foto do documento antes de digitar (para o desfazer)
let barra = null;                                           // minibarra flutuante de formatação de trecho
let ultimoRange = null;                                     // última seleção não vazia dentro do texto em edição
let spanCor = null;                                         // <span> em edição ao vivo pelo seletor de cor / tamanho
let escutandoSel = null;                                    // documento da arte onde o selectionchange está ligado
let estiloAntes = null;                                     // zIndex/position originais restaurados ao sair da edição

export const aoSeparar = [];                                // gancho para selecao.js selecionar a camada recém-separada
const SEM_TEXTO = new Set(['IMG', 'CANVAS', 'VIDEO', 'SVG', 'IFRAME', 'INPUT', 'BR', 'HR', 'PICTURE']);
const CORES_RAPIDAS = ['#3df5ff', '#10a6ff', '#ff4d82', '#d501e8', '#ffd73d', '#ffffff'];

// um grupo (📁) ou container que só agrupa várias camadas (sem texto próprio) NÃO entra em edição de texto
export function podeTexto(el) {
  if (!el || SEM_TEXTO.has(el.tagName.toUpperCase())) return false;
  if (el.dataset && el.dataset.edGrupo) return false;
  const filhosVis = [...el.children].filter(visual);
  if (filhosVis.length >= 2) {
    const temTextoDireto = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!temTextoDireto) return false;
  }
  return true;
}

// ── minibarra flutuante de trecho ──
function garantirBarra() {
  if (barra) return barra;
  barra = document.createElement('div');
  barra.id = 'barraTexto';
  barra.className = 'barra-texto';
  barra.hidden = true;
  barra.innerHTML = `
    <span class="bt-grupo">
      ${CORES_RAPIDAS.map((c) => `<button type="button" class="bt-dot" data-bt="cor" data-cor="${c}" style="background:${c}" title="Colorir trecho (${c})"></button>`).join('')}
      <input type="color" class="bt-picker" value="#3df5ff" title="Escolher outra cor para o trecho selecionado">
    </span>
    <span class="bt-sep"></span>
    <span class="bt-grupo">
      <input type="number" class="bt-fs" min="8" max="400" step="1" title="Tamanho da fonte do trecho selecionado (px)">
      <button type="button" data-bt="negrito" title="Negrito no trecho selecionado"><b>N</b></button>
      <button type="button" data-bt="italico" title="Itálico no trecho selecionado"><i>I</i></button>
    </span>
    <span class="bt-sep"></span>
    <span class="bt-grupo">
      <button type="button" data-bt="separar" title="Corta o texto em camadas independentes dentro de um grupo (ou subgrupo)">✂ Separar</button>
      <button type="button" data-bt="limpar" title="Tira a cor e o destaque do trecho selecionado">✕</button>
      <button type="button" class="bt-ok" data-bt="ok" title="Concluir edição de texto (Esc)">✓</button>
    </span>`;
  document.body.append(barra);

  // evita perder o foco/seleção dentro do iframe ao clicar nos botões da barra
  barra.addEventListener('mousedown', (ev) => {
    const picker = ev.target.closest('.bt-picker');
    if (picker) {
      spanCor = envolverTrecho();
      if (!spanCor) { ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    const fsIn = ev.target.closest('.bt-fs');
    if (fsIn) {
      spanCor = envolverTrecho();
      if (!spanCor) { ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    ev.preventDefault();
  }, true);

  barra.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-bt]');
    if (!b || !S.editTexto) return;
    const ac = b.dataset.bt;
    if (ac === 'ok') { terminarTexto(); return; }
    if (ac === 'cor') { aplicarCorTrecho(b.dataset.cor); return; }
    if (ac === 'negrito') { alternarEstiloTrecho('fontWeight', '700'); return; }
    if (ac === 'italico') { alternarEstiloTrecho('fontStyle', 'italic'); return; }
    if (ac === 'separar') { separarTrecho(); return; }
    if (ac === 'limpar') { limparTrecho(); return; }
  });

  const picker = barra.querySelector('.bt-picker');
  picker.addEventListener('input', () => {
    if (spanCor && spanCor.isConnected) spanCor.style.color = picker.value;
  });
  const fsIn = barra.querySelector('.bt-fs');
  fsIn.addEventListener('input', () => {
    const v = Math.max(8, +fsIn.value || 0);
    if (v && spanCor && spanCor.isConnected) spanCor.style.fontSize = v + 'px';
  });
  fsIn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); fsIn.blur(); if (S.editTexto) S.editTexto.focus(); }
  });
  return barra;
}

function posicionarBarra() {
  if (!barra || barra.hidden || !S.editTexto || !S.editTexto.isConnected) return;
  const mo = $('moldura').getBoundingClientRect();
  const r = S.editTexto.getBoundingClientRect();
  const br = barra.getBoundingClientRect();
  const cx = mo.left + (r.left + r.width / 2) * S.escala;
  let x = cx - br.width / 2;
  let y = mo.top + r.top * S.escala - br.height - 20;
  if (y < 8) y = mo.top + r.bottom * S.escala + 14;
  x = Math.max(8, Math.min(x, innerWidth - br.width - 8));
  y = Math.max(8, Math.min(y, innerHeight - br.height - 8));
  barra.style.left = x + 'px';
  barra.style.top = y + 'px';
}

function atualizarTamanhoBarra(elRef) {
  if (!barra || !S.w || !elRef) return;
  const fsIn = barra.querySelector('.bt-fs');
  if (!fsIn || document.activeElement === fsIn) return;
  const alvo = elRef.nodeType === 1 ? elRef : elRef.parentElement;
  if (alvo) fsIn.value = Math.round(parseFloat(S.w.getComputedStyle(alvo).fontSize) || 32);
}

function capturarSelecao() {
  if (!S.editTexto || !S.w) return;
  const sel = S.w.getSelection();
  if (!sel || !sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  if (S.editTexto.contains(r.commonAncestorContainer)) {
    atualizarTamanhoBarra(r.commonAncestorContainer);
    if (!r.collapsed) ultimoRange = r.cloneRange();
  }
}

function obterRangeAtivo() {
  if (!S.editTexto || !S.w) return null;
  const sel = S.w.getSelection();
  if (sel && sel.rangeCount) {
    const r = sel.getRangeAt(0);
    if (!r.collapsed && S.editTexto.contains(r.commonAncestorContainer)) {
      ultimoRange = r.cloneRange();
      return r;
    }
  }
  if (ultimoRange && S.editTexto.contains(ultimoRange.commonAncestorContainer) && !ultimoRange.collapsed) {
    return ultimoRange.cloneRange();
  }
  return null;
}

// envolve o trecho selecionado num <span data-ed-trecho="1"> (formatação inline dentro da mesma camada)
function envolverTrecho() {
  const r = obterRangeAtivo();
  if (!r) { aviso('selecione um trecho do texto primeiro', 'sujo', 2200); return null; }
  const txt = r.toString();
  if (!txt) return null;
  const anc = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
  if (anc && anc !== S.editTexto && anc.tagName === 'SPAN' && anc.dataset && anc.dataset.edTrecho
      && anc.textContent === txt) {
    return anc;
  }
  const span = S.d.createElement('span');
  span.dataset.edTrecho = '1';
  const frag = r.extractContents();
  span.appendChild(frag);
  r.insertNode(span);
  const novoR = S.d.createRange();
  novoR.selectNodeContents(span);
  const sel = S.w.getSelection();
  sel.removeAllRanges();
  sel.addRange(novoR);
  ultimoRange = novoR.cloneRange();
  return span;
}

export function aplicarCorTrecho(cor) {
  const span = envolverTrecho();
  if (!span) return null;
  span.style.color = cor;
  spanCor = span;
  if (barra) {
    const p = barra.querySelector('.bt-picker');
    if (p && /^#[0-9a-f]{6}$/i.test(cor)) p.value = cor;
  }
  return span;
}

function alternarEstiloTrecho(prop, valor) {
  const span = envolverTrecho();
  if (!span) return;
  const atual = span.style[prop] || S.w.getComputedStyle(span)[prop];
  const ligado = prop === 'fontWeight' ? (+atual >= 700 || atual === 'bold') : atual === valor;
  span.style[prop] = ligado ? (prop === 'fontWeight' ? '400' : 'normal') : valor;
}

function limparTrecho() {
  const r = obterRangeAtivo();
  if (!r) { aviso('selecione um trecho do texto primeiro', 'sujo', 2200); return; }
  const anc = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
  const alvo = anc && anc !== S.editTexto ? anc.closest('span[data-ed-trecho]') : null;
  if (alvo && S.editTexto.contains(alvo)) {
    const pai = alvo.parentNode;
    while (alvo.firstChild) pai.insertBefore(alvo.firstChild, alvo);
    pai.removeChild(alvo);
    pai.normalize();
    ultimoRange = null;
    spanCor = null;
    return;
  }
  const txt = r.toString();
  r.deleteContents();
  const tn = S.d.createTextNode(txt);
  r.insertNode(tn);
  const nr = S.d.createRange();
  nr.selectNodeContents(tn);
  const sel = S.w.getSelection();
  sel.removeAllRanges();
  sel.addRange(nr);
  ultimoRange = nr.cloneRange();
}

// ── ✂ Separar: corta o texto em camadas independentes (irmãs) dentro de um grupo (ou subgrupo) ──
function htmlDeFragmento(frag) {
  const tmp = S.d.createElement('div');
  tmp.appendChild(frag.cloneNode(true));
  return tmp.innerHTML;
}
function resumoTexto(s, max = 20) {
  const limpo = String(s || '').trim().replace(/\s+/g, ' ');
  return limpo.length > max ? limpo.slice(0, max - 1) + '…' : limpo;
}

export function separarTrecho() {
  const el = S.editTexto;
  if (!el) return null;
  const r = obterRangeAtivo();
  if (!r) { aviso('selecione apenas o trecho que deseja separar', 'sujo', 2400); return null; }

  const cOrig = caminho(el);
  if (!cOrig) return null;
  const d = S.d, w = S.w, rRaiz = raiz();

  // mede o pedaço antes, o selecionado e o depois usando Ranges sem alterar a arte ainda
  const rAntes = d.createRange();
  rAntes.setStart(el, 0);
  rAntes.setEnd(r.startContainer, r.startOffset);

  const rDepois = d.createRange();
  rDepois.setStart(r.endContainer, r.endOffset);
  rDepois.setEnd(el, el.childNodes.length);

  const bruto = [
    { tipo: 'antes',  range: rAntes,  html: htmlDeFragmento(rAntes.cloneContents()),  txt: rAntes.toString() },
    { tipo: 'meio',   range: r,       html: htmlDeFragmento(r.cloneContents()),       txt: r.toString() },
    { tipo: 'depois', range: rDepois, html: htmlDeFragmento(rDepois.cloneContents()), txt: rDepois.toString() },
  ].filter((p) => p.txt.trim().length > 0);

  if (bruto.length < 2) {
    aviso('selecione apenas uma parte do texto para separar em camadas', 'sujo', 2600);
    return null;
  }

  // se o elemento já estiver dentro de um grupo (📁), o novo grupo entra como SUBGRUPO dele; senão, na raiz
  const paiEl = el.parentElement;
  const emGrupo = !!(paiEl && paiEl.dataset && paiEl.dataset.edGrupo);
  const destEl = emGrupo ? paiEl : rRaiz;
  const destC = emGrupo ? caminho(paiEl) : '';
  const rDest = destEl.getBoundingClientRect();

  // restaura zIndex/position antes de medir para não herdar o z-index temporário de edição
  if (estiloAntes) {
    el.style.zIndex = estiloAntes.z;
    el.style.position = estiloAntes.pos;
    estiloAntes = null;
  }

  // mede a posição, a escala visual real e o z-index no nível da raiz (evita herdar z negativo de filho)
  const cs = w.getComputedStyle(el);
  const rEl = el.getBoundingClientRect();
  const escalaVisual = el.offsetWidth > 0 ? (rEl.width / el.offsetWidth) : 1;
  // sobe até o filho direto de destEl para pegar o z-index real no contexto de empilhamento do destino
  let ancDest = el;
  while (ancDest.parentElement && ancDest.parentElement !== destEl) ancDest = ancDest.parentElement;
  const zAnc = parseInt(w.getComputedStyle(ancDest).zIndex, 10);
  const zEl = parseInt(cs.zIndex, 10);
  const zGrupo = Math.max(5, Number.isNaN(zAnc) ? 5 : zAnc, (!emGrupo && !Number.isNaN(zEl) && zEl > 0) ? zEl : 5);

  const fsVisual = +((parseFloat(cs.fontSize) || 32) * escalaVisual).toFixed(1);
  const lsNum = parseFloat(cs.letterSpacing);
  const estBase = {
    fontFamily: cs.fontFamily,
    fontSize: fsVisual + 'px',
    fontWeight: cs.fontWeight,
    fontStyle: cs.fontStyle,
    letterSpacing: Number.isFinite(lsNum) ? (lsNum * escalaVisual).toFixed(2) + 'px' : cs.letterSpacing,
    lineHeight: cs.lineHeight === 'normal' ? 'normal' : (parseFloat(cs.lineHeight) * escalaVisual).toFixed(1) + 'px',
    textTransform: cs.textTransform,
    textAlign: cs.textAlign,
    color: cs.color,
    whiteSpace: 'pre-wrap',
  };
  if (cs.textShadow && cs.textShadow !== 'none') estBase.textShadow = cs.textShadow;

  const pecas = bruto.map((p) => {
    const b = p.range.getBoundingClientRect();
    return {
      tipo: p.tipo,
      html: p.html.replace(/^(?:&nbsp;|\s)+|(?:&nbsp;|\s)+$/g, '').trim() || p.txt.trim(),
      nome: resumoTexto(p.txt, 22),
      left: b.left - rDest.left,
      top: b.top - rDest.top,
      right: b.right - rDest.left,
      bottom: b.bottom - rDest.top,
    };
  });

  const minX = Math.round(Math.min(...pecas.map((p) => p.left)));
  const minY = Math.round(Math.min(...pecas.map((p) => p.top)));
  const maxX = Math.round(Math.max(...pecas.map((p) => p.right)));
  const maxY = Math.round(Math.max(...pecas.map((p) => p.bottom)));
  const gW = Math.max(20, maxX - minX);
  const gH = Math.max(20, maxY - minY);
  const nomeGrupo = 'Texto: ' + resumoTexto(el.textContent, 18);

  // fecha o modo contenteditable sem gravar o html intermediário (vamos gravar tudo num único passo do desfazer)
  const fotoAntes = antes;
  S.editTexto = null;
  ultimoRange = null;
  spanCor = null;
  if (barra) barra.hidden = true;
  el.removeAttribute('contenteditable');
  w.getSelection().removeAllRanges();

  const ehNovoOrig = /^#[^/]+$/.test(cOrig);
  const idOrig = ehNovoOrig ? cOrig.slice(1) : null;
  const emFluxo = cs.position !== 'absolute' && cs.position !== 'fixed';
  let idGrupo = '', idMeio = '';

  guardarFoto(fotoAntes);
  editar((P) => {
    P._novos = P._novos || [];
    P._mover = P._mover || [];
    let ng = 1;
    while (P._novos.some((x) => x.id === 'g' + ng)) ng++;
    idGrupo = 'g' + ng;
    P._novos.push({ id: idGrupo, tipo: 'grupo', nome: nomeGrupo, left: minX, top: minY, w: gW, h: gH });
    if (emGrupo && destC) {
      P._mover.push({ c: '#' + idGrupo, pai: destC, left: minX, top: minY, w: gW, h: gH });
    }
    P['#' + idGrupo] = { sig: 'div.ed-novo', z: zGrupo };

    let nt = 1;
    for (const pc of pecas) {
      while (P._novos.some((x) => x.id === 't' + nt)) nt++;
      const id = 't' + nt;
      if (pc.tipo === 'meio') idMeio = id;
      const lx = Math.round(pc.left - minX);
      const ly = Math.round(pc.top - minY);
      P._novos.push({ id, tipo: 'texto', nome: pc.nome, html: pc.html, left: lx, top: ly, est: { ...estBase } });
      P._mover.push({ c: '#' + id, pai: '#' + idGrupo, left: lx, top: ly });
    }

    // remove ou substitui o texto original (se estava em fluxo dentro de um bloco, usa substituido para não derrubar os irmãos!)
    if (idOrig) {
      P._novos = P._novos.filter((x) => x.id !== idOrig);
      delete P[cOrig];
      P._mover = P._mover.filter((m) => m.c !== cOrig);
    } else if (emFluxo) {
      entrada(cOrig, true).substituido = true;
    } else {
      entrada(cOrig, true).apagado = true;
    }
  }, { historia: false, reaplicar: true });

  const alvoSel = '#' + (idMeio || idGrupo);
  for (const fn of aoSeparar) fn(alvoSel);
  aviso(`texto separado em ${pecas.length} camadas dentro de "${nomeGrupo}"`, 'vivo', 3500);
  return alvoSel;
}

// começa a edição. px/py (opcionais): ponto do clique, para o cursor cair ali; senão vai para o fim do texto
export function iniciarTexto(el, px, py) {
  if (!S.lib || !podeTexto(el)) return;
  terminarTexto();
  S.lib.abrirTexto(el);                                     // a lib guarda o texto original e sabe que ele vai mudar
  antes = foto();
  ultimoRange = null;
  spanCor = null;
  S.editTexto = el;
  // traz o texto em edição para frente para nenhuma camada sobreposta roubar o clique/arraste
  const cs = S.w.getComputedStyle(el);
  estiloAntes = { z: el.style.zIndex, pos: el.style.position };
  if (cs.position === 'static') el.style.position = 'relative';
  el.style.zIndex = '999999';
  el.contentEditable = 'true';
  el.focus();
  const d = S.d;
  if (escutandoSel !== d) {
    escutandoSel = d;
    d.addEventListener('selectionchange', capturarSelecao);
  }
  let r = px != null && d.caretRangeFromPoint ? d.caretRangeFromPoint(px, py) : null;
  if (!r || !el.contains(r.startContainer)) { r = d.createRange(); r.selectNodeContents(el); r.collapse(false); }
  const s = S.w.getSelection();
  s.removeAllRanges(); s.addRange(r);
  const b = garantirBarra();
  b.hidden = false;
  atualizarTamanhoBarra(el);
  posicionarBarra();
  avisar('selecao');
}

export function terminarTexto() {
  const el = S.editTexto;
  if (!el) return;
  S.editTexto = null;
  ultimoRange = null;
  spanCor = null;
  if (barra) barra.hidden = true;
  if (estiloAntes) {
    el.style.zIndex = estiloAntes.z;
    el.style.position = estiloAntes.pos;
    estiloAntes = null;
  }
  el.removeAttribute('contenteditable');
  if (S.w) S.w.getSelection().removeAllRanges();
  const c = caminho(el);
  const novo = S.lib.htmlSem(el, { textos: false });        // o que foi digitado, sem os estilos postos pelo editor
  const idNovo = c && /^#[^/]+$/.test(c) ? c.slice(1) : null;
  const item = idNovo ? (pag()._novos || []).find((n) => n.id === idNovo) : null;
  let mudou = false, gravar = null;
  if (item) {
    if (item.html !== novo) { mudou = true; gravar = () => { item.html = novo; }; }
  } else if (c) {
    const orig = S.lib.htmlOriginal(el), era = entrada(c).html ?? orig;
    if (novo !== era) {
      mudou = true;
      gravar = () => { const e = entrada(c, true); if (novo === orig) delete e.html; else e.html = novo; };
    }
  }
  if (mudou) { guardarFoto(antes); editar(gravar, { historia: false, reaplicar: true }); }
  else { reaplicar(); avisar('selecao'); }                  // nada mudou: só devolve a arte ao estado normal
}

ouvir(['layout', 'modo'], posicionarBarra);
ganchos.antesDeHistorico.push(terminarTexto);
