'use strict';
// Passo 1: escolha do curso, do currículo e do semestre.

const escolha = { curso: null, curriculo: null, semestre: 1 };
let indice = null;

const normal = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function renderCursos() {
  const q = normal($('filtro').value.trim());
  const caixa = $('cursos');
  caixa.innerHTML = '';
  const lista = indice.cursos.filter((c) => !q || normal(nomeCurso(c)).includes(q));
  if (!lista.length) {
    caixa.append(el('p', { class: 'vazio' }, 'Nenhum curso encontrado. Por enquanto o site tem cursos de TI, engenharias e exatas.'));
    return;
  }
  for (const c of lista) {
    const ativo = escolha.curso === c.id;
    const detalhes = [c.grau && titulo(c.grau), c.turno && titulo(c.turno), c.sede && titulo(c.sede)].filter(Boolean).join(' · ');
    caixa.append(el('button', {
      type: 'button', role: 'radio', 'aria-checked': ativo ? 'true' : 'false',
      class: `curso-cartao${ativo ? ' ativo' : ''}`,
      onclick: () => escolherCurso(c.id),
    }, el('strong', {}, titulo(c.nome)), el('span', {}, detalhes)));
  }
}

function escolherCurso(id, salvo = null) {
  escolha.curso = id;
  const curso = indice.cursos.find((c) => c.id === id);
  const sel = $('curriculo');
  sel.innerHTML = '';
  for (const r of curso.curriculos) {
    sel.append(el('option', { value: r.id }, `${r.codigo} · desde ${r.vigor || '?'}${r.ativo ? '' : ' (inativo)'}`));
  }
  const alvo = salvo?.curriculo && curso.curriculos.some((r) => r.id === salvo.curriculo)
    ? salvo.curriculo : curso.curriculos[0].id;
  sel.value = alvo;
  escolherCurriculo(alvo, salvo?.semestre);
  $('detalhes').hidden = false;
  renderCursos();
  if (!salvo) $('detalhes').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function escolherCurriculo(id, semestre) {
  escolha.curriculo = id;
  const curso = indice.cursos.find((c) => c.id === escolha.curso);
  const cur = curso.curriculos.find((r) => r.id === id);
  const n = cur.semestres || 1;
  const sel = $('semestre');
  sel.innerHTML = '';
  for (let i = 1; i <= n; i++) sel.append(el('option', { value: i }, `${i}º semestre`));
  escolha.semestre = Math.min(semestre || escolha.semestre || 1, n);
  sel.value = escolha.semestre;
  renderAvisoPerfil();
  $('dica-curriculo').textContent = curso.curriculos.length > 1
    ? 'Não sabe qual é o seu currículo? Ele aparece no seu histórico do SIGAA. Quem entrou recentemente costuma estar no mais novo.'
    : '';
}

function continuar() {
  const perfil = carregarPerfil();
  const antigo = carregarSalvo();
  const mesmo = antigo.curriculo === escolha.curriculo;
  gravarSalvo({
    // Trocar de currículo começa uma grade nova; estágio/trabalho continua.
    ...(mesmo ? antigo : { compromissos: antigo.compromissos }),
    curso: escolha.curso, curriculo: escolha.curriculo, semestre: escolha.semestre,
  });
  // Primeira vez: o curso e o currículo viram o perfil e a pessoa marca o que já fez.
  if (!perfil?.curriculo) {
    gravarPerfil({ ...(perfil || {}), curso: escolha.curso, curriculo: escolha.curriculo, feitas: perfil?.feitas || [] });
    location.href = 'perfil.html?inicio=1';
    return;
  }
  location.href = 'grade.html';
}

// Aviso quando o currículo escolhido não é o do perfil (ex.: olhando outro curso).
function renderAvisoPerfil() {
  const p = carregarPerfil();
  const aviso = $('aviso-perfil');
  if (!aviso) return;
  const diferente = p?.curriculo && escolha.curriculo && p.curriculo !== escolha.curriculo;
  aviso.hidden = !diferente;
  if (diferente) {
    const c = indice.cursos.find((x) => x.id === p.curso);
    const r = c?.curriculos.find((x) => x.id === p.curriculo);
    aviso.replaceChildren('Seu perfil está em ', el('b', {}, `${c ? titulo(c.nome) : 'outro curso'}${r ? ` (${r.codigo})` : ''}`),
      '. Esta grade vai usar o currículo escolhido aqui, mas o perfil não muda. Mudou de currículo de verdade? Troque em ',
      el('a', { href: 'perfil.html' }, 'Meu perfil'), '.');
  }
}

function renderSalvas() {
  const lista = listarGrades();
  $('grades-salvas').hidden = !lista.length;
  const ul = $('lista-salvas');
  ul.innerHTML = '';
  const cursos = Object.fromEntries(indice.cursos.map((c) => [c.id, c]));
  for (const g of lista) {
    const n = Object.keys(g.escolhidas || {}).length;
    const detalhes = [cursos[g.curso] ? titulo(cursos[g.curso].nome) : null, `${g.semestre}º sem`,
      `${n} disciplina${n === 1 ? '' : 's'}`, g.atualizadaEm ? `salva em ${dataCurta(g.atualizadaEm)}` : null]
      .filter(Boolean).join(' · ');
    ul.append(el('li', {}, el('div', { class: 'info' }, el('b', {}, g.nome), el('small', {}, detalhes)),
      el('button', { type: 'button', onclick: () => abrirGrade(g) }, 'Abrir')));
  }
}

async function iniciar() {
  try {
    indice = await carregarIndice();
  } catch {
    $('cursos').innerHTML = '<p class="vazio">Não foi possível carregar os cursos.</p>';
    return;
  }
  if (indice.ano) $('periodo').textContent = `Turmas de ${indice.ano}.${indice.periodo}`;
  $('filtro').addEventListener('input', renderCursos);
  $('curriculo').addEventListener('change', (ev) => escolherCurriculo(Number(ev.target.value)));
  $('semestre').addEventListener('change', (ev) => { escolha.semestre = Number(ev.target.value); });
  $('continuar').addEventListener('click', continuar);

  if (location.search.includes('link=invalido')) {
    $('aviso-curso').textContent = 'Esse link de grade está incompleto ou foi alterado. Peça um novo link a quem compartilhou.';
    $('aviso-curso').hidden = false;
  }
  renderSalvas();
  // O perfil manda no curso e no currículo; a última grade de trabalho só completa o semestre.
  const salvo = carregarSalvo(), p = carregarPerfil();
  const s = p?.curso ? { ...salvo, curso: p.curso, curriculo: p.curriculo, ...(salvo.curriculo === p.curriculo ? {} : { semestre: 1 }) } : salvo;
  if (s.curso && indice.cursos.some((c) => c.id === s.curso)) escolherCurso(s.curso, s);
  else renderCursos();
}

document.addEventListener('grades-sincronizadas', () => { if (indice) renderSalvas(); });

iniciar();
