'use strict';

// ---------- Horários da UnB (código SIGAA: dia 2..7, turno M/T/N, aula) ----------
const DIAS = { 2: 'Seg', 3: 'Ter', 4: 'Qua', 5: 'Qui', 6: 'Sex', 7: 'Sáb' };
const AULAS = [
  ['M1', '08:00', '08:55'], ['M2', '08:55', '09:50'], ['M3', '10:00', '10:55'], ['M4', '10:55', '11:50'],
  ['M5', '12:00', '12:55'], ['T1', '12:55', '13:50'], ['T2', '14:00', '14:55'], ['T3', '14:55', '15:50'],
  ['T4', '16:00', '16:55'], ['T5', '16:55', '17:50'], ['T6', '18:00', '18:55'], ['N1', '19:00', '19:50'],
  ['N2', '19:50', '20:40'], ['N3', '20:50', '21:40'], ['N4', '21:40', '22:30'],
];
const HORA = Object.fromEntries(AULAS.map(([k, i, f]) => [k, { inicio: i, fim: f }]));
const CORES = ['#2563eb', '#16a34a', '#db2777', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626', '#4f46e5', '#059669'];

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : String(f));
  return e;
};
const titulo = (s) => (s || '').toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/(?<=\s)(De|Da|Do|Das|Dos|E|Em|A|O|Para|À|Ao|Às|Aos|No|Na|Nos|Nas)(?=\s)/g, (m) => m.toLowerCase());

// ---------- Estado ----------
const estado = {
  indice: null, curso: null, curriculo: null, dados: null, semestre: null,
  atrasadas: false, extras: [], escolhidas: {}, // escolhidas: {codigo: turma}
  previa: null, // {codigo, turma} sob o mouse
};
const porCodigo = () => Object.fromEntries((estado.dados?.componentes || []).map((c) => [c.codigo, c]));

function salvar() {
  const { curso, curriculo, semestre, atrasadas, extras, escolhidas } = estado;
  localStorage.setItem('grade-unb', JSON.stringify({ curso, curriculo, semestre, atrasadas, extras, escolhidas }));
}
function carregarSalvo() {
  try { return JSON.parse(localStorage.getItem('grade-unb')) || {}; } catch { return {}; }
}

// ---------- Horário: texto e conflitos ----------
function descreverHorario(codigo) {
  if (!codigo) return 'Sem horário definido';
  return codigo.split(/\s+/).filter(Boolean).map((bloco) => {
    const m = bloco.match(/^([2-7]+)([MTN])([1-7]+)$/);
    if (!m) return bloco;
    const dias = [...m[1]].map((d) => DIAS[d]);
    const slots = [...m[3]];
    const ini = HORA[m[2] + slots[0]]?.inicio, fim = HORA[m[2] + slots.at(-1)]?.fim;
    const listaDias = dias.length > 1 ? dias.slice(0, -1).join(', ') + ' e ' + dias.at(-1) : dias[0];
    return `${listaDias} ${ini && fim ? `${ini}–${fim}` : m[2] + m[3]}`;
  }).join(' · ');
}

function conflitos(turma, codigoProprio) {
  const minhas = new Set(turma.aulas);
  const res = [];
  for (const [cod, t] of Object.entries(estado.escolhidas)) {
    if (cod === codigoProprio) continue;
    if (t.aulas.some((a) => minhas.has(a))) res.push(cod);
  }
  return res;
}

// ---------- Expressão de requisitos: "( A E B ) OU ( C )" ----------
function analisarExpressao(expr) {
  const tokens = (expr || '').toUpperCase().match(/\(|\)|[A-Z]{3}\d{4}|\bOU\b|\bE\b/g) || [];
  let i = 0;
  const ou = () => {
    const filhos = [e()];
    while (tokens[i] === 'OU') { i++; filhos.push(e()); }
    return filhos.length === 1 ? filhos[0] : { op: 'ou', filhos };
  };
  const e = () => {
    const filhos = [atomo()];
    while (tokens[i] === 'E') { i++; filhos.push(atomo()); }
    return filhos.length === 1 ? filhos[0] : { op: 'e', filhos };
  };
  const atomo = () => {
    if (tokens[i] === '(') { i++; const n = ou(); if (tokens[i] === ')') i++; return n; }
    return { codigo: tokens[i++] };
  };
  return tokens.length ? ou() : null;
}

function renderExpressao(no, comp, pai) {
  if (!no) return null;
  if (no.codigo) return chipRequisito(no.codigo);
  const partes = [];
  no.filhos.forEach((f, k) => {
    if (k) partes.push(el('span', { class: 'op' }, no.op));
    partes.push(renderExpressao(f, comp, no.op));
  });
  const grupo = el('span', { class: 'grupo' }, partes);
  return pai === 'e' && no.op === 'ou' ? el('span', { class: 'grupo' }, '(', grupo, ')') : grupo;
}

function chipRequisito(codigo) {
  const c = porCodigo()[codigo];
  const nome = c ? c.nome : estado.dados.outros?.[codigo];
  let classe = 'chip', dica = '';
  if (c?.semestre && estado.semestre) {
    if (c.semestre < estado.semestre) { classe += ' ok'; dica = `${c.semestre}º semestre do fluxo: você provavelmente já cursou`; }
    else { classe += ' alerta'; dica = `${c.semestre}º semestre do fluxo`; }
  }
  return el('span', { class: classe, title: dica || null },
    el('b', {}, codigo), nome ? ' ' + titulo(nome) : '', c?.semestre ? el('small', {}, ` · ${c.semestre}º sem`) : '');
}

// ---------- Tema claro/escuro ----------
function configurarTema() {
  const botao = $('tema');
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  const rotulo = () => { botao.textContent = document.documentElement.dataset.tema === 'escuro' ? '☀️ Modo claro' : '🌙 Modo escuro'; };
  botao.addEventListener('click', () => {
    const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.tema = novo;
    localStorage.setItem('grade-unb-tema', novo);
    rotulo();
  });
  // Sem escolha salva, acompanha o sistema.
  sistema.addEventListener('change', (ev) => {
    if (localStorage.getItem('grade-unb-tema')) return;
    document.documentElement.dataset.tema = ev.matches ? 'escuro' : 'claro';
    rotulo();
  });
  rotulo();
}

// ---------- Interface ----------
async function iniciar() {
  configurarTema();
  try {
    estado.indice = await (await fetch('dados/indice.json')).json();
  } catch (e) {
    $('curso').innerHTML = '<option>Não foi possível carregar os dados</option>';
    return;
  }
  const { ano, periodo, cursos } = estado.indice;
  $('periodo').textContent = ano ? `Turmas de ${ano}.${periodo}` : '';
  const sel = $('curso');
  sel.innerHTML = '';
  sel.append(el('option', { value: '' }, 'Selecione o curso'));
  for (const c of cursos) {
    const extra = [c.turno && titulo(c.turno), c.grau && titulo(c.grau), c.sede && c.sede !== 'BRASÍLIA' ? titulo(c.sede) : null]
      .filter(Boolean).join(', ');
    sel.append(el('option', { value: c.id }, `${titulo(c.nome)}${extra ? ` (${extra})` : ''}`));
  }

  sel.addEventListener('change', () => escolherCurso(Number(sel.value) || null));
  $('curriculo').addEventListener('change', (ev) => escolherCurriculo(Number(ev.target.value)));
  $('semestre').addEventListener('change', (ev) => { estado.semestre = Number(ev.target.value); salvar(); renderLista(); });
  $('atrasadas').addEventListener('change', (ev) => { estado.atrasadas = ev.target.checked; salvar(); renderLista(); });
  $('limpar').addEventListener('click', () => { estado.escolhidas = {}; salvar(); renderTudo(); });
  configurarBusca();

  const s = carregarSalvo();
  if (s.curso && cursos.some((c) => c.id === s.curso)) {
    sel.value = s.curso;
    await escolherCurso(s.curso, s);
  }
}

async function escolherCurso(id, salvo = null) {
  estado.curso = id;
  const curso = estado.indice.cursos.find((c) => c.id === id);
  const sel = $('curriculo');
  sel.innerHTML = '';
  sel.disabled = !curso;
  if (!curso) { estado.dados = null; renderTudo(); return; }
  for (const r of curso.curriculos) {
    sel.append(el('option', { value: r.id }, `${r.codigo} · desde ${r.vigor || '?'}${r.ativo ? '' : ' (inativo)'}`));
  }
  const alvo = salvo?.curriculo && curso.curriculos.some((r) => r.id === salvo.curriculo) ? salvo.curriculo : curso.curriculos[0].id;
  sel.value = alvo;
  await escolherCurriculo(alvo, salvo);
}

async function escolherCurriculo(id, salvo = null) {
  estado.curriculo = id;
  $('lista').innerHTML = '<p class="vazio">Carregando disciplinas…</p>';
  estado.dados = await (await fetch(`dados/curriculo/${id}.json`)).json();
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
    // Usa a turma dos dados atuais (horário e vagas podem ter sido atualizados).
    estado.escolhidas = Object.fromEntries(Object.entries(salvo.escolhidas || {})
      .map(([c, t]) => [c, comps[c]?.turmas.find((x) => x.turma === t.turma)])
      .filter(([, t]) => t));
  } else {
    estado.semestre = 1; estado.extras = []; estado.escolhidas = {};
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
  const obrig = comps.filter((c) => c.tipo === 'obrigatoria' &&
    (c.semestre === s || (estado.atrasadas && c.semestre && c.semestre < s)));
  const codigos = new Set(obrig.map((c) => c.codigo));
  const extras = estado.extras.map((c) => porCodigo()[c]).filter((c) => c && !codigos.has(c.codigo));
  // Disciplinas com turma escolhida ficam visíveis mesmo se o semestre mudar.
  const escolhidas = Object.keys(estado.escolhidas).map((c) => porCodigo()[c])
    .filter((c) => c && !codigos.has(c.codigo) && !estado.extras.includes(c.codigo));
  return { obrig: obrig.sort((a, b) => (b.semestre === s) - (a.semestre === s) || a.semestre - b.semestre), extras: [...extras, ...escolhidas] };
}

function renderTudo() { renderLista(); renderGrade(); }

function renderLista() {
  const lista = $('lista');
  lista.innerHTML = '';
  if (!estado.dados) {
    $('titulo-lista').textContent = 'Escolha o seu curso';
    lista.append(el('p', { class: 'vazio' }, 'Selecione o curso, o currículo e o semestre para ver as obrigatórias sugeridas e as turmas.'));
    return;
  }
  const { obrig, extras } = disciplinasVisiveis();
  $('titulo-lista').textContent = `Obrigatórias do ${estado.semestre}º semestre`;
  if (!obrig.length) lista.append(el('p', { class: 'vazio' }, 'Nenhuma obrigatória neste semestre do currículo. Use a busca para adicionar disciplinas.'));
  obrig.forEach((c) => lista.append(cartao(c)));
  if (extras.length) {
    lista.append(el('h3', { class: 'subtitulo' }, 'Outras disciplinas'));
    extras.forEach((c) => lista.append(cartao(c, true)));
  }
}

function cartao(c, removivel = false) {
  const escolhida = estado.escolhidas[c.codigo];
  const cor = corDe(c.codigo);
  const tipo = c.tipo === 'obrigatoria' ? `Obrigatória · ${c.semestre}º sem` : titulo(c.tipo);
  const cab = el('div', { class: 'cartao-topo' },
    el('div', {},
      el('div', { class: 'codigo' }, c.codigo, el('span', { class: 'etiqueta' }, tipo), c.ch ? el('span', { class: 'etiqueta' }, `${c.ch}h`) : null),
      el('h4', {}, titulo(c.nome))),
    removivel && !escolhida ? el('button', { class: 'x', title: 'Remover da lista', 'aria-label': 'Remover', onclick: () => {
      estado.extras = estado.extras.filter((x) => x !== c.codigo); salvar(); renderLista();
    } }, '×') : null);

  const req = el('div', { class: 'requisitos' });
  if (!c.requisitos_ok) {
    req.append(el('span', { class: 'rotulo' }, 'Pré-requisitos:'), el('span', { class: 'pendente' }, ' ainda não coletados do SIGAA'));
  } else {
    const arvore = analisarExpressao(c.pre);
    req.append(el('span', { class: 'rotulo' }, 'Pré-requisitos:'), ' ',
      arvore ? renderExpressao(arvore, c) : el('span', { class: 'nenhum' }, 'nenhum'));
    const co = analisarExpressao(c.co);
    if (co) req.append(el('div', {}, el('span', { class: 'rotulo' }, 'Co-requisitos:'), ' ', renderExpressao(co, c)));
  }

  const turmas = el('ul', { class: 'turmas' });
  if (!c.turmas.length) turmas.append(el('li', { class: 'vazio' }, 'Sem turmas ofertadas neste semestre.'));
  for (const t of c.turmas) {
    const ativa = escolhida && escolhida.turma === t.turma;
    const choques = ativa ? [] : conflitos(t, c.codigo);
    const vagas = t.vagas != null ? `${Math.max(0, t.vagas - (t.ocupadas || 0))} vagas livres de ${t.vagas}` : '';
    turmas.append(el('li', {
      class: `turma${ativa ? ' ativa' : ''}${choques.length ? ' choque' : ''}`,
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
        choques.length ? el('div', { class: 'aviso' }, `Choca com ${choques.join(', ')}`) : null)));
  }

  return el('article', { class: `cartao${escolhida ? ' escolhido' : ''}`, style: `--cor:${cor}` }, cab, req, turmas);
}

const limparDocente = (d) => (d || '').replace(/\s*\(\d+h\)/g, ',').replace(/,\s*$/, '').replace(/,(?=\S)/g, ', ');

function alternarTurma(codigo, t) {
  if (estado.escolhidas[codigo]?.turma === t.turma) delete estado.escolhidas[codigo];
  else estado.escolhidas[codigo] = t;
  salvar();
  renderTudo();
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
      el('th', { class: 'hora' }, el('span', {}, ini), el('small', {}, k)),
      dias.map((d) => {
        const itens = ocupacao[`${d}${k}`] || [];
        if (!itens.length) return el('td', {});
        const choque = itens.length > 1;
        return el('td', { class: choque ? 'choque' : null },
          itens.map(({ codigo, t, previa }) => el('div', {
            class: `bloco${previa ? ' previa' : ''}`, style: `--cor:${corDe(codigo)}`,
            title: `${codigo} ${comps[codigo]?.nome || ''} · Turma ${t.turma} · ${t.local || ''}`,
          }, codigo)));
      })));
  }
  tab.append(corpo);

  const lista = $('escolhidas');
  lista.innerHTML = '';
  const cods = Object.keys(estado.escolhidas).sort();
  let ch = 0, choques = 0;
  for (const cod of cods) {
    const t = estado.escolhidas[cod];
    const c = comps[cod];
    ch += c?.ch || 0;
    if (conflitos(t, cod).length) choques++;
    lista.append(el('li', { style: `--cor:${corDe(cod)}` },
      el('span', { class: 'bolinha' }),
      el('span', {}, el('b', {}, cod), ` ${titulo(c?.nome || '')} · T${t.turma}`),
      el('button', { class: 'x', title: 'Tirar da grade', 'aria-label': 'Tirar da grade', onclick: () => {
        delete estado.escolhidas[cod]; salvar(); renderTudo();
      } }, '×')));
  }
  $('resumo').textContent = cods.length
    ? `${cods.length} disciplina${cods.length > 1 ? 's' : ''} · ${ch}h · ${ch / 15} créditos${choques ? ' · há choque de horário' : ''}`
    : 'Escolha turmas para montar a grade';
  $('resumo').classList.toggle('alerta', choques > 0);
  $('limpar').hidden = !cods.length;
}

function configurarBusca() {
  const inp = $('busca'), ul = $('sugestoes');
  const normal = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const fechar = () => { ul.hidden = true; ul.innerHTML = ''; };
  inp.addEventListener('input', () => {
    const q = normal(inp.value.trim());
    ul.innerHTML = '';
    if (q.length < 2 || !estado.dados) return fechar();
    const achados = estado.dados.componentes
      .filter((c) => normal(c.codigo).includes(q) || normal(c.nome).includes(q))
      .sort((a, b) => (b.turmas.length > 0) - (a.turmas.length > 0))
      .slice(0, 12);
    if (!achados.length) { ul.append(el('li', { class: 'vazio' }, 'Nada encontrado neste currículo')); ul.hidden = false; return; }
    for (const c of achados) {
      ul.append(el('li', {}, el('button', { type: 'button', onclick: () => {
        if (!estado.extras.includes(c.codigo)) estado.extras.push(c.codigo);
        salvar(); inp.value = ''; fechar(); renderLista();
      } }, el('b', {}, c.codigo), ` ${titulo(c.nome)}`,
      el('small', {}, ` · ${c.tipo === 'obrigatoria' ? `${c.semestre}º sem` : c.tipo} · ${c.turmas.length ? `${c.turmas.length} turma(s)` : 'sem turma'}`))));
    }
    ul.hidden = false;
  });
  inp.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fechar(); });
  document.addEventListener('click', (ev) => { if (!ev.target.closest('.busca')) fechar(); });
}

iniciar();
