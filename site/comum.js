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
  return {
    ...(id ? { id } : {}), nome, curso, curriculo, semestre, atrasadas: g.atrasadas === true, extras, escolhidas, periodo,
    criadaEm: dataISO(g.criadaEm), atualizadaEm: dataISO(g.atualizadaEm),
    ...(dataISO(g.nuvemEm) ? { nuvemEm: dataISO(g.nuvemEm) } : {}),
  };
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
  const json = JSON.stringify({ v: 1, n: v.nome, c: v.curso, r: v.curriculo, s: v.semestre, a: v.atrasadas ? 1 : 0, x: v.extras, e: v.escolhidas, p: v.periodo });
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
    return validarGrade({ nome: o.n, curso: o.c, curriculo: o.r, semestre: o.s, atrasadas: o.a === 1, extras: o.x, escolhidas: o.e, periodo: o.p });
  } catch { return null; }
}
// Abre uma grade salva: vira a grade de trabalho e vai para a tela da grade.
function abrirGrade(g) {
  gravarSalvo({
    curso: g.curso, curriculo: g.curriculo, semestre: g.semestre, atrasadas: g.atrasadas,
    extras: g.extras || [], escolhidas: g.escolhidas || {}, aberta: g.id,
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
    botao.replaceChildren(el('span', { 'aria-hidden': 'true' }, escuro ? '☀️' : '🌙'),
      el('span', { class: 'tema-texto' }, escuro ? ' Modo claro' : ' Modo escuro'));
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
