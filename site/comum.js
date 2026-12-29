'use strict';
// Funções usadas por todas as páginas (início, escolha do curso e grade).

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v; // via CSSOM: permitido pela CSP sem 'unsafe-inline'
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : String(f));
  return e;
};
const titulo = (s) => (s || '').toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/(?<=\s)(De|Da|Do|Das|Dos|E|Em|A|O|Para|À|Ao|Às|Aos|No|Na|Nos|Nas)(?=\s)/g, (m) => m.toLowerCase());


// ---------- Horários da UnB (código SIGAA: dia 2..7, turno M/T/N, aula) ----------
const DIAS = { 2: 'Seg', 3: 'Ter', 4: 'Qua', 5: 'Qui', 6: 'Sex', 7: 'Sáb' };
const AULAS = [
  ['M1', '08:00', '08:55'], ['M2', '08:55', '09:50'], ['M3', '10:00', '10:55'], ['M4', '10:55', '11:50'],
  ['M5', '12:00', '12:55'], ['T1', '12:55', '13:50'], ['T2', '14:00', '14:55'], ['T3', '14:55', '15:50'],
  ['T4', '16:00', '16:55'], ['T5', '16:55', '17:50'], ['T6', '18:00', '18:55'], ['N1', '19:00', '19:50'],
  ['N2', '19:50', '20:40'], ['N3', '20:50', '21:40'], ['N4', '21:40', '22:30'],
];
// Rótulo da linha da grade: início e fim da aula (ex.: 08:00–08:55) e o código SIGAA.
// Mostrar só o início confundia: 08:00, 08:55, 10:00 parecia uma escala com buraco.
const rotuloHora = (k, ini, fim) => el('th', { class: 'hora', title: `${k}: ${ini} às ${fim}` },
  el('span', { class: 'faixa' }, el('span', {}, ini), el('span', { class: 'ate' }, '–'), el('span', { class: 'fim' }, fim)),
  el('small', {}, k));
const HORA = Object.fromEntries(AULAS.map(([k, i, f]) => [k, { inicio: i, fim: f }]));
// Todas têm contraste de texto (4,5:1) sobre branco.
const CORES = ['#1967d2', '#188038', '#a8328a', '#c04a12', '#7347c8', '#0b7285', '#8a6100', '#c5221f', '#4653b0', '#5a7016'];
const FONTE = '"Google Sans", "Segoe UI", Roboto, system-ui, sans-serif';

// Aulas seguidas da mesma matéria, sozinhas na célula, viram um bloco contínuo na grade.
// ocup: {"2M1": [itens]}; chave(item) identifica a matéria.
// → {classe: ' segue continua', ordem: posição desta aula dentro do bloco (0 = primeira)}
function juntarBloco(ocup, dia, aula, linhas, chave) {
  const dono = (i) => { const l = ocup[dia + linhas[i]]; return l?.length === 1 ? chave(l[0]) : null; };
  const i = linhas.indexOf(aula), eu = dono(i);
  if (eu == null) return { classe: '', ordem: 0 };
  let ordem = 0;
  while (i - ordem > 0 && dono(i - ordem - 1) === eu) ordem++;
  return { classe: (i + 1 < linhas.length && dono(i + 1) === eu ? ' segue' : '') + (ordem ? ' continua' : ''), ordem };
}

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
const limparDocente = (d) => (d || '').replace(/\s*\(\d+h\)/g, ',').replace(/,\s*$/, '').replace(/,(?=\S)/g, ', ');

// ---------- Compromissos fixos (estágio, trabalho...) ----------
// {nome, aulas: ["2M1", "2M2", "4T2", ...]}: a pessoa marca livremente os horários de cada
// dia (escala flexível), no mesmo formato de aula das turmas.
const LIMITE_COMPROMISSOS = 8;
const RE_AULA = /^[2-7](M[1-5]|T[1-6]|N[1-4])$/;
const ORDEM_AULA = Object.fromEntries(AULAS.map(([k], i) => [k, i]));
const ordenarAulas = (l) => [...l].sort((a, b) => a[0] - b[0] || ORDEM_AULA[a.slice(1)] - ORDEM_AULA[b.slice(1)]);
function validarCompromissos(lista) {
  if (!Array.isArray(lista)) return [];
  const res = [];
  for (const c of lista.slice(0, LIMITE_COMPROMISSOS)) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.aulas)) continue;
    const nome = typeof c.nome === 'string' ? c.nome.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30) : '';
    const aulas = ordenarAulas(new Set(c.aulas.filter((a) => typeof a === 'string' && RE_AULA.test(a))));
    if (!aulas.length) continue;
    res.push({ nome: nome || 'Compromisso', aulas });
  }
  return res;
}
const aulasDoCompromisso = (c) => c.aulas;
// Aulas que têm algum pedaço entre inicio e fim ("HH:MM"), nos dias dados.
const aulasEntre = (dias, inicio, fim) => [...dias].flatMap((d) => AULAS.filter(([, i, f]) => i < fim && f > inicio).map(([k]) => d + k));
// "Seg a Sex 12:55–17:50" ou "Seg 08:00–11:50 · Qua e Sex 14:00–17:50"
function descreverCompromisso(c) {
  const porDia = {};
  for (const a of c.aulas) (porDia[a[0]] ||= []).push(ORDEM_AULA[a.slice(1)]);
  const faixas = {}; // texto das faixas do dia -> dias
  for (const [d, idx] of Object.entries(porDia)) {
    idx.sort((x, y) => x - y);
    const partes = [];
    for (let i = 0; i < idx.length; i++) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
      partes.push(`${AULAS[idx[i]][1]}–${AULAS[idx[j]][2]}`);
      i = j;
    }
    (faixas[partes.join(', ')] ||= []).push(d);
  }
  const nomeDias = (ds) => {
    const n = ds.map((d) => DIAS[d]);
    if (n.length > 2 && ds.every((d, i) => i === 0 || Number(d) === Number(ds[i - 1]) + 1)) return `${n[0]} a ${n.at(-1)}`;
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n.at(-1) : n[0];
  };
  return Object.entries(faixas).sort((a, b) => a[1][0] - b[1][0]).map(([f, ds]) => `${nomeDias(ds)} ${f}`).join(' · ');
}

const CHAVE = 'grade-unb';
function carregarSalvo() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; }
}
function gravarSalvo(obj) { try { localStorage.setItem(CHAVE, JSON.stringify(obj)); } catch { /* navegação privada */ } }

// ---------- Grades salvas (com nome) ----------
// Cada grade: {id, nome, curso, curriculo, semestre, atrasadas, extras, escolhidas: {codigo: turma}, periodo, criadaEm, atualizadaEm}
const CHAVE_GRADES = 'grade-unb-salvas';
let gradesEmMemoria = []; // usado quando o navegador não deixa gravar (ex.: aba privada)
function listarGrades() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_GRADES));
    if (Array.isArray(l)) return l.map((g) => validarGrade(g, { exigeId: true })).filter(Boolean);
  } catch { /* sem armazenamento */ }
  return gradesEmMemoria;
}
function gravarGrades(lista, { silencioso = false } = {}) {
  gradesEmMemoria = lista;
  let ok = true;
  try { localStorage.setItem(CHAVE_GRADES, JSON.stringify(lista)); } catch { ok = false; }
  // Avisa a sincronização com a nuvem (nuvem.js), se estiver ativa.
  if (!silencioso) document.dispatchEvent(new CustomEvent('grades-mudaram'));
  return ok;
}

// Exclusões feitas neste navegador, para a sincronização apagar também na nuvem.
const CHAVE_EXCLUIDAS = 'grade-unb-excluidas';
function registrarExclusao(id) {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_EXCLUIDAS)) || [];
    if (!l.includes(id)) l.push(id);
    localStorage.setItem(CHAVE_EXCLUIDAS, JSON.stringify(l.slice(-500)));
  } catch { /* sem armazenamento */ }
}

// ---------- Validação de grades (vale para link compartilhado, nuvem e armazenamento) ----------
// Tudo que vem de fora (link, servidor) passa por aqui antes de ser usado.
const RE_CODIGO = /^[A-Z]{3}\d{4}$/;
const RE_TURMA = /^[A-Za-z0-9]{1,6}$/;
const RE_ID = /^g[a-z0-9]{4,40}$/;
const inteiro = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const dataISO = (v) => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

function validarGrade(g, { exigeId = false } = {}) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
  const curso = inteiro(g.curso, 1, 2 ** 31), curriculo = inteiro(g.curriculo, 1, 2 ** 31);
  const semestre = inteiro(g.semestre, 1, 20);
  if (!curso || !curriculo || !semestre) return null;
  const nome = typeof g.nome === 'string' ? g.nome.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) : '';
  const extras = Array.isArray(g.extras) ? [...new Set(g.extras.filter((c) => typeof c === 'string' && RE_CODIGO.test(c)))].slice(0, 60) : [];
  const escolhidas = {};
  if (g.escolhidas && typeof g.escolhidas === 'object' && !Array.isArray(g.escolhidas)) {
    for (const [c, t] of Object.entries(g.escolhidas).slice(0, 40)) {
      const turma = typeof t === 'string' ? t : t?.turma;
      if (RE_CODIGO.test(c) && typeof turma === 'string' && RE_TURMA.test(turma)) escolhidas[c] = turma;
    }
  }
  const id = typeof g.id === 'string' && RE_ID.test(g.id) ? g.id : null;
  if (exigeId && !id) return null;
  const periodo = typeof g.periodo === 'string' && /^\d{4}\.\d$/.test(g.periodo) ? g.periodo : null;
  const frequencia = validarFrequencia(g.frequencia);
  const compromissos = validarCompromissos(g.compromissos);
  return {
    ...(id ? { id } : {}), nome, curso, curriculo, semestre, atrasadas: g.atrasadas === true, extras, escolhidas, periodo,
    ...(compromissos.length ? { compromissos } : {}),
    ...(g.ativa === true ? { ativa: true } : {}),
    ...(frequencia ? { frequencia } : {}),
    criadaEm: dataISO(g.criadaEm), atualizadaEm: dataISO(g.atualizadaEm),
    ...(dataISO(g.nuvemEm) ? { nuvemEm: dataISO(g.nuvemEm) } : {}),
  };
}

// Controle de faltas da grade ativa: {faltas: {codigo: ['2027-03-15', ...]}, encerradas: {codigo: '2027-06-30'}}
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
function validarFrequencia(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const faltas = {}, encerradas = {};
  if (f.faltas && typeof f.faltas === 'object' && !Array.isArray(f.faltas)) {
    for (const [c, dias] of Object.entries(f.faltas).slice(0, 40)) {
      if (!RE_CODIGO.test(c) || !Array.isArray(dias)) continue;
      const ok = [...new Set(dias.filter((d) => typeof d === 'string' && RE_DIA.test(d)))].sort().slice(0, 150);
      if (ok.length) faltas[c] = ok;
    }
  }
  if (f.encerradas && typeof f.encerradas === 'object' && !Array.isArray(f.encerradas)) {
    for (const [c, d] of Object.entries(f.encerradas).slice(0, 40)) {
      if (RE_CODIGO.test(c) && typeof d === 'string' && RE_DIA.test(d)) encerradas[c] = d;
    }
  }
  return Object.keys(faltas).length || Object.keys(encerradas).length ? { faltas, encerradas } : null;
}

const novoIdGrade = () => {
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return 'g' + [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 16);
};

// ---------- Link de compartilhamento ----------
// A grade vai inteira no fragmento (#g=...), que o navegador não envia ao servidor.
function linkDaGrade(g) {
  const v = validarGrade(g);
  if (!v) return null;
  const json = JSON.stringify({ v: 1, n: v.nome, c: v.curso, r: v.curriculo, s: v.semestre, a: v.atrasadas ? 1 : 0, x: v.extras, e: v.escolhidas, p: v.periodo,
    ...(v.compromissos ? { h: v.compromissos.map((c) => [c.nome, c.aulas.join(' ')]) } : {}) });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return new URL(`grade.html#g=${b64}`, location.href).href;
}

function lerGradeDoLink(hash = location.hash) {
  const m = /^#g=([A-Za-z0-9_-]{8,6000})$/.exec(hash || '');
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
    const o = JSON.parse(json);
    if (!o || o.v !== 1) return null;
    return validarGrade({ nome: o.n, curso: o.c, curriculo: o.r, semestre: o.s, atrasadas: o.a === 1, extras: o.x, escolhidas: o.e, periodo: o.p,
      compromissos: Array.isArray(o.h) ? o.h.map((x) => (Array.isArray(x) && typeof x[1] === 'string' ? { nome: x[0], aulas: x[1].split(' ') } : null)) : [] });
  } catch { return null; }
}
// ---------- Grade ativa (só com login) ----------
// Uma grade salva pode ser marcada como a do semestre em curso. Se dois aparelhos
// marcarem grades diferentes, vale a alteração mais recente.
function gradeAtivaSalva() {
  return listarGrades().filter((g) => g.ativa)
    .sort((a, b) => (b.atualizadaEm || '').localeCompare(a.atualizadaEm || ''))[0] || null;
}
function definirGradeAtiva(id) {
  const agora = new Date().toISOString();
  const lista = listarGrades().map((g) => {
    const quer = g.id === id;
    if (!!g.ativa === quer) return g;
    const { ativa, ...resto } = g;
    return { ...resto, ...(quer ? { ativa: true } : {}), atualizadaEm: agora };
  });
  return gravarGrades(lista);
}
// Botão em duas etapas: o primeiro clique pede confirmação, o segundo executa.
function botaoConfirmar(texto, textoConfirmar, acao, attrs = {}) {
  const b = el('button', { type: 'button', ...attrs, onclick: () => {
    if (!b.classList.contains('confirmar')) {
      b.classList.add('confirmar'); b.textContent = textoConfirmar;
      setTimeout(() => { if (b.isConnected) { b.classList.remove('confirmar'); b.textContent = texto; } }, 5000);
      return;
    }
    acao();
  } }, texto);
  return b;
}

// Altera a frequência da grade ativa (fn recebe {faltas, encerradas} e muda no lugar).
function alterarFrequencia(id, fn) {
  const lista = listarGrades();
  const g = lista.find((x) => x.id === id);
  if (!g) return false;
  const f = structuredClone(g.frequencia || { faltas: {}, encerradas: {} });
  fn(f);
  const v = validarFrequencia(f);
  if (v) g.frequencia = v; else delete g.frequencia;
  g.atualizadaEm = new Date().toISOString();
  return gravarGrades(lista);
}

// ---------- Gerenciar grades salvas (renomear, duplicar, excluir) ----------
// Toda mudança atualiza atualizadaEm para a sincronização levar para os outros aparelhos.
function renomearGrade(id, nome) {
  const limpo = String(nome || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
  if (!limpo) return false;
  const lista = listarGrades();
  const g = lista.find((x) => x.id === id);
  if (!g || g.nome === limpo) return !!g;
  g.nome = limpo;
  g.atualizadaEm = new Date().toISOString();
  return gravarGrades(lista);
}
// A cópia nasce sem faltas e sem ser a ativa: serve para testar outra combinação.
function duplicarGrade(id) {
  const lista = listarGrades();
  const i = lista.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const { nuvemEm, ativa, frequencia, ...base } = structuredClone(lista[i]);
  let nome = `${base.nome || 'Grade'} (cópia)`.slice(0, 60);
  for (let n = 2; lista.some((x) => x.nome === nome); n++) nome = `${base.nome || 'Grade'} (cópia ${n})`.slice(0, 60);
  const agora = new Date().toISOString();
  const copia = { ...base, id: novoIdGrade(), nome, criadaEm: agora, atualizadaEm: agora };
  lista.splice(i + 1, 0, copia);
  gravarGrades(lista);
  return copia;
}
function excluirGrade(id) {
  registrarExclusao(id);
  const salvo = carregarSalvo();
  if (salvo.aberta === id) gravarSalvo({ ...salvo, aberta: null });
  return gravarGrades(listarGrades().filter((x) => x.id !== id));
}

// Abre uma grade salva: vira a grade de trabalho e vai para a tela da grade.
function abrirGrade(g) {
  gravarSalvo({
    curso: g.curso, curriculo: g.curriculo, semestre: g.semestre, atrasadas: g.atrasadas,
    extras: g.extras || [], escolhidas: g.escolhidas || {}, compromissos: g.compromissos || [], aberta: g.id,
  });
  location.href = 'grade.html';
}
const dataCurta = (iso) => {
  try { return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return ''; }
};

async function carregarIndice() {
  return (await fetch('dados/indice.json')).json();
}

function nomeCurso(c) {
  const extra = [c.turno && titulo(c.turno), c.grau && titulo(c.grau), c.sede && c.sede !== 'BRASÍLIA' ? titulo(c.sede) : null]
    .filter(Boolean).join(', ');
  return `${titulo(c.nome)}${extra ? ` (${extra})` : ''}`;
}

// ---------- Tema claro/escuro ----------
function configurarTema() {
  const botao = $('tema');
  if (!botao) return;
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  const rotulo = () => {
    const escuro = document.documentElement.dataset.tema === 'escuro';
    botao.replaceChildren(el('span', { class: 'tema-texto' }, escuro ? 'Modo claro' : 'Modo escuro'));
    botao.title = escuro ? 'Modo claro' : 'Modo escuro';
  };
  botao.addEventListener('click', () => {
    const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem('grade-unb-tema', novo); } catch { /* sem armazenamento */ }
    rotulo();
  });
  // Sem escolha salva, acompanha o sistema.
  sistema.addEventListener('change', (ev) => {
    try { if (localStorage.getItem('grade-unb-tema')) return; } catch { /* segue o sistema */ }
    document.documentElement.dataset.tema = ev.matches ? 'escuro' : 'claro';
    rotulo();
  });
  rotulo();
}

document.addEventListener('DOMContentLoaded', configurarTema);

// ---------- Perfil: curso, currículo e matérias já feitas ----------
// Fica no navegador e, com login, na tabela public.perfis (uma linha por pessoa).
// {curso, curriculo, feitas: ['CIC0004', ...], atualizadoEm}
const CHAVE_PERFIL = 'grade-unb-perfil';
const LIMITE_FEITAS = 300;
function validarPerfil(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const curso = inteiro(p.curso, 1, 2 ** 31), curriculo = inteiro(p.curriculo, 1, 2 ** 31);
  const feitas = Array.isArray(p.feitas)
    ? [...new Set(p.feitas.filter((c) => typeof c === 'string' && RE_CODIGO.test(c)))].sort().slice(0, LIMITE_FEITAS) : [];
  if (!curso && !curriculo && !feitas.length) return null;
  return {
    curso: curso || null, curriculo: curso && curriculo ? curriculo : null, feitas,
    atualizadoEm: dataISO(p.atualizadoEm),
    ...(dataISO(p.nuvemEm) ? { nuvemEm: dataISO(p.nuvemEm) } : {}),
  };
}
function carregarPerfil() {
  try { return validarPerfil(JSON.parse(localStorage.getItem(CHAVE_PERFIL))); } catch { return null; }
}
// silencioso: gravação vinda da própria sincronização (não dispara outra).
function gravarPerfil(p, { silencioso = false } = {}) {
  // Edição normal mantém a marca de que o perfil já está na nuvem (usada ao sair da conta).
  const base = silencioso || !p ? p : { nuvemEm: carregarPerfil()?.nuvemEm, ...p };
  const v = validarPerfil({ ...base, atualizadoEm: silencioso ? p?.atualizadoEm : new Date().toISOString() });
  try {
    if (v) localStorage.setItem(CHAVE_PERFIL, JSON.stringify(v)); else localStorage.removeItem(CHAVE_PERFIL);
  } catch { return false; }
  if (!silencioso) document.dispatchEvent(new CustomEvent('perfil-mudou'));
  return true;
}
const materiasFeitas = () => new Set(carregarPerfil()?.feitas || []);

// Ícones de situação (PNG em img/): 'ok' concluído, 'pendente' atenção, 'falta' pendência.
const ROTULO_ICONE = { ok: 'Concluído', pendente: 'Atenção', falta: 'Pendente' };
function icone(tipo, rotulo = ROTULO_ICONE[tipo]) {
  return el('img', { class: 'icone', src: `img/icone-${tipo}.png`, alt: rotulo || '', width: 16, height: 16 });
}

// ---------- Pré-requisitos ----------
// Expressão do SIGAA: "( ( CIC0004 E MAT0025 ) OU ( CIC0007 ) )".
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
const codigosDaExpressao = (no) => (!no ? [] : no.codigo ? [no.codigo] : no.filhos.flatMap(codigosDaExpressao));

// Diz se uma disciplina conta como feita: o próprio código ou uma equivalente
// (equivalências vêm da disciplina citada: comps[codigo].equiv).
function cumpriu(codigo, feitas, comps = {}) {
  if (feitas.has(codigo)) return true;
  const eq = analisarExpressao(comps[codigo]?.equiv);
  return !!eq && avaliarExpressao(eq, (c) => feitas.has(c));
}
function avaliarExpressao(no, ok) {
  if (!no) return true;
  if (no.codigo) return ok(no.codigo);
  return no.op === 'ou' ? no.filhos.some((f) => avaliarExpressao(f, ok)) : no.filhos.every((f) => avaliarExpressao(f, ok));
}
// O menor conjunto de disciplinas que ainda falta para cumprir a expressão:
// num OU vale o caminho com menos pendências; num E somam-se todas.
// outros: true quando havia mais de um caminho possível.
// custo(codigo): peso de cada pendência; disciplinas de fora do currículo pesam
// mais, para preferir o caminho que a pessoa faria no próprio curso.
function faltando(no, ok, custo = () => 1) {
  if (!no) return { faltam: [], outros: false };
  if (no.codigo) return { faltam: ok(no.codigo) ? [] : [no.codigo], outros: false };
  const partes = no.filhos.map((f) => faltando(f, ok, custo));
  const peso = (p) => p.faltam.reduce((t, x) => t + custo(x), 0);
  if (no.op === 'ou') {
    const melhor = partes.reduce((a, b) => (peso(b) < peso(a) ? b : a));
    return { faltam: melhor.faltam, outros: true };
  }
  return { faltam: [...new Set(partes.flatMap((p) => p.faltam))], outros: partes.some((p) => p.outros) };
}

// Situação dos requisitos de uma disciplina.
// → {coletado, pre: true/false/null, co: true/false/null, faltam: [códigos que resolveriam]}
function situacaoRequisitos(c, feitas, comps = {}, naGrade = new Set()) {
  if (!c?.requisitos_ok) return { coletado: false, pre: null, co: null, faltam: [] };
  const pre = analisarExpressao(c.pre), co = analisarExpressao(c.co);
  const okPre = (x) => cumpriu(x, feitas, comps);
  const okCo = (x) => okPre(x) || naGrade.has(x);
  const preOk = pre ? avaliarExpressao(pre, okPre) : null;
  const coOk = co ? avaliarExpressao(co, okCo) : null;
  const custo = (x) => (comps[x] ? 1 : 10);
  const fp = preOk === false ? faltando(pre, okPre, custo) : { faltam: [], outros: false };
  const fc = coOk === false ? faltando(co, okCo, custo) : { faltam: [], outros: false };
  return {
    coletado: true, pre: preOk, co: coOk,
    faltamPre: fp.faltam, faltamCo: fc.faltam, outrosCaminhos: fp.outros || fc.outros,
    faltam: [...new Set([...fp.faltam, ...fc.faltam])],
  };
}
