// camada-acoes.js — as ações do dia a dia sobre camadas, num lugar só. Quem chama: a barra rápida, a lista de
// camadas e os menus do botão direito (na arte e na lista).
//   ordem (frente/trás) · esconder/mostrar · travar/destravar · mesclagem (blend mode) · cores de etiqueta ·
//   agrupar / desagrupar / mover entre grupos / arrastar para reordenar · sobOPonto(x, y) · itens de menu.
import { S, aviso } from './base.js';
import { achar, caminho, raiz, visual, nomeDe } from './arte.js';
import { pag, entrada, atual, mudar, editar, removerEdicoes } from './doc.js';
import { selecionar, paraMover } from './selecao.js';
import { iniciarTexto, podeTexto } from './texto.js';
import { abrirMenu, posicaoDoMenu } from './menu.js';
import { MESCLAS, nomeMescla, ETIQUETAS } from './presets.js';

const principalDe = (em) => (em === 'selecao' ? S.selCaminho : em[0]);
const SEM_FILHOS = new Set(['IMG', 'CANVAS', 'VIDEO', 'SVG', 'IFRAME', 'INPUT', 'BR', 'HR', 'PICTURE']);
export const podeConter = (el) => !!el && !SEM_FILHOS.has(el.tagName.toUpperCase());

// z-index efetivo de um elemento (0 quando "auto")
export function zEfetivo(el) {
  if (!el || !S.w) return 0;
  const z = parseInt(S.w.getComputedStyle(el).zIndex, 10);
  return Number.isNaN(z) ? 0 : z;
}

// filhos visuais de "pai" ordenados de TRÁS para FRENTE (fundo no início, topo visual no fim)
export function filhosOrdenados(pai) {
  const lista = [...pai.children].filter(visual).map((el, idx) => ({
    el, idx, fundo: !!(el.dataset && el.dataset.edFundo), z: zEfetivo(el),
  }));
  lista.sort((a, b) => (b.fundo - a.fundo) || (a.z - b.z) || (a.idx - b.idx));
  return lista.map((x) => x.el);
}

// a camada está travada? (ela mesma ou algum bloco em volta dela no DOM)
export function travada(c) {
  const P = pag(), r = raiz();
  let el = achar(c);
  while (el && el !== r) {
    const cam = caminho(el);
    if (cam && (P[cam] || {}).trava) return true;
    el = el.parentElement;
  }
  return !!(P[c] || {}).trava;
}

// elementos da arte embaixo do ponto (px da arte), do da frente para o de trás — só os que dá para selecionar
// (o fundo desenhado em <canvas> fica de fora: seleciona-se pela lista). comTravadas = true inclui os travados.
export function sobOPonto(x, y, comTravadas = false) {
  if (!S.d || !S.lib) return [];
  const P = pag();
  return S.d.elementsFromPoint(x, y).filter((el) => {
    if (el.tagName === 'CANVAS' || !visual(el)) return false;
    const c = caminho(el);
    return !!c && !(P[c] || {}).substituido && (comTravadas || !travada(c));
  });
}

// em: 'selecao' (padrão) ou uma lista de caminhos
export function mudarOrdem(passo, em = 'selecao') {
  return mudar((e, c, el) => { e.z = (e.z ?? (parseInt(S.w.getComputedStyle(el).zIndex) || 0)) + passo; }, { em });
}
export function alternarOculto(em = 'selecao') {
  const novo = !entrada(principalDe(em)).oculto;            // o principal decide; os outros acompanham
  return mudar((e) => { e.oculto = novo; }, { em });
}
export function alternarTrava(em = 'selecao') {
  const novo = !entrada(principalDe(em)).trava;
  const feito = mudar((e) => { e.trava = novo; }, { em });
  if (feito) aviso(novo ? 'travada: o clique na arte passa por ela (Ctrl+clique seleciona mesmo assim)' : 'destravada');
  return feito;
}

// ── cores de etiqueta (estilo Photoshop) ──
export function definirEtiqueta(cor, em = 'selecao') {
  const valida = ETIQUETAS.some((x) => x[0] === cor) ? cor : '';
  return mudar((e) => { if (valida) e.etiqueta = valida; else delete e.etiqueta; }, { em, lote: 'etiqueta' });
}
export function ciclarEtiqueta(c) {
  const atualCor = entrada(c).etiqueta || '';
  const idx = ETIQUETAS.findIndex((x) => x[0] === atualCor);
  const prox = idx + 1 < ETIQUETAS.length ? ETIQUETAS[idx + 1][0] : '';
  return definirEtiqueta(prox, [c]);
}

// ── renomear camada ──
export function renomearCamada(c, novoNome) {
  const el = achar(c);
  if (!el) return false;
  const limpo = String(novoNome || '').trim();
  const idNovo = /^#[^/]+$/.test(c) ? c.slice(1) : null;
  if (idNovo && el.dataset && el.dataset.edGrupo) {
    editar((P) => {
      const it = (P._novos || []).find((n) => n.id === idNovo);
      if (it && limpo) it.nome = limpo;
      const e = P[c];
      if (e) delete e.nome;
    }, { reaplicar: true });
    return true;
  }
  return mudar((e) => { if (limpo) e.nome = limpo; else delete e.nome; }, { em: [c], lote: 'renomear' });
}

// ── juntar textos (2+ camadas de texto selecionadas, ou um grupo de textos) ──
function resolverAlvosJuntar(caminhos = S.selPaths) {
  const r = raiz();
  if (!caminhos || !caminhos.length) return null;
  // Caso 1: um grupo selecionado (📁) que contém 2+ camadas de texto
  if (caminhos.length === 1) {
    const g = achar(caminhos[0]);
    if (g && g.dataset && g.dataset.edGrupo) {
      const filhos = filhosOrdenados(g).filter((f) => podeTexto(f) && (f.textContent || '').trim());
      if (filhos.length >= 2) {
        const paiDest = g.parentElement || r;
        return {
          itens: filhos.map((f) => ({ c: caminho(f), el: f })),
          grupoRemover: caminhos[0],
          destEl: paiDest,
          destC: paiDest === r ? '' : caminho(paiDest),
        };
      }
    }
    return null;
  }
  // Caso 2: 2+ camadas de texto selecionadas (Shift+clique)
  const itens = caminhos.map((c) => ({ c, el: achar(c) }))
    .filter((x) => x.el && podeTexto(x.el) && (x.el.textContent || '').trim());
  if (itens.length < 2) return null;
  const pais = new Set(itens.map((x) => x.el.parentElement));
  const paiUnico = pais.size === 1 ? [...pais][0] : r;
  const emGrupo = !!(paiUnico && paiUnico.dataset && paiUnico.dataset.edGrupo);
  const todosDoGrupo = emGrupo && filhosOrdenados(paiUnico).every((f) => itens.some((x) => x.el === f));
  const destEl = todosDoGrupo ? (paiUnico.parentElement || r) : (emGrupo ? paiUnico : r);
  return {
    itens,
    grupoRemover: todosDoGrupo ? caminho(paiUnico) : null,
    destEl,
    destC: destEl === r ? '' : caminho(destEl),
  };
}

export function podeJuntarTextos(caminhos = S.selPaths) {
  return !!resolverAlvosJuntar(caminhos);
}

export function juntarTextos(caminhos = S.selPaths) {
  const info = resolverAlvosJuntar(caminhos);
  if (!info) { aviso('selecione 2 ou mais camadas de texto (ou um grupo de textos) para juntar', 'sujo', 2800); return false; }
  const { itens, grupoRemover, destEl, destC } = info;
  const rDest = destEl.getBoundingClientRect();

  // mede e ordena na ordem de leitura (cima -> baixo, esquerda -> direita)
  const medidos = itens.map(({ c, el }) => {
    const b = el.getBoundingClientRect();
    const cs = S.w.getComputedStyle(el);
    return {
      c, el, cs,
      fs: parseFloat(cs.fontSize) || 32,
      left: b.left - rDest.left,
      top: b.top - rDest.top,
      html: S.lib.htmlSem(el, { textos: false }).trim(),
      txt: (el.textContent || '').trim(),
    };
  });
  const fsRef = medidos[0].fs;
  medidos.sort((a, b) => (Math.abs(a.top - b.top) < fsRef * 0.55 ? a.left - b.left : a.top - b.top));

  const base = medidos[0].cs;
  const estBase = {
    fontFamily: base.fontFamily,
    fontSize: base.fontSize,
    fontWeight: base.fontWeight,
    fontStyle: base.fontStyle,
    letterSpacing: base.letterSpacing,
    lineHeight: base.lineHeight,
    textTransform: base.textTransform,
    color: base.color,
    whiteSpace: 'pre-wrap',
  };
  if (base.textShadow && base.textShadow !== 'none') estBase.textShadow = base.textShadow;

  // monta o HTML combinado preservando cor/peso/itálico de pedaços diferentes
  let htmlFinal = '';
  for (let i = 0; i < medidos.length; i++) {
    const m = medidos[i];
    let pedaco = m.html || m.txt;
    const dif = [];
    if (m.cs.color !== base.color) dif.push(`color:${m.cs.color}`);
    if (m.cs.fontWeight !== base.fontWeight) dif.push(`font-weight:${m.cs.fontWeight}`);
    if (m.cs.fontStyle !== base.fontStyle) dif.push(`font-style:${m.cs.fontStyle}`);
    if (dif.length) pedaco = `<span data-ed-trecho="1" style="${dif.join(';')}">${pedaco}</span>`;
    if (i > 0) {
      const ant = medidos[i - 1];
      const mesmaLinha = Math.abs(m.top - ant.top) < fsRef * 0.55;
      if (!mesmaLinha) htmlFinal += '<br>';
      else if (!/\s$/.test(ant.txt) && !/^[,.;:!?)\]]/.test(m.txt)) htmlFinal += ' ';
    }
    htmlFinal += pedaco;
  }

  const minX = Math.round(Math.min(...medidos.map((m) => m.left)));
  const minY = Math.round(Math.min(...medidos.map((m) => m.top)));
  const zBase = zEfetivo(medidos[0].el);
  const textoCurto = medidos.map((m) => m.txt).join(' ').replace(/\s+/g, ' ').slice(0, 22);
  let idNovo = '';

  editar((P) => {
    P._novos = P._novos || [];
    let nt = 1;
    while (P._novos.some((x) => x.id === 't' + nt)) nt++;
    idNovo = 't' + nt;
    P._novos.push({ id: idNovo, tipo: 'texto', nome: textoCurto, html: htmlFinal, left: minX, top: minY, est: estBase });
    if (destC) {
      P._mover = P._mover || [];
      P._mover.push({ c: '#' + idNovo, pai: destC, left: minX, top: minY });
    }
    if (zBase && zBase !== 5) P['#' + idNovo] = { sig: 'div.ed-novo', z: zBase };

    // remove ou apaga as camadas que foram juntadas
    const idsRemover = new Set();
    for (const m of medidos) {
      if (eNovoCaminho(m.c)) idsRemover.add(m.c.slice(1));
      else entrada(m.c, true).apagado = true;
    }
    if (grupoRemover && eNovoCaminho(grupoRemover)) idsRemover.add(grupoRemover.slice(1));
    if (idsRemover.size) {
      P._novos = P._novos.filter((n) => !idsRemover.has(n.id));
      for (const id of idsRemover) delete P['#' + id];
      if (P._mover) P._mover = P._mover.filter((mv) => !idsRemover.has(mv.c.replace(/^#/, '')) && !idsRemover.has((mv.pai || '').replace(/^#/, '')));
      if (P._ordem) {
        for (const id of idsRemover) delete P._ordem['#' + id];
        for (const k of Object.keys(P._ordem)) P._ordem[k] = P._ordem[k].filter((x) => !idsRemover.has(x.replace(/^#/, '')));
      }
    }
  }, { reaplicar: true });

  const novoEl = achar('#' + idNovo);
  if (novoEl) selecionar(novoEl);
  aviso(`juntados ${medidos.length} textos em uma camada`);
  return '#' + idNovo;
}

// ── mover entre grupos, reordenar, agrupar e desagrupar (sem pular de posição) ──
const TAGS_BLOCO_FIXO = new Set(['IMG', 'CANVAS', 'VIDEO', 'SVG', 'IFRAME']);
function medirParaDestino(el, dest, c) {
  const rEl = el.getBoundingClientRect();
  const rDest = dest.getBoundingClientRect();
  const w = el.offsetWidth || rEl.width;
  const h = el.offsetHeight || rEl.height;
  const cs = S.w.getComputedStyle(el);
  let tx = 0, ty = 0;
  if (cs.translate && cs.translate !== 'none') {
    const p = cs.translate.split(/\s+/);
    tx = parseFloat(p[0]) || 0;
    ty = parseFloat(p[1]) || 0;
  }
  const cx = (rEl.left + rEl.width / 2) - rDest.left;
  const cy = (rEl.top + rEl.height / 2) - rDest.top;
  const ehFixo = TAGS_BLOCO_FIXO.has(el.tagName) || !(el.textContent || '').trim();
  const res = {
    left: Math.round(cx - w / 2 - tx),
    top: Math.round(cy - h / 2 - ty),
    w: ehFixo ? Math.round(w) : Math.ceil(w) + 2,
  };
  if (ehFixo) res.h = Math.round(h);
  if (!ehFixo) res.est = { color: cs.color, textAlign: cs.textAlign };
  return res;
}

function gravarMove(P, item) {
  P._mover = (P._mover || []).filter((m) => m.c !== item.c);
  P._mover.push(item);
}

// soltar camada arrastada na lista de camadas: modo = 'acima' | 'abaixo' | 'dentro'
export function soltarCamada(c, alvoC, modo) {
  if (!c || !alvoC || c === alvoC) return false;
  const el = achar(c), alvo = achar(alvoC), r = raiz();
  if (!el || !alvo || (el.dataset && el.dataset.edFundo)) return false;
  let destEl, destC;
  if (modo === 'dentro') {
    if (!podeConter(alvo)) return false;
    destEl = alvo;
    destC = alvoC;
  } else {
    destEl = alvo.parentElement;
    if (!destEl) return false;
    destC = destEl === r ? '' : caminho(destEl);
  }
  if (el === destEl || el.contains(destEl)) return false;

  const mudouPai = el.parentElement !== destEl;
  const pos = mudouPai ? medirParaDestino(el, destEl, c) : null;
  const paiAntigo = el.parentElement;
  const paiAntigoC = paiAntigo === r ? '' : caminho(paiAntigo);

  // lista atual de irmãos no destino, de TRÁS para FRENTE
  const irmaos = filhosOrdenados(destEl).map((x) => caminho(x)).filter((x) => x && x !== c);
  let ins = irmaos.length;
  if (modo !== 'dentro') {
    const idxAlvo = irmaos.indexOf(alvoC);
    ins = idxAlvo < 0 ? irmaos.length : (modo === 'acima' ? idxAlvo + 1 : idxAlvo);
  }
  irmaos.splice(ins, 0, c);

  // ajusta z-index da camada movida para bater com os vizinhos (se houver conflito)
  const abaixoC = ins > 0 ? irmaos[ins - 1] : null;
  const acimaC = ins + 1 < irmaos.length ? irmaos[ins + 1] : null;
  const abaixoEl = abaixoC ? achar(abaixoC) : null;
  const acimaEl = acimaC ? achar(acimaC) : null;
  const zAbaixo = abaixoEl && !(abaixoEl.dataset && abaixoEl.dataset.edFundo) ? zEfetivo(abaixoEl) : null;
  const zAcima = acimaEl ? zEfetivo(acimaEl) : null;
  const zAtual = zEfetivo(el);
  let zNovo = zAtual;
  if (zAbaixo != null && zNovo < zAbaixo) zNovo = zAbaixo;
  if (zAcima != null && zNovo > zAcima) zNovo = zAcima;

  editar((P) => {
    if (mudouPai) {
      gravarMove(P, { c, pai: destC, ...pos });
      if (P._ordem && P._ordem[paiAntigoC]) P._ordem[paiAntigoC] = P._ordem[paiAntigoC].filter((x) => x !== c);
    }
    P._ordem = P._ordem || {};
    P._ordem[destC] = irmaos;
    if (zNovo !== zAtual) entrada(c, true).z = zNovo;
  }, { reaplicar: true });
  return true;
}

export function tirarDoGrupo(caminhos = S.selPaths) {
  const r = raiz();
  const alvos = caminhos.filter((c) => {
    const el = achar(c);
    return el && el.parentElement && el.parentElement !== r;
  });
  if (!alvos.length) return false;
  const medidas = alvos.map((c) => {
    const el = achar(c);
    const paiAtual = el.parentElement;
    const novoPai = paiAtual.parentElement || r;
    const novoPaiC = novoPai === r ? '' : caminho(novoPai);
    const paiAntigoC = paiAtual === r ? '' : caminho(paiAtual);
    return { c, el, paiAntigoC, novoPaiC, pos: medirParaDestino(el, novoPai, c) };
  });
  editar((P) => {
    for (const m of medidas) {
      gravarMove(P, { c: m.c, pai: m.novoPaiC, ...m.pos });
      if (P._ordem && P._ordem[m.paiAntigoC]) P._ordem[m.paiAntigoC] = P._ordem[m.paiAntigoC].filter((x) => x !== m.c);
    }
  }, { reaplicar: true });
  aviso(medidas.length > 1 ? `${medidas.length} camadas soltas do grupo` : 'camada solta do grupo');
  return true;
}

export function agruparCamadas(caminhos = paraMover()) {
  const r = raiz();
  const alvos = caminhos.filter((c) => {
    const el = achar(c);
    return el && !(el.dataset && el.dataset.edFundo);
  });
  if (!alvos.length) return false;

  const rRaiz = r.getBoundingClientRect();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const dados = [];
  for (const c of alvos) {
    const el = achar(c), b = el.getBoundingClientRect();
    minX = Math.min(minX, b.left - rRaiz.left);
    minY = Math.min(minY, b.top - rRaiz.top);
    maxX = Math.max(maxX, b.right - rRaiz.left);
    maxY = Math.max(maxY, b.bottom - rRaiz.top);
    dados.push({ c, el, paiAntigoC: el.parentElement === r ? '' : caminho(el.parentElement) });
  }
  const gLeft = Math.round(minX), gTop = Math.round(minY);
  const gW = Math.max(20, Math.round(maxX - minX)), gH = Math.max(20, Math.round(maxY - minY));
  const destinoFicticio = { getBoundingClientRect: () => ({ left: rRaiz.left + gLeft, top: rRaiz.top + gTop }) };
  const moves = dados.map((d) => ({ ...d, pos: medirParaDestino(d.el, destinoFicticio, d.c) }));

  let idGrupo = '';
  editar((P) => {
    P._novos = P._novos || [];
    let n = 1;
    while (P._novos.some((x) => x.id === 'g' + n)) n++;
    idGrupo = 'g' + n;
    P._novos.push({ id: idGrupo, tipo: 'grupo', nome: 'Grupo ' + n, left: gLeft, top: gTop, w: gW, h: gH });
    for (const m of moves) {
      gravarMove(P, { c: m.c, pai: '#' + idGrupo, ...m.pos });
      if (P._ordem && P._ordem[m.paiAntigoC]) P._ordem[m.paiAntigoC] = P._ordem[m.paiAntigoC].filter((x) => x !== m.c);
    }
  }, { reaplicar: true });
  const novoEl = achar('#' + idGrupo);
  if (novoEl) selecionar(novoEl);
  aviso('grupo criado — arraste ou clique duas vezes nos itens dele');
  return '#' + idGrupo;
}

export function desagruparCamada(c = S.selCaminho) {
  const el = achar(c), r = raiz();
  if (!el || !podeConter(el)) return false;
  const filhos = filhosOrdenados(el).map((f) => ({ el: f, c: caminho(f) })).filter((x) => x.c);
  if (!filhos.length) { aviso('este bloco não tem camadas dentro', 'sujo'); return false; }
  const paiDest = el.parentElement || r;
  const paiDestC = paiDest === r ? '' : caminho(paiDest);
  const ehGrupoCriado = !!(el.dataset && el.dataset.edGrupo && el.dataset.edId);
  const idGrupo = ehGrupoCriado ? el.dataset.edId : null;
  const medidas = filhos.map((f) => ({ c: f.c, pos: medirParaDestino(f.el, paiDest, f.c) }));

  editar((P) => {
    for (const m of medidas) gravarMove(P, { c: m.c, pai: paiDestC, ...m.pos });
    if (P._ordem) delete P._ordem[c];
    if (idGrupo) {
      P._novos = (P._novos || []).filter((n) => n.id !== idGrupo);
      delete P['#' + idGrupo];
      if (P._mover) P._mover = P._mover.filter((m) => m.c !== '#' + idGrupo);
      if (P._ordem && P._ordem[paiDestC]) P._ordem[paiDestC] = P._ordem[paiDestC].filter((x) => x !== '#' + idGrupo);
    }
  }, { reaplicar: true });
  // seleciona a primeira camada solta (e soma as demais)
  selecionar(null);
  medidas.forEach((m, i) => { const f = achar(m.c); if (f) selecionar(f, i > 0); });
  aviso(ehGrupoCriado ? 'grupo desfeito' : 'camadas soltas do bloco — agora você pode esconder ou apagar só o fundo');
  return true;
}

// ── apagar ──
// Itens ★ (acrescentados) saem das edições. Elementos da ARTE ganham "apagado": somem da arte e da lista de camadas,
// mas o código da arte não muda — voltam com Ctrl+Z ou com "Restaurar apagados". Tudo num passo só do desfazer.
const eNovoCaminho = (c) => /^#[^/]+$/.test(c);
export const apagados = () => Object.entries(pag()).filter(([c, e]) => c[0] !== '_' && e && e.apagado).map(([c]) => c);
export function apagarCamadas(caminhos = S.selPaths, { confirmar = true } = {}) {
  const alvos = caminhos.filter((c) => achar(c));
  if (!alvos.length) return false;
  const nomes = alvos.slice(0, 4).map((c) => nomeDe(achar(c))).join(', ') + (alvos.length > 4 ? '…' : '');
  if (confirmar && !confirm(`Apagar ${alvos.length > 1 ? alvos.length + ' camadas' : 'a camada'} "${nomes}"?\n\n`
    + 'O código da arte não muda: dá para voltar com Ctrl+Z ou com "Restaurar apagados" (botão direito).')) return false;

  // se apagar um grupo criado, inclui os itens que estão dentro dele
  const expandidos = new Set(alvos);
  for (const c of alvos) {
    const el = achar(c);
    if (el && el.dataset && el.dataset.edGrupo) {
      for (const ch of el.querySelectorAll('*')) {
        const cc = caminho(ch);
        if (cc && visual(ch)) expandidos.add(cc);
      }
    }
  }
  const todos = [...expandidos];
  const ids = todos.filter(eNovoCaminho).map((c) => c.slice(1));
  const daArte = todos.filter((c) => !eNovoCaminho(c) && c[0] !== '#');
  selecionar(null);
  editar((P) => {
    if (ids.length) {
      for (const n of (P._novos || []).filter((x) => ids.includes(x.id))) for (const c of n.escondeu || []) if (P[c]) delete P[c].oculto;
      P._novos = (P._novos || []).filter((n) => !ids.includes(n.id));
      for (const c of Object.keys(P)) if (c[0] === '#' && ids.includes(c.slice(1).split('/')[0])) delete P[c];
      if (P._mover) P._mover = P._mover.filter((m) => !ids.includes(m.c.replace(/^#/, '')) && !ids.includes((m.pai || '').replace(/^#/, '')));
    }
    for (const c of daArte) entrada(c, true).apagado = true;
  }, { reaplicar: true });
  aviso(daArte.length ? 'apagada — Ctrl+Z desfaz, ou botão direito → Restaurar apagados' : 'apagado — Ctrl+Z desfaz', '', 5000);
  return true;
}
export function restaurarApagados() {
  const lista = apagados();
  if (!lista.length) return false;
  editar((P) => { for (const c of lista) delete P[c].apagado; }, { reaplicar: true });
  aviso(lista.length > 1 ? `${lista.length} camadas restauradas` : 'camada restaurada');
  return true;
}

// modo de mesclagem (blend mode) das camadas: v = valor do CSS ('normal' tira o campo "mix")
export function definirMescla(v, em = 'selecao') {
  return mudar((e) => { if (!v || v === 'normal') delete e.mix; else e.mix = v; }, { em, lote: 'mescla' });
}
// menu com os modos (o atual marcado). x, y = onde abrir
export function menuMescla(x, y, em = 'selecao') {
  const atualM = entrada(principalDe(em)).mix || 'normal';
  abrirMenu(x, y, [{ titulo: 'Mesclagem' }, ...MESCLAS.map((m) => (m === '-' ? '-'
    : { rotulo: m[1], marcado: m[0] === atualM, acao: () => definirMescla(m[0], em) }))]);
}

// "Voltar ao original" tira TODAS as edições das camadas: pergunta antes
export function confirmarOriginal(caminhos = S.selPaths) {
  const alvos = caminhos.filter((c) => pag()[c]);
  if (!alvos.length) return false;
  if (!confirm(`Voltar ${alvos.length > 1 ? 'as ' + alvos.length + ' camadas' : 'a camada'} ao original?\n\nTira todas as edições `
    + '(posição, tamanho, efeitos, animação…). Dá para desfazer com Ctrl+Z.')) return false;
  return removerEdicoes(alvos);
}

// itens de menu (botão direito) para a camada de caminho "c"
export function itensDeCamada(c) {
  const el = achar(c), e = entrada(c), r = raiz();
  if (!el) return [];
  const alvosCor = S.selPaths.includes(c) ? S.selPaths : [c];
  const temFilhos = podeConter(el) && [...el.children].some(visual);
  const dentroDeGrupo = el.parentElement && el.parentElement !== r;
  const alvosJuntar = S.selPaths.includes(c) ? S.selPaths : [c];
  const podeJuntar = podeJuntarTextos(alvosJuntar);
  return [
    { titulo: nomeDe(el) },
    { cores: [
      { id: '', nome: 'Sem cor', hex: '', ativo: !e.etiqueta, acao: () => definirEtiqueta('', alvosCor) },
      ...ETIQUETAS.map(([id, nome, hex]) => ({
        id, nome, hex, ativo: e.etiqueta === id, acao: () => definirEtiqueta(id, alvosCor),
      })),
    ] },
    '-',
    { rotulo: 'Trazer para a frente', acao: () => mudarOrdem(1, [c]) },
    { rotulo: 'Mandar para trás', acao: () => mudarOrdem(-1, [c]) },
    '-',
    { rotulo: 'Agrupar', atalho: 'Ctrl+G', acao: () => agruparCamadas(S.selPaths.includes(c) ? paraMover() : [c]) },
    ...(temFilhos ? [{ rotulo: 'Desagrupar / soltar itens', atalho: 'Ctrl+Shift+G', acao: () => desagruparCamada(c) }] : []),
    ...(dentroDeGrupo ? [{ rotulo: 'Tirar do grupo', dica: 'solta mantendo a posição', acao: () => tirarDoGrupo(S.selPaths.includes(c) ? S.selPaths : [c]) }] : []),
    ...(podeJuntar ? [{ rotulo: '🔗 Juntar textos', dica: 'une numa única camada', acao: () => juntarTextos(alvosJuntar) }] : []),
    '-',
    { rotulo: e.oculto ? 'Mostrar' : 'Esconder', acao: () => alternarOculto([c]) },
    { rotulo: e.trava ? 'Destravar' : 'Travar', dica: e.trava ? '' : 'o clique na arte passa por ela', acao: () => alternarTrava([c]) },
    { rotulo: 'Editar o texto', desligado: !podeTexto(el), acao: () => { selecionar(el); iniciarTexto(el); } },
    { rotulo: 'Mesclagem: ' + nomeMescla(e.mix) + '  ▸', dica: 'blend mode', acao: () => menuMescla(...posicaoDoMenu(), [c]) },
    '-',
    { rotulo: 'Voltar ao original', dica: 'tira todas as edições', desligado: !pag()[c], acao: () => confirmarOriginal([c]) },
    { rotulo: 'Apagar', atalho: 'Delete', acao: () => apagarCamadas(S.selPaths.includes(c) ? S.selPaths : [c]) },
    ...(apagados().length ? [{ rotulo: `Restaurar apagados (${apagados().length})`, acao: restaurarApagados }] : []),
  ];
}
