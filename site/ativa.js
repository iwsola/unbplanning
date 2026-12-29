'use strict';
// Grade ativa: a grade do semestre em curso, sozinha, com o controle de faltas.
//
// Regra da UnB: é preciso ter pelo menos 75% de presença na carga horária da
// disciplina, ou seja, pode faltar até 25% dela. Cada dia de aula vale as horas
// da turma naquele dia (normalmente 2h; 4h quando a turma tem 4 horários
// seguidos no mesmo dia, como 6M1234). As datas vêm do calendário acadêmico
// (dados/calendario.json), sem aula nos feriados.
//
// Só funciona com login: as faltas ficam na própria grade salva (campo
// "frequencia") e sincronizam com a conta como o resto da grade.

const PRESENCA_MINIMA = 0.75;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const dados = { indice: null, calendario: null, turmas: null, curriculos: {} };
let abertos = new Set(); // disciplinas com o calendário aberto (sobrevive aos redesenhos)

// ---------- Datas (sempre em texto AAAA-MM-DD, sem fuso) ----------
const paraData = (iso) => { const [a, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const paraISO = (dt) => dt.toISOString().slice(0, 10);
const somarDias = (iso, n) => { const dt = paraData(iso); dt.setUTCDate(dt.getUTCDate() + n); return paraISO(dt); };
const diaSemana = (iso) => paraData(iso).getUTCDay(); // 0 = domingo
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const dataLonga = (iso) => `${SEMANA[diaSemana(iso)]}, ${Number(iso.slice(8, 10))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
function hoje() {
  // ?hoje=2027-04-20 simula outra data (útil para conferir antes do semestre começar).
  const p = new URLSearchParams(location.search).get('hoje');
  if (p && RE_DIA.test(p)) return p;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const horas = (h) => `${Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',')}h`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---------- Carregamento ----------
async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
async function carregarBase() {
  if (dados.indice) return;
  [dados.indice, dados.calendario, dados.turmas] = await Promise.all([
    carregarIndice(), json('dados/calendario.json'), json('dados/turmas.json'),
  ]);
}
async function carregarCurriculo(id) {
  return (dados.curriculos[id] ||= json(`dados/curriculo/${id}.json`));
}

// ---------- Cálculo das faltas de uma disciplina ----------
// Horas de aula por dia da semana (código SIGAA 2..7) a partir dos horários da turma.
function horasPorDia(turma) {
  const r = {};
  for (const a of turma.aulas || []) r[a[0]] = (r[a[0]] || 0) + 1;
  return r;
}

function calcular(codigo, comp, turma, cal, freq, dia) {
  const porDia = horasPorDia(turma);
  const encerrada = freq.encerradas?.[codigo] || null;
  const marcadas = new Set(freq.faltas?.[codigo] || []);
  const aulas = [];
  for (let d = cal.inicio; d <= cal.fim; d = somarDias(d, 1)) {
    const h = porDia[diaSemana(d) + 1];
    if (!h) continue;
    const feriado = cal.semAula?.[d] || null;
    const depois = encerrada && d > encerrada;
    aulas.push({ data: d, horas: h, feriado, encerrada: !!depois, falta: !feriado && !depois && marcadas.has(d) });
  }
  const validas = aulas.filter((a) => !a.feriado && !a.encerrada);
  const chPrevista = validas.reduce((s, a) => s + a.horas, 0);
  const ch = comp?.ch || chPrevista;
  const limite = ch * (1 - PRESENCA_MINIMA);
  const faltas = validas.filter((a) => a.falta);
  const faltasH = faltas.reduce((s, a) => s + a.horas, 0);
  const planejadas = faltas.filter((a) => a.data > dia);
  const restanteH = limite - faltasH;
  // Quantas das próximas aulas ainda dá para faltar (considera 2h e 4h na ordem em que vêm).
  const proximas = validas.filter((a) => a.data >= dia && !a.falta);
  const comuns = Object.values(porDia).sort((a, b) => b - a);
  const tipica = Object.entries(Object.values(porDia).reduce((m, h) => ({ ...m, [h]: (m[h] || 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] * 1 || 2;
  let podeFaltar = 0, sobra = restanteH;
  for (const a of proximas) { if (a.horas > sobra + 1e-9) break; sobra -= a.horas; podeFaltar++; }
  if (podeFaltar === proximas.length && sobra > 0) podeFaltar += Math.floor((sobra + 1e-9) / tipica); // além do calendário
  const proxima = proximas[0] || null;
  let status = 'ok';
  if (faltasH > limite + 1e-9) status = 'reprovado';
  else if (podeFaltar === 0 && proxima) status = 'limite';
  else if (faltasH >= limite / 2) status = 'atencao';
  const dadas = validas.filter((a) => a.data <= dia).length;
  return {
    codigo, comp, turma, aulas, validas, ch, chPrevista, limite, faltasH, faltas, planejadas, restanteH,
    podeFaltar, tipica, misto: comuns.length > 1 && comuns[0] !== comuns.at(-1), proxima, status, encerrada, dadas,
    frequencia: ch ? Math.max(0, (ch - faltasH) / ch) : 1,
  };
}

const GRAVIDADE = { ok: 0, atencao: 1, limite: 2, reprovado: 3 };
const ROTULO = {
  ok: 'Tranquilo', atencao: 'Atenção', limite: 'No limite', reprovado: 'Reprovado por falta',
};

// ---------- Tela ----------
let renderizando = null;
let ultimoDesenho = null;
// Assinatura do que aparece na tela: se a sincronização não mudou nada, não
// redesenha (senão um "Confirmar" ou um nome sendo digitado sumiria no meio).
const assinaturaTela = () => JSON.stringify([Nuvem.configurado, Nuvem.usuario?.id || null, Nuvem.estado.erro && Nuvem.estado.texto,
  listarGrades().map(({ nuvemEm, ...g }) => g).sort((a, b) => a.id.localeCompare(b.id))]);
function render(forcar = true) {
  // Evita duas renderizações ao mesmo tempo (eventos de login e sincronização chegam juntos).
  renderizando = (renderizando || Promise.resolve()).then(async () => {
    await Nuvem.pronto;
    let a = null;
    try { a = assinaturaTela(); } catch { /* sem armazenamento: sempre redesenha */ }
    if (!forcar && a && a === ultimoDesenho) return;
    ultimoDesenho = a;
    await desenhar();
  }).catch((e) => {
    console.warn('[ativa]', e);
    $('ativa').replaceChildren(el('p', { class: 'aviso-grade erro' }, 'Não foi possível carregar a grade ativa agora. Recarregue a página.'));
  });
}

async function desenhar() {
  const raiz = $('ativa');
  await Nuvem.pronto;
  if (!Nuvem.configurado || !Nuvem.usuario) { telaLogin(raiz); return; }
  await carregarBase();
  const { ano, periodo } = dados.indice;
  $('periodo').textContent = ano ? `Semestre ${ano}.${periodo}` : '';
  const g = gradeAtivaSalva();
  if (!g) { telaEscolher(raiz); return; }
  await telaAtiva(raiz, g);
}

function telaLogin(raiz) {
  const slot = el('div', { class: 'slot-google' });
  raiz.replaceChildren(el('section', { class: 'ativa-vazia' },
    el('span', { class: 'passo' }, 'Grade ativa'),
    el('h2', {}, 'Entre para acompanhar suas faltas'),
    el('p', { class: 'suave' }, 'A grade ativa mostra só a grade do semestre que você está cursando, com as datas de cada aula e quantas faltas ainda pode ter em cada disciplina. ',
      'Como as faltas ficam guardadas na sua conta, essa área só funciona com login.'),
    Nuvem.configurado ? slot : el('p', { class: 'aviso-grade erro' }, 'O login não está disponível neste site.'),
    Nuvem.estado.erro && Nuvem.estado.texto ? el('p', { class: 'aviso-grade erro', role: 'status' }, Nuvem.estado.texto) : null,
    el('p', { class: 'pequeno suave' }, 'Ao entrar, você concorda com os ', el('a', { href: 'termos.html' }, 'termos'),
      ' e a ', el('a', { href: 'privacidade.html' }, 'política de privacidade'), '.'),
    el('a', { class: 'link', href: 'curso.html' }, 'Voltar para montar a grade')));
  if (Nuvem.configurado) Nuvem.botaoGoogle(slot, { largura: 280 });
}

function telaEscolher(raiz) {
  const lista = listarGrades();
  raiz.replaceChildren(el('section', { class: 'ativa-vazia' },
    el('span', { class: 'passo' }, 'Grade ativa'),
    el('h2', {}, 'Qual é a grade deste semestre?'),
    el('p', { class: 'suave' }, 'Escolha uma das suas grades salvas. Ela aparece aqui sozinha, com o calendário de aulas e o contador de faltas.'),
    lista.length ? listaMinhasGrades(null) : el('p', { class: 'vazio' }, 'Você ainda não tem grades salvas. Monte e salve a grade do semestre primeiro.'),
    el('a', { class: 'botao-principal botao-pequeno', href: 'curso.html' }, lista.length ? 'Montar outra grade' : 'Montar minha grade')));
}

// ---------- Minhas grades: lista com as ações de cada grade salva ----------
let painelAberto = false;     // painel "Minhas grades" aberto (sobrevive aos redesenhos)
let renomeando = null;        // id da grade com o campo de nome aberto
let rascunhoNome = '';        // o que já foi digitado (um redesenho no meio não apaga)
let avisoGrades = null;       // última mensagem do painel ({texto, erro})
let avisoGradesTimer = null;

function avisarGrades(texto, erro = false) {
  avisoGrades = { texto, erro };
  clearTimeout(avisoGradesTimer);
  avisoGradesTimer = setTimeout(() => { avisoGrades = null; const p = document.querySelector('.aviso-minhas'); if (p) p.textContent = ''; }, 5000);
}

function painelGrades(ativa) {
  const total = listarGrades().length;
  const det = el('details', { class: 'minhas-grades', id: 'minhas-grades', open: painelAberto },
    el('summary', {}, el('span', { class: 'minhas-titulo' }, 'Minhas grades'), el('span', { class: 'contagem' }, String(total)),
      el('span', { class: 'pequeno suave minhas-dica' }, 'trocar, editar, renomear, duplicar ou excluir')),
    listaMinhasGrades(ativa),
    el('a', { class: 'link pequeno', href: 'curso.html' }, '+ Montar uma grade nova'));
  det.addEventListener('toggle', () => {
    painelAberto = det.open;
    $('botao-minhas')?.setAttribute('aria-expanded', det.open ? 'true' : 'false');
  });
  return det;
}

function listaMinhasGrades(ativa) {
  const lista = listarGrades();
  const cursos = Object.fromEntries((dados.indice?.cursos || []).map((c) => [c.id, c]));
  const ul = el('ul', { class: 'lista-grades lista-minhas' });
  // A ativa primeiro, depois as mais recentes.
  const ordem = lista.slice().sort((a, b) => (b.id === ativa?.id) - (a.id === ativa?.id) || (b.atualizadaEm || '').localeCompare(a.atualizadaEm || ''));
  for (const g of ordem) {
    const n = Object.keys(g.escolhidas || {}).length;
    const nFaltas = Object.values(g.frequencia?.faltas || {}).reduce((s, l) => s + l.length, 0);
    const detalhes = [cursos[g.curso] ? titulo(cursos[g.curso].nome) : null, g.periodo, plural(n, 'disciplina', 'disciplinas'),
      nFaltas ? plural(nFaltas, 'falta registrada', 'faltas registradas') : null,
      g.atualizadaEm ? `alterada em ${dataCurta(g.atualizadaEm)}` : null].filter(Boolean).join(' · ');
    const eAtiva = g.id === ativa?.id;

    let info;
    if (renomeando === g.id) {
      const campo = el('input', { type: 'text', class: 'campo-renomear', value: rascunhoNome || g.nome, maxlength: 60, 'aria-label': `Novo nome para ${g.nome}`, oninput: () => { rascunhoNome = campo.value; } });
      const confirmar = () => {
        const nome = campo.value.trim();
        if (!nome) { campo.focus(); return; }
        renomeando = null;
        renomearGrade(g.id, nome);
        avisarGrades(`Grade renomeada para “${nome.slice(0, 60)}”.`);
        render();
      };
      const cancelar = () => { renomeando = null; render(); };
      campo.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); confirmar(); }
        if (ev.key === 'Escape') { ev.preventDefault(); cancelar(); }
      });
      info = el('div', { class: 'info renomear' }, campo,
        el('div', { class: 'renomear-acoes' },
          el('button', { type: 'button', class: 'botao-ativar', onclick: confirmar }, 'Salvar nome'),
          el('button', { type: 'button', onclick: cancelar }, 'Cancelar')));
      setTimeout(() => { if (campo.isConnected) { campo.focus(); campo.select(); } }, 0);
    } else {
      info = el('div', { class: 'info' }, el('b', {}, g.nome || 'Sem nome', eAtiva ? el('span', { class: 'selo-ativa' }, 'Ativa') : null), el('small', {}, detalhes));
    }

    const excluir = botaoConfirmar('Excluir', eAtiva || nFaltas ? 'Confirmar: apagar grade e faltas' : 'Confirmar exclusão', () => {
      if (renomeando === g.id) renomeando = null;
      excluirGrade(g.id);
      avisarGrades(`“${g.nome}” excluída.`);
      render();
    }, { class: 'perigo', title: eAtiva ? 'Apaga esta grade e as faltas registradas nela' : 'Apagar esta grade' });

    const acoes = el('div', { class: 'acoes-grade' },
      eAtiva ? null : botaoConfirmar('Tornar ativa', 'Confirmar troca', () => {
        definirGradeAtiva(g.id);
        avisarGrades(`“${g.nome}” agora é a sua grade ativa.${ativa ? ' As faltas da anterior continuam guardadas nela.' : ''}`);
        render();
      }, { class: 'botao-ativar', title: 'Usar esta grade no controle de faltas do semestre' }),
      el('button', { type: 'button', title: 'Abrir na tela de montagem para trocar turmas', onclick: () => abrirGrade(g) }, 'Editar turmas'),
      renomeando === g.id ? null : el('button', { type: 'button', onclick: () => { renomeando = g.id; rascunhoNome = ''; render(); } }, 'Renomear'),
      el('button', { type: 'button', title: 'Criar uma cópia (sem as faltas) para testar outra combinação', onclick: () => {
        const c = duplicarGrade(g.id);
        if (c) avisarGrades(`Cópia “${c.nome}” criada.`);
        render();
      } }, 'Duplicar'),
      excluir);
    ul.append(el('li', { class: eAtiva ? 'atual' : null }, info, acoes));
  }
  const frag = el('div', { class: 'minhas-lista' }, ul,
    el('p', { class: `aviso-minhas pequeno${avisoGrades?.erro ? ' erro' : ''}`, role: 'status' }, avisoGrades?.texto || ''));
  return frag;
}

async function telaAtiva(raiz, g) {
  const { ano, periodo } = dados.indice;
  const per = g.periodo || (ano ? `${ano}.${periodo}` : null);
  const cal = dados.calendario.periodos?.[per];
  const dia = hoje();
  let curriculo;
  try { curriculo = await carregarCurriculo(g.curriculo); } catch { curriculo = { componentes: [] }; }
  const comps = Object.fromEntries(curriculo.componentes.map((c) => [c.codigo, c]));
  const freq = g.frequencia || { faltas: {}, encerradas: {} };
  const codigos = Object.keys(g.escolhidas || {}).sort();
  const cores = Object.fromEntries(codigos.map((c, i) => [c, CORES[i % CORES.length]]));
  const sumiram = [];
  const lista = [];
  for (const c of codigos) {
    const turma = (dados.turmas[c] || []).find((t) => t.turma === g.escolhidas[c]);
    if (!turma) { sumiram.push(c); continue; }
    if (cal) lista.push(calcular(c, comps[c], turma, cal, freq, dia));
  }

  const blocos = [cabecalho(g, per, cal, dia), painelGrades(g)];
  if (!cal) {
    blocos.push(el('p', { class: 'aviso-grade erro' }, `Ainda não temos o calendário acadêmico de ${per || 'este semestre'}. As datas das aulas aparecem assim que ele for publicado.`));
  } else if (cal.provisorio) {
    blocos.push(el('p', { class: 'aviso-calendario' }, `Calendário de ${per} provisório: confira feriados e pontos facultativos no `, el('a', { href: cal.fonte, target: '_blank', rel: 'noopener' }, 'calendário oficial'), '.'));
  }
  if (sumiram.length) blocos.push(el('p', { class: 'aviso-grade erro' }, `Turma não encontrada na oferta atual: ${sumiram.join(', ')}. Edite a grade para escolher outra.`));
  if (!codigos.length) blocos.push(el('p', { class: 'vazio' }, 'Esta grade não tem turmas. Edite a grade para escolher as disciplinas.'));
  if (cal && lista.length) {
    blocos.push(alertas(lista), resumo(lista, cal, dia), aulasDoDia(g, lista, cores, dia, cal));
    blocos.push(el('div', { class: 'ativa-colunas' },
      el('section', { class: 'ativa-cartoes', 'aria-label': 'Faltas por disciplina' },
        el('h2', { class: 'ativa-subtitulo' }, 'Faltas por disciplina'),
        // As mais apertadas primeiro.
        lista.slice().sort((a, b) => GRAVIDADE[b.status] - GRAVIDADE[a.status] || a.podeFaltar - b.podeFaltar || a.codigo.localeCompare(b.codigo))
          .map((r) => cartaoDisciplina(g, r, cores[r.codigo], dia))),
      el('aside', { class: 'coluna-grade ativa-semana', 'aria-label': 'Grade da semana' },
        el('h2', {}, 'Grade da semana'), gradeSemanal(lista, cores),
        el('ul', { class: 'escolhidas' }, lista.map((r) => el('li', { style: `--cor:${cores[r.codigo]}` },
          el('span', { class: 'bolinha' }),
          el('span', {}, el('b', {}, r.codigo), ` ${titulo(r.comp?.nome || '')} · T${r.turma.turma}`,
            el('small', { class: 'suave' }, ` · ${descreverHorario(r.turma.horario)}${r.turma.local ? ` · ${r.turma.local}` : ''}`))))))));
  }
  raiz.replaceChildren(...blocos);
}

function cabecalho(g, per, cal, dia) {
  let progresso = null;
  if (cal) {
    const total = paraData(cal.fim) - paraData(cal.inicio);
    const feito = Math.min(1, Math.max(0, (paraData(dia) - paraData(cal.inicio)) / total));
    const semanas = Math.ceil((total / 864e5 + 1) / 7);
    const semana = Math.min(semanas, Math.floor((paraData(dia) - paraData(cal.inicio)) / 864e5 / 7) + 1);
    const marco = Object.entries(cal.marcos || {}).find(([d]) => d >= dia);
    const texto = dia < cal.inicio
      ? `As aulas começam em ${dataLonga(cal.inicio)} e vão até ${ddmm(cal.fim)}.`
      : dia > cal.fim ? `O período de aulas terminou em ${ddmm(cal.fim)}.`
        : `Semana ${semana} de ${semanas} · aulas até ${ddmm(cal.fim)}${marco ? ` · ${ddmm(marco[0])}: ${marco[1]}` : ''}`;
    progresso = el('div', { class: 'semestre' },
      el('div', { class: 'barra', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(feito * 100), 'aria-label': 'Andamento do semestre' },
        el('span', { style: `width:${(feito * 100).toFixed(1)}%` })),
      el('p', { class: 'pequeno suave' }, texto));
  }
  return el('section', { class: 'ativa-topo' },
    el('div', {},
      el('span', { class: 'passo' }, `Grade ativa${per ? ` · ${per}` : ''}`),
      el('h2', { class: 'ativa-titulo' }, g.nome),
      progresso),
    el('div', { class: 'ativa-acoes' },
      el('button', { type: 'button', class: 'botao-secundario', onclick: () => abrirGrade(g) }, 'Editar turmas'),
      el('button', { type: 'button', id: 'botao-minhas', class: 'botao-secundario', 'aria-controls': 'minhas-grades', 'aria-expanded': painelAberto ? 'true' : 'false', onclick: () => {
        painelAberto = !painelAberto;
        const det = $('minhas-grades');
        if (det) { det.open = painelAberto; if (painelAberto) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      } }, `Minhas grades (${listarGrades().length})`)));
}

function alertas(lista) {
  const itens = [];
  for (const r of lista) {
    const nome = `${r.codigo} ${titulo(r.comp?.nome || '')}`.trim();
    if (r.status === 'reprovado') itens.push(['erro', `${nome}: você passou do limite de faltas (${horas(r.faltasH)} de ${horas(r.limite)} permitidas).`]);
    else if (r.status === 'limite') itens.push(['erro', `${nome}: mais uma falta e você reprova por frequência.`]);
    else if (r.status === 'atencao') itens.push(['alerta', `${nome}: já usou ${Math.round((r.faltasH / r.limite) * 100)}% das faltas. Restam ${plural(r.podeFaltar, 'falta', 'faltas')}.`]);
  }
  if (!itens.length) return el('p', { class: 'alerta-ok', role: 'status' }, icone('ok'), 'Todas as disciplinas com frequência em dia.');
  return el('ul', { class: 'alertas', role: 'alert' }, itens.map(([tipo, t]) => el('li', { class: tipo }, icone(tipo === 'erro' ? 'falta' : 'pendente'), t)));
}

function resumo(lista, cal, dia) {
  const total = lista.reduce((s, r) => s + r.faltasH, 0);
  const media = lista.reduce((s, r) => s + r.frequencia, 0) / lista.length;
  const risco = lista.filter((r) => r.status !== 'ok').length;
  const menor = lista.slice().sort((a, b) => a.podeFaltar - b.podeFaltar)[0];
  const dadas = lista.reduce((s, r) => s + r.dadas, 0), previstas = lista.reduce((s, r) => s + r.validas.length, 0);
  const tile = (valor, rotulo, classe = '') => el('div', { class: `tile ${classe}` }, el('strong', {}, valor), el('span', {}, rotulo));
  return el('section', { class: 'tiles', 'aria-label': 'Resumo' },
    tile(horas(total), 'de faltas registradas'),
    tile(`${(media * 100).toFixed(0)}%`, 'de presença média', media < PRESENCA_MINIMA ? 'erro' : ''),
    tile(String(risco), risco === 1 ? 'disciplina pede atenção' : 'disciplinas pedem atenção', risco ? 'alerta' : 'ok'),
    tile(String(menor.podeFaltar), `faltas ainda possíveis em ${menor.codigo} (a mais apertada)`, menor.status === 'ok' ? '' : menor.status === 'atencao' ? 'alerta' : 'erro'),
    tile(`${dadas}/${previstas}`, dia < cal.inicio ? 'aulas no semestre (ainda não começou)' : 'aulas já aconteceram'));
}

// Aulas de hoje (ou do próximo dia com aula), com o botão "Faltei".
function aulasDoDia(g, lista, cores, dia, cal) {
  const futuras = lista.flatMap((r) => r.validas.filter((a) => a.data >= dia).map((a) => a.data));
  const alvo = futuras.includes(dia) ? dia : futuras.sort()[0];
  if (!alvo) return el('section', { class: 'hoje' }, el('h2', { class: 'ativa-subtitulo' }, 'Aulas'), el('p', { class: 'vazio' }, 'Não há mais aulas neste semestre.'));
  const feriadoHoje = dia >= cal.inicio && dia <= cal.fim ? cal.semAula?.[dia] : null;
  const doDia = lista.map((r) => [r, r.validas.find((a) => a.data === alvo)]).filter(([, a]) => a)
    .sort(([a], [b]) => a.turma.aulas.find((x) => x[0] === String(diaSemana(alvo) + 1)).localeCompare(b.turma.aulas.find((x) => x[0] === String(diaSemana(alvo) + 1))));
  return el('section', { class: 'hoje', 'aria-label': 'Aulas do dia' },
    el('h2', { class: 'ativa-subtitulo' }, alvo === dia ? 'Aulas de hoje' : `Próximas aulas · ${dataLonga(alvo)}`),
    feriadoHoje ? el('p', { class: 'pequeno suave' }, `Hoje não tem aula: ${feriadoHoje}.`) : null,
    el('ul', { class: 'hoje-lista' }, doDia.map(([r, a]) => el('li', { style: `--cor:${cores[r.codigo]}`, class: a.falta ? 'faltou' : null },
      el('span', { class: 'bolinha' }),
      el('div', { class: 'info' }, el('b', {}, `${r.codigo} ${titulo(r.comp?.nome || '')}`),
        el('small', {}, `${horarioDoDia(r.turma, alvo)} · ${horas(a.horas)}${r.turma.local ? ` · ${r.turma.local}` : ''}`)),
      el('button', { type: 'button', class: a.falta ? 'botao-falta marcada' : 'botao-falta', 'aria-pressed': a.falta ? 'true' : 'false',
        onclick: () => alternarFalta(g, r.codigo, a.data) }, a.falta ? 'Falta registrada · desfazer' : alvo === dia ? 'Faltei' : 'Vou faltar')))));
}

function horarioDoDia(turma, iso) {
  const d = String(diaSemana(iso) + 1);
  const meus = turma.aulas.filter((a) => a[0] === d).map((a) => a.slice(1));
  if (!meus.length) return '';
  const ini = HORA[meus[0]]?.inicio, fim = HORA[meus.at(-1)]?.fim;
  return ini && fim ? `${ini}–${fim}` : meus.join(' ');
}

function cartaoDisciplina(g, r, cor, dia) {
  const usado = r.limite ? Math.min(1, r.faltasH / r.limite) : 0;
  const restanteTexto = r.status === 'reprovado'
    ? 'Limite ultrapassado'
    : r.podeFaltar === 1 ? 'falta restante' : 'faltas restantes';
  const detalhe = r.status === 'reprovado'
    ? `${horas(r.faltasH)} de faltas para ${horas(r.limite)} permitidas`
    : `${horas(Math.max(0, r.restanteH))} de ${horas(r.limite)} ainda livres${r.misto ? ` · dias de ${[...new Set(Object.values(horasPorDia(r.turma)))].sort().map(horas).join(' e ')}` : r.tipica !== 2 ? ` · aulas de ${horas(r.tipica)}` : ''}`;
  const det = el('details', { class: 'calendario-aulas', open: abertos.has(r.codigo) },
    el('summary', {}, `Calendário de aulas (${r.validas.length} dias${r.aulas.length > r.validas.length ? `, ${r.aulas.length - r.validas.length} sem aula` : ''})`),
    calendario(g, r, dia),
    encerrar(g, r, dia));
  det.addEventListener('toggle', () => { if (det.open) abertos.add(r.codigo); else abertos.delete(r.codigo); });
  return el('article', { class: `cartao cartao-falta status-${r.status}`, style: `--cor:${cor}` },
    el('div', { class: 'cartao-topo' },
      el('div', {},
        el('div', { class: 'codigo' }, r.codigo, el('span', { class: 'etiqueta' }, `Turma ${r.turma.turma}`), el('span', { class: 'etiqueta' }, `${r.ch}h`),
          r.encerrada ? el('span', { class: 'etiqueta' }, `encerrada em ${ddmm(r.encerrada)}`) : null),
        el('h4', {}, titulo(r.comp?.nome || r.codigo)),
        el('div', { class: 'detalhe' }, [descreverHorario(r.turma.horario), titulo(limparDocente(r.turma.docente))].filter(Boolean).join(' · '))),
      el('span', { class: `selo-status ${r.status}` }, ROTULO[r.status])),
    el('div', { class: 'contador' },
      el('div', { class: 'contador-numero' }, el('strong', {}, r.status === 'reprovado' ? '0' : String(r.podeFaltar)), el('span', {}, restanteTexto)),
      el('div', { class: 'contador-barra' },
        el('div', { class: 'barra barra-faltas', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': r.limite, 'aria-valuenow': r.faltasH, 'aria-label': `Faltas usadas em ${r.codigo}` },
          el('span', { style: `width:${(usado * 100).toFixed(1)}%` })),
        el('p', { class: 'pequeno suave' }, detalhe),
        el('p', { class: 'pequeno suave' }, `Faltas: ${horas(r.faltasH)} em ${plural(r.faltas.length, 'dia', 'dias')}${r.planejadas.length ? ` (${r.planejadas.length} planejada${r.planejadas.length > 1 ? 's' : ''})` : ''} · presença ${(r.frequencia * 100).toFixed(0)}%`))),
    det);
}

// Datas de todas as aulas, por mês. Clique marca ou desmarca a falta.
function calendario(g, r, dia) {
  const meses = {};
  for (const a of r.aulas) (meses[a.data.slice(0, 7)] ||= []).push(a);
  return el('div', { class: 'meses' }, Object.entries(meses).map(([m, aulas]) => el('div', { class: 'mes' },
    el('h5', {}, MESES[Number(m.slice(5)) - 1]),
    el('div', { class: 'dias' }, aulas.map((a) => {
      const classes = ['dia'];
      let dica = `${dataLonga(a.data)} · ${horas(a.horas)}`;
      if (a.feriado) { classes.push('feriado'); dica += ` · sem aula: ${a.feriado}`; }
      else if (a.encerrada) { classes.push('encerrada'); dica += ' · depois do encerramento'; }
      else if (a.falta) { classes.push('falta'); if (a.data > dia) classes.push('planejada'); dica += a.data > dia ? ' · falta planejada' : ' · falta'; }
      else if (a.data < dia) classes.push('passou');
      if (a.data === dia) classes.push('hoje');
      if (a.horas !== r.tipica) classes.push('longa');
      return el('button', {
        type: 'button', class: classes.join(' '), title: dica, 'aria-label': dica, 'aria-pressed': a.falta ? 'true' : 'false',
        disabled: !!(a.feriado || a.encerrada), onclick: () => alternarFalta(g, r.codigo, a.data),
      }, el('span', { class: 'dia-num' }, a.data.slice(8)), el('span', { class: 'dia-sem' }, `${SEMANA[diaSemana(a.data)]}${r.misto ? ` ${a.horas}h` : ''}`));
    })))),
  el('p', { class: 'legenda pequeno suave' },
    el('span', { class: 'dia falta mini' }), ' falta ', el('span', { class: 'dia falta planejada mini' }), ' planejada ',
    el('span', { class: 'dia feriado mini' }), ' feriado ', el('span', { class: 'dia longa mini' }), ' aula mais longa ',
    '· toque numa data para marcar ou desmarcar a falta.'));
}

function encerrar(g, r, dia) {
  if (r.encerrada) {
    return el('div', { class: 'encerrar' },
      el('span', { class: 'pequeno' }, `Aulas encerradas em ${dataLonga(r.encerrada)}. As datas seguintes não contam.`),
      el('button', { type: 'button', class: 'botao-secundario', onclick: () => {
        alterarFrequencia(g.id, (f) => { delete f.encerradas[r.codigo]; }); render();
      } }, 'Reabrir aulas'));
  }
  const ultima = r.validas.at(-1)?.data || dia;
  const campo = el('input', { type: 'date', min: r.aulas[0]?.data, max: ultima, value: dia >= (r.aulas[0]?.data || '') && dia <= ultima ? dia : ultima, 'aria-label': 'Última aula' });
  return el('div', { class: 'encerrar' },
    el('span', { class: 'pequeno suave' }, 'A disciplina acabou antes? Última aula em'), campo,
    el('button', { type: 'button', class: 'botao-secundario', onclick: () => {
      if (!RE_DIA.test(campo.value)) return;
      alterarFrequencia(g.id, (f) => {
        f.encerradas[r.codigo] = campo.value;
        // Faltas depois do encerramento deixam de valer.
        if (f.faltas[r.codigo]) f.faltas[r.codigo] = f.faltas[r.codigo].filter((d) => d <= campo.value);
      });
      render();
    } }, 'Encerrar aulas'));
}

function alternarFalta(g, codigo, data) {
  alterarFrequencia(g.id, (f) => {
    const l = new Set(f.faltas[codigo] || []);
    if (l.has(data)) l.delete(data); else l.add(data);
    f.faltas[codigo] = [...l];
  });
  render();
}

function gradeSemanal(lista, cores) {
  const ocup = {};
  for (const r of lista) for (const a of r.turma.aulas) (ocup[a] ||= []).push(r.codigo);
  const usados = Object.keys(ocup);
  const dias = Object.keys(DIAS).filter((d) => d !== '7' || usados.some((a) => a[0] === '7'));
  const idx = usados.map((a) => AULAS.findIndex(([k]) => k === a.slice(1))).filter((i) => i >= 0);
  const linhas = idx.length ? AULAS.slice(Math.min(...idx), Math.max(...idx) + 1) : [];
  const turmaDe = Object.fromEntries(lista.map((r) => [r.codigo, r.turma.turma]));
  return el('div', { class: 'grade-rolagem' }, el('table', { class: 'grade' },
    el('thead', {}, el('tr', {}, el('th', {}, ''), dias.map((d) => el('th', {}, DIAS[d])))),
    el('tbody', {}, linhas.map(([k, ini, fim]) => el('tr', { class: k === 'T1' || k === 'N1' ? 'quebra' : null },
      rotuloHora(k, ini, fim),
      dias.map((d) => {
        const itens = ocup[`${d}${k}`] || [];
        const junta = juntarBloco(ocup, d, k, linhas.map(([x]) => x), (c) => c);
        return el('td', { class: itens.length > 1 ? 'choque' : null },
          itens.map((c) => el('div', { class: `bloco${junta.classe}`, title: c, style: `--cor:${cores[c]}` },
            junta.ordem === 0 ? c : junta.ordem === 1 ? `T${turmaDe[c]}` : '\u00a0')));
      }))))));
}

const renderSeMudou = () => render(false);
document.addEventListener('conta-mudou', renderSeMudou);
document.addEventListener('grades-sincronizadas', renderSeMudou);
document.addEventListener('login-concluido', renderSeMudou);
// Outra aba mudou as grades (ex.: marcou falta no celular e sincronizou aqui).
window.addEventListener('storage', (ev) => { if (ev.key === CHAVE_GRADES) renderSeMudou(); });
render();
