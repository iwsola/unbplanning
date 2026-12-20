'use strict';
// Sugestão de matérias para os horários livres: a pessoa marca os turnos que quer
// em cada dia e o site monta combinações de turmas (obrigatórias e optativas) que
// cabem neles, sem chocar com a grade e respeitando os pré-requisitos do perfil.
// gerarSugestoes() não mexe na página (dá para testar no Node); a interface fica
// em renderSugerir(), chamada pela aba "Sugerir" de app.js.

const TURNOS_SUGERIR = { M: 'Manhã', T: 'Tarde', N: 'Noite' };
const AULAS_DO_TURNO = { M: ['M1', 'M2', 'M3', 'M4', 'M5'], T: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'], N: ['N1', 'N2', 'N3', 'N4'] };

// Turnos marcados ("2M", "3T"...) -> Set de aulas permitidas ("2M1", "2M2"...).
function aulasDosTurnos(turnos) {
  const s = new Set();
  for (const dt of turnos) for (const a of AULAS_DO_TURNO[dt[1]] || []) s.add(dt[0] + a);
  return s;
}

const vagasLivres = (t) => (t.vagas == null ? null : Math.max(0, t.vagas - (t.ocupadas || 0)));

// Vagas reservadas por curso (campo opcional t.reservas: [{curso, nome, vagas}], da
// coleta da área logada do SIGAA). Sem o campo, a turma conta como sem reserva.
// curso: {id, nome} do curso da pessoa. → 'meu' | 'parcial' | 'outros' | null
const normalizarCurso = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
function reservaParaSugestao(t, curso) {
  const rs = (Array.isArray(t.reservas) ? t.reservas : []).filter((r) => r && r.vagas > 0);
  if (!rs.length) return null;
  const minha = (r) => (r.curso != null ? r.curso === curso?.id : !!curso?.nome && normalizarCurso(r.nome) === normalizarCurso(curso.nome));
  if (rs.some(minha)) return 'meu';
  const reservadas = rs.reduce((n, r) => n + r.vagas, 0);
  return t.vagas != null && t.vagas > reservadas ? 'parcial' : 'outros';
}
// Ajuste no peso da turma: reservada para o seu curso ajuda; só para outros cursos atrapalha.
const AJUSTE_RESERVA = { meu: 8, parcial: -4, outros: -35 };
const ajusteTurma = (t, curso) => (vagasLivres(t) === 0 ? -30 : 0) + (AJUSTE_RESERVA[reservaParaSugestao(t, curso)] || 0);

// Peso de cada disciplina na sugestão: obrigatórias atrasadas e do semestre primeiro,
// depois obrigatórias adiantadas e por fim optativas. Mais créditos pesam um pouco mais.
function pesoDisciplina(c, semestre) {
  let p;
  if (c.tipo === 'obrigatoria') {
    const s = c.semestre || semestre;
    p = s < semestre ? 130 - (semestre - s) : s === semestre ? 120 : Math.max(50, 90 - 8 * (s - semestre));
  } else p = c.tipo === 'optativa' ? 40 : 25;
  return p + (c.ch || 0) / 15;
}

// Quem entra na sugestão. Sem pré-requisitos coletados, usa o fluxo do currículo:
// obrigatórias até o semestre escolhido (as anteriores só com perfil ou "atrasadas").
// → {candidatas: [{c, peso, turmas}], semRequisitos: bool}
function candidatasSugestao(op) {
  const { componentes, semestre, feitas, comps, escolhidas, permitidas, atrasadas = false, temPerfil = false,
    obrigatorias = true, optativas = true, curso = null } = op;
  const naGrade = new Set(Object.keys(escolhidas));
  const ocupadas = new Set([...Object.values(escolhidas).flatMap((t) => t.aulas || []), ...(op.bloqueadas || [])]);
  const coletados = componentes.some((c) => c.requisitos_ok);
  const candidatas = [];
  for (const c of componentes) {
    if (naGrade.has(c.codigo) || !c.turmas?.length) continue;
    if (c.tipo === 'obrigatoria' ? !obrigatorias : !optativas) continue;
    if (cumpriu(c.codigo, feitas, comps)) continue;
    if (c.requisitos_ok) {
      const r = situacaoRequisitos(c, feitas, comps, naGrade);
      if (r.pre === false || r.co === false) continue;
    } else if (c.tipo === 'obrigatoria' && c.semestre) {
      if (c.semestre > semestre) continue;
      if (c.semestre < semestre && !temPerfil && !atrasadas) continue;
    }
    const turmas = c.turmas
      .filter((t) => t.aulas?.length && t.aulas.every((a) => permitidas.has(a) && !ocupadas.has(a)))
      // Turma reservada para o seu curso e com vaga primeiro; reservada para outros por último.
      .sort((a, b) => ajusteTurma(b, curso) - ajusteTurma(a, curso)
        || (vagasLivres(b) ?? 0.5) - (vagasLivres(a) ?? 0.5) || a.turma.localeCompare(b.turma));
    if (turmas.length) candidatas.push({ c, peso: pesoDisciplina(c, semestre), turmas: turmas.slice(0, 4) });
  }
  candidatas.sort((a, b) => b.peso - a.peso || a.c.codigo.localeCompare(b.c.codigo));
  return { candidatas, semRequisitos: !coletados };
}

// Monta até `quantas` combinações diferentes, cada uma com até `maximo` disciplinas.
// Busca em profundidade com limite de passos (as candidatas mais importantes vêm antes).
// → {sugestoes: [{itens: [{c, turma}], peso, ch}], semRequisitos, candidatas: n}
function gerarSugestoes(op) {
  const { maximo = 4, quantas = 5, passos = 40000 } = op;
  const { candidatas, semRequisitos } = candidatasSugestao(op);
  const melhores = new Map(); // chave (códigos) -> melhor combinação com essas disciplinas
  const escolha = [];
  let gastos = 0;
  let limiar = -Infinity; // peso abaixo do qual um ramo não entra mais entre as melhores
  const guardar = quantas * 4;
  const registrar = (peso) => {
    if (!escolha.length) return;
    const chave = escolha.map((x) => x.c.codigo).sort().join(' ');
    const atual = melhores.get(chave);
    if (atual && peso <= atual.peso) return;
    melhores.set(chave, { itens: escolha.slice(), peso });
    if (melhores.size > guardar * 10) { // poda o mapa de tempos em tempos
      const fica = [...melhores].sort((a, b) => b[1].peso - a[1].peso).slice(0, guardar * 5);
      melhores.clear(); fica.forEach(([k, v]) => melhores.set(k, v));
      limiar = fica[guardar - 1][1].peso;
    }
  };
  // Teto otimista: soma dos maiores pesos que ainda cabem na conta, para cortar ramos.
  const pesos = candidatas.map((x) => x.peso);
  const teto = (i, vagas) => { let s = 0; for (let k = i; k < pesos.length && vagas > 0; k++, vagas--) s += pesos[k]; return s; };
  const ocupadas = new Set([...Object.values(op.escolhidas).flatMap((t) => t.aulas || []), ...(op.bloqueadas || [])]);
  function busca(i, peso) {
    if (++gastos > passos) return;
    if (escolha.length === maximo || i === candidatas.length) { registrar(peso); return; }
    if (peso + teto(i, maximo - escolha.length) < limiar) return;
    const { c, turmas, peso: p } = candidatas[i];
    for (const t of turmas) {
      if (t.aulas.some((a) => ocupadas.has(a))) continue;
      t.aulas.forEach((a) => ocupadas.add(a));
      escolha.push({ c, turma: t });
      busca(i + 1, peso + p + ajusteTurma(t, op.curso));
      escolha.pop();
      t.aulas.forEach((a) => ocupadas.delete(a));
      break; // a primeira turma que cabe basta: as outras disciplinas variam a combinação
    }
    busca(i + 1, peso);
  }
  busca(0, 0);
  // Escolhe combinações variadas: cada nova troca pelo menos duas disciplinas
  // em relação às já escolhidas (ou uma, se não houver opção melhor).
  const ordenadas = [...melhores.values()].sort((a, b) => b.peso - a.peso || b.itens.length - a.itens.length);
  const diferenca = (a, b) => {
    const sa = new Set(a.itens.map((x) => x.c.codigo)), sb = new Set(b.itens.map((x) => x.c.codigo));
    return [...sa].filter((x) => !sb.has(x)).length + [...sb].filter((x) => !sa.has(x)).length;
  };
  const sugestoes = [];
  for (const minimo of [3, 2]) {
    for (const s of ordenadas) {
      if (sugestoes.length >= quantas) break;
      if (sugestoes.includes(s)) continue;
      if (sugestoes.every((x) => diferenca(x, s) >= minimo)) sugestoes.push(s);
    }
  }
  sugestoes.sort((a, b) => b.peso - a.peso);
  for (const s of sugestoes) {
    s.itens.sort((a, b) => (a.c.tipo !== 'obrigatoria') - (b.c.tipo !== 'obrigatoria') || a.c.codigo.localeCompare(b.c.codigo));
    s.ch = s.itens.reduce((t, x) => t + (x.c.ch || 0), 0);
  }
  return { sugestoes, semRequisitos, candidatas: candidatas.length };
}

// ---------- Interface (aba "Sugerir" da grade) ----------
const CHAVE_SUGERIR = 'grade-unb-sugerir';
const sugerir = (() => {
  let salvo = {};
  try { salvo = JSON.parse(localStorage.getItem(CHAVE_SUGERIR)) || {}; } catch { /* sem armazenamento */ }
  const turnos = Array.isArray(salvo.turnos) ? salvo.turnos.filter((x) => /^[2-7][MTN]$/.test(x)) : [];
  return {
    turnos: new Set(turnos),
    obrigatorias: salvo.obrigatorias !== false, optativas: salvo.optativas !== false,
    maximo: Number.isInteger(salvo.maximo) && salvo.maximo >= 1 && salvo.maximo <= 8 ? salvo.maximo : 4,
    fixa: null, // sugestão mostrada na grade (índice)
  };
})();
function guardarSugerir() {
  const { turnos, obrigatorias, optativas, maximo } = sugerir;
  try { localStorage.setItem(CHAVE_SUGERIR, JSON.stringify({ turnos: [...turnos], obrigatorias, optativas, maximo })); } catch { /* sem armazenamento */ }
}
function mudarSugerir(fn) { fn(); sugerir.fixa = null; estado.previaSugestao = null; guardarSugerir(); renderLista(); renderGrade(); }

function alternarTurnos(chaves) {
  mudarSugerir(() => {
    const todas = chaves.every((k) => sugerir.turnos.has(k));
    chaves.forEach((k) => (todas ? sugerir.turnos.delete(k) : sugerir.turnos.add(k)));
  });
}

function tabelaTurnos() {
  const dias = Object.keys(DIAS);
  const marcado = (k) => sugerir.turnos.has(k);
  return el('table', { class: 'mini-grade tabela-turnos' },
    el('thead', {}, el('tr', {}, el('th', {}, ''), dias.map((d) => el('th', {},
      el('button', { type: 'button', title: `Alternar ${DIAS[d]} inteira`, onclick: () => alternarTurnos(Object.keys(TURNOS_SUGERIR).map((t) => d + t)) }, DIAS[d]))))),
    el('tbody', {}, Object.entries(TURNOS_SUGERIR).map(([t, nome]) => el('tr', {},
      el('th', {}, el('button', { type: 'button', title: `Alternar ${nome.toLowerCase()} em todos os dias`, onclick: () => alternarTurnos(dias.map((d) => d + t)) },
        nome, el('small', {}, `${HORA[AULAS_DO_TURNO[t][0]].inicio}–${HORA[AULAS_DO_TURNO[t].at(-1)].fim}`))),
      dias.map((d) => el('td', {}, el('button', {
        type: 'button', class: `celula${marcado(d + t) ? ' marcada' : ''}`, 'aria-pressed': marcado(d + t) ? 'true' : 'false',
        'aria-label': `${DIAS[d]} ${nome.toLowerCase()}`, title: `${DIAS[d]} · ${nome}`, onclick: () => alternarTurnos([d + t]),
      })))))));
}

function renderSugerir(lista) {
  const { ano, periodo } = estado.indice;
  $('titulo-lista').textContent = 'Sugestões para os seus horários';
  const r = sugerir.turnos.size ? gerarSugestoes({
    componentes: estado.dados.componentes, semestre: estado.semestre, feitas: estado.feitas, comps: porCodigo(),
    escolhidas: estado.escolhidas, bloqueadas: aulasBloqueadas(), permitidas: aulasDosTurnos(sugerir.turnos), atrasadas: estado.atrasadas,
    temPerfil: temPerfil(), curso: cursoParaSugestao(), obrigatorias: sugerir.obrigatorias, optativas: sugerir.optativas, maximo: sugerir.maximo,
  }) : null;
  const naGrade = Object.keys(estado.escolhidas).length;

  const opcoes = el('div', { class: 'opcoes-sugerir' },
    el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: sugerir.obrigatorias,
      onchange: (ev) => mudarSugerir(() => { sugerir.obrigatorias = ev.target.checked; }) }), ' Obrigatórias'),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: sugerir.optativas,
      onchange: (ev) => mudarSugerir(() => { sugerir.optativas = ev.target.checked; }) }), ' Optativas'),
    el('label', {}, 'Até ', el('select', { 'aria-label': 'Máximo de matérias novas', onchange: (ev) => mudarSugerir(() => { sugerir.maximo = Number(ev.target.value); }) },
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('option', { value: n, selected: n === sugerir.maximo }, n))), ' matérias novas'));

  lista.append(el('section', { class: 'painel-sugerir' },
    el('p', { class: 'dica' }, naGrade
      ? `Marque os turnos em que você quer ter aula. O site completa a sua grade (${naGrade} matéria${naGrade > 1 ? 's' : ''} já escolhida${naGrade > 1 ? 's' : ''}) com turmas que cabem nos horários livres desses turnos.`
      : 'Marque os turnos em que você quer ter aula em cada dia. O site monta combinações de turmas que cabem neles, sem choque de horário.',
    ' Clique no dia ou no turno para marcar a coluna ou a linha.'),
    tabelaTurnos(), opcoes,
    sugerir.turnos.size ? el('button', { type: 'button', class: 'link-botao', onclick: () => mudarSugerir(() => sugerir.turnos.clear()) }, 'Desmarcar todos') : null));

  // Avisos: perfil e pré-requisitos.
  if (!temPerfil()) {
    lista.append(el('div', { class: 'faixa-perfil' },
      el('span', {}, 'Marque as matérias que você já fez para a sugestão não repetir o que você já cursou.'),
      el('a', { class: 'botao-secundario botao-pequeno', href: 'perfil.html' }, 'Marcar matérias feitas')));
  }
  if (!r || r.semRequisitos) {
    lista.append(el('p', { class: 'aviso-construcao' }, icone('pendente'),
      'A conferência de pré-requisitos está em construção: ainda estamos coletando esses dados do SIGAA. ',
      `Por enquanto, a sugestão segue o fluxo do currículo (obrigatórias até o ${estado.semestre}º semestre) e não confere os pré-requisitos das optativas. Desculpe o transtorno!`));
  }

  if (!r) {
    lista.append(el('p', { class: 'vazio' }, 'Marque pelo menos um turno acima para ver as sugestões.'));
    return;
  }
  if (!r.sugestoes.length) {
    lista.append(el('p', { class: 'vazio' }, !sugerir.obrigatorias && !sugerir.optativas
      ? 'Marque obrigatórias, optativas ou as duas.'
      : `Nenhuma turma de ${ano ? `${ano}.${periodo}` : 'neste semestre'} cabe nesses turnos${naGrade ? ' sem chocar com a sua grade' : ''}. Marque mais turnos ou troque o semestre.`));
    return;
  }

  const ul = el('ol', { class: 'lista-sugestoes' });
  r.sugestoes.forEach((s, i) => {
    const mostrar = () => { estado.previaSugestao = s.itens; renderGrade(); };
    const voltar = () => { estado.previaSugestao = sugerir.fixa != null ? r.sugestoes[sugerir.fixa]?.itens || null : null; renderGrade(); };
    const fixa = sugerir.fixa === i;
    ul.append(el('li', { class: `sugestao${fixa ? ' fixa' : ''}`, onmouseenter: mostrar, onmouseleave: voltar },
      el('div', { class: 'sugestao-topo' },
        el('b', {}, `Sugestão ${i + 1}`),
        el('span', { class: 'suave' }, ` · ${s.itens.length} matéria${s.itens.length > 1 ? 's' : ''} · ${s.ch}h · ${s.ch / 15} créditos`)),
      el('ul', { class: 'itens-sugestao' }, s.itens.map(({ c, turma }) => {
        const livres = turma.vagas == null ? null : Math.max(0, turma.vagas - (turma.ocupadas || 0));
        return el('li', {}, el('button', { type: 'button', class: 'item-sugestao', style: `--cor:${corDe(c.codigo)}`, title: 'Ver a disciplina e as outras turmas', onclick: () => abrirDestaque(c.codigo) },
          el('span', { class: 'cod' }, c.codigo),
          el('span', { class: 'nome' }, titulo(c.nome),
            el('small', {}, [c.tipo === 'obrigatoria' ? `Obrigatória · ${c.semestre}º sem` : titulo(c.tipo), `Turma ${turma.turma}`, descreverHorario(turma.horario)].join(' · ')),
            livres === 0 ? el('small', { class: 'aviso' }, 'Turma sem vagas livres no momento') : null,
            avisoReservaSugestao(turma)),
          el('span', { class: 'meta' }, c.ch ? `${c.ch}h` : '')));
      })),
      el('div', { class: 'sugestao-acoes' },
        el('button', { type: 'button', class: 'botao-principal botao-pequeno', onclick: () => usarSugestao(s) }, 'Adicionar à grade'),
        el('button', { type: 'button', class: 'botao-secundario', 'aria-pressed': fixa ? 'true' : 'false', onclick: () => {
          sugerir.fixa = fixa ? null : i;
          estado.previaSugestao = fixa ? null : s.itens;
          renderLista(); renderGrade();
          if (!fixa && matchMedia('(max-width: 1000px)').matches) $('sua-grade').scrollIntoView({ behavior: 'smooth' });
        } }, fixa ? 'Tirar da prévia' : 'Ver na grade'))));
  });
  lista.append(ul);
  lista.append(el('p', { class: 'dica' }, 'Confira as turmas e os pré-requisitos no SIGAA antes de se matricular.'));
}

function cursoParaSugestao() {
  const c = estado.indice?.cursos.find((x) => x.id === estado.curso);
  return c ? { id: c.id, nome: c.nome } : null;
}
function avisoReservaSugestao(t) {
  const r = reservaParaSugestao(t, cursoParaSugestao());
  if (r === 'meu') return el('small', { class: 'reserva-sug meu' }, 'Vagas reservadas para seu curso! Aproveite!');
  if (r === 'parcial') return el('small', { class: 'reserva-sug parcial' }, 'Parte das vagas é reservada para outro curso.');
  if (r === 'outros') {
    return el('small', { class: 'reserva-sug outros' },
      'Cuidado: as vagas desta turma são reservadas para outro curso, então você pode não conseguir pegar. Dá para tentar na matrícula extraordinária, mas não é garantido.');
  }
  return null;
}

function usarSugestao(s) {
  for (const { c, turma } of s.itens) estado.escolhidas[c.codigo] = turma;
  sugerir.fixa = null; estado.previaSugestao = null;
  salvar(); renderTudo();
  avisar(`${s.itens.length} matéria${s.itens.length > 1 ? 's adicionadas' : ' adicionada'} à grade.`);
}

if (typeof module !== 'undefined') module.exports = { gerarSugestoes, candidatasSugestao, aulasDosTurnos, pesoDisciplina, reservaParaSugestao };
