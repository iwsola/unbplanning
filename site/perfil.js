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
  const viaHist = marcada ? infoHist?.disciplinas[c.codigo]?.via : null;
  const notaVia = viaHist?.length ? el('span', { class: 'via-historico' }, ` · cumprida por equivalência com ${viaHist.join(' e ')}, segundo o seu histórico`) : null;
  return el('li', { class: `item-feita${marcada || porEquivalencia ? ' feita' : ''}` },
    el('input', { type: 'checkbox', id, checked: marcada || porEquivalencia, disabled: porEquivalencia,
      onchange: (ev) => marcar(c.codigo, ev.target.checked) }),
    el('label', { for: id },
      el('b', {}, c.codigo), ' ', titulo(c.nome),
      el('small', {}, [c.ch ? ` · ${c.ch}h` : '', porEquivalencia ? ' · cumprida por equivalência' : ''].join(''), notaVia, equivalentes)));
}

let infoHist = null;
function renderFeitas() {
  if (!dados) return;
  infoHist = carregarInfo();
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
  // Monitorias e tutorias ficam à parte: não são disciplinas, mas contam carga horária.
  const doCurriculo = new Set(dados.componentes.map((c) => c.codigo));
  const extras = perfil.feitas.filter((c) => !doCurriculo.has(c));
  const infoDe = (cod) => infoHist?.disciplinas[cod] || null;
  const nomeExtra = (cod) => dados.outros?.[cod] || infoDe(cod)?.nome || '';
  const cumpre = (cod) => Object.entries(infoHist?.disciplinas || {}).filter(([, d]) => d.via?.includes(cod)).map(([c]) => c);
  const atividadeDe = (cod) => infoDe(cod)?.atividade || Historico.tipoAtividade(nomeExtra(cod));
  const atividades = extras.filter(atividadeDe), outrasExtras = extras.filter((c) => !atividadeDe(c));
  const chip = (cod) => {
    const nome = nomeExtra(cod), info = infoDe(cod), atv = atividadeDe(cod);
    const dica = [atv ? ROTULO_ATIVIDADE[atv] : '', info?.ch ? `${info.ch}h` : '',
      info?.grupo === 'optativa' ? 'conta como optativa' : '',
      cumpre(cod).length ? `cumpre ${cumpre(cod).join(' e ')} por equivalência` : ''].filter(Boolean).join(' · ');
    return el('li', { class: `chip ok${atv ? ' chip-atividade' : ''}` }, el('b', {}, cod), nome ? ` ${titulo(nome)}` : '',
      dica ? el('small', {}, ` · ${dica}`) : '',
      el('button', { type: 'button', class: 'x', title: 'Desmarcar', 'aria-label': `Desmarcar ${cod}`, onclick: () => marcar(cod, false) }, '×'));
  };
  const somaCh = (cods) => cods.reduce((t, c) => t + (infoDe(c)?.ch || 0), 0);
  const outras = $('outras-feitas');
  outras.replaceChildren();
  if (atividades.length) {
    const ch = somaCh(atividades);
    outras.append(el('h4', { class: 'subtitulo' }, `Monitorias e tutorias (${atividades.length}${ch ? ` · ${ch}h` : ''})`),
      el('p', { class: 'suave pequeno' }, 'Não são disciplinas: são atividades. Mesmo assim, a carga horária delas conta como optativa, do mesmo jeito que no histórico do SIGAA.'),
      el('ul', { class: 'chips-feitas' }, atividades.map(chip)));
  }
  if (outrasExtras.length) {
    const ch = somaCh(outrasExtras);
    outras.append(el('h4', { class: 'subtitulo' }, `Fora deste currículo (${outrasExtras.length}${ch ? ` · ${ch}h` : ''})`),
      el('p', { class: 'suave pequeno' }, 'Ficam no perfil e contam para pré-requisitos e equivalências.'),
      el('ul', { class: 'chips-feitas' }, outrasExtras.map(chip)));
  }

  // Quadro de carga horária do último histórico importado, como o SIGAA mostra.
  const quadro = infoHist?.cargaHoraria;
  $('ch-historico').hidden = !quadro;
  if (quadro) {
    const { exigido: e, integralizado: i } = quadro;
    const partes = [`obrigatórias ${i.obrigatoria}h de ${e.obrigatoria}h`, `optativas ${i.optativa}h de ${e.optativa}h`];
    if (e.complementar) partes.push(`complementares ${i.complementar}h de ${e.complementar}h`);
    partes.push(`total ${i.total}h de ${e.total}h`);
    const data = infoHist.importadoEm ? ` (importado em ${new Date(infoHist.importadoEm).toLocaleDateString('pt-BR')})` : '';
    $('ch-historico').textContent = `Pelo seu histórico do SIGAA${data}: ${partes.join(' · ')}.`;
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
  renderAlertas();
  if (abrirAoCarregar) { abrirAoCarregar = false; abrirHistorico(); }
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
  // Eletivas, monitorias e tutorias de fora do currículo somam nas optativas, como no histórico.
  const doCurriculo = new Set(dados.componentes.map((c) => c.codigo));
  const chFora = perfil.feitas.filter((c) => !doCurriculo.has(c) && infoHist?.disciplinas[c]?.grupo === 'optativa')
    .reduce((s, c) => s + (infoHist.disciplinas[c].ch || 0), 0);
  const chFeita = marcadas.reduce((s, c) => s + (c.ch || 0), 0) + chFora;
  const minima = curriculoAtual()?.ch_optativa || 0;
  $('contagem-opt').textContent = minima ? `${chFeita}h de ${minima}h` : `${marcadas.length} marcada${marcadas.length === 1 ? '' : 's'}`;
  $('contagem-opt').classList.toggle('completo', !!minima && chFeita >= minima);
  $('meta-opt').textContent = (minima
    ? `O currículo pede pelo menos ${minima}h de optativas. `
    : '') + `${opts.length} optativas neste currículo.`
    + (chFora ? ` A conta inclui ${chFora}h de eletivas, monitorias e tutorias de fora do currículo.` : '');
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

// Detalhes do histórico importado que ajudam a mostrar o perfil como no SIGAA: carga horária e
// grupo (obrigatória/optativa) de cada disciplina, monitorias e tutorias, equivalências do
// currículo e o quadro de carga horária integralizada. Só neste aparelho.
const CHAVE_INFO = 'grade-unb-historico-info';
function carregarInfo() {
  try {
    const h = JSON.parse(localStorage.getItem(CHAVE_INFO));
    if (!h || typeof h !== 'object' || typeof h.disciplinas !== 'object') return null;
    const disciplinas = {};
    for (const [c, d] of Object.entries(h.disciplinas).slice(0, 400)) {
      if (!RE_CODIGO.test(c) || !d || typeof d !== 'object') continue;
      disciplinas[c] = {
        ch: Number.isInteger(d.ch) && d.ch >= 0 && d.ch < 2000 ? d.ch : null,
        grupo: ['obrigatoria', 'optativa', 'complementar'].includes(d.grupo) ? d.grupo : null,
        atividade: ['monitoria', 'tutoria'].includes(d.atividade) ? d.atividade : null,
        via: Array.isArray(d.via) ? d.via.filter((x) => RE_CODIGO.test(x)).slice(0, 5) : null,
        nome: typeof d.nome === 'string' ? d.nome.slice(0, 120) : '',
      };
    }
    const num = (x) => (Number.isInteger(x) && x >= 0 && x < 20000 ? x : 0);
    const linha = (l) => (l && typeof l === 'object' ? { obrigatoria: num(l.obrigatoria), optativa: num(l.optativa), complementar: num(l.complementar), total: num(l.total) } : null);
    const ch = h.cargaHoraria && typeof h.cargaHoraria === 'object'
      ? { exigido: linha(h.cargaHoraria.exigido), integralizado: linha(h.cargaHoraria.integralizado) } : null;
    return { importadoEm: typeof h.importadoEm === 'string' ? h.importadoEm : null, disciplinas, cargaHoraria: ch?.exigido && ch?.integralizado ? ch : null };
  } catch { return null; }
}
function gravarInfo(resumo, cargaHoraria) {
  const disciplinas = {};
  for (const d of resumo) {
    if (d.estado !== 'aprovada' || !RE_CODIGO.test(d.codigo)) continue;
    disciplinas[d.codigo] = { ch: d.ch ?? null, grupo: d.grupo, atividade: d.atividade, via: d.via || null, nome: d.nome || '' };
  }
  try {
    localStorage.setItem(CHAVE_INFO, JSON.stringify({ importadoEm: new Date().toISOString(), disciplinas, cargaHoraria }));
  } catch { /* sem espaço */ }
}
const ROTULO_ATIVIDADE = { monitoria: 'Monitoria', tutoria: 'Tutoria' };

// ---------- Alertas de risco de desligamento ----------
// O histórico importado (só código, período e situação) fica neste aparelho, nunca na conta.
const CHAVE_HISTORICO = 'grade-unb-historico';
const RE_SIT = /^[A-Z]{2,6}$/, RE_PER = /^\d{4}\.\d$/;
function carregarHistorico() {
  try {
    const h = JSON.parse(localStorage.getItem(CHAVE_HISTORICO));
    if (!h || !Array.isArray(h.registros)) return null;
    const registros = h.registros.filter((r) => r && RE_CODIGO.test(r.codigo) && RE_SIT.test(r.situacao) && (r.periodo == null || RE_PER.test(r.periodo)))
      .slice(0, 500).map((r) => ({ codigo: r.codigo, periodo: r.periodo || null, situacao: r.situacao }));
    return { importadoEm: typeof h.importadoEm === 'string' ? h.importadoEm : null, registros };
  } catch { return null; }
}
function gravarHistorico(registros) {
  try {
    localStorage.setItem(CHAVE_HISTORICO, JSON.stringify({
      importadoEm: new Date().toISOString(),
      registros: registros.filter((r) => RE_CODIGO.test(r.codigo)).slice(0, 500)
        .map((r) => ({ codigo: r.codigo, periodo: r.periodo, situacao: r.situacao })),
    }));
  } catch { /* sem espaço: segue sem alertas */ }
}

function renderAlertas() {
  const h = carregarHistorico();
  const caixa = $('alertas-historico');
  caixa.hidden = !h || !dados;
  if (caixa.hidden) return;
  const cs = comps();
  const feitas = new Set(perfil.feitas);
  const { alertas, totalRep, totalTranc } = Historico.riscos(h.registros, {
    obrigatoria: (c) => (cs[c] ? cs[c].tipo === 'obrigatoria' : null),
    feita: (c) => cumpriu(c, feitas, cs),
  });
  $('alertas-data').textContent = h.importadoEm ? `Histórico importado em ${new Date(h.importadoEm).toLocaleDateString('pt-BR')}` : '';
  $('alertas-totais').textContent = `No histórico: ${totalRep} reprovaç${totalRep === 1 ? 'ão' : 'ões'} e ${totalTranc} trancamento${totalTranc === 1 ? '' : 's'} parcia${totalTranc === 1 ? 'l' : 'is'}.`;
  const nome = (c) => (cs[c]?.nome || dados.outros?.[c] ? ` ${titulo(cs[c]?.nome || dados.outros[c])}` : '');
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const itens = [];
  const linha = (nivel, ...conteudo) => itens.push(el('li', { class: `alerta alerta-${nivel}` },
    icone(nivel === 'alto' ? 'falta' : 'pendente', nivel === 'alto' ? 'Risco alto' : 'Atenção'), el('span', {}, ...conteudo)));
  const umaRep = [], trancadas = [];
  for (const a of alertas) {
    if (a.tipo === 'reprovacoes' && a.rep === 1) { umaRep.push(a.codigo); continue; }
    if (a.tipo === 'trancamento') { trancadas.push(a.codigo); continue; }
    if (a.tipo === 'reprovacoes' && a.rep >= 3) {
      linha(a.nivel, el('b', {}, a.codigo), nome(a.codigo), `: ${a.rep} reprovações e ainda sem aprovação. Pela regra da UnB, a 3ª reprovação na mesma obrigatória leva ao desligamento. `
        + 'Se você continua no curso (por reintegração ou outra exceção), siga o plano combinado com a coordenação.');
    } else if (a.tipo === 'reprovacoes') {
      linha(a.nivel, el('b', {}, a.codigo), nome(a.codigo), a.obrigatoria
        ? ': 2 reprovações. Uma 3ª reprovação nessa obrigatória leva ao desligamento, então passar nela é condição para sair do risco.'
        : ': 2 reprovações. Se ela for obrigatória no seu currículo, uma 3ª reprovação leva ao desligamento.',
      a.cursando ? ' Você está cursando agora.' : '');
    } else if (a.tipo === 'quatro-passou') {
      linha(a.nivel, `Em ${a.periodos[0]} e ${a.periodos[1]}, somados, você teve ${plural(a.aprov, 'aprovação', 'aprovações')}. A regra pede pelo menos 4 aprovações em dois semestres regulares seguidos. `
        + 'Se você continua no curso, pode ter havido trancamento geral, justificativa ou outra exceção. Confirme com a coordenação.');
    } else if (a.tipo === 'quatro') {
      const extra = a.emCurso && a.matriculado < a.precisa
        ? ` Você está matriculado em só ${plural(a.matriculado, 'disciplina', 'disciplinas')} neste semestre.` : '';
      linha(a.nivel, `Em ${a.ultimo} você teve ${plural(a.aprovUltimo, 'aprovação', 'aprovações')}. Para somar 4 aprovações em dois semestres seguidos, `
        + `precisa passar em pelo menos ${plural(a.precisa, 'disciplina', 'disciplinas')} em ${a.proximo}${a.emCurso ? '' : ' (o próximo semestre em que estiver matriculado)'}.${extra}`);
    }
  }
  if (umaRep.length) linha('baixo', `Uma reprovação, ainda sem aprovação: ${umaRep.join(', ')}. Mais uma reprovação na mesma obrigatória deixa você em condição.`);
  if (trancadas.length) linha('baixo', `Trancamento parcial já usado em ${trancadas.join(', ')}. Na mesma disciplina, outro trancamento só com justificativa.`);
  if (!itens.length) {
    itens.push(el('li', { class: 'alerta alerta-ok' }, icone('ok', 'Tudo certo'),
      el('span', {}, 'Nenhum risco encontrado nas regras de reprovações e de aprovações por semestre.')));
  }
  $('lista-alertas').replaceChildren(...itens);
}

// ---------- Importar do histórico do SIGAA ----------
// Tudo no navegador (historico.js): o PDF ou o texto colado nunca sai do aparelho.
let leitura = null; // {achado}: currículo do histórico encontrado no índice
let abrirAoCarregar = false;

function abrirHistorico() {
  mostrarPassoHistorico(1);
  $('historico-erro').hidden = true;
  $('historico').showModal();
}
function mostrarPassoHistorico(n) {
  $('historico-passo1').hidden = n !== 1;
  $('historico-passo2').hidden = n !== 2;
}
function erroHistorico(msg) {
  $('historico-erro').textContent = msg;
  $('historico-erro').hidden = !msg;
}

async function lerHistorico() {
  const arquivo = $('historico-pdf').files[0];
  let texto = $('historico-texto').value;
  erroHistorico('');
  const botao = $('historico-ler');
  if (!arquivo && !texto.trim()) { erroHistorico('Escolha o PDF do histórico ou cole o texto dele.'); return; }
  botao.disabled = true;
  botao.textContent = 'Lendo…';
  try {
    if (arquivo) {
      if (arquivo.size > 15 * 1024 * 1024) throw new Error('grande');
      try { texto = await Historico.textoDoPdf(arquivo); } catch (e) { console.error(e); throw new Error("pdf"); }
    }
    const lido = Historico.ler(texto);
    if (!lido.registros.length) {
      erroHistorico(arquivo
        ? 'Não encontramos disciplinas nesse PDF. Confira se é o histórico do SIGAA (menu Ensino, Emitir Histórico). Se for, tente copiar o texto do PDF e colar na caixa.'
        : 'Não encontramos disciplinas nesse texto. Copie o histórico inteiro, com a tabela de componentes cursados.');
      return;
    }
    prepararRevisao(lido);
    mostrarPassoHistorico(2);
  } catch (e) {
    erroHistorico(e.message === 'grande' ? 'Esse arquivo é grande demais para ser o histórico do SIGAA.'
      : 'Não foi possível abrir esse PDF. Tente copiar o texto dele e colar na caixa.');
  } finally {
    botao.disabled = false;
    botao.textContent = 'Ler histórico';
  }
}

// Acha o currículo do histórico (ex.: 6360/2) no curso atual ou em outro curso.
function curriculoDoHistorico(cur) {
  if (!cur) return null;
  const atual = cursoDe(perfil.curso);
  const noAtual = atual?.curriculos.find((r) => r.codigo === cur.codigo);
  if (noAtual) return { curso: atual, curriculo: noAtual, mesmoCurso: true };
  for (const c of indice.cursos) {
    const r = c.curriculos.find((x) => x.codigo === cur.codigo);
    if (r) return { curso: c, curriculo: r, mesmoCurso: false };
  }
  return null;
}

function prepararRevisao(lido) {
  const resumo = Historico.resumir(lido.registros);
  const feitasAntes = new Set(perfil.feitas);
  const cs = comps();
  const nomeDe = (d) => titulo(cs[d.codigo]?.nome || dados?.outros?.[d.codigo] || d.nome || '');
  const validas = resumo.filter((d) => RE_CODIGO.test(d.codigo));
  const outroFormato = resumo.filter((d) => !RE_CODIGO.test(d.codigo) && d.estado === 'aprovada');
  const aprovadas = validas.filter((d) => d.estado === 'aprovada' && !feitasAntes.has(d.codigo));
  const jaMarcadas = validas.filter((d) => d.estado === 'aprovada' && feitasAntes.has(d.codigo));
  const cursando = validas.filter((d) => d.estado === 'cursando' && !feitasAntes.has(d.codigo));
  const reprovadas = validas.filter((d) => d.estado === 'reprovada' && !feitasAntes.has(d.codigo));

  const achado = curriculoDoHistorico(lido.curriculo);
  leitura = { achado, registros: lido.registros, resumo, cargaHoraria: lido.cargaHoraria };
  const trocar = $('historico-trocar');
  trocar.hidden = !achado || achado.curriculo.id === perfil.curriculo;
  if (!trocar.hidden) {
    const r = achado.curriculo;
    $('historico-trocar-cb').checked = achado.mesmoCurso;
    $('historico-trocar-texto').textContent = achado.mesmoCurso
      ? `Trocar o meu currículo para ${r.codigo} (desde ${r.vigor || '?'}), que é o que aparece no histórico.`
      : `O histórico é do curso ${nomeCurso(achado.curso)}, currículo ${r.codigo}. Trocar o meu perfil para esse curso.`;
  }

  const partes = [`Encontramos ${resumo.length} disciplina${resumo.length === 1 ? '' : 's'} no histórico`];
  if (lido.curriculo) partes.push(` (currículo ${lido.curriculo.codigo})`);
  partes.push('. ');
  partes.push(aprovadas.length
    ? `${aprovadas.length} aprovada${aprovadas.length === 1 ? '' : 's'} ou aproveitada${aprovadas.length === 1 ? '' : 's'} ainda não estava${aprovadas.length === 1 ? '' : 'm'} marcada${aprovadas.length === 1 ? '' : 's'}. Desmarque o que não quiser salvar.`
    : 'Todas as aprovadas já estavam marcadas no seu perfil.');
  $('historico-resumo').textContent = partes.join('');

  const doCurriculo = new Set((dados?.componentes || []).map((c) => c.codigo));
  const detalhe = (d) => {
    const c = cs[d.codigo];
    if (d.atividade) {
      return [`${ROTULO_ATIVIDADE[d.atividade].toLowerCase()}: não é disciplina`, d.ch ? `conta ${d.ch}h como optativa, como no histórico` : '', d.periodo].filter(Boolean).join(' · ');
    }
    return [c ? (c.tipo === 'obrigatoria' ? `obrigatória${c.semestre ? `, ${c.semestre}º sem` : ''}` : 'optativa')
      : (d.grupo === 'optativa' ? `eletiva, conta${d.ch ? ` ${d.ch}h` : ''} como optativa` : 'fora do currículo atual'),
      d.via && !d.periodo ? `cumprida por equivalência com ${d.via.join(' e ')}` : '', d.periodo, d.mencao].filter(Boolean).join(' · ');
  };
  const item = (d, marcado) => {
    const id = `h-${d.codigo}`;
    return el('li', { class: 'item-feita' },
      el('input', { type: 'checkbox', id, checked: marcado, 'data-codigo': d.codigo, onchange: contarHistorico }),
      el('label', { for: id }, el('b', {}, d.codigo), ' ', nomeDe(d), el('small', {}, detalhe(d) ? ` · ${detalhe(d)}` : '')));
  };
  const listas = $('historico-listas');
  listas.replaceChildren();
  // Equivalências do currículo que só o histórico mostra (o site não as conhecia): avisa.
  const porEquiv = aprovadas.filter((d) => d.via);
  const nomeCod = (x) => { const r = resumo.find((y) => y.codigo === x); return titulo(cs[x]?.nome || dados?.outros?.[x] || r?.nome || ''); };
  const caixaEq = $('historico-equivalencias');
  caixaEq.hidden = !porEquiv.length;
  caixaEq.replaceChildren();
  if (porEquiv.length) {
    caixaEq.append(el('strong', {}, porEquiv.length === 1 ? 'Equivalência do seu currículo encontrada no histórico' : `${porEquiv.length} equivalências do seu currículo encontradas no histórico`),
      el('p', {}, 'O SIGAA registra estas matérias como cumpridas por equivalência. Elas vão ser marcadas como feitas, mesmo sem aparecerem como cursadas:'),
      el('ul', {}, porEquiv.map((d) => el('li', {}, el('b', {}, d.codigo), ` ${nomeDe(d)}, cumprida com `,
        d.via.flatMap((x, i) => [i ? ' e ' : '', el('b', {}, x), nomeCod(x) ? ` ${nomeCod(x)}` : ''])))));
  }
  if (aprovadas.length) {
    listas.append(el('h4', { class: 'subtitulo' }, `Aprovadas ou aproveitadas (${aprovadas.length})`),
      el('ul', { class: 'lista-feitas' }, aprovadas.map((d) => item(d, true))));
  }
  if (cursando.length) {
    listas.append(el('h4', { class: 'subtitulo' }, `Cursando agora (${cursando.length})`),
      el('p', { class: 'suave pequeno' }, 'Ainda sem resultado no histórico. Marque só se você já sabe que foi aprovado.'),
      el('ul', { class: 'lista-feitas' }, cursando.map((d) => item(d, false))));
  }
  if (jaMarcadas.length) {
    listas.append(el('details', { class: 'historico-ja' },
      el('summary', {}, `Já estavam marcadas no perfil (${jaMarcadas.length})`),
      el('p', { class: 'suave pequeno' }, jaMarcadas.map((d) => d.codigo).join(', '))));
  }
  if (reprovadas.length) {
    listas.append(el('details', { class: 'historico-ja' },
      el('summary', {}, `Não entram: reprovação, trancamento ou cancelamento (${reprovadas.length})`),
      el('p', { class: 'suave pequeno' }, reprovadas.map((d) => `${d.codigo} (${d.situacoes.join(', ')})`).join(', '))));
  }
  if (outroFormato.length) {
    listas.append(el('p', { class: 'suave pequeno' },
      `Com código fora do padrão (não dá para marcar): ${outroFormato.map((d) => d.codigo).join(', ')}.`));
  }
  contarHistorico();
}

function codigosEscolhidos() {
  return [...$('historico-listas').querySelectorAll('input[type=checkbox][data-codigo]:checked')].map((i) => i.dataset.codigo);
}
function contarHistorico() {
  const n = codigosEscolhidos().length;
  const troca = !$('historico-trocar').hidden && $('historico-trocar-cb').checked;
  const b = $('historico-salvar');
  b.textContent = n ? `Marcar ${n} matéria${n === 1 ? '' : 's'} como feita${n === 1 ? '' : 's'}` : (troca ? 'Trocar o currículo' : 'Fechar');
}

function salvarHistorico() {
  const novas = codigosEscolhidos();
  const s = new Set([...perfil.feitas, ...novas]);
  if (s.size > LIMITE_FEITAS) {
    $('historico-resumo').textContent = `Passa do limite de ${LIMITE_FEITAS} disciplinas marcadas. Desmarque algumas para salvar.`;
    return;
  }
  const achado = leitura?.achado;
  const troca = achado && !$('historico-trocar').hidden && $('historico-trocar-cb').checked;
  perfil.feitas = [...s].sort();
  if ($('historico-guardar').checked && leitura?.registros) gravarHistorico(leitura.registros);
  if (leitura?.resumo) gravarInfo(leitura.resumo, leitura.cargaHoraria);
  if (troca) { perfil.curso = achado.curso.id; perfil.curriculo = achado.curriculo.id; }
  salvarPerfil();
  $('historico').close();
  $('historico-pdf').value = '';
  $('historico-arquivo-nome').textContent = '';
  $('historico-texto').value = '';
  const st = $('historico-status');
  st.hidden = !novas.length && !troca;
  const viaEq = novas.filter((c) => leitura?.resumo?.find((d) => d.codigo === c)?.via);
  st.textContent = [novas.length ? `${novas.length} matéria${novas.length === 1 ? '' : 's'} do histórico marcada${novas.length === 1 ? '' : 's'} como feita${novas.length === 1 ? '' : 's'}.` : '',
    viaEq.length ? `${viaEq.join(', ')} ${viaEq.length === 1 ? 'entrou' : 'entraram'} por equivalência do seu currículo, segundo o histórico.` : '',
    troca ? `Currículo trocado para ${achado.curriculo.codigo}.` : '', 'Confira a lista abaixo.'].filter(Boolean).join(' ');
  if (troca) { renderCursoResumo(); carregarCurriculo(); } else renderFeitas();
}

function configurarHistorico() {
  $('abrir-historico').addEventListener('click', abrirHistorico);
  $('historico-fechar').addEventListener('click', () => $('historico').close());
  $('historico-cancelar').addEventListener('click', () => $('historico').close());
  $('historico-voltar').addEventListener('click', () => mostrarPassoHistorico(1));
  $('historico-ler').addEventListener('click', lerHistorico);
  $('historico-salvar').addEventListener('click', salvarHistorico);
  $('historico-trocar-cb').addEventListener('change', contarHistorico);
  $('apagar-historico').addEventListener('click', () => {
    try { localStorage.removeItem(CHAVE_HISTORICO); } catch { /* nada */ }
    renderAlertas();
  });
  $('historico-pdf').addEventListener('change', (ev) => {
    const f = ev.target.files[0];
    $('historico-arquivo-nome').textContent = f ? f.name : '';
    erroHistorico('');
    if (f) lerHistorico();
  });
  // perfil.html?historico=1 (link da ajuda) abre a importação assim que o currículo carregar.
  abrirAoCarregar = new URLSearchParams(location.search).has('historico');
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
  configurarHistorico();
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
