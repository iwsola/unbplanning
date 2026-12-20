'use strict';
// Meu perfil: curso, currículo e matérias já feitas.
// Na primeira vez (?inicio=1, vindo da escolha do curso) é o passo 2 de 3.

const inicio = new URLSearchParams(location.search).has('inicio');
let indice = null;
let dados = null;      // currículo carregado: {componentes, outros}
let perfil = null;     // {curso, curriculo, feitas}
let trocando = false;  // lista de cursos aberta

const normal = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const cursoDe = (id) => indice.cursos.find((c) => c.id === id);
const comps = () => Object.fromEntries((dados?.componentes || []).map((c) => [c.codigo, c]));

function salvarPerfil() {
  gravarPerfil(perfil);
  renderOndeSalva();
}

function renderOndeSalva() {
  const u = Nuvem.usuario;
  $('onde-salva').textContent = u
    ? 'Salvo automaticamente na sua conta: vale no PC e no celular.'
    : 'Salvo automaticamente neste navegador. Entre com o Google para manter o perfil em qualquer aparelho.';
}

// ---------- Curso e currículo ----------
function renderCursoResumo() {
  const caixa = $('curso-resumo');
  caixa.replaceChildren();
  const curso = perfil.curso && cursoDe(perfil.curso);
  $('trocar-curso').hidden = !!curso && !trocando;
  if (!curso) { renderCursos(); $('rotulo-curriculo').hidden = true; return; }
  caixa.append(el('div', { class: 'curso-atual' },
    el('strong', {}, nomeCurso(curso)),
    el('button', { type: 'button', class: 'botao-secundario botao-pequeno', onclick: () => {
      trocando = !trocando; renderCursoResumo(); if (trocando) $('filtro').focus();
    } }, trocando ? 'Cancelar' : 'Trocar curso')));
  if (trocando) renderCursos();
  renderCurriculos(curso);
}

function renderCursos() {
  const q = normal($('filtro').value.trim());
  const caixa = $('cursos');
  caixa.replaceChildren();
  const lista = indice.cursos.filter((c) => !q || normal(nomeCurso(c)).includes(q));
  if (!lista.length) { caixa.append(el('p', { class: 'vazio' }, 'Nenhum curso encontrado.')); return; }
  for (const c of lista) {
    const ativo = perfil.curso === c.id;
    const detalhes = [c.grau && titulo(c.grau), c.turno && titulo(c.turno), c.sede && titulo(c.sede)].filter(Boolean).join(' · ');
    caixa.append(el('button', {
      type: 'button', role: 'radio', 'aria-checked': ativo ? 'true' : 'false',
      class: `curso-cartao${ativo ? ' ativo' : ''}`, onclick: () => escolherCurso(c.id),
    }, el('strong', {}, titulo(c.nome)), el('span', {}, detalhes)));
  }
}

function escolherCurso(id) {
  const curso = cursoDe(id);
  trocando = false;
  perfil.curso = id;
  perfil.curriculo = curso.curriculos[0].id;
  salvarPerfil();
  renderCursoResumo();
  carregarCurriculo();
}

function renderCurriculos(curso) {
  const sel = $('curriculo');
  sel.replaceChildren();
  for (const r of curso.curriculos) {
    sel.append(el('option', { value: r.id }, `${r.codigo} · desde ${r.vigor || '?'}${r.ativo ? '' : ' (inativo)'}`));
  }
  if (!curso.curriculos.some((r) => r.id === perfil.curriculo)) perfil.curriculo = curso.curriculos[0].id;
  sel.value = perfil.curriculo;
  $('rotulo-curriculo').hidden = false;
  $('dica-curriculo').textContent = curso.curriculos.length > 1
    ? 'O seu currículo aparece no histórico do SIGAA. Se você mudar de currículo, troque aqui: as matérias feitas continuam marcadas.'
    : '';
}

// ---------- Matérias feitas ----------
async function carregarCurriculo() {
  dados = null;
  $('bloco-feitas').hidden = !perfil.curriculo;
  $('rodape-perfil').hidden = !perfil.curriculo;
  if (!perfil.curriculo) return;
  $('semestres').replaceChildren(el('p', { class: 'vazio' }, 'Carregando disciplinas do currículo…'));
  const id = perfil.curriculo;
  try {
    const d = await (await fetch(`dados/curriculo/${id}.json`)).json();
    if (perfil.curriculo !== id) return; // trocou no meio
    dados = d;
  } catch {
    $('semestres').replaceChildren(el('p', { class: 'vazio' }, 'Não foi possível carregar o currículo.'));
    return;
  }
  renderFeitas();
}

function marcar(codigo, feita) {
  const s = new Set(perfil.feitas);
  if (feita) s.add(codigo); else s.delete(codigo);
  if (s.size > LIMITE_FEITAS) { avisoLimite(); return; }
  perfil.feitas = [...s].sort();
  salvarPerfil();
  renderFeitas();
}
function marcarVarias(codigos, feita) {
  const s = new Set(perfil.feitas);
  codigos.forEach((c) => (feita ? s.add(c) : s.delete(c)));
  if (s.size > LIMITE_FEITAS) { avisoLimite(); return; }
  perfil.feitas = [...s].sort();
  salvarPerfil();
  renderFeitas();
}
const avisoLimite = () => { $('progresso').textContent = `Limite de ${LIMITE_FEITAS} disciplinas marcadas.`; };

// Primeiro semestre do fluxo com obrigatória ainda não feita.
function semestreSugerido() {
  if (!dados) return null;
  const feitas = new Set(perfil.feitas), cs = comps();
  const pend = dados.componentes.filter((c) => c.tipo === 'obrigatoria' && c.semestre && !cumpriu(c.codigo, feitas, cs));
  if (!pend.length) return null;
  return Math.min(...pend.map((c) => c.semestre));
}

function linhaFeita(c, feitas, cs) {
  const marcada = feitas.has(c.codigo);
  const porEquivalencia = !marcada && cumpriu(c.codigo, feitas, cs);
  const eqs = codigosDaExpressao(analisarExpressao(c.equiv));
  const nomeDe = (x) => cs[x]?.nome || dados.outros?.[x];
  const equivalentes = eqs.length ? el('span', { class: 'equivalentes' }, ' · equivale a ',
    eqs.flatMap((x, i) => [i ? (i === eqs.length - 1 ? ' ou ' : ', ') : '',
      el('span', { class: feitas.has(x) ? 'eq-feita' : null, title: nomeDe(x) ? titulo(nomeDe(x)) : null }, x, feitas.has(x) ? icone('ok', 'Você já fez') : null)])) : null;
  const id = `f-${c.codigo}`;
  return el('li', { class: `item-feita${marcada || porEquivalencia ? ' feita' : ''}` },
    el('input', { type: 'checkbox', id, checked: marcada || porEquivalencia, disabled: porEquivalencia,
      onchange: (ev) => marcar(c.codigo, ev.target.checked) }),
    el('label', { for: id },
      el('b', {}, c.codigo), ' ', titulo(c.nome),
      el('small', {}, [c.ch ? ` · ${c.ch}h` : '', porEquivalencia ? ' · cumprida por equivalência' : ''].join(''), equivalentes)));
}

function renderFeitas() {
  if (!dados) return;
  const feitas = new Set(perfil.feitas), cs = comps();
  const obrig = dados.componentes.filter((c) => c.tipo === 'obrigatoria');
  const porSem = new Map();
  for (const c of obrig) {
    const k = c.semestre || 0;
    if (!porSem.has(k)) porSem.set(k, []);
    porSem.get(k).push(c);
  }
  const caixa = $('semestres');
  caixa.replaceChildren();
  for (const [sem, lista] of [...porSem].sort((a, b) => (a[0] || 99) - (b[0] || 99))) {
    lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const feitasSem = lista.filter((c) => cumpriu(c.codigo, feitas, cs)).length;
    const todas = feitasSem === lista.length;
    const det = el('details', { class: 'semestre-feitas', open: !todas || sem === 1 ? true : null },
      el('summary', {},
        el('span', {}, sem ? `${sem}º semestre` : 'Sem semestre definido'),
        el('span', { class: `contagem${todas ? ' completo' : ''}` }, `${feitasSem}/${lista.length}`)),
      el('div', { class: 'acoes-semestre' },
        el('button', { type: 'button', class: 'botao-link', onclick: () => marcarVarias(lista.map((c) => c.codigo), !todas) },
          todas ? 'Desmarcar o semestre' : 'Marcar o semestre todo'),
        sem > 1 ? el('button', { type: 'button', class: 'botao-link', onclick: () => {
          marcarVarias(obrig.filter((c) => c.semestre && c.semestre <= sem).map((c) => c.codigo), true);
        } }, `Marcar do 1º ao ${sem}º`) : null),
      el('ul', { class: 'lista-feitas' }, lista.map((c) => linhaFeita(c, feitas, cs))));
    caixa.append(det);
  }

  renderOptativas(feitas, cs);
  $('aviso-construcao').hidden = dados.componentes.some((c) => c.requisitos_ok);

  // Disciplinas marcadas que não estão neste currículo (ex.: de um currículo anterior).
  const doCurriculo = new Set(dados.componentes.map((c) => c.codigo));
  const extras = perfil.feitas.filter((c) => !doCurriculo.has(c));
  const outras = $('outras-feitas');
  outras.replaceChildren();
  if (extras.length) {
    outras.append(el('h4', { class: 'subtitulo' }, `Fora deste currículo (${extras.length})`),
      el('p', { class: 'suave pequeno' }, 'Ficam no perfil e contam para pré-requisitos e equivalências.'),
      el('ul', { class: 'chips-feitas' }, extras.map((cod) => {
        const nome = dados.outros?.[cod];
        return el('li', { class: 'chip ok' }, el('b', {}, cod), nome ? ` ${titulo(nome)}` : '',
          el('button', { type: 'button', class: 'x', title: 'Desmarcar', 'aria-label': `Desmarcar ${cod}`, onclick: () => marcar(cod, false) }, '×'));
      })));
  }

  // Progresso.
  const feitasObrig = obrig.filter((c) => cumpriu(c.codigo, feitas, cs));
  const chFeita = dados.componentes.filter((c) => cumpriu(c.codigo, feitas, cs)).reduce((s, c) => s + (c.ch || 0), 0);
  const pct = obrig.length ? Math.round((100 * feitasObrig.length) / obrig.length) : 0;
  $('progresso').replaceChildren(
    el('span', {}, `${feitasObrig.length} de ${obrig.length} obrigatórias${chFeita ? ` · ${chFeita}h` : ''}`),
    el('span', { class: 'barra', role: 'img', 'aria-label': `${pct}% das obrigatórias` }, el('span', { style: `width:${pct}%` })));
  const sug = semestreSugerido();
  $('resumo-perfil').textContent = !perfil.feitas.length
    ? 'Nenhuma matéria marcada ainda. Se você é calouro, é só continuar.'
    : sug ? `Pelo que você marcou, a próxima obrigatória pendente é do ${sug}º semestre.`
      : 'Você marcou todas as obrigatórias do currículo. Parabéns!';
}

// Optativas do currículo: lista com filtro e a carga horária optativa já cumprida.
let optAberta = false, optJaAberta = false;
function renderOptativas(feitas, cs) {
  const opts = dados.componentes.filter((c) => c.tipo !== 'obrigatoria')
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const det = $('optativas-feitas');
  det.hidden = !opts.length;
  if (!opts.length) return;
  const marcadas = opts.filter((c) => feitas.has(c.codigo));
  const chFeita = marcadas.reduce((s, c) => s + (c.ch || 0), 0);
  const minima = curriculoAtual()?.ch_optativa || 0;
  $('contagem-opt').textContent = minima ? `${chFeita}h de ${minima}h` : `${marcadas.length} marcada${marcadas.length === 1 ? '' : 's'}`;
  $('contagem-opt').classList.toggle('completo', !!minima && chFeita >= minima);
  $('meta-opt').textContent = (minima
    ? `O currículo pede pelo menos ${minima}h de optativas. `
    : '') + `${opts.length} optativas neste currículo.`;
  if (optAberta) det.open = true;
  const q = normal($('filtro-opt-feitas').value.trim());
  const visiveis = q ? opts.filter((c) => normal(c.codigo).includes(q) || normal(c.nome).includes(q)) : opts;
  // As já feitas (marcadas ou cumpridas por equivalência) ficam escondidas numa subseção recolhida.
  const jaFeitas = visiveis.filter((c) => cumpriu(c.codigo, feitas, cs));
  const pendentes = visiveis.filter((c) => !cumpriu(c.codigo, feitas, cs));
  $('lista-opt-feitas').replaceChildren(...(pendentes.length
    ? pendentes.map((c) => linhaFeita(c, feitas, cs))
    : [el('li', { class: 'vazio' }, q
      ? (jaFeitas.length ? 'Só aparece entre as optativas já feitas.' : 'Nenhuma optativa com esse nome.')
      : 'Você já marcou todas as optativas deste currículo.')]));
  const sub = $('opt-ja-feitas');
  sub.hidden = !jaFeitas.length;
  $('contagem-opt-ja').textContent = String(jaFeitas.length);
  sub.open = optJaAberta || (!!q && jaFeitas.length > 0);
  $('lista-opt-ja-feitas').replaceChildren(...jaFeitas.map((c) => linhaFeita(c, feitas, cs)));
}
const curriculoAtual = () => cursoDe(perfil.curso)?.curriculos.find((r) => r.id === perfil.curriculo);

// Busca para marcar optativas ou qualquer disciplina pelo código.
function configurarBusca() {
  const input = $('busca-feita'), sug = $('sugestoes-feita');
  const fechar = () => { sug.hidden = true; sug.replaceChildren(); };
  const adicionar = (cod) => { marcar(cod, true); input.value = ''; fechar(); };
  input.addEventListener('input', () => {
    const q = normal(input.value.trim());
    sug.replaceChildren();
    if (q.length < 2 || !dados) { fechar(); return; }
    const feitas = new Set(perfil.feitas);
    const achados = dados.componentes
      .filter((c) => !feitas.has(c.codigo) && (normal(c.codigo).includes(q) || normal(c.nome).includes(q))).slice(0, 12);
    for (const c of achados) {
      sug.append(el('li', {}, el('button', { type: 'button', onclick: () => adicionar(c.codigo) },
        el('b', {}, c.codigo), ' ', titulo(c.nome), el('small', {}, ` · ${c.tipo === 'obrigatoria' ? `${c.semestre}º sem` : titulo(c.tipo)}`))));
    }
    const cod = input.value.trim().toUpperCase();
    if (RE_CODIGO.test(cod) && !feitas.has(cod) && !achados.some((c) => c.codigo === cod)) {
      sug.append(el('li', {}, el('button', { type: 'button', onclick: () => adicionar(cod) }, `Marcar ${cod} como feita`)));
    }
    if (!sug.children.length) sug.append(el('li', { class: 'vazio' }, 'Nada encontrado neste currículo. Digite o código (ex.: CIC0004).'));
    sug.hidden = false;
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') fechar();
    if (ev.key === 'Enter') sug.querySelector('button')?.click();
  });
  document.addEventListener('click', (ev) => { if (!input.parentElement.contains(ev.target)) fechar(); });
}

function continuar() {
  // A grade de trabalho segue o perfil e começa no semestre sugerido.
  const antigo = carregarSalvo();
  const mesmo = antigo.curriculo === perfil.curriculo;
  const semestre = semestreSugerido() || antigo.semestre || 1;
  gravarSalvo({ ...(mesmo ? antigo : {}), curso: perfil.curso, curriculo: perfil.curriculo, semestre });
  location.href = 'grade.html';
}

async function iniciar() {
  try {
    indice = await carregarIndice();
  } catch {
    $('cursos').replaceChildren(el('p', { class: 'vazio' }, 'Não foi possível carregar os cursos.'));
    return;
  }
  if (indice.ano) $('periodo').textContent = `Turmas de ${indice.ano}.${indice.periodo}`;
  const salvo = carregarSalvo();
  perfil = carregarPerfil() || { curso: null, curriculo: null, feitas: [] };
  // Vindo da escolha do curso: o perfil começa com o que foi escolhido lá.
  if (inicio && salvo.curso && cursoDe(salvo.curso) && (!perfil.curso || !perfil.curriculo)) {
    perfil.curso = salvo.curso; perfil.curriculo = salvo.curriculo;
    salvarPerfil();
  }
  if (perfil.curso && !cursoDe(perfil.curso)) { perfil.curso = null; perfil.curriculo = null; }
  if (inicio) {
    $('passo').textContent = new URLSearchParams(location.search).get('de') === 'painel' ? 'Primeiros passos' : 'Passo 2 de 3';
    $('perfil-titulo').textContent = 'O que você já fez?';
    $('perfil-intro').textContent = 'Marque as matérias em que você já foi aprovado. Isso fica no seu perfil e serve para conferir os pré-requisitos. Dá para mudar depois em “Meu perfil”.';
  }
  $('continuar').textContent = inicio ? 'Continuar para a grade →' : 'Montar minha grade →';
  $('filtro').addEventListener('input', renderCursos);
  $('curriculo').addEventListener('change', (ev) => {
    perfil.curriculo = Number(ev.target.value);
    salvarPerfil();
    carregarCurriculo();
  });
  $('continuar').addEventListener('click', continuar);
  $('optativas-feitas').addEventListener('toggle', (ev) => { if (ev.target.id === 'optativas-feitas') optAberta = ev.target.open; });
  $('opt-ja-feitas').addEventListener('toggle', (ev) => { if (!$('filtro-opt-feitas').value.trim()) optJaAberta = ev.target.open; });
  $('filtro-opt-feitas').addEventListener('input', () => renderOptativas(new Set(perfil.feitas), comps()));
  configurarBusca();
  renderOndeSalva();
  renderCursoResumo();
  carregarCurriculo();
}

// Perfil trazido da conta (outro aparelho) depois que a página abriu.
document.addEventListener('perfil-sincronizado', () => {
  if (!indice) return;
  const novo = carregarPerfil();
  if (!novo) return;
  const trocouCurriculo = novo.curriculo !== perfil.curriculo;
  perfil = { curso: novo.curso, curriculo: novo.curriculo, feitas: novo.feitas };
  renderCursoResumo();
  if (trocouCurriculo) carregarCurriculo(); else renderFeitas();
});
document.addEventListener('conta-mudou', () => { if (indice) renderOndeSalva(); });

iniciar();
