'use strict';
// Funções usadas por todas as páginas (início, escolha do curso e grade).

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
    if (Array.isArray(l)) return l;
  } catch { /* sem armazenamento */ }
  return gradesEmMemoria;
}
function gravarGrades(lista) {
  gradesEmMemoria = lista;
  try { localStorage.setItem(CHAVE_GRADES, JSON.stringify(lista)); return true; } catch { return false; }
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
