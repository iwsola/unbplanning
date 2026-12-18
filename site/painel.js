'use strict';
// Painel inicial (depois do login ou do modo convidado): atalhos para montar
// a grade, ver as matérias, ver as grades salvas e o perfil. Para quem é novo,
// sugere configurar o curso e marcar as matérias já feitas.

const CHAVE_SEM_FEITAS = 'grade-unb-sem-feitas'; // "ainda não fiz nenhuma matéria"
let indice = null;

const dispensouFeitas = () => { try { return localStorage.getItem(CHAVE_SEM_FEITAS) === '1'; } catch { return false; } };
const dispensarFeitas = () => { try { localStorage.setItem(CHAVE_SEM_FEITAS, '1'); } catch { /* sem armazenamento */ } };

// Logado num aparelho novo: o perfil pode estar só na nuvem. Espera a primeira
// sincronização (ou 5 s) antes de tratar a pessoa como nova.
let aguardandoNuvem = true;
setTimeout(() => { aguardandoNuvem = false; renderSePronto(); }, 5000);
const esperandoPerfil = () => aguardandoNuvem && Nuvem.configurado && !!Nuvem.usuario && !carregarPerfil()?.nuvemEm
  && !(Nuvem.estado.erro);

// Situação de quem chega: 'novo' (sem curso no perfil), 'sem-feitas' (tem curso,
// mas nenhuma matéria marcada) ou null (perfil pronto).
function situacaoUsuario() {
  const p = carregarPerfil();
  if (!p?.curriculo) return 'novo';
  if (!(p.feitas || []).length && !dispensouFeitas()) return 'sem-feitas';
  return null;
}

function nomeDoUsuario() {
  const m = Nuvem.usuario?.user_metadata || {};
  const nome = (m.given_name || m.full_name || m.name || '').trim().split(/\s+/)[0];
  return nome || null;
}

function cursoDoPerfil() {
  const p = carregarPerfil();
  if (!p?.curso || !indice) return null;
  const c = indice.cursos.find((x) => x.id === p.curso);
  if (!c) return null;
  const r = c.curriculos.find((x) => x.id === p.curriculo);
  return `${titulo(c.nome)}${r ? ` (currículo ${r.codigo})` : ''}`;
}

function renderBoasVindas() {
  const caixa = $('boas-vindas');
  const sit = esperandoPerfil() ? null : situacaoUsuario();
  caixa.hidden = !sit;
  if (!sit) { caixa.replaceChildren(); return; }
  if (sit === 'novo') {
    caixa.replaceChildren(
      el('h3', {}, 'Primeira vez por aqui?'),
      el('p', {}, 'Comece dizendo seu curso e marcando as matérias que você já fez. Assim o site confere os pré-requisitos e sugere o que cursar no semestre.'),
      el('div', { class: 'boas-vindas-acoes' },
        el('a', { class: 'botao-principal', href: 'perfil.html?inicio=1&de=painel' }, 'Marcar matérias já feitas'),
        el('a', { class: 'botao-link', href: 'curso.html' }, 'Pular e montar a grade')));
    return;
  }
  caixa.replaceChildren(
    el('h3', {}, 'Você ainda não marcou nenhuma matéria feita'),
    el('p', {}, 'Marque as matérias em que já foi aprovado para o site conferir os pré-requisitos das turmas.'),
    el('div', { class: 'boas-vindas-acoes' },
      el('a', { class: 'botao-principal', href: 'perfil.html#bloco-feitas' }, 'Marcar matérias já feitas'),
      el('button', { type: 'button', class: 'botao-link', onclick: () => { dispensarFeitas(); render(); } },
        'Sou calouro, ainda não fiz nenhuma')));
}

function renderConta() {
  const nome = nomeDoUsuario();
  $('saudacao').textContent = nome ? `Olá, ${nome}. O que você quer fazer?` : 'O que você quer fazer?';
  const curso = cursoDoPerfil();
  const partes = [];
  if (curso) partes.push(curso);
  const resumo = $('resumo-conta');
  if (Nuvem.usuario) partes.push('suas grades ficam salvas no PC e no celular');
  else if (Nuvem.configurado) partes.push('modo convidado: tudo fica só neste navegador');
  const texto = partes.join(' · ');
  resumo.replaceChildren(texto ? texto.charAt(0).toUpperCase() + texto.slice(1) + '.' : '');
  if (!Nuvem.usuario && Nuvem.configurado) {
    resumo.append(' ', el('a', { href: 'entrar.html' }, 'Fazer login'));
  }
}

function renderAtalhos() {
  const p = carregarPerfil();
  const n = (p?.feitas || []).length;
  $('atalho-materias-texto').textContent = !p?.curriculo
    ? 'Veja as matérias do seu currículo e marque as que você já fez.'
    : n ? `As matérias do seu currículo, com ${n} marcada${n === 1 ? '' : 's'} como feita${n === 1 ? '' : 's'}.`
      : 'As matérias do seu currículo. Nenhuma marcada como feita ainda.';
  const grades = listarGrades().length;
  const logado = !!Nuvem.usuario;
  $('atalho-ativa').href = logado ? 'ativa.html' : '#grades-salvas';
  $('atalho-ativa-texto').textContent = logado
    ? 'Suas grades salvas, a grade ativa do semestre e o controle de faltas.'
    : grades
      ? `${grades} grade${grades === 1 ? '' : 's'} salva${grades === 1 ? '' : 's'} neste navegador. Grade ativa e faltas precisam de login.`
      : 'Nenhuma grade salva ainda. Grade ativa e faltas precisam de login.';
}

function renderSalvas() {
  const lista = listarGrades();
  $('grades-salvas').hidden = !lista.length;
  const ul = $('lista-salvas');
  ul.replaceChildren();
  const cursos = Object.fromEntries((indice?.cursos || []).map((c) => [c.id, c]));
  for (const g of lista) {
    const n = Object.keys(g.escolhidas || {}).length;
    const detalhes = [cursos[g.curso] ? titulo(cursos[g.curso].nome) : null, `${g.semestre}º sem`,
      `${n} disciplina${n === 1 ? '' : 's'}`, g.ativa ? 'grade ativa' : null,
      g.atualizadaEm ? `salva em ${dataCurta(g.atualizadaEm)}` : null].filter(Boolean).join(' · ');
    ul.append(el('li', { class: g.ativa ? 'atual' : '' }, el('div', { class: 'info' }, el('b', {}, g.nome), el('small', {}, detalhes)),
      el('button', { type: 'button', onclick: () => abrirGrade(g) }, 'Abrir')));
  }
}

function render() {
  renderConta();
  renderBoasVindas();
  renderAtalhos();
  renderSalvas();
}

async function iniciar() {
  // Quem nunca escolheu entre login e convidado passa primeiro pela tela de login.
  await Nuvem.pronto;
  if (!Nuvem.usuario && !Nuvem.modo && Nuvem.configurado) { location.replace('entrar.html'); return; }
  try {
    indice = await carregarIndice();
    if (indice.ano) $('periodo').textContent = `Turmas de ${indice.ano}.${indice.periodo}`;
  } catch { /* painel funciona sem o índice */ }
  iniciado = true;
  render();
}

let iniciado = false;
const renderSePronto = () => { if (iniciado) render(); };
document.addEventListener('conta-mudou', () => {
  // A sincronização terminou (o perfil vem logo depois das grades).
  if (Nuvem.estado.texto === 'Grades sincronizadas' || Nuvem.estado.erro) aguardandoNuvem = false;
  renderSePronto();
});
document.addEventListener('grades-sincronizadas', renderSePronto);
document.addEventListener('perfil-sincronizado', () => { aguardandoNuvem = false; renderSePronto(); });
iniciar();
