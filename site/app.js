'use strict';

// ---------- Estado ----------
const estado = {
  indice: null, curso: null, curriculo: null, dados: null, semestre: null,
  atrasadas: false, extras: [], escolhidas: {}, // escolhidas: {codigo: turma}
  compromissos: [], // estágio, trabalho...: [{nome, aulas: ["2M1", ...]}] (ver comum.js)
  previa: null, // {codigo, turma} sob o mouse
  aberta: null, // id da grade salva que está sendo editada
  aba: 'obrig', // 'obrig' | 'opt'
  soOfertadas: true,
  soCabem: false, // optativas: só turmas sem choque com a grade
  horarios: null, // optativas: Set de aulas permitidas ("2M1"); null = qualquer horário
  modoHorario: 'turno', // 'turno' (mini-grade) | 'codigo' (código SIGAA, ex.: 2M12)
  codigo: null, // {texto, slots: Set de "2M1", invalidos: [], modo: 'algum' | 'dentro'}
  destaque: null, // código da disciplina aberta no popup
  previaSugestao: null, // aba Sugerir: [{c, turma}] mostrados na grade como prévia
  feitas: materiasFeitas(), // do perfil: matérias que a pessoa já fez
  mostrarFeitas: false,
  paineis: new Set(), // "CODIGO:pre" | "CODIGO:eq" abertos nos cartões
};
const temPerfil = () => !!carregarPerfil();
const jaFez = (codigo) => cumpriu(codigo, estado.feitas, porCodigo());
const requisitosDe = (c) => situacaoRequisitos(c, estado.feitas, porCodigo(), new Set(Object.keys(estado.escolhidas)));

// Marca/desmarca no perfil (fica salvo e sincroniza com a conta).
function alternarFeita(codigo) {
  const p = carregarPerfil() || { curso: estado.curso, curriculo: estado.curriculo, feitas: [] };
  const s = new Set(p.feitas);
  if (s.has(codigo)) s.delete(codigo); else s.add(codigo);
  if (s.size > LIMITE_FEITAS) { avisar(`Limite de ${LIMITE_FEITAS} matérias feitas.`, true); return; }
  gravarPerfil({ ...p, feitas: [...s] });
  estado.feitas = materiasFeitas();
  if (s.has(codigo) && estado.escolhidas[codigo]) { delete estado.escolhidas[codigo]; salvar(); }
  renderTudo();
}
const porCodigo = () => Object.fromEntries((estado.dados?.componentes || []).map((c) => [c.codigo, c]));

// Turmas guardadas só pelo código; horários vêm sempre dos dados atuais.
const turmasEscolhidas = () => Object.fromEntries(Object.entries(estado.escolhidas).map(([c, t]) => [c, t.turma]));

function salvar() {
  const { curso, curriculo, semestre, atrasadas, extras, aberta, compromissos } = estado;
  gravarSalvo({ curso, curriculo, semestre, atrasadas, extras, escolhidas: turmasEscolhidas(), compromissos, aberta });
  renderSalvamento();
}

// ---------- Conflitos de horário ----------
function conflitos(turma, codigoProprio) {
  const minhas = new Set(turma.aulas);
  const res = [];
  for (const [cod, t] of Object.entries(estado.escolhidas)) {
    if (cod === codigoProprio) continue;
    if (t.aulas.some((a) => minhas.has(a))) res.push(cod);
  }
  return res;
}
// Compromissos fixos (estágio, trabalho) que a turma atravessa.
const aulasBloqueadas = () => estado.compromissos.flatMap(aulasDoCompromisso);
function compromissosEm(turma) {
  const minhas = new Set(turma.aulas || []);
  return estado.compromissos.filter((c) => aulasDoCompromisso(c).some((a) => minhas.has(a)));
}

// ---------- Expressão de requisitos (analisarExpressao fica em comum.js) ----------
// neutro: equivalências (não falta nada; só marca a que você já fez).
// faltam: Set com o caminho que falta; as outras opções de um OU ficam neutras.
function renderExpressao(no, comp, pai, neutro = false, faltam = null) {
  if (!no) return null;
  if (no.codigo) return chipRequisito(no.codigo, neutro, faltam);
  const partes = [];
  no.filhos.forEach((f, k) => {
    if (k) partes.push(el('span', { class: 'op' }, no.op));
    partes.push(renderExpressao(f, comp, no.op, neutro, faltam));
  });
  const grupo = el('span', { class: 'grupo' }, partes);
  return pai === 'e' && no.op === 'ou' ? el('span', { class: 'grupo' }, '(', grupo, ')') : grupo;
}

function chipRequisito(codigo, neutro = false, faltam = null) {
  const c = porCodigo()[codigo];
  const nome = c ? c.nome : estado.dados.outros?.[codigo];
  let classe = 'chip', dica = '';
  // Opção de um OU que não está no caminho que falta: não é pendência.
  if (!neutro && temPerfil() && faltam && !faltam.has(codigo) && !jaFez(codigo) && !estado.escolhidas[codigo]) neutro = true;
  if (neutro) {
    if (temPerfil() && estado.feitas.has(codigo)) { classe += ' ok'; dica = 'Você já fez'; }
  } else if (temPerfil()) {
    // Com perfil: confere com as matérias marcadas como feitas.
    if (jaFez(codigo)) { classe += ' ok'; dica = estado.feitas.has(codigo) ? 'Você já fez' : 'Cumprida por equivalência'; }
    else if (estado.escolhidas[codigo]) { classe += ' alerta'; dica = 'Está na grade deste semestre'; }
    else { classe += ' falta'; dica = 'Você ainda não fez'; }
  } else if (c?.semestre && estado.semestre) {
    if (c.semestre < estado.semestre) { classe += ' ok'; dica = `${c.semestre}º semestre do fluxo: você provavelmente já cursou`; }
    else { classe += ' alerta'; dica = `${c.semestre}º semestre do fluxo`; }
  }
  return el('span', { class: classe, title: dica || null },
    neutro ? (estado.feitas.has(codigo) ? icone('ok', 'Você já fez') : null)
      : temPerfil() ? (jaFez(codigo) ? icone('ok', dica) : estado.escolhidas[codigo] ? icone('pendente', dica) : icone('falta', dica)) : null,
    el('b', {}, codigo), nome ? ' ' + titulo(nome) : '', c?.semestre ? el('small', {}, ` · ${c.semestre}º sem`) : '');
}

// Turmas do semestre: um arquivo só para todos os currículos.
let turmasCache = null;
const carregarTurmas = () => (turmasCache ||= fetch('dados/turmas.json').then((r) => r.json()));

// ---------- Interface ----------
async function iniciar() {
  // Link compartilhado (#g=...): vira a grade de trabalho, ainda não salva.
  let compartilhada = null;
  if (location.hash.startsWith('#g=')) {
    compartilhada = lerGradeDoLink();
    history.replaceState(null, '', location.pathname); // tira a grade da barra de endereço
    if (compartilhada) gravarSalvo({ ...compartilhada, aberta: null });
    else { location.replace('grade.html?link=invalido'); return; }
  }
  const s = carregarSalvo();
  if (!s.curso || !s.curriculo) { location.replace(`curso.html${location.search.includes('link=invalido') ? '?link=invalido' : ''}`); return; }
  try {
    estado.indice = await carregarIndice();
  } catch (e) {
    $('lista').innerHTML = '<p class="vazio">Não foi possível carregar os dados.</p>';
    return;
  }
  const { ano, periodo, cursos } = estado.indice;
  const curso = cursos.find((c) => c.id === s.curso);
  const cur = curso?.curriculos.find((r) => r.id === s.curriculo);
  if (!cur) { location.replace('curso.html'); return; }
  estado.curso = curso.id;
  $('periodo').textContent = ano ? `Turmas de ${ano}.${periodo}` : '';
  $('curso-atual').textContent = nomeCurso(curso);
  $('curriculo-atual').textContent = `Currículo ${cur.codigo}${cur.vigor ? ` · desde ${cur.vigor}` : ''}`;

  $('semestre').addEventListener('change', (ev) => { estado.semestre = Number(ev.target.value); salvar(); renderLista(); });
  $('atrasadas').addEventListener('change', (ev) => { estado.atrasadas = ev.target.checked; salvar(); renderLista(); });
  $('limpar').addEventListener('click', () => { estado.escolhidas = {}; salvar(); renderTudo(); });
  $('aba-obrig').addEventListener('click', () => trocarAba('obrig'));
  $('aba-opt').addEventListener('click', () => trocarAba('opt'));
  $('aba-sug').addEventListener('click', () => trocarAba('sug'));
  $('so-ofertadas').addEventListener('change', (ev) => { estado.soOfertadas = ev.target.checked; renderLista(); });
  $('so-cabem').addEventListener('change', (ev) => { estado.soCabem = ev.target.checked; renderLista(); });
  $('limpar-horario').addEventListener('click', () => {
    if (estado.modoHorario === 'codigo') { $('codigo-horario').value = ''; definirCodigo(''); return; }
    estado.horarios = null; renderLista();
  });
  $('modo-turno').addEventListener('click', () => trocarModoHorario('turno'));
  $('modo-codigo').addEventListener('click', () => trocarModoHorario('codigo'));
  $('codigo-horario').addEventListener('input', (ev) => definirCodigo(ev.target.value));
  document.querySelectorAll('input[name="modo-codigo"]').forEach((r) => r.addEventListener('change', () => definirCodigo($('codigo-horario').value)));
  configurarDestaque();
  configurarChoque();
  configurarCompromisso();
  configurarMenuCelula();
  configurarAtalhoGrade();
  $('salvar-grade').addEventListener('click', () => salvarGrade(false));
  $('salvar-nova').addEventListener('click', () => salvarGrade(true));
  $('nome-grade').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') salvarGrade(false); });
  $('nova-grade').addEventListener('click', novaGrade);
  $('exportar-png').addEventListener('click', () => exportarGrade('png'));
  $('exportar-pdf').addEventListener('click', () => exportarGrade('pdf'));
  configurarBusca();
  $('compartilhar').addEventListener('click', compartilhar);
  await escolherCurriculo(cur.id, s);
  if (compartilhada) {
    $('nome-grade').value = compartilhada.nome;
    avisar(`Você abriu ${compartilhada.nome ? `“${compartilhada.nome}”` : 'uma grade'} por um link. Salve para guardar uma cópia.`);
  } else if (location.search.includes('link=invalido')) {
    avisar('Esse link de grade está incompleto ou foi alterado.', true);
  }
}

async function escolherCurriculo(id, salvo = null) {
  estado.curriculo = id;
  $('lista').innerHTML = '<p class="vazio">Carregando disciplinas…</p>';
  const [dados, turmas] = await Promise.all([
    fetch(`dados/curriculo/${id}.json`).then((r) => r.json()),
    carregarTurmas(),
  ]);
  for (const c of dados.componentes) c.turmas = turmas[c.codigo] || [];
  estado.dados = dados;
  const curso = estado.indice.cursos.find((c) => c.id === estado.curso);
  const cur = curso.curriculos.find((r) => r.id === id);
  const n = cur.semestres || Math.max(0, ...estado.dados.componentes.map((c) => c.semestre || 0));
  const sel = $('semestre');
  sel.innerHTML = '';
  for (let i = 1; i <= n; i++) sel.append(el('option', { value: i }, `${i}º semestre`));
  sel.disabled = n === 0;
  const comps = porCodigo();
  if (salvo) {
    estado.semestre = Math.min(salvo.semestre || 1, n || 1);
    estado.atrasadas = !!salvo.atrasadas;
    estado.extras = (salvo.extras || []).filter((c) => comps[c]);
    estado.compromissos = validarCompromissos(salvo.compromissos);
    // Usa a turma dos dados atuais (horário e vagas podem ter sido atualizados).
    const pares = Object.entries(salvo.escolhidas || {})
      .map(([c, t]) => [c, comps[c]?.turmas.find((x) => x.turma === (typeof t === 'string' ? t : t?.turma))]);
    estado.escolhidas = Object.fromEntries(pares.filter(([, t]) => t));
    const sumiram = pares.filter(([, t]) => !t).map(([c]) => c);
    estado.aberta = listarGrades().some((g) => g.id === salvo.aberta) ? salvo.aberta : null;
    const g = gradeAberta();
    $('nome-grade').value = g ? g.nome : '';
    if (sumiram.length) {
      avisar(`Turma${sumiram.length > 1 ? 's' : ''} que não existe${sumiram.length > 1 ? 'm' : ''} mais nesta oferta: ${sumiram.join(', ')}. Escolha outra.`, true);
    }
  } else {
    estado.semestre = 1; estado.extras = []; estado.escolhidas = {}; estado.aberta = null;
  }
  sel.value = estado.semestre;
  $('atrasadas').checked = estado.atrasadas;
  $('busca').disabled = false;
  salvar();
  renderTudo();
}

function disciplinasVisiveis() {
  const comps = estado.dados?.componentes || [];
  const s = estado.semestre;
  const todas = comps.filter((c) => c.tipo === 'obrigatoria' &&
    (c.semestre === s || (estado.atrasadas && c.semestre && c.semestre < s)));
  // Matérias já feitas saem da sugestão (a menos que a pessoa peça para ver).
  const feitasOcultas = estado.mostrarFeitas ? [] : todas.filter((c) => jaFez(c.codigo) && !estado.escolhidas[c.codigo]);
  const obrig = todas.filter((c) => !feitasOcultas.includes(c));
  const codigos = new Set(obrig.map((c) => c.codigo));
  const extras = estado.extras.map((c) => porCodigo()[c]).filter((c) => c && !codigos.has(c.codigo));
  // Disciplinas com turma escolhida ficam visíveis mesmo se o semestre mudar.
  const escolhidas = Object.keys(estado.escolhidas).map((c) => porCodigo()[c])
    .filter((c) => c && !codigos.has(c.codigo) && !estado.extras.includes(c.codigo));
  return { obrig: obrig.sort((a, b) => (b.semestre === s) - (a.semestre === s) || a.semestre - b.semestre), extras: [...extras, ...escolhidas], feitasOcultas };
}

function renderTudo() { renderLista(); renderGrade(); renderDestaque(); }

function trocarAba(aba) {
  estado.aba = aba;
  $('aba-obrig').setAttribute('aria-selected', aba === 'obrig');
  $('aba-opt').setAttribute('aria-selected', aba === 'opt');
  $('aba-sug').setAttribute('aria-selected', aba === 'sug');
  if (aba !== 'sug' && estado.previaSugestao) { estado.previaSugestao = null; sugerir.fixa = null; renderGrade(); }
  renderLista();
}

const optativas = () => (estado.dados?.componentes || []).filter((c) => c.tipo !== 'obrigatoria');

function renderLista() {
  const lista = $('lista');
  lista.innerHTML = '';
  if (!estado.dados) {
    $('titulo-lista').textContent = 'Carregando…';
    lista.append(el('p', { class: 'vazio' }, 'Carregando disciplinas…'));
    return;
  }
  const opts = optativas();
  $('qtd-opt').textContent = opts.length ? `(${opts.length})` : '';
  $('filtro-opt').hidden = estado.aba !== 'opt';
  if (estado.aba === 'opt') { renderOptativas(lista, opts); return; }
  if (estado.aba === 'sug') { renderSugerir(lista); return; }
  const { obrig, extras, feitasOcultas } = disciplinasVisiveis();
  $('titulo-lista').textContent = `Obrigatórias do ${estado.semestre}º semestre`;
  lista.append(faixaPerfil(feitasOcultas));
  if (!obrig.length) {
    lista.append(el('p', { class: 'vazio' }, feitasOcultas.length
      ? 'Você já fez todas as obrigatórias deste semestre. Marque “Mostrar também obrigatórias de semestres anteriores” ou escolha outro semestre.'
      : 'Nenhuma obrigatória neste semestre do currículo. Use a busca para adicionar disciplinas.'));
  }
  obrig.forEach((c) => lista.append(cartao(c)));
  if (extras.length) {
    lista.append(el('h3', { class: 'subtitulo' }, 'Outras disciplinas'));
    extras.forEach((c) => lista.append(cartao(c, true)));
  }
}

// Faixa no topo da lista: perfil, matérias feitas ocultas.
function faixaPerfil(feitasOcultas) {
  const caixa = el('div', {}, faixaPerfilConteudo(feitasOcultas));
  if (!(estado.dados?.componentes || []).some((c) => c.requisitos_ok)) {
    caixa.append(el('p', { class: 'aviso-construcao' }, icone('pendente'), 'A conferência de pré-requisitos e as equivalências estão em construção: ainda estamos coletando esses dados do SIGAA. Desculpe o transtorno!'));
  }
  return caixa;
}
function faixaPerfilConteudo(feitasOcultas) {
  const p = carregarPerfil();
  if (!p) {
    return el('div', { class: 'faixa-perfil' },
      el('span', {}, 'Marque as matérias que você já fez para o site conferir os pré-requisitos.'),
      el('a', { class: 'botao-secundario botao-pequeno', href: 'perfil.html' }, 'Marcar matérias feitas'));
  }
  const n = feitasOcultas.length;
  const outroCurriculo = p.curriculo && p.curriculo !== estado.curriculo;
  return el('div', { class: 'faixa-perfil' },
    el('span', {}, n
      ? `${n} obrigatória${n > 1 ? 's' : ''} que você já fez ${n > 1 ? 'estão ocultas' : 'está oculta'}.`
      : estado.mostrarFeitas ? 'Mostrando também as que você já fez.' : `${p.feitas.length} matéria${p.feitas.length === 1 ? '' : 's'} feita${p.feitas.length === 1 ? '' : 's'} no seu perfil.`,
      outroCurriculo ? ' (Seu perfil é de outro currículo.)' : ''),
    el('span', { class: 'faixa-acoes' },
      n || estado.mostrarFeitas ? el('button', { type: 'button', class: 'botao-link', onclick: () => { estado.mostrarFeitas = !estado.mostrarFeitas; renderLista(); } },
        estado.mostrarFeitas ? 'Ocultar as feitas' : 'Mostrar') : null,
      el('a', { class: 'botao-link', href: 'perfil.html' }, 'Editar matérias feitas')));
}

function cartao(c, removivel = false) {
  const escolhida = estado.escolhidas[c.codigo];
  const feita = jaFez(c.codigo);
  const cor = corDe(c.codigo);
  const tipo = c.tipo === 'obrigatoria' ? `Obrigatória · ${c.semestre}º sem` : titulo(c.tipo);
  const cab = el('div', { class: 'cartao-topo' },
    el('div', {},
      el('div', { class: 'codigo' }, c.codigo, el('span', { class: 'etiqueta' }, tipo), c.ch ? el('span', { class: 'etiqueta' }, `${c.ch}h`) : null,
        feita ? el('span', { class: 'etiqueta etiqueta-feita' }, icone('ok'), estado.feitas.has(c.codigo) ? 'Você já fez' : 'Feita por equivalência') : null),
      el('h4', {}, titulo(c.nome))),
    removivel && !escolhida ? el('button', { class: 'x', title: 'Remover da lista', 'aria-label': 'Remover', onclick: () => {
      estado.extras = estado.extras.filter((x) => x !== c.codigo); salvar(); renderLista();
    } }, '×') : null);

  const req = el('div', { class: 'requisitos' });
  if (!c.requisitos_ok) {
    req.append(el('span', { class: 'rotulo' }, 'Pré-requisitos e equivalências:'), ' ',
      el('span', { class: 'em-construcao', title: 'Estamos coletando esses dados do SIGAA' }, icone('pendente'), 'Em construção, desculpe o transtorno'));
  } else {
    // Status (pode / não pode fazer) sempre visível; as listas abrem em botões.
    const arvore = analisarExpressao(c.pre), co = analisarExpressao(c.co), eq = analisarExpressao(c.equiv);
    if (!feita && (arvore || co)) {
      req.append(temPerfil() ? statusRequisitos(c)
        : el('div', { class: 'status-req' }, el('a', { class: 'botao-link', href: 'perfil.html' }, 'Marque as matérias que você já fez'), ' para saber se pode fazer esta.'));
    }
    const nPre = codigosDaExpressao(arvore).length + codigosDaExpressao(co).length;
    const nEq = codigosDaExpressao(eq).length;
    const painel = (chave) => el('div', { class: 'painel-req', id: `painel-${chave}-${c.codigo}` },
      chave === 'pre'
        ? [arvore ? el('div', {}, el('span', { class: 'rotulo' }, 'Pré-requisitos:'), ' ',
            renderExpressao(arvore, c, undefined, false, new Set(requisitosDe(c).faltamPre || [])))
            : el('div', { class: 'nenhum' }, 'Não tem pré-requisito.'),
          co ? el('div', {}, el('span', { class: 'rotulo' }, 'Co-requisitos:'), ' ',
            renderExpressao(co, c, undefined, false, new Set(requisitosDe(c).faltamCo || []))) : null]
        : [el('div', {}, renderExpressao(eq, c, undefined, true)),
          el('small', { class: 'suave' }, 'Ter feito uma delas conta como esta matéria.')]);
    const botao = (chave, texto, n) => {
      const aberto = estado.paineis.has(`${c.codigo}:${chave}`);
      return el('button', {
        type: 'button', class: `botao-req${aberto ? ' aberto' : ''}`, 'aria-expanded': aberto ? 'true' : 'false',
        'aria-controls': `painel-${chave}-${c.codigo}`, disabled: !n,
        onclick: () => { const k = `${c.codigo}:${chave}`; estado.paineis.has(k) ? estado.paineis.delete(k) : estado.paineis.add(k); renderTudo(); },
      }, n ? `${texto} (${n})` : `Sem ${texto.toLowerCase()}`);
    };
    req.append(el('div', { class: 'botoes-req' }, botao('pre', 'Pré-requisitos', nPre), botao('eq', 'Equivalentes', nEq)));
    if (estado.paineis.has(`${c.codigo}:pre`) && nPre) req.append(painel('pre'));
    if (estado.paineis.has(`${c.codigo}:eq`) && nEq) req.append(painel('eq'));
  }
  req.append(el('div', { class: 'linha-feita' }, el('button', {
    type: 'button', class: 'botao-link', 'aria-pressed': estado.feitas.has(c.codigo) ? 'true' : 'false',
    onclick: () => alternarFeita(c.codigo),
  }, estado.feitas.has(c.codigo) ? 'Desmarcar “já fiz”' : 'Já fiz esta matéria')));

  const turmas = el('ul', { class: 'turmas' });
  if (!c.turmas.length) turmas.append(el('li', { class: 'vazio' }, 'Sem turmas ofertadas neste semestre.'));
  // Com filtro de horário nas optativas, as turmas que cabem vêm primeiro.
  const filtrando = c.tipo !== 'obrigatoria' && estado.aba === 'opt' && filtroHorarioAtivo();
  const ordem = filtrando ? [...c.turmas].sort((a, b) => turmaNoHorario(b, c.codigo) - turmaNoHorario(a, c.codigo)) : c.turmas;
  for (const t of ordem) {
    const ativa = escolhida && escolhida.turma === t.turma;
    const choques = ativa ? [] : [...conflitos(t, c.codigo), ...compromissosEm(t).map((x) => x.nome)];
    const fora = !ativa && filtrando && !turmaNoHorario(t, c.codigo);
    const vagas = t.vagas != null ? `${Math.max(0, t.vagas - (t.ocupadas || 0))} vagas livres de ${t.vagas}` : '';
    turmas.append(el('li', {
      class: `turma${ativa ? ' ativa' : ''}${choques.length ? ' choque' : ''}${fora ? ' fora' : ''}`,
      style: ativa ? `--cor:${cor}` : null,
      onmouseenter: () => { estado.previa = { codigo: c.codigo, turma: t }; renderGrade(); },
      onmouseleave: () => { estado.previa = null; renderGrade(); },
    },
      el('button', {
        class: 'escolher', type: 'button', 'aria-pressed': ativa ? 'true' : 'false',
        onclick: () => alternarTurma(c.codigo, t),
      }, ativa ? 'Na grade' : 'Escolher'),
      el('div', { class: 'turma-info' },
        el('div', {}, el('b', {}, `Turma ${t.turma}`), ' · ', descreverHorario(t.horario)),
        el('div', { class: 'detalhe' }, [titulo(limparDocente(t.docente)), t.local, vagas].filter(Boolean).join(' · ')),
        avisoReserva(t),
        choques.length ? el('div', { class: 'aviso' }, `Choca com ${choques.join(', ')}`) : null)));
  }

  return el('article', { class: `cartao${escolhida ? ' escolhido' : ''}`, style: `--cor:${cor}` }, cab, req, turmas);
}

// ---------- Vagas reservadas por curso ----------
// t.reservas: [{curso: id do curso no SIGAA ou null, nome, vagas}], vindo da coleta
// da área logada do SIGAA. Sem esse campo a turma não mostra aviso nenhum.
const semAcento = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

function reservaDaTurma(t) {
  const rs = (t.reservas || []).filter((r) => r && r.vagas > 0);
  if (!rs.length) return null;
  const curso = estado.indice?.cursos.find((c) => c.id === estado.curso);
  const minha = (r) => (r.curso != null ? r.curso === estado.curso : !!curso && semAcento(r.nome) === semAcento(curso.nome));
  const meus = rs.filter(minha);
  const reservadas = rs.reduce((n, r) => n + r.vagas, 0);
  const livres = t.vagas != null ? Math.max(0, t.vagas - reservadas) : null;
  const nomesDe = (lista) => [...new Set(lista.map((r) => titulo(r.nome)))];
  if (meus.length) {
    const vagas = meus.reduce((n, r) => n + r.vagas, 0);
    const outros = rs.filter((r) => !minha(r));
    return { tipo: 'meu', vagas, outras: reservadas - vagas, nomesOutros: nomesDe(outros) };
  }
  const nomes = nomesDe(rs);
  return { tipo: livres ? 'parcial' : 'outros', nomes, reservadas, livres };
}

function avisoReserva(t) {
  const r = reservaDaTurma(t);
  if (!r) return null;
  const lista = (n) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0]);
  if (r.tipo === 'meu') {
    const qtd = `${r.vagas} ${r.vagas === 1 ? 'vaga' : 'vagas'}`;
    // Poucas vagas para o seu curso e a maioria para outros: avisa junto.
    const resto = r.outras > r.vagas ? ` As outras ${r.outras} reservadas são de ${lista(r.nomesOutros)}.` : '';
    return el('div', { class: 'reserva reserva-meu' }, icone('ok'),
      el('span', {}, `Vagas reservadas para seu curso! Aproveite! (${qtd})`, resto ? el('span', { class: 'reserva-resto' }, resto) : null));
  }
  const para = lista(r.nomes);
  if (r.tipo === 'parcial') {
    return el('div', { class: 'reserva reserva-parcial' }, icone('pendente'),
      `${r.reservadas} das ${t.vagas} vagas são reservadas para ${para}. Sobram ${r.livres} para os demais cursos.`);
  }
  return el('div', { class: 'reserva reserva-outros' }, icone('falta'),
    el('span', {}, el('b', {}, 'Cuidado: '),
      `as vagas desta turma são reservadas para ${para}, então você pode não conseguir se matricular nela. `
      + 'Dá para tentar na matrícula extraordinária, mas não é garantido.'));
}

function statusRequisitos(c) {
  const r = requisitosDe(c);
  const nomes = (lista) => lista.map((x) => {
    const n = porCodigo()[x]?.nome || estado.dados.outros?.[x];
    return n ? `${x} (${titulo(n)})` : x;
  }).join(', ');
  if (r.pre !== false && r.co !== false) {
    return el('div', { class: 'status-req ok' }, icone('ok'), 'Você possui os pré-requisitos para fazer esta matéria!');
  }
  const caixa = el('div', { class: `status-req ${r.pre === false ? 'falta' : 'alerta'}` });
  if (r.pre === false) {
    caixa.append(icone('falta'), `Falta${r.faltamPre.length > 1 ? 'm' : ''} o${r.faltamPre.length > 1 ? 's' : ''} seguinte${r.faltamPre.length > 1 ? 's' : ''} componente${r.faltamPre.length > 1 ? 's' : ''}: ${nomes(r.faltamPre)}`);
  }
  if (r.co === false) {
    caixa.append(el('div', {}, icone('pendente'), `Co-requisito: curse junto neste semestre ${nomes(r.faltamCo)}`));
  }
  if (r.outrosCaminhos) caixa.append(el('div', { class: 'suave pequeno' }, 'Há outros caminhos possíveis: veja no botão Pré-requisitos.'));
  return caixa;
}

// ---------- Busca de optativas por horário ----------
const TURNOS = { M: 'Manhã', T: 'Tarde', N: 'Noite' };
// Faixas de horário da mini-grade, como as aulas costumam ser montadas na UnB.
const FAIXAS = [['M1', 'M2'], ['M3', 'M4'], ['M5', 'T1'], ['T2', 'T3'], ['T4', 'T5'], ['T6'], ['N1', 'N2'], ['N3', 'N4']]
  .map((aulas) => ({ aulas, inicio: HORA[aulas[0]].inicio, fim: HORA[aulas.at(-1)].fim }));
const faixaDe = (aula) => FAIXAS.find((f) => f.aulas.includes(aula));
const codigoAtivo = () => estado.modoHorario === 'codigo' && !!estado.codigo?.slots.size;
const turnoAtivo = () => estado.modoHorario === 'turno' && !!estado.horarios;
const filtroHorarioAtivo = () => estado.soCabem || turnoAtivo() || codigoAtivo();

// Código de horário do SIGAA ("2M12 35T23") -> Set de aulas ("2M1", "2M2", ...).
const RE_HORARIO = /^([2-7]+)([MTN])([1-7]+)$/;
function lerCodigoHorario(texto) {
  const slots = new Set(), invalidos = [];
  for (const bloco of (texto || '').toUpperCase().split(/[\s,;]+/).filter(Boolean)) {
    const m = bloco.match(RE_HORARIO);
    const aulas = m ? [...m[3]].filter((n) => HORA[m[2] + n]) : [];
    if (!m || aulas.length !== m[3].length) { invalidos.push(bloco); continue; }
    for (const d of m[1]) for (const n of aulas) slots.add(d + m[2] + n);
  }
  return { slots, invalidos };
}
const pareceCodigoHorario = (q) => /^([2-7]+[mtn][1-7]+[\s,;]*)+$/i.test(q.trim());

function definirCodigo(texto) {
  const modo = document.querySelector('input[name="modo-codigo"]:checked')?.value || 'algum';
  estado.codigo = { texto, modo, ...lerCodigoHorario(texto) };
  renderLista();
}

function trocarModoHorario(modo) {
  estado.modoHorario = modo;
  renderLista();
  if (modo === 'codigo') $('codigo-horario').focus();
}

// A turma passa se cai nos horários escolhidos (dias/turnos marcados, ou o
// código SIGAA digitado) e, com "cabem na grade", se não choca com a grade.
function turmaNoHorario(t, codigo) {
  if (!t.aulas?.length) return false; // turma sem horário definido
  if (turnoAtivo() && !t.aulas.every((a) => estado.horarios.has(a))) return false;
  if (codigoAtivo()) {
    const { slots, modo } = estado.codigo;
    if (modo === 'dentro' ? !t.aulas.every((a) => slots.has(a)) : !t.aulas.some((a) => slots.has(a))) return false;
  }
  if (estado.soCabem && (conflitos(t, codigo).length || compromissosEm(t).length)) return false;
  return true;
}

// Clique num horário vazio da grade: lista as optativas que cabem naquela faixa.
function buscarOptativasEm(dia, aula) {
  estado.modoHorario = 'turno';
  estado.horarios = new Set(faixaDe(aula).aulas.map((a) => dia + a));
  estado.soCabem = true;
  trocarAba('opt');
  $('filtro-horario').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// estado.horarios guarda aulas ("2M1"); cada célula da mini-grade é uma faixa.
function alternarHorarios(chaves) {
  const total = Object.keys(DIAS).length * AULAS.length;
  let novo;
  if (!estado.horarios) novo = new Set(chaves); // de "qualquer horário": fica só o que foi clicado
  else {
    novo = new Set(estado.horarios);
    const todasLigadas = chaves.every((c) => novo.has(c));
    chaves.forEach((c) => (todasLigadas ? novo.delete(c) : novo.add(c)));
  }
  estado.horarios = !novo.size || novo.size === total ? null : novo;
  renderLista();
}

function renderMiniGrade() {
  const tab = $('mini-grade');
  const h = estado.horarios;
  const dias = Object.keys(DIAS);
  const chaves = (d, f) => f.aulas.map((a) => d + a);
  const marcada = (d, f) => !!h && chaves(d, f).every((c) => h.has(c));
  tab.innerHTML = '';
  tab.append(el('thead', {}, el('tr', {}, el('th', {}, ''), dias.map((d) => el('th', {},
    el('button', { type: 'button', title: `Alternar ${DIAS[d]}`, onclick: () => alternarHorarios(FAIXAS.flatMap((f) => chaves(d, f))) }, DIAS[d]))))));
  tab.append(el('tbody', {}, FAIXAS.map((f, i) => el('tr', { class: i && f.aulas[0][0] !== FAIXAS[i - 1].aulas[0][0] && f.aulas[0] !== 'T1' ? 'quebra' : null },
    el('th', {}, el('button', { type: 'button', title: `Alternar ${f.inicio}–${f.fim} em todos os dias`, onclick: () => alternarHorarios(dias.flatMap((d) => chaves(d, f))) },
      `${f.inicio}–${f.fim}`, el('small', {}, f.aulas.join(' ')))),
    dias.map((d) => el('td', {}, el('button', {
      type: 'button', class: `celula${marcada(d, f) ? ' marcada' : ''}`, 'aria-pressed': marcada(d, f) ? 'true' : 'false',
      'aria-label': `${DIAS[d]} ${f.inicio} a ${f.fim}`, title: `${DIAS[d]} ${f.inicio}–${f.fim}`, onclick: () => alternarHorarios(chaves(d, f)),
    })))))));
  const porCodigo = estado.modoHorario === 'codigo';
  $('modo-turno').setAttribute('aria-selected', !porCodigo);
  $('modo-codigo').setAttribute('aria-selected', porCodigo);
  $('painel-turno').hidden = porCodigo;
  $('painel-codigo').hidden = !porCodigo;
  const cod = estado.codigo;
  const erro = porCodigo && cod?.invalidos.length
    ? `Não entendi ${cod.invalidos.join(', ')}. Use dias de 2 a 7, turno M, T ou N e aulas (M1–M5, T1–T6, N1–N4).` : '';
  $('erro-codigo').textContent = erro;
  $('erro-codigo').hidden = !erro;
  const ativo = porCodigo ? codigoAtivo() : !!h;
  $('limpar-horario').hidden = !(porCodigo ? cod?.texto : h);
  $('resumo-horario').textContent = !ativo ? '· qualquer horário'
    : porCodigo ? `· ${descreverHorario(cod.texto.toUpperCase().split(/[\s,;]+/).filter((b) => RE_HORARIO.test(b)).join(' '))}`
      : (() => { const n = dias.reduce((s2, d) => s2 + FAIXAS.filter((f) => marcada(d, f)).length, 0); return `· ${n} horário${n > 1 ? 's' : ''} marcado${n > 1 ? 's' : ''}`; })();
  if (ativo) $('filtro-horario').open = true;
}

// Busca geral com código de horário: usa como filtro nas optativas.
function filtrarOptativasPorCodigo(texto) {
  estado.modoHorario = 'codigo';
  $('codigo-horario').value = texto;
  trocarAba('opt');
  definirCodigo(texto);
  $('filtro-horario').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Lista compacta das optativas: um clique abre a disciplina em destaque.
function renderOptativas(lista, opts) {
  const { ano, periodo } = estado.indice;
  $('rotulo-ofertadas').textContent = ano ? `Só as que têm turma em ${ano}.${periodo}` : 'Só as que têm turma neste semestre';
  $('so-cabem').checked = estado.soCabem;
  renderMiniGrade();
  const porHorario = filtroHorarioAtivo();
  // Turmas que passam no filtro de horário (todas, sem filtro).
  const noHorario = new Map(opts.map((c) => [c.codigo, porHorario ? c.turmas.filter((t) => turmaNoHorario(t, c.codigo)) : c.turmas]));
  const ofertadas = opts.filter((c) => c.turmas.length);
  let visiveis = estado.soOfertadas || porHorario ? ofertadas : opts;
  // Disciplina já na grade continua visível para não sumir ao escolher a turma.
  if (porHorario) visiveis = visiveis.filter((c) => noHorario.get(c.codigo).length || estado.escolhidas[c.codigo]);
  visiveis = visiveis.slice().sort((a, b) => (b.turmas.length > 0) - (a.turmas.length > 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  $('titulo-lista').textContent = porHorario
    ? `Optativas no horário (${visiveis.length} de ${ofertadas.length} com turma)`
    : estado.soOfertadas
      ? `Optativas com turma (${ofertadas.length} de ${opts.length})`
      : `Optativas do currículo (${opts.length})`;
  if (!visiveis.length) {
    lista.append(el('p', { class: 'vazio' }, porHorario
      ? 'Nenhuma optativa tem turma nesses horários. Marque mais dias e turnos ou desmarque “cabem na minha grade”.'
      : estado.soOfertadas
        ? 'Nenhuma optativa deste currículo tem turma neste semestre. Desmarque o filtro para ver todas.'
        : 'Este currículo não tem optativas cadastradas.'));
    return;
  }
  const ul = el('ul', { class: 'lista-optativas' });
  for (const c of visiveis) {
    const t = estado.escolhidas[c.codigo];
    const boas = noHorario.get(c.codigo);
    let meta;
    if (t) meta = `Na grade · T${t.turma}`;
    else if (!c.turmas.length) meta = 'sem turma';
    else if (porHorario) meta = `${boas.length} de ${c.turmas.length} turma${c.turmas.length > 1 ? 's' : ''}`;
    else meta = `${c.turmas.length} turma${c.turmas.length > 1 ? 's' : ''}`;
    ul.append(el('li', {}, el('button', {
      type: 'button', class: `linha-opt${t ? ' escolhida' : ''}`, style: t ? `--cor:${corDe(c.codigo)}` : null,
      onclick: () => abrirDestaque(c.codigo),
    },
      el('span', { class: 'cod' }, c.codigo),
      el('span', { class: 'nome' }, titulo(c.nome),
        porHorario && !t && boas.length ? el('small', { class: 'horarios-opt' }, boas.slice(0, 3).map((x) => `T${x.turma}: ${descreverHorario(x.horario)}`).join(' · ') + (boas.length > 3 ? ` · +${boas.length - 3}` : '')) : null),
      el('span', { class: 'meta' },
        temPerfil() && jaFez(c.codigo) ? icone('ok', 'Feita') : temPerfil() && requisitosDe(c).pre === false ? icone('falta', 'Falta pré-requisito') : null,
        [c.ch ? `${c.ch}h` : null,
          temPerfil() && jaFez(c.codigo) ? 'feita' : temPerfil() && requisitosDe(c).pre === false ? 'falta pré-requisito' : null,
          meta].filter(Boolean).join(' · ')))));
  }
  lista.append(ul);
}

// No celular a grade fica abaixo da lista: um botão flutuante leva até ela
// e some quando a grade já está na tela.
function configurarAtalhoGrade() {
  const botao = $('ir-grade');
  const celular = matchMedia('(max-width: 1000px)');
  let gradeVisivel = false;
  const atualizar = () => { botao.hidden = !celular.matches || gradeVisivel; };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { gradeVisivel = e.isIntersecting; atualizar(); }, { threshold: 0.15 })
      .observe($('sua-grade'));
  }
  celular.addEventListener('change', atualizar);
  atualizar();
}

// ---------- Disciplina em destaque (popup) ----------
function configurarDestaque() {
  const dlg = $('destaque');
  const fechar = () => dlg.close();
  $('destaque-fechar').addEventListener('click', fechar);
  $('destaque-ok').addEventListener('click', fechar);
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) fechar(); }); // clique fora
  dlg.addEventListener('close', () => {
    estado.destaque = null; estado.previa = null;
    renderLista(); renderGrade();
  });
  $('destaque-fixar').addEventListener('click', () => {
    const cod = estado.destaque;
    if (estado.extras.includes(cod)) estado.extras = estado.extras.filter((x) => x !== cod);
    else estado.extras.push(cod);
    salvar(); renderTudo();
  });
}

function abrirDestaque(codigo) {
  estado.destaque = codigo;
  renderDestaque();
  const dlg = $('destaque');
  if (!dlg.open) dlg.showModal();
}

function renderDestaque() {
  const cod = estado.destaque;
  if (!cod) return;
  const c = porCodigo()[cod];
  if (!c) return;
  const tipo = c.tipo === 'obrigatoria' ? `Obrigatória do ${c.semestre}º semestre` : titulo(c.tipo);
  $('destaque-titulo').textContent = tipo;
  const caixa = $('destaque-conteudo');
  caixa.innerHTML = '';
  caixa.append(cartao(c));
  const obrigVisivel = c.tipo === 'obrigatoria' && disciplinasVisiveis().obrig.some((x) => x.codigo === cod);
  const fixar = $('destaque-fixar');
  fixar.hidden = obrigVisivel;
  fixar.textContent = estado.extras.includes(cod) ? 'Tirar da minha lista' : 'Fixar na minha lista';
}

function alternarTurma(codigo, t) {
  if (estado.escolhidas[codigo]?.turma === t.turma) delete estado.escolhidas[codigo];
  else {
    // Choque com estágio/trabalho: não entra (o compromisso não é substituído por uma turma).
    const fixos = compromissosEm(t);
    if (fixos.length) { avisarCompromisso(codigo, t, fixos); return; }
    // Choque com o que já está na grade: pergunta antes, nunca sobrepõe.
    const choques = conflitos(t, codigo);
    if (choques.length) { confirmarSubstituicao(codigo, t, choques); return; }
    estado.escolhidas[codigo] = t;
  }
  salvar();
  renderTudo();
}

// ---------- Confirmação de choque de horário ----------
let pendenteChoque = null; // {codigo, t, choques}
function nomeDisciplina(cod) {
  const n = porCodigo()[cod]?.nome || estado.dados?.outros?.[cod];
  return n ? `${cod} ${titulo(n)}` : cod;
}

function modoChoque(substituir) {
  $('choque-pergunta').hidden = !substituir;
  $('choque-substituir').hidden = !substituir;
  $('choque-dica').hidden = substituir;
  $('choque-cancelar').textContent = substituir ? 'Cancelar' : 'Entendi';
}

function avisarCompromisso(codigo, t, fixos) {
  pendenteChoque = null;
  modoChoque(false);
  $('choque-texto').textContent = `${nomeDisciplina(codigo)}, turma ${t.turma} (${descreverHorario(t.horario)}), `
    + `cai no horário que você reservou para:`;
  const lista = $('choque-lista');
  lista.innerHTML = '';
  for (const c of fixos) lista.append(el('li', {}, el('b', {}, c.nome), ` · ${descreverCompromisso(c)}`));
  const dlg = $('choque');
  if (!dlg.open) dlg.showModal();
  $('choque-cancelar').focus();
}

function confirmarSubstituicao(codigo, t, choques) {
  pendenteChoque = { codigo, t, choques };
  modoChoque(true);
  $('choque-texto').textContent = `${nomeDisciplina(codigo)}, turma ${t.turma} (${descreverHorario(t.horario)}), `
    + `não é compatível com o que você já selecionou. Choca com:`;
  const lista = $('choque-lista');
  lista.innerHTML = '';
  for (const cod of choques) {
    const e = estado.escolhidas[cod];
    lista.append(el('li', {}, el('b', {}, nomeDisciplina(cod)), ` · turma ${e.turma} · ${descreverHorario(e.horario)}`));
  }
  $('choque-substituir').textContent = choques.length > 1 ? `Substituir as ${choques.length}` : 'Substituir';
  const dlg = $('choque');
  if (!dlg.open) dlg.showModal();
  $('choque-cancelar').focus();
}

function configurarChoque() {
  const dlg = $('choque');
  const fechar = () => { pendenteChoque = null; dlg.close(); };
  $('choque-fechar').addEventListener('click', fechar);
  $('choque-cancelar').addEventListener('click', fechar);
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) fechar(); });
  $('choque-substituir').addEventListener('click', () => {
    const p = pendenteChoque;
    if (p) {
      for (const cod of p.choques) delete estado.escolhidas[cod];
      estado.escolhidas[p.codigo] = p.t;
      avisar(`${p.codigo} entrou na grade no lugar de ${p.choques.join(', ')}.`);
      salvar();
    }
    fechar();
  });
  dlg.addEventListener('close', () => {
    estado.previa = null;
    renderTudo();
  });
}

// ---------- Estágio, trabalho e outros horários fixos ----------
// A pessoa marca livremente as aulas de cada dia (escala flexível). O "preencher rápido"
// marca um intervalo igual em vários dias, e depois dá para ajustar célula por célula.
let editandoFixo = null; // índice em estado.compromissos ou null (novo)
const fixoAulas = new Set();
const fixoDias = new Set();

function renderCompromissos() {
  const ul = $('lista-fixos');
  ul.innerHTML = '';
  estado.compromissos.forEach((c, i) => ul.append(el('li', { class: 'fixo-item' },
    el('span', { class: 'bolinha fixo' }),
    el('button', { type: 'button', class: 'link-botao fixo-editar', title: 'Editar horário', onclick: () => abrirCompromisso(i) },
      el('b', {}, c.nome), ` · ${descreverCompromisso(c)}`),
    el('button', { class: 'x', type: 'button', title: `Tirar ${c.nome}`, 'aria-label': `Tirar ${c.nome}`, onclick: () => {
      estado.compromissos.splice(i, 1); salvar(); renderTudo(); avisar(`${c.nome} saiu da grade.`);
    } }, '×'))));
  const btn = $('add-fixo');
  btn.hidden = estado.compromissos.length >= LIMITE_COMPROMISSOS;
  btn.textContent = estado.compromissos.length ? '+ Outro horário fixo' : '+ Horário de estágio ou trabalho';
}

function lerFixo() {
  return validarCompromissos([{ nome: $('fixo-nome').value.trim() || 'Estágio', aulas: [...fixoAulas] }])[0] || null;
}
// Turmas da grade que deixam de caber com este compromisso.
function turmasAtingidas(c) {
  const bloq = new Set(aulasDoCompromisso(c));
  return Object.entries(estado.escolhidas).filter(([, t]) => t.aulas.some((a) => bloq.has(a))).map(([cod]) => cod);
}

function renderFixoDias() {
  const caixa = $('fixo-dias');
  caixa.innerHTML = '';
  for (const [d, nome] of Object.entries(DIAS)) {
    caixa.append(el('button', { type: 'button', class: `dia${fixoDias.has(d) ? ' marcado' : ''}`, 'aria-pressed': fixoDias.has(d) ? 'true' : 'false',
      onclick: () => { if (fixoDias.has(d)) fixoDias.delete(d); else fixoDias.add(d); renderFixoDias(); } }, nome));
  }
}

// Mini-grade clicável (clique ou arraste para marcar várias). Cabeçalho do dia ou da faixa marca a coluna ou a linha.
function renderFixoGrade() {
  const tab = $('fixo-grade');
  tab.innerHTML = '';
  const dias = Object.keys(DIAS);
  const alternarVarias = (chaves) => {
    const todas = chaves.every((k) => fixoAulas.has(k));
    chaves.forEach((k) => (todas ? fixoAulas.delete(k) : fixoAulas.add(k)));
    renderFixoGrade();
  };
  tab.append(el('thead', {}, el('tr', {}, el('th', {}, ''), dias.map((d) => el('th', {},
    el('button', { type: 'button', class: 'cab', title: `Marcar ou desmarcar ${DIAS[d]} inteira`,
      onclick: () => alternarVarias(AULAS.map(([k]) => d + k)) }, DIAS[d]))))));
  const corpo = el('tbody');
  for (const [k, ini, fim] of AULAS) {
    corpo.append(el('tr', { class: k === 'T1' || k === 'N1' ? 'quebra' : null },
      el('th', {}, el('button', { type: 'button', class: 'cab hora-fixo', title: `Marcar ou desmarcar ${ini}–${fim} em todos os dias`,
        onclick: () => alternarVarias(dias.filter((d) => d !== '7').map((d) => d + k)) }, `${ini}–${fim}`)),
      dias.map((d) => el('td', {}, el('button', {
        type: 'button', class: `celula${fixoAulas.has(d + k) ? ' marcada' : ''}`, 'data-aula': d + k,
        'aria-pressed': fixoAulas.has(d + k) ? 'true' : 'false', 'aria-label': `${DIAS[d]} ${ini}–${fim}`, title: `${DIAS[d]} ${ini}–${fim}`,
      })))));
  }
  tab.append(corpo);
  renderFixoPrevia();
}

function renderFixoPrevia() {
  const p = $('fixo-previa');
  p.innerHTML = '';
  p.classList.remove('erro');
  const c = lerFixo();
  $('fixo-salvar').disabled = !c;
  if (!c) { p.append('Marque na grade abaixo os horários em que você não pode ter aula.'); return; }
  p.append(el('b', {}, 'Ocupa: '), descreverCompromisso(c));
  const sai = turmasAtingidas(c);
  if (sai.length) {
    p.classList.add('erro');
    p.append(el('br'), `Ao salvar, sai${sai.length > 1 ? 'em' : ''} da grade: ${sai.map(nomeDisciplina).join(', ')}.`);
  }
}

// Arrastar: o primeiro toque decide se marca ou desmarca; funciona com mouse e dedo.
function configurarArrasteFixo() {
  const tab = $('fixo-grade');
  let modo = null;
  const aplicar = (alvo) => {
    const b = alvo?.closest?.('button.celula');
    if (!b || !tab.contains(b)) return;
    const k = b.dataset.aula;
    if (modo) fixoAulas.add(k); else fixoAulas.delete(k);
    b.classList.toggle('marcada', modo);
    b.setAttribute('aria-pressed', modo ? 'true' : 'false');
    renderFixoPrevia();
  };
  tab.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('button.celula');
    if (!b) return;
    ev.preventDefault();
    modo = !fixoAulas.has(b.dataset.aula);
    aplicar(b);
  });
  tab.addEventListener('pointermove', (ev) => { if (modo !== null) aplicar(document.elementFromPoint(ev.clientX, ev.clientY)); });
  const parar = () => { modo = null; };
  window.addEventListener('pointerup', parar);
  window.addEventListener('pointercancel', parar);
  // Teclado (Enter/Espaço) gera click sem pointerdown.
  tab.addEventListener('click', (ev) => {
    if (ev.detail !== 0) return;
    const b = ev.target.closest('button.celula');
    if (!b) return;
    modo = !fixoAulas.has(b.dataset.aula); aplicar(b); modo = null;
  });
}

// ---------- Menu ao clicar num horário da grade ----------
// Horário livre: marcar como estágio (ou outro horário fixo) ou buscar optativas.
// Horário de estágio: desmarcar só aquela aula ou abrir o horário completo.
function fecharMenuCelula() {
  const m = $('menu-celula');
  if (m.hidden) return;
  m.hidden = true;
  m.innerHTML = '';
  document.querySelector('.grade .menu-aberto')?.classList.remove('menu-aberto');
}

function marcarAulaFixa(aula, i) {
  if (i == null) {
    estado.compromissos.push({ nome: 'Estágio', aulas: [aula] });
  } else {
    const c = estado.compromissos[i];
    c.aulas = ordenarAulas(new Set([...c.aulas, aula]));
  }
  const c = estado.compromissos[i ?? estado.compromissos.length - 1];
  salvar(); renderTudo();
  avisar(`${DIAS[aula[0]]} ${HORA[aula.slice(1)].inicio}–${HORA[aula.slice(1)].fim} marcado como ${c.nome}.`);
}

function desmarcarAulaFixa(aula, i) {
  const c = estado.compromissos[i];
  c.aulas = c.aulas.filter((a) => a !== aula);
  if (!c.aulas.length) estado.compromissos.splice(i, 1);
  salvar(); renderTudo();
  avisar(c.aulas.length ? `Horário tirado de ${c.nome}.` : `${c.nome} saiu da grade.`);
}

function abrirMenuCelula(alvo, d, k, fixo = null) {
  const m = $('menu-celula');
  const jaAberto = !m.hidden && m.dataset.aula === d + k;
  fecharMenuCelula();
  if (jaAberto) return;
  const aula = d + k;
  const faixa = `${DIAS[d]} ${HORA[k].inicio}–${HORA[k].fim}`;
  const botao = (texto, acao, classe) => el('button', { type: 'button', role: 'menuitem', class: classe || null,
    onclick: () => { fecharMenuCelula(); acao(); } }, texto);
  m.dataset.aula = aula;
  m.append(el('div', { class: 'menu-titulo' }, faixa));
  if (fixo != null) {
    const c = estado.compromissos[fixo];
    m.append(botao(`Desmarcar este horário de ${c.nome}`, () => desmarcarAulaFixa(aula, fixo)),
      botao(`Editar ${c.nome} completo`, () => abrirCompromisso(fixo)));
  } else {
    if (!estado.compromissos.length) m.append(botao('Marcar como estágio', () => marcarAulaFixa(aula, null), 'principal'));
    else estado.compromissos.forEach((c, i) => m.append(botao(`Marcar como ${c.nome}`, () => marcarAulaFixa(aula, i), i === 0 ? 'principal' : null)));
    m.append(botao('Buscar optativas neste horário', () => buscarOptativasEm(d, k)));
  }
  m.hidden = false;
  alvo.classList.add('menu-aberto');
  // Posiciona embaixo da célula, sem sair da tela.
  const r = alvo.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  let y = r.bottom + 6;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
  m.style.left = `${x}px`; m.style.top = `${y}px`;
  m.querySelector('button')?.focus();
}

function configurarMenuCelula() {
  document.addEventListener('pointerdown', (ev) => {
    const m = $('menu-celula');
    if (!m.hidden && !m.contains(ev.target) && !ev.target.closest('.grade .menu-aberto')) fecharMenuCelula();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharMenuCelula(); });
  addEventListener('resize', fecharMenuCelula);
  document.addEventListener('scroll', fecharMenuCelula, true);
}

function abrirCompromisso(i = null) {
  editandoFixo = i;
  const c = i == null ? null : estado.compromissos[i];
  $('fixo-titulo').textContent = c ? `Editar ${c.nome}` : 'Estágio ou trabalho';
  $('fixo-nome').value = c ? c.nome : '';
  fixoAulas.clear();
  (c ? c.aulas : []).forEach((a) => fixoAulas.add(a));
  fixoDias.clear();
  '23456'.split('').forEach((d) => fixoDias.add(d));
  $('fixo-inicio').value = '14:00';
  $('fixo-fim').value = '18:00';
  $('fixo-rapido').open = !c;
  $('fixo-excluir').hidden = !c;
  renderFixoDias();
  renderFixoGrade();
  $('compromisso').showModal();
  $('fixo-nome').focus();
}

function configurarCompromisso() {
  const dlg = $('compromisso');
  const fechar = () => dlg.close();
  $('add-fixo').addEventListener('click', () => abrirCompromisso(null));
  $('fixo-fechar').addEventListener('click', fechar);
  $('fixo-cancelar').addEventListener('click', fechar);
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) fechar(); });
  configurarArrasteFixo();
  $('fixo-marcar').addEventListener('click', () => {
    const ini = $('fixo-inicio').value, fim = $('fixo-fim').value;
    const erro = $('fixo-erro-rapido');
    erro.textContent = !fixoDias.size ? 'Escolha pelo menos um dia.' : !ini || !fim ? 'Preencha início e fim.'
      : ini >= fim ? 'O fim tem que ser depois do início.' : '';
    if (erro.textContent) return;
    const novas = aulasEntre(fixoDias, ini, fim);
    if (!novas.length) { erro.textContent = 'Esse horário fica fora das aulas da UnB (08:00 às 22:30).'; return; }
    novas.forEach((a) => fixoAulas.add(a));
    renderFixoGrade();
  });
  $('fixo-limpar').addEventListener('click', () => { fixoAulas.clear(); renderFixoGrade(); });
  $('fixo-nome').addEventListener('input', renderFixoPrevia);
  $('fixo-excluir').addEventListener('click', () => {
    if (editandoFixo != null) {
      const [c] = estado.compromissos.splice(editandoFixo, 1);
      salvar(); renderTudo(); avisar(`${c.nome} saiu da grade.`);
    }
    fechar();
  });
  $('fixo-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = lerFixo();
    if (!c) { renderFixoPrevia(); return; }
    const sai = turmasAtingidas(c);
    for (const cod of sai) delete estado.escolhidas[cod];
    if (editandoFixo == null) estado.compromissos.push(c); else estado.compromissos[editandoFixo] = c;
    salvar(); renderTudo();
    avisar(`${c.nome} na grade: ${descreverCompromisso(c)}.${sai.length ? ` Saiu: ${sai.join(', ')}.` : ''}`);
    fechar();
  });
}

function corDe(codigo) {
  const cods = Object.keys(estado.escolhidas).sort();
  let i = cods.indexOf(codigo);
  if (i < 0) i = [...codigo].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  return CORES[i % CORES.length];
}

function renderGrade() {
  const tab = $('grade');
  const comps = porCodigo();
  const ocupacao = {}; // "2M1" -> [{codigo, turma, previa}]
  const marcar = (codigo, t, previa) => t.aulas.forEach((a) => (ocupacao[a] ||= []).push({ codigo, t, previa }));
  for (const [cod, t] of Object.entries(estado.escolhidas)) marcar(cod, t, false);
  const p = estado.previa;
  if (p && estado.escolhidas[p.codigo]?.turma !== p.turma.turma) marcar(p.codigo, p.turma, true);
  for (const x of estado.previaSugestao || []) if (!estado.escolhidas[x.c.codigo]) marcar(x.c.codigo, x.turma, true);
  // Compromissos fixos entram primeiro na célula.
  estado.compromissos.forEach((c, i) => aulasDoCompromisso(c).forEach((a) => (ocupacao[a] ||= []).unshift({ fixo: c, i })));

  const usados = Object.keys(ocupacao);
  const temSab = usados.some((a) => a[0] === '7');
  const dias = Object.keys(DIAS).filter((d) => d !== '7' || temSab);
  const temNoite = usados.some((a) => a[1] === 'N');
  const linhas = AULAS.filter(([k]) => k[0] !== 'N' || temNoite);

  tab.innerHTML = '';
  tab.append(el('thead', {}, el('tr', {}, el('th', {}, ''), dias.map((d) => el('th', {}, DIAS[d])))));
  const corpo = el('tbody');
  for (const [k, ini, fim] of linhas) {
    corpo.append(el('tr', { class: k === 'T1' || k === 'N1' ? 'quebra' : null },
      rotuloHora(k, ini, fim),
      dias.map((d) => {
        const itens = ocupacao[`${d}${k}`] || [];
        if (!itens.length) return el('td', {
          class: 'livre', title: `${DIAS[d]} ${ini}–${fim}: marcar como estágio ou buscar optativas`,
          onclick: (ev) => abrirMenuCelula(ev.currentTarget, d, k),
        });
        const choque = itens.length > 1;
        const junta = juntarBloco(ocupacao, d, k, linhas.map(([x]) => x), (x) => x.codigo || x.fixo);
        return el('td', { class: choque ? 'choque' : null },
          itens.map(({ codigo, t, previa, fixo, i }) => fixo ? el('button', {
            type: 'button', class: `bloco fixo${junta.classe}`, title: `${fixo.nome} · ${descreverCompromisso(fixo)}`,
            onclick: (ev) => abrirMenuCelula(ev.currentTarget, d, k, i),
          }, junta.ordem ? '\u00a0' : fixo.nome) : el('div', {
            class: `bloco${previa ? ' previa' : ''}${junta.classe}`, style: `--cor:${corDe(codigo)}`,
            title: `${codigo} ${comps[codigo]?.nome || ''} · Turma ${t.turma} · ${t.local || ''}`,
          }, junta.ordem === 0 ? codigo : junta.ordem === 1 ? `T${t.turma}` : '\u00a0')));
      })));
  }
  tab.append(corpo);

  const lista = $('escolhidas');
  lista.innerHTML = '';
  const cods = Object.keys(estado.escolhidas).sort();
  let ch = 0, choques = 0, semReq = 0;
  for (const cod of cods) {
    const t = estado.escolhidas[cod];
    const c = comps[cod];
    ch += c?.ch || 0;
    if (conflitos(t, cod).length) choques++;
    const r = temPerfil() && c ? requisitosDe(c) : null;
    if (r?.pre === false) semReq++;
    lista.append(el('li', { style: `--cor:${corDe(cod)}` },
      el('span', { class: 'bolinha' }),
      el('span', {}, el('b', {}, cod), ` ${titulo(c?.nome || '')} · T${t.turma}`,
        r?.pre === false ? el('small', { class: 'aviso' }, ' · ', icone('falta'), `falta ${r.faltamPre.join(', ')}`) : null),
      el('button', { class: 'x', title: 'Tirar da grade', 'aria-label': 'Tirar da grade', onclick: () => {
        delete estado.escolhidas[cod]; salvar(); renderTudo();
      } }, '×')));
  }
  $('resumo').textContent = cods.length
    ? `${cods.length} disciplina${cods.length > 1 ? 's' : ''} · ${ch}h · ${ch / 15} créditos${choques ? ' · há choque de horário' : ''}${semReq ? ` · ${semReq} sem pré-requisito` : ''}`
    : 'Escolha turmas para montar a grade';
  $('resumo').classList.toggle('alerta', choques > 0 || semReq > 0);
  $('limpar').hidden = !cods.length;
  renderCompromissos();
  $('ir-grade').textContent = cods.length ? `Ver minha grade (${cods.length})` : 'Ver minha grade';
  renderSalvamento();
}

// ---------- Grades salvas ----------
const gradeAberta = () => listarGrades().find((g) => g.id === estado.aberta) || null;

function assinatura(g) {
  const esc = g.escolhidas || {};
  return JSON.stringify([g.curriculo, Number(g.semestre), !!g.atrasadas, [...(g.extras || [])].sort(),
    Object.keys(esc).sort().map((c) => [c, typeof esc[c] === 'string' ? esc[c] : esc[c]?.turma]),
    (g.compromissos || []).map((c) => [c.nome, c.aulas.join(' ')])]);
}
const gradeAtual = () => ({
  curso: estado.curso, curriculo: estado.curriculo, semestre: estado.semestre, atrasadas: estado.atrasadas,
  extras: [...estado.extras], escolhidas: turmasEscolhidas(), compromissos: structuredClone(estado.compromissos),
});

let avisoTimer = null;
function avisar(texto, erro = false) {
  const p = $('aviso-grade');
  p.textContent = texto;
  p.classList.toggle('erro', erro);
  clearTimeout(avisoTimer);
  if (!erro) avisoTimer = setTimeout(() => { p.textContent = ''; }, 4000);
}

function salvarGrade(comoNova) {
  const lista = listarGrades();
  const atual = comoNova ? null : lista.find((g) => g.id === estado.aberta);
  let nome = $('nome-grade').value.trim();
  if (comoNova && atual === null && nome && nome === gradeAberta()?.nome) nome += ' (cópia)';
  if (!nome) {
    let n = lista.length + 1;
    while (lista.some((g) => g.nome === `Grade ${n}`)) n++;
    nome = `Grade ${n}`;
  }
  const agora = new Date().toISOString();
  const { ano, periodo } = estado.indice;
  const dados = { ...gradeAtual(), nome, periodo: ano ? `${ano}.${periodo}` : null, atualizadaEm: agora };
  if (atual) Object.assign(atual, dados);
  else {
    const id = novoIdGrade();
    lista.unshift({ id, criadaEm: agora, ...dados });
    estado.aberta = id;
  }
  const ok = gravarGrades(lista);
  $('nome-grade').value = nome;
  salvar();
  avisar(ok ? `“${nome}” salva.` : `“${nome}” guardada só até fechar a página: este navegador não deixa salvar.`, !ok);
}

function novaGrade() {
  estado.aberta = null;
  estado.escolhidas = {};
  estado.extras = [];
  $('nome-grade').value = '';
  salvar();
  renderTudo();
  avisar('Grade nova em branco. As grades salvas continuam na lista.');
}

function renderSalvamento() {
  const g = gradeAberta();
  const alterada = g && assinatura(g) !== assinatura(gradeAtual());
  const ed = $('editando');
  ed.innerHTML = '';
  if (g) {
    ed.append('Editando ', el('b', {}, g.nome),
      alterada ? el('span', { class: 'pendente-salvar' }, ' · alterações não salvas') : ' · tudo salvo');
  } else {
    ed.append('Esta grade ainda não foi salva.');
  }
  $('salvar-grade').textContent = g ? 'Salvar alterações' : 'Salvar';
  $('salvar-nova').hidden = !g;
  renderListaGrades();
}

function renderListaGrades() {
  const lista = listarGrades();
  $('qtd-grades').textContent = lista.length ? `(${lista.length})` : '';
  const ul = $('lista-grades');
  ul.innerHTML = '';
  if (!lista.length) { ul.append(el('li', { class: 'vazio' }, 'Nenhuma grade salva ainda.')); return; }
  const cursos = Object.fromEntries((estado.indice?.cursos || []).map((c) => [c.id, c]));
  for (const g of lista) {
    const n = Object.keys(g.escolhidas || {}).length;
    const curso = cursos[g.curso];
    const detalhes = [curso ? titulo(curso.nome) : null, `${g.semestre}º sem`, `${n} disciplina${n === 1 ? '' : 's'}`,
      g.atualizadaEm ? `salva em ${dataCurta(g.atualizadaEm)}` : null].filter(Boolean).join(' · ');
    const excluir = el('button', { type: 'button', class: 'perigo', onclick: () => {
      if (!excluir.classList.contains('confirmar')) {
        excluir.classList.add('confirmar'); excluir.textContent = 'Confirmar';
        setTimeout(() => { excluir.classList.remove('confirmar'); excluir.textContent = 'Excluir'; }, 4000);
        return;
      }
      registrarExclusao(g.id);
      gravarGrades(listarGrades().filter((x) => x.id !== g.id));
      if (estado.aberta === g.id) { estado.aberta = null; salvar(); }
      renderSalvamento();
      avisar(`“${g.nome}” excluída.`);
    } }, 'Excluir');
    const logado = typeof Nuvem !== 'undefined' && !!Nuvem.usuario;
    const botaoAtiva = g.ativa
      ? el('a', { class: 'botao-link', href: 'ativa.html' }, 'Ver faltas')
      : botaoConfirmar('Tornar ativa', 'Confirmar grade ativa', () => {
        definirGradeAtiva(g.id); renderListaGrades();
        avisar(`“${g.nome}” agora é a sua grade ativa.`);
      }, { class: 'botao-ativar', disabled: !logado,
        title: logado ? 'Usar esta grade no controle de faltas do semestre' : 'Entre com o Google para usar a grade ativa' });
    ul.append(el('li', { class: g.id === estado.aberta ? 'atual' : null },
      el('div', { class: 'info' }, el('b', {}, g.nome, g.ativa ? el('span', { class: 'selo-ativa' }, 'Ativa') : null), el('small', {}, detalhes)),
      botaoAtiva,
      g.id === estado.aberta ? null : el('button', { type: 'button', onclick: () => abrirGrade(g) }, 'Abrir'),
      el('button', { type: 'button', title: 'Criar uma cópia para testar outra combinação', onclick: () => {
        const { nuvemEm, ativa, frequencia, ...base } = structuredClone(g);
        const copia = { ...base, id: novoIdGrade(), nome: `${g.nome} (cópia)`.slice(0, 60),
          criadaEm: new Date().toISOString(), atualizadaEm: new Date().toISOString() };
        const l = listarGrades(); l.splice(l.findIndex((x) => x.id === g.id) + 1, 0, copia);
        gravarGrades(l); renderListaGrades(); avisar(`Cópia “${copia.nome}” criada.`);
      } }, 'Duplicar'),
      excluir));
  }
}

// ---------- Compartilhar por link ----------
async function compartilhar() {
  const cods = Object.keys(estado.escolhidas);
  if (!cods.length) { avisar('Escolha pelo menos uma turma antes de compartilhar.', true); return; }
  const g = gradeAberta();
  const link = linkDaGrade({ ...gradeAtual(), nome: (g?.nome || $('nome-grade').value || 'Minha grade').trim(),
    periodo: estado.indice.ano ? `${estado.indice.ano}.${estado.indice.periodo}` : null });
  if (!link) { avisar('Não foi possível gerar o link.', true); return; }
  // No celular, abre o menu de compartilhar do sistema; no PC, copia o link.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: 'Minha grade · Grade Horária UnB', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(link);
    avisar('Link copiado. Quem abrir vê esta grade e pode salvar uma cópia.');
  } catch {
    const campo = $('link-gerado');
    campo.value = link; campo.hidden = false; campo.select();
    avisar('Copie o link abaixo.');
  }
}

// ---------- Exportar como PNG ou PDF (desenha a grade num canvas, sem bibliotecas) ----------
function exportarGrade(formato = 'png') {
  const comps = porCodigo();
  const cods = Object.keys(estado.escolhidas).sort();
  if (!cods.length) { avisar(`Escolha pelo menos uma turma antes de baixar ${formato === 'pdf' ? 'o PDF' : 'a imagem'}.`, true); return; }
  const usados = [...cods.flatMap((c) => estado.escolhidas[c].aulas), ...aulasBloqueadas()];
  const dias = Object.keys(DIAS).filter((d) => d !== '7' || usados.some((a) => a[0] === '7'));
  // Só as faixas do dia que têm aula (com uma linha de folga), para a imagem não ficar enorme.
  const idx = usados.map((a) => AULAS.findIndex(([k]) => k === a.slice(1))).filter((i) => i >= 0);
  const ini = Math.max(0, Math.min(...idx) - 1), fim = Math.min(AULAS.length - 1, Math.max(...idx) + 1);
  const linhas = AULAS.slice(ini, fim + 1);

  const L = 1200, M = 48, colHora = 150, altLinha = 40;
  const colDia = (L - 2 * M - colHora) / dias.length;
  const fonte = (peso, tam) => `${peso} ${tam}px ${FONTE}`;
  const medir = document.createElement('canvas').getContext('2d');
  // Legenda: uma linha por disciplina, quebrada se for longa.
  const larguraTexto = L - 2 * M - 28;
  const quebrar = (texto, f) => {
    medir.font = f;
    const palavras = texto.split(' '); const res = []; let linha = '';
    for (const p of palavras) {
      const t = linha ? `${linha} ${p}` : p;
      if (medir.measureText(t).width > larguraTexto && linha) { res.push(linha); linha = p; } else linha = t;
    }
    if (linha) res.push(linha);
    return res;
  };
  const legenda = cods.map((c) => {
    const t = estado.escolhidas[c];
    return {
      c, cor: corDe(c),
      l1: quebrar(`${c} · ${titulo(comps[c]?.nome || '')} · Turma ${t.turma}`, fonte(600, 17)),
      l2: quebrar([descreverHorario(t.horario), t.local, titulo(limparDocente(t.docente))].filter(Boolean).join(' · '), fonte(400, 15)),
    };
  });
  for (const f of estado.compromissos) {
    legenda.push({ fixo: true, cor: '#6b7280', l1: quebrar(f.nome, fonte(600, 17)), l2: quebrar(descreverCompromisso(f), fonte(400, 15)) });
  }
  const altLegenda = legenda.reduce((s, x) => s + x.l1.length * 22 + x.l2.length * 20 + 12, 0);
  const topoTabela = M + 110;
  const altTabela = altLinha * (linhas.length + 1);
  const H = topoTabela + altTabela + 36 + altLegenda + 50;

  const escala = 2;
  const cv = document.createElement('canvas');
  cv.width = L * escala; cv.height = H * escala;
  const ctx = cv.getContext('2d');
  ctx.scale(escala, escala);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, L, H);
  ctx.textBaseline = 'middle';

  // Cabeçalho
  const g = gradeAberta();
  const curso = estado.indice.cursos.find((c) => c.id === estado.curso);
  const cur = curso?.curriculos.find((r) => r.id === estado.curriculo);
  const ch = cods.reduce((s, c) => s + (comps[c]?.ch || 0), 0);
  ctx.fillStyle = '#0b57d0'; ctx.fillRect(0, 0, L, 6);
  ctx.fillStyle = '#111827'; ctx.font = fonte(700, 30);
  ctx.fillText(g ? g.nome : 'Minha grade', M, M + 8);
  ctx.fillStyle = '#4b5563'; ctx.font = fonte(400, 17);
  const { ano, periodo } = estado.indice;
  ctx.fillText([curso ? nomeCurso(curso) : null, cur ? `Currículo ${cur.codigo}` : null, `${estado.semestre}º semestre`,
    ano ? `Oferta ${ano}.${periodo}` : null].filter(Boolean).join(' · '), M, M + 44);
  ctx.fillText(`${cods.length} disciplina${cods.length > 1 ? 's' : ''} · ${ch}h · ${ch / 15} créditos`, M, M + 70);

  // Tabela
  ctx.font = fonte(600, 15); ctx.textAlign = 'center'; ctx.fillStyle = '#374151';
  dias.forEach((d, i) => ctx.fillText(DIAS[d], M + colHora + colDia * (i + 0.5), topoTabela + altLinha / 2));
  linhas.forEach(([k, hi, hf], r) => {
    const y = topoTabela + altLinha * (r + 1);
    ctx.textAlign = 'right'; ctx.fillStyle = '#374151'; ctx.font = fonte(600, 15);
    ctx.fillText(`${hi}–${hf}`, M + colHora - 34, y + altLinha / 2);
    ctx.fillStyle = '#9ca3af'; ctx.font = fonte(400, 12);
    ctx.fillText(k, M + colHora - 10, y + altLinha / 2);
    ctx.strokeStyle = (k === 'T1' || k === 'N1') ? '#9ca3af' : '#e5e7eb';
    ctx.lineWidth = (k === 'T1' || k === 'N1') ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(M + colHora, y); ctx.lineTo(L - M, y); ctx.stroke();
  });
  ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 1;
  const yFim = topoTabela + altTabela;
  ctx.beginPath(); ctx.moveTo(M + colHora, yFim); ctx.lineTo(L - M, yFim); ctx.stroke();
  for (let i = 0; i <= dias.length; i++) {
    const x = M + colHora + colDia * i;
    ctx.beginPath(); ctx.moveTo(x, topoTabela + altLinha); ctx.lineTo(x, yFim); ctx.stroke();
  }

  // Blocos: aulas seguidas da mesma disciplina viram um bloco só; choques dividem a coluna.
  const ocup = {};
  for (const c of cods) for (const a of estado.escolhidas[c].aulas) (ocup[a] ||= []).push(c);
  const retangulo = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  // Estágio/trabalho: blocos cinza com o nome (nenhuma turma cai neles).
  for (const f of estado.compromissos) {
    const meus = new Set(aulasDoCompromisso(f));
    dias.forEach((d, i) => {
      let r = 0;
      while (r < linhas.length) {
        if (!meus.has(d + linhas[r][0])) { r++; continue; }
        let r2 = r;
        while (r2 + 1 < linhas.length && meus.has(d + linhas[r2 + 1][0])) r2++;
        const x = M + colHora + colDia * i + 3, y = topoTabela + altLinha * (r + 1) + 3;
        const w = colDia - 6, h = altLinha * (r2 - r + 1) - 6;
        ctx.fillStyle = '#e5e7eb'; retangulo(x, y, w, h, 6);
        ctx.fillStyle = '#374151'; ctx.textAlign = 'center'; ctx.font = fonte(600, 14);
        let nome = f.nome;
        while (nome.length > 3 && ctx.measureText(nome).width > w - 10) nome = nome.slice(0, -2);
        ctx.fillText(nome === f.nome ? nome : `${nome}…`, x + w / 2, y + h / 2);
        r = r2 + 1;
      }
    });
  }
  for (const c of cods) {
    const meus = new Set(estado.escolhidas[c].aulas);
    dias.forEach((d, i) => {
      let r = 0;
      while (r < linhas.length) {
        if (!meus.has(d + linhas[r][0])) { r++; continue; }
        let r2 = r;
        while (r2 + 1 < linhas.length && meus.has(d + linhas[r2 + 1][0])) r2++;
        const vizinhos = Math.max(...linhas.slice(r, r2 + 1).map(([k]) => ocup[d + k].length));
        const pos = ocup[d + linhas[r][0]].indexOf(c);
        const w = (colDia - 6) / vizinhos;
        const x = M + colHora + colDia * i + 3 + w * pos, y = topoTabela + altLinha * (r + 1) + 3;
        const h = altLinha * (r2 - r + 1) - 6;
        // Mesmo desenho do site: fundo claro na cor da matéria e um filete à esquerda.
        const lb = w - (vizinhos > 1 ? 2 : 0);
        ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, lb, h, 5); ctx.clip();
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, lb, h);
        ctx.fillStyle = corDe(c); ctx.globalAlpha = 0.15; ctx.fillRect(x, y, lb, h);
        ctx.globalAlpha = 1; ctx.fillRect(x, y, 4, h); ctx.restore();
        ctx.fillStyle = '#1f1f1f'; ctx.textAlign = 'center';
        ctx.font = fonte(600, vizinhos > 1 ? 12 : 15);
        const t = estado.escolhidas[c];
        const meio = x + (w - (vizinhos > 1 ? 2 : 0)) / 2;
        if (h > 44 && vizinhos === 1) {
          ctx.fillText(c, meio, y + h / 2 - 9);
          ctx.font = fonte(400, 13); ctx.fillText(`Turma ${t.turma}`, meio, y + h / 2 + 10);
        } else ctx.fillText(c, meio, y + h / 2);
        r = r2 + 1;
      }
    });
  }

  // Legenda
  ctx.textAlign = 'left';
  let y = yFim + 36;
  for (const x of legenda) {
    ctx.fillStyle = x.cor; retangulo(M, y + 2, 16, 16, 4);
    ctx.fillStyle = '#111827'; ctx.font = fonte(600, 17);
    for (const l of x.l1) { ctx.fillText(l, M + 28, y + 10); y += 22; }
    ctx.fillStyle = '#4b5563'; ctx.font = fonte(400, 15);
    for (const l of x.l2) { ctx.fillText(l, M + 28, y + 9); y += 20; }
    y += 12;
  }
  ctx.fillStyle = '#9ca3af'; ctx.font = fonte(400, 13);
  ctx.fillText('Grade Horária UnB · dados públicos do SIGAA. Confira no SIGAA antes de se matricular.', M, H - 26);

  const nomeArq = (g ? g.nome : 'minha-grade').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'grade';
  const baixar = (blob, ext, msg) => {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `${nomeArq}.${ext}` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    avisar(msg);
  };
  if (formato === 'pdf') {
    cv.toBlob(async (blob) => {
      if (!blob) { avisar('Não foi possível gerar o PDF.', true); return; }
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      baixar(montarPDF(jpeg, cv.width, cv.height, g ? g.nome : 'Minha grade'), 'pdf', 'PDF gerado. Confira seus downloads.');
    }, 'image/jpeg', 0.92);
    return;
  }
  cv.toBlob((blob) => {
    if (!blob) { avisar('Não foi possível gerar a imagem.', true); return; }
    baixar(blob, 'png', 'Imagem gerada. Confira seus downloads.');
  }, 'image/png');
}

// PDF mínimo (uma página A4) com a imagem JPEG da grade centralizada. Escrito à mão para não
// depender de biblioteca externa (a CSP só permite scripts do próprio site).
function montarPDF(jpeg, largPx, altPx, tituloDoc) {
  const retrato = altPx >= largPx * 0.75;
  const [PW, PH] = retrato ? [595.28, 841.89] : [841.89, 595.28];
  const margem = 28;
  const k = Math.min((PW - 2 * margem) / largPx, (PH - 2 * margem) / altPx);
  const w = largPx * k, h = altPx * k;
  const x = (PW - w) / 2, y = PH - margem - h; // encostado no topo da página
  const n = (v) => v.toFixed(2);
  // Título em UTF-16BE (hex) para aceitar acentos.
  const hex = (t) => 'FEFF' + Array.from(t.slice(0, 120)).map((ch) => {
    const c = ch.codePointAt(0);
    const u = c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff)] : [c];
    return u.map((v) => v.toString(16).padStart(4, '0')).join('');
  }).join('').toUpperCase();
  const conteudo = `q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /Im0 Do Q`;
  const cod = new TextEncoder();
  const partes = [];
  let tam = 0;
  const offsets = [];
  const add = (p) => { const b = typeof p === 'string' ? cod.encode(p) : p; partes.push(b); tam += b.length; };
  const obj = (i, corpo) => { offsets[i] = tam; add(`${i} 0 obj\n`); corpo(); add('\nendobj\n'); };
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(PW)} ${n(PH)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => {
    add(`<< /Type /XObject /Subtype /Image /Width ${largPx} /Height ${altPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    add(jpeg); add('\nendstream');
  });
  obj(5, () => add(`<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`));
  obj(6, () => add(`<< /Title <${hex(tituloDoc)}> /Producer (UnB Planning) >>`));
  const xref = tam;
  add(`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes, { type: 'application/pdf' });
}

function configurarBusca() {
  const inp = $('busca'), ul = $('sugestoes');
  const normal = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const fechar = () => { ul.hidden = true; ul.innerHTML = ''; };
  inp.addEventListener('input', () => {
    const q = normal(inp.value.trim());
    ul.innerHTML = '';
    if (q.length < 2 || !estado.dados) return fechar();
    if (pareceCodigoHorario(q)) return sugerirPorHorario(inp.value.trim().toUpperCase());
    const achados = estado.dados.componentes
      .filter((c) => normal(c.codigo).includes(q) || normal(c.nome).includes(q))
      .sort((a, b) => (b.turmas.length > 0) - (a.turmas.length > 0))
      .slice(0, 12);
    if (!achados.length) { ul.append(el('li', { class: 'vazio' }, 'Nada encontrado neste currículo')); ul.hidden = false; return; }
    for (const c of achados) {
      ul.append(el('li', {}, el('button', { type: 'button', onclick: () => {
        inp.value = ''; fechar(); abrirDestaque(c.codigo);
      } }, el('b', {}, c.codigo), ` ${titulo(c.nome)}`,
      el('small', {}, ` · ${c.tipo === 'obrigatoria' ? `${c.semestre}º sem` : c.tipo} · ${c.turmas.length ? `${c.turmas.length} turma(s)` : 'sem turma'}${jaFez(c.codigo) ? ' · feita' : ''}`), jaFez(c.codigo) ? icone('ok', 'Feita') : null)));
    }
    ul.hidden = false;
  });
  // "2M12": disciplinas com turma nesse horário, mais o atalho para filtrar as optativas.
  function sugerirPorHorario(texto) {
    const { slots } = lerCodigoHorario(texto);
    ul.append(el('li', {}, el('button', { type: 'button', class: 'sugestao-filtro', onclick: () => {
      inp.value = ''; fechar(); filtrarOptativasPorCodigo(texto);
    } }, el('b', {}, `Filtrar optativas por ${texto}`), el('small', {}, ` · ${descreverHorario(texto)}`))));
    const achados = estado.dados.componentes
      .map((c) => ({ c, ts: c.turmas.filter((t) => t.aulas?.some((a) => slots.has(a))) }))
      .filter((x) => x.ts.length)
      .sort((a, b) => (a.c.tipo === 'obrigatoria') - (b.c.tipo === 'obrigatoria') || a.c.nome.localeCompare(b.c.nome, 'pt-BR'))
      .slice(0, 12);
    if (!achados.length) ul.append(el('li', { class: 'vazio' }, 'Nenhuma disciplina do currículo tem turma nesse horário'));
    for (const { c, ts } of achados) {
      ul.append(el('li', {}, el('button', { type: 'button', onclick: () => {
        inp.value = ''; fechar(); abrirDestaque(c.codigo);
      } }, el('b', {}, c.codigo), ` ${titulo(c.nome)}`,
      el('small', {}, ` · ${c.tipo === 'obrigatoria' ? `${c.semestre}º sem` : c.tipo} · ${ts.map((t) => `T${t.turma}`).join(', ')}`))));
    }
    ul.hidden = false;
  }
  inp.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fechar(); });
  document.addEventListener('click', (ev) => { if (!ev.target.closest('.busca')) fechar(); });
}

// Link de grade colado na mesma aba: recarrega para abrir a grade nova.
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#g=')) location.reload(); });

// Grades vindas da conta (login) ou removidas ao sair: atualiza a lista.
document.addEventListener('conta-mudou', () => { if (estado.dados) renderListaGrades(); });
document.addEventListener('grades-sincronizadas', () => {
  if (!estado.dados) return; // ainda carregando: iniciar() desenha a lista depois
  if (estado.aberta && !gradeAberta()) { estado.aberta = null; salvar(); }
  else renderSalvamento();
});

// Perfil alterado em outro aparelho (chegou pela conta) ou em outra aba.
const atualizarFeitas = () => { estado.feitas = materiasFeitas(); if (estado.dados) renderTudo(); };
document.addEventListener('perfil-sincronizado', atualizarFeitas);
window.addEventListener('storage', (ev) => { if (ev.key === CHAVE_PERFIL) atualizarFeitas(); });

iniciar();
