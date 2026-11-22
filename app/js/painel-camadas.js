// painel-camadas.js — aba "Camadas": árvore dos elementos da arte (o de cima da lista fica na frente).
// Arraste qualquer camada para reordenar, colocar dentro de um grupo ou puxar para fora.
// Clique seleciona (Shift soma), 👁 mostra/esconde (Alt+clique no 👁 troca a cor estilo Photoshop),
// ▸ abre os de dentro, 📁 agrupa (Ctrl+G), 📂 desagrupa (Ctrl+Shift+G), botão direito = menu + cores.
import { S, $, esc, ouvir } from './base.js';
import { achar, caminho, raiz, visual, nomeDe } from './arte.js';
import { pag } from './doc.js';
import { selecionar, definirHover } from './selecao.js';
import { definirEdicao, visivel } from './paineis.js';
import { temTempo } from './tempo-camada.js';
import {
  mudarOrdem, alternarOculto, alternarTrava, itensDeCamada, definirMescla,
  apagarCamadas, apagados, restaurarApagados, ciclarEtiqueta, renomearCamada,
  filhosOrdenados, podeConter, soltarCamada, agruparCamadas, desagruparCamada,
  podeJuntarTextos, juntarTextos,
} from './camada-acoes.js';
import { MESCLAS, corEtiqueta } from './presets.js';
import { abrirMenu } from './menu.js';

const caixa = $('pn-camadas');
// "Embrulho" de um texto só: elemento que não tem texto próprio e tem um único elemento dentro, com texto
// (ex.: <span class="linha"><span class="cor">texto novo</span></span>). Na tela é uma coisa só; devolve o de dentro.
function unicoTexto(el) {
  if (el.dataset && el.dataset.edGrupo) return null;
  const dentro = [...el.children].filter(visual);
  if (dentro.length !== 1 || !(dentro[0].textContent || '').trim()) return null;
  for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) return null;   // tem texto próprio
  return dentro[0];
}
const abertas = new Set();                                  // caminhos com os "de dentro" à mostra
let visto = '';
let arrasto = null;                                         // { c, x0, y0, ativo, alvoC, modo, fantasma }
let pulouClique = false;                                    // evita disparar clique logo após um drag

// o que do documento aparece na lista (para não redesenhar a árvore a cada pixel de um arrasto)
function resumoDoDoc() {
  const P = pag();
  return Object.entries(P).map(([c, e]) => (c[0] === '_' ? '' :
    c + (e.apagado ? 'X' : '') + (e.oculto ? 'o' : '') + (e.kf ? 'k' : '') + (e.anim ? 'a' : '')
      + (temTempo(e) ? 't' : '') + (e.ent ? 'e' : '') + (e.trava ? 'T' : '')
      + (e.mix ? 'm' + e.mix : '') + (e.etiqueta ? 'E' + e.etiqueta : '') + (e.nome ? 'N' + e.nome : '')
      + (e.z != null ? 'z' + e.z : '') + (e.html != null ? 'h' + e.html.length : ''))).join('|')
    + '#' + (P._novos || []).map((n) => n.id + (n.nome || '') + (n.html || '').length).join(',')
    + '~' + JSON.stringify(P._mover || []) + '~' + JSON.stringify(P._ordem || {});
}

function desenhar() {
  if (!S.lib) { caixa.innerHTML = '<div class="vazio">Esta arte ainda não está ligada ao editor.</div>'; return; }
  const r = raiz();
  if (S.sel && S.sel.isConnected) {                         // deixa o selecionado à vista (seguindo o DOM real)
    for (let p = S.sel.parentElement; p && p !== r; p = p.parentElement) {
      const cp = caminho(p);
      if (cp) abertas.add(cp);
    }
  }
  const P = pag(), linhas = [];
  (function andar(el, nivel, corPai) {
    // de cima (frente visual) para baixo (trás visual), fundo sempre no fim
    const filhos = filhosOrdenados(el).reverse();
    for (let ch of filhos) {
      let c = caminho(ch);
      if (!c) continue;
      // embrulho de um texto só aparece como UMA camada: a de dentro (é a que o clique na arte seleciona).
      // O de fora só aparece se tiver edições ou estiver selecionado (chega-se a ele pelo "⬆ Bloco de fora").
      for (let d = unicoTexto(ch); d && !P[c] && !S.selPaths.includes(c); d = unicoTexto(ch)) {
        const cd = caminho(d);
        if (!cd) break;
        c = cd; ch = d;
      }
      if ((P[c] || {}).apagado || (P[c] || {}).substituido) continue;   // apagada ou substituida por split: some da lista
      const e = P[c] || {};
      const temDentro = nivel < 7 && [...ch.children].some((f) => {
        const cf = caminho(f), ef = P[cf] || {};
        return visual(f) && !ef.apagado && !ef.substituido;
      });
      const aberto = abertas.has(c);
      const corProp = e.etiqueta ? corEtiqueta(e.etiqueta) : '';
      const corAtiva = corProp || corPai || '';
      const ehGrupo = !!(ch.dataset && ch.dataset.edGrupo);
      const ehFundo = !!(ch.dataset && ch.dataset.edFundo);
      const cls = (c === S.selCaminho ? 'sel' : S.selPaths.includes(c) ? 'extra' : '')
        + (ch.tagName === 'CANVAS' || ehFundo ? ' fundo' : '')
        + (ehGrupo ? ' grupo' : '')
        + (e.oculto ? ' oculto' : '') + (e.trava ? ' travada' : '')
        + (corProp ? ' com-cor' : corPai ? ' cor-herda' : '');
      const estiloLinha = `padding-left:${8 + nivel * 14}px` + (corAtiva ? `;--etq:${corAtiva}` : '');
      linhas.push(`<div class="cam ${cls}" data-c="${esc(c)}" data-cont="${podeConter(ch) ? '1' : '0'}" style="${estiloLinha}">
        <span class="seta" data-acao="abrir">${temDentro ? (aberto ? '▾' : '▸') : ''}</span>
        <span class="olho" data-acao="olho" title="Clique: mostrar / esconder · Alt+clique: cor da camada">${e.oculto ? '◌' : '👁'}</span>
        <span class="nome">${esc(nomeDe(ch))}</span>${e.trava ? '<span class="cadeado" data-acao="trava" title="Travada: o clique na arte passa por ela. Clique aqui para destravar.">🔒</span>' : ''}${e.mix ? '<span class="tag" title="modo de mesclagem: ' + esc(e.mix) + '">◐</span>' : ''}${e.kf || e.anim || e.ent || temTempo(e) ? '<span class="tag" title="animado">🎬</span>' : ''}</div>`);
      if (temDentro && aberto) andar(ch, nivel + 1, corAtiva);
    }
  })(r, 0, '');

  const tem = S.selPaths.length > 0;
  const podeDesagrupar = !!(S.sel && podeConter(S.sel) && [...S.sel.children].some(visual));
  const podeJuntar = podeJuntarTextos();
  caixa.innerHTML = `
    <h4>Camadas <span class="botoes" style="margin:0">
      <button data-acao="agrupar" ${tem ? '' : 'disabled'} title="Agrupar selecionadas (Ctrl+G)">📁</button>
      <button data-acao="desagrupar" ${podeDesagrupar ? '' : 'disabled'} title="Desagrupar / soltar itens do bloco (Ctrl+Shift+G)">📂</button>
      <button data-acao="juntar" ${podeJuntar ? '' : 'disabled'} title="Juntar textos selecionados (ou de um grupo de textos) numa única camada">🔗</button>
      <button data-acao="frente" ${tem ? '' : 'disabled'} title="Traz para a frente">⤒</button>
      <button data-acao="tras" ${tem ? '' : 'disabled'} title="Manda para trás">⤓</button>
      <button data-acao="apagar" ${tem ? '' : 'disabled'} title="Apagar a camada selecionada (Delete)">🗑</button></span></h4>
    <label class="mescla" title="Modo de mesclagem (blend mode) da camada selecionada, como no Photoshop. Também no botão direito.">Mesclagem
      <select data-acao="mescla" ${tem ? '' : 'disabled'}>${MESCLAS.map((m) => (m === '-' ? '<option disabled>──────────</option>'
        : `<option value="${m[0]}" ${m[0] === ((P[S.selCaminho] || {}).mix || 'normal') ? 'selected' : ''}>${m[1]}</option>`)).join('')}</select></label>
    ${apagados().length ? `<p class="dica apagados">${apagados().length} apagada(s) · <a href="#" data-acao="restaurar">restaurar</a></p>` : ''}
    <p class="dica">Arraste camadas para ordenar ou entrar/sair de grupos. Alt+clique no 👁 (ou botão direito) colore a camada.</p>
    <div class="cams">${linhas.join('')}</div>`;
  const s = caixa.querySelector('.cam.sel');
  if (s) s.scrollIntoView({ block: 'nearest' });
}

ouvir(['selecao', 'doc', 'arte', 'aba', 'modo'], (lote) => {
  if (!visivel('camadas')) return;
  const agora = S.arquivo + '§' + S.pagina + '§' + S.selPaths.join(',') + '§' + resumoDoDoc();
  if (agora === visto && !lote.has('arte') && !lote.has('aba') && !lote.has('modo')) return;
  visto = agora;
  desenhar();
});

// ── arrastar e soltar camadas (ordem, entrar em grupo, sair de grupo) ──
function limparIndicadores() {
  caixa.querySelectorAll('.cam.drop-acima, .cam.drop-abaixo, .cam.drop-dentro, .cam.arrastada').forEach((n) => {
    n.classList.remove('drop-acima', 'drop-abaixo', 'drop-dentro', 'arrastada');
  });
}
function encerrarArrasto(aplicar) {
  if (!arrasto) return;
  const a = arrasto;
  arrasto = null;
  limparIndicadores();
  if (a.fantasma) a.fantasma.remove();
  document.body.classList.remove('arrastando');
  if (a.ativo) {
    pulouClique = true;
    setTimeout(() => { pulouClique = false; }, 0);
    if (aplicar && a.alvoC && a.modo) {
      if (a.modo === 'dentro') abertas.add(a.alvoC);
      soltarCamada(a.c, a.alvoC, a.modo);
    }
  }
}

caixa.addEventListener('mousedown', (ev) => {
  if (ev.button !== 0 || !S.lib) return;
  if (ev.target.closest('[data-acao]')) return;             // clique em seta, olho, cadeado ou botão do topo
  const linha = ev.target.closest('.cam');
  if (!linha) return;
  const c = linha.dataset.c, el = achar(c);
  if (!el || (el.dataset && el.dataset.edFundo)) return;
  arrasto = { c, nome: nomeDe(el), x0: ev.clientX, y0: ev.clientY, ativo: false, alvoC: null, modo: null, fantasma: null, linha };
});

addEventListener('mousemove', (ev) => {
  if (!arrasto) return;
  if (!(ev.buttons & 1)) { encerrarArrasto(false); return; }
  if (!arrasto.ativo) {
    if (Math.hypot(ev.clientX - arrasto.x0, ev.clientY - arrasto.y0) < 5) return;
    arrasto.ativo = true;
    arrasto.linha.classList.add('arrastada');
    document.body.classList.add('arrastando');
    const f = document.createElement('div');
    f.className = 'cam-fantasma';
    f.textContent = arrasto.nome;
    document.body.append(f);
    arrasto.fantasma = f;
  }
  arrasto.fantasma.style.left = (ev.clientX + 12) + 'px';
  arrasto.fantasma.style.top = (ev.clientY + 10) + 'px';

  limparIndicadores();
  arrasto.linha.classList.add('arrastada');
  arrasto.alvoC = null; arrasto.modo = null;

  const cams = caixa.querySelector('.cams');
  if (!cams) return;
  const sob = document.elementFromPoint(ev.clientX, ev.clientY);
  const alvoLinha = sob && sob.closest('#pn-camadas .cam');
  if (!alvoLinha || alvoLinha.dataset.c === arrasto.c) return;
  const alvoC = alvoLinha.dataset.c;
  const elDrag = achar(arrasto.c), elAlvo = achar(alvoC);
  if (!elDrag || !elAlvo || elDrag.contains(elAlvo)) return;

  const r = alvoLinha.getBoundingClientRect();
  const rel = (ev.clientY - r.top) / Math.max(1, r.height);
  const aceitaDentro = alvoLinha.dataset.cont === '1';
  let modo = rel < 0.28 ? 'acima' : rel > 0.72 ? 'abaixo' : (aceitaDentro ? 'dentro' : (rel < 0.5 ? 'acima' : 'abaixo'));
  alvoLinha.classList.add('drop-' + modo);
  arrasto.alvoC = alvoC;
  arrasto.modo = modo;
});

addEventListener('mouseup', () => encerrarArrasto(true));
addEventListener('keydown', (ev) => { if (arrasto && ev.key === 'Escape') { ev.preventDefault(); encerrarArrasto(false); } });

// ── cliques e menu de contexto ──
caixa.addEventListener('click', (ev) => {
  if (pulouClique) return;
  const b = ev.target.closest('[data-acao]'), linha = ev.target.closest('.cam'), acao = b && b.dataset.acao;
  if (acao === 'frente' || acao === 'tras') { mudarOrdem(acao === 'frente' ? 1 : -1); return; }
  if (acao === 'agrupar') { agruparCamadas(); return; }
  if (acao === 'desagrupar') { desagruparCamada(); return; }
  if (acao === 'juntar') { juntarTextos(); return; }
  if (acao === 'apagar') { apagarCamadas(); return; }
  if (acao === 'restaurar') { ev.preventDefault(); restaurarApagados(); return; }
  if (!linha) return;
  const c = linha.dataset.c, el = achar(c);
  if (acao === 'abrir') { if (abertas.has(c)) abertas.delete(c); else abertas.add(c); visto = ''; desenhar(); return; }
  if (!el) return;
  if (acao === 'olho') {
    if (ev.altKey) ciclarEtiqueta(c);
    else alternarOculto([c]);                               // (não mexe na seleção)
    return;
  }
  if (acao === 'trava') { alternarTrava([c]); return; }
  definirEdicao(true);
  selecionar(el, ev.shiftKey);
});
caixa.addEventListener('change', (ev) => {
  if (ev.target.matches('select[data-acao="mescla"]')) { definirMescla(ev.target.value); ev.target.blur(); }
});
caixa.addEventListener('contextmenu', (ev) => {             // botão direito numa camada
  const linha = ev.target.closest('.cam');
  if (!linha || !achar(linha.dataset.c)) return;
  ev.preventDefault();
  abrirMenu(ev.clientX, ev.clientY, itensDeCamada(linha.dataset.c));
});
caixa.addEventListener('mouseover', (ev) => {
  if (arrasto && arrasto.ativo) return;
  const linha = ev.target.closest('.cam');
  definirHover(linha ? achar(linha.dataset.c) : null);
});
caixa.addEventListener('mouseleave', () => definirHover(null));

// duplo clique no nome da camada na lista: renomeia direto ali
caixa.addEventListener('dblclick', (ev) => {
  const sp = ev.target.closest('.cam .nome');
  if (!sp) return;
  const linha = sp.closest('.cam');
  const c = linha && linha.dataset.c, el = achar(c);
  if (!el) return;
  ev.stopPropagation();
  const atualNome = nomeDe(el).replace(/^📁\s*/, '').replace(/^★\s*/, '');
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'cam-edit-nome';
  inp.value = atualNome;
  sp.replaceWith(inp);
  inp.focus();
  inp.select();
  let feito = false;
  const concluir = (salvarNome) => {
    if (feito) return;
    feito = true;
    if (salvarNome) renomearCamada(c, inp.value);
    visto = '';
    desenhar();
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); concluir(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); concluir(false); }
  });
  inp.addEventListener('blur', () => concluir(true));
});
