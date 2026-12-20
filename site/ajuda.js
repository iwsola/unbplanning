'use strict';
// Ajuda: botão "Ajuda" no topo que abre um painel lateral com o passo a passo do site.
// Dois jeitos de ler:
//  - Passo a passo: um passo por vez, com Anterior/Próximo (começa na parte da página atual).
//  - Guia completo: tudo de uma vez, com sumário. Abre arrastando o painel pela alça
//    para o meio da tela, ou pelo botão "Ver guia completo".
// Arrastar a alça para a direita fecha. Esc também fecha. Não depende de outros scripts.

(function () {
  // ---------- Conteúdo ----------
  // Cada parte tem um id, um título, a página onde ela acontece (para o link "Ir para")
  // e os passos. Texto em HTML simples, escrito aqui (nada vem de fora).
  const PARTES = [
    {
      id: 'comecar', titulo: 'Primeiros passos', pagina: 'entrar.html', paginaNome: 'Entrar',
      passos: [
        ['O que dá para fazer aqui',
          'O UnBPlanning monta a grade do semestre na UnB sem planilha: você escolhe o curso, vê as obrigatórias e optativas com as turmas ofertadas, '
          + 'e o site mostra a semana na hora, avisando de choque de horário, pré-requisitos e vagas reservadas. Os dados vêm do SIGAA.'],
        ['Entrar com Google ou usar como convidado',
          'Na tela <b>Como você quer usar?</b> escolha <b>Entrar com Google</b> para guardar grades, matérias feitas e faltas na sua conta, '
          + 'e ver tudo no PC e no celular. <b>Usar como convidado</b> funciona igual, mas guarda tudo só neste navegador.'],
        ['Entrar depois ou sair',
          'Começou como convidado? Use o botão <b>Entrar</b> no topo de qualquer página: as grades que você já montou vão junto para a conta. '
          + 'Para sair, clique no seu nome no topo e em <b>Sair</b>. Ao sair, as grades da conta somem deste navegador (continuam salvas na conta).'],
        ['O painel inicial',
          'Depois de entrar você cai no painel, com quatro atalhos: <b>Montar grade</b>, <b>Ver matérias</b>, <b>Minhas grades</b> e <b>Meu perfil</b>. '
          + 'O logo no topo sempre leva de volta para ele.'],
      ],
    },
    {
      id: 'perfil', titulo: 'Seu perfil e matérias feitas', pagina: 'perfil.html', paginaNome: 'Meu perfil',
      passos: [
        ['Curso e currículo',
          'Em <b>Meu perfil</b> escolha o seu curso e o currículo em que você está (o ano de entrada costuma indicar qual é). '
          + 'Dá para trocar depois, quando quiser.'],
        ['Importe do histórico do SIGAA',
          'O jeito mais rápido de marcar o que você já fez: no SIGAA, abra o menu <b>Ensino</b> e clique em <b>Emitir Histórico</b> para baixar o PDF. '
          + 'Em <b>Meu perfil</b>, clique em <b>Importar do histórico</b> e envie o PDF (ou cole o texto dele). Confira a lista e clique em <b>Marcar</b>. '
          + 'O site nunca pede a sua senha do SIGAA, e o histórico é lido no seu navegador, sem ser enviado para nenhum servidor. '
          + 'Se o histórico for de outro currículo, o site oferece trocar. As equivalências próprias do seu currículo, que o histórico lista no fim, '
          + 'também entram, com um aviso. Monitorias e tutorias aparecem separadas, porque não são disciplinas, mas a carga horária delas conta como optativa, como no SIGAA.'],
        ['Alerta de risco de desligamento',
          'Ao importar o histórico, o perfil mostra <b>Risco de desligamento, pelo seu histórico</b>: matérias com 2 ou mais reprovações, '
          + 'quantas aprovações faltam para a regra das 4 aprovações em dois semestres seguidos e os trancamentos parciais já usados. '
          + 'É um alerta calculado pelo site, não uma decisão oficial: confirme com a coordenação. Reprovações e trancamentos ficam só neste aparelho, e o botão <b>Apagar daqui</b> remove.'],
        ['Marque as matérias que você já fez',
          'Também dá para marcar à mão: na lista por semestre, marque as matérias em que você foi aprovado ou que aproveitou. Use a busca para marcar uma de outro currículo pelo nome ou código. '
          + 'As equivalentes contam sozinhas.'],
        ['Optativas',
          'As optativas do currículo ficam em <b>Optativas do currículo</b>, com filtro por nome. As que você já fez vão para a subseção <b>Optativas já feitas</b>.'],
        ['Por que isso ajuda',
          'Com as matérias feitas, o site confere os pré-requisitos de cada turma, esconde o que você já cursou nas sugestões e mostra quanto do curso falta. '
          + 'Calouro? É só seguir sem marcar nada.'],
      ],
    },
    {
      id: 'montar', titulo: 'Montar a grade', pagina: 'curso.html', paginaNome: 'Montar grade',
      passos: [
        ['Escolha o curso e o semestre',
          'Em <b>Montar grade</b> escolha o curso, o currículo e o semestre que você vai cursar, e clique em <b>Montar minha grade</b>. '
          + 'Na tela da grade dá para mudar o semestre no topo e marcar <b>Mostrar também obrigatórias de semestres anteriores</b>.'],
        ['Coloque turmas na grade',
          'Cada disciplina mostra as turmas com horário, professor, local e vagas. Clique em <b>Escolher</b> e a turma entra em <b>Sua grade</b>, ao lado. '
          + 'Passe o mouse em cima de uma turma para ver onde ela cairia antes de escolher. Para tirar, clique em <b>Na grade</b> de novo ou no <b>×</b> da lista.'],
        ['Choque de horário',
          'Se a turma bate com outra que já está na grade, o site pergunta antes. <b>Substituir</b> tira as que chocam e coloca a nova; <b>Cancelar</b> deixa tudo como estava. '
          + 'As turmas que chocariam aparecem marcadas com <b>Choca com</b>.'],
        ['Pré-requisitos',
          'Em cada disciplina, <b>Pré-requisitos</b> mostra o que ela pede: o que você já fez fica verde e o que falta fica marcado. '
          + 'Na lista da sua grade aparece um aviso quando falta algum. Isso só funciona com as matérias feitas marcadas no perfil.'],
        ['Vagas reservadas',
          'Algumas turmas guardam vagas para certos cursos. O aviso na turma diz se há vagas reservadas para o seu curso, ou se elas são de outro curso e você pode não conseguir entrar.'],
        ['Optativas e busca por horário',
          'Na aba <b>Optativas</b>, use <b>Só as que cabem na minha grade</b> ou <b>Buscar por horário</b>: marque os horários livres na mini-grade, ou digite um código do SIGAA (ex.: 35T23). '
          + 'Atalho: clique num horário vazio da sua grade e escolha <b>Buscar optativas neste horário</b>.'],
        ['Qualquer disciplina do currículo',
          'A busca acima da lista acha qualquer disciplina pelo nome ou código. Abra uma e use <b>Fixar na minha lista</b> para ela ficar junto das outras.'],
      ],
    },
    {
      id: 'sugerir', titulo: 'Sugestões de matérias', pagina: 'curso.html', paginaNome: 'Montar grade',
      passos: [
        ['A aba Sugerir',
          'Na tela da grade, a aba <b>Sugerir</b> monta combinações de matérias para os turnos que você escolher. Marque os turnos (ex.: só de manhã), '
          + 'se quer obrigatórias, optativas ou as duas, e o máximo de matérias novas.'],
        ['Use uma sugestão',
          'Cada sugestão mostra as turmas e uma prévia na grade. Clique em <b>Adicionar à grade</b> nas que quiser. '
          + 'Com as matérias feitas marcadas, a sugestão não repete o que você já cursou.'],
      ],
    },
    {
      id: 'estagio', titulo: 'Estágio, trabalho e horários fixos', pagina: 'curso.html', paginaNome: 'Montar grade',
      passos: [
        ['Adicione o horário fixo',
          'Embaixo de <b>Sua grade</b>, clique em <b>+ Horário de estágio ou trabalho</b>. Dê um nome (Estágio, Trabalho, Monitoria...) para aparecer na grade.'],
        ['Marque os horários',
          'Na mini-grade, clique ou arraste sobre os horários em que você não pode ter aula. Cada dia pode ter um horário diferente, então dá para encaixar escala flexível.'],
        ['Atalho: marque direto na grade',
          'Clique num horário vazio de <b>Sua grade</b> e escolha <b>Marcar como estágio</b>. O primeiro clique já cria o Estágio com aquela aula, e os seguintes vão somando. '
          + 'Clicando num bloco de estágio, <b>Desmarcar este horário</b> tira só aquela aula.'],
        ['Mesmo horário em vários dias',
          'Em <b>Preencher rápido</b>, escolha os dias, a hora de início e de fim (ex.: 13:00 às 19:00) e clique em <b>Marcar na grade</b>. Depois ajuste um dia ou outro na mão, se precisar.'],
        ['Como ele afeta a grade',
          'Ao salvar, o horário aparece na grade e as turmas que caem nele saem. Turmas nesse horário ficam bloqueadas: o site avisa em vez de colocar. '
          + 'Para mudar tudo ou excluir, clique no item da lista ou no bloco da grade e em <b>Editar</b>. Você pode ter mais de um (ex.: estágio e curso de idiomas).'],
      ],
    },
    {
      id: 'salvar', titulo: 'Salvar, baixar e compartilhar', pagina: 'curso.html', paginaNome: 'Montar grade',
      passos: [
        ['Salve a grade',
          'Dê um nome em <b>Sua grade</b> (ex.: Plano A) e clique em <b>Salvar</b>. Dá para ter quantos planos quiser: <b>Salvar como nova</b> guarda uma cópia, '
          + 'e <b>Começar outra</b> abre uma grade em branco.'],
        ['Baixe ou mande para alguém',
          '<b>Baixar imagem (PNG)</b> e <b>Baixar PDF</b> salvam a grade para imprimir ou postar. <b>Copiar link</b> gera um link com a grade: quem abrir vê as mesmas turmas, sem precisar de conta.'],
        ['Volte numa grade salva',
          'Suas grades ficam em <b>Minhas grades salvas</b>, embaixo da grade, e no painel inicial. Clique para continuar editando.'],
      ],
    },
    {
      id: 'ativa', titulo: 'Grade ativa e controle de faltas', pagina: 'ativa.html', paginaNome: 'Minhas grades',
      passos: [
        ['Escolha a grade do semestre',
          'Em <b>Minhas grades</b>, clique em <b>Tornar ativa</b> na grade que você vai cursar e confirme. Essa área precisa de login, porque as faltas ficam na sua conta. '
          + 'Ali também dá para renomear, duplicar, editar turmas e apagar grades.'],
        ['Registre as faltas',
          'Em <b>Aulas de hoje</b>, clique em <b>Faltei</b> na aula que você perdeu (ou <b>Vou faltar</b> nas próximas). Errou? Clique de novo para desfazer. '
          + 'O calendário de cada disciplina também deixa marcar qualquer dia.'],
        ['Quantas faltas ainda pode ter',
          'Para passar é preciso 75% de presença. Cada cartão mostra quantas horas de falta você já usou e quantas ainda pode ter, e avisa quando está perto do limite. '
          + 'As datas seguem o calendário acadêmico, sem os feriados.'],
        ['Disciplina acabou antes?',
          'Use <b>Encerrar aulas</b> no cartão da disciplina e diga a data da última aula: as datas depois dela não contam mais. Lembre que a frequência oficial é a do professor no SIGAA.'],
      ],
    },
    {
      id: 'dicas', titulo: 'Dicas', pagina: null,
      passos: [
        ['No celular',
          'Tudo funciona no celular. Na tela de montar, o botão <b>Ver minha grade</b> leva direto para a grade. Com login, o que você fez no PC aparece no celular.'],
        ['Modo escuro',
          'O botão de tema no topo alterna entre claro e escuro. O site lembra da escolha.'],
        ['Código de horário do SIGAA',
          'O SIGAA escreve horários como <b>35T23</b>: os dígitos antes da letra são os dias (2 = segunda ... 7 = sábado), a letra é o turno (M manhã, T tarde, N noite) e os últimos dígitos são as aulas. '
          + '35T23 é terça e quinta, das 14:00 às 15:50.'],
        ['Confira no SIGAA',
          'O site usa os dados públicos do SIGAA, que podem mudar. Antes de se matricular, confira turmas, vagas e pré-requisitos no SIGAA.'],
      ],
    },
  ];

  // Lista plana dos passos, para o passo a passo.
  const PASSOS = [];
  PARTES.forEach((p) => p.passos.forEach(([titulo, texto], i) => PASSOS.push({ parte: p, i, titulo, texto })));

  // Onde começar conforme a página.
  const pagina = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  const INICIO = { painel: 'comecar', index: 'comecar', entrar: 'comecar', perfil: 'perfil', curso: 'montar', grade: 'montar', ativa: 'ativa' };
  const primeiroDe = (id) => Math.max(0, PASSOS.findIndex((s) => s.parte.id === id));

  // ---------- DOM ----------
  const el = (tag, attrs = {}, ...filhos) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'html') n.innerHTML = v; // só texto escrito neste arquivo
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...filhos.flat().filter((f) => f != null));
    return n;
  };

  let atual = primeiroDe(INICIO[pagina] || 'comecar');
  let modo = 'passo'; // 'passo' | 'completo'
  let aberto = false;
  let quemAbriu = null;

  const botao = el('button', {
    id: 'ajuda-botao', class: 'ajuda-botao', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    'aria-controls': 'ajuda-painel', title: 'Como o site funciona, passo a passo',
  }, el('span', { class: 'ajuda-icone', 'aria-hidden': 'true' }, '?'), el('span', { class: 'ajuda-rotulo' }, 'Ajuda'));

  const alca = el('div', {
    class: 'ajuda-alca', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical',
    'aria-label': 'Arraste para a esquerda para ver o guia completo, ou para a direita para fechar',
    title: 'Arraste para o lado para ver o guia completo',
  }, el('span', { class: 'ajuda-alca-traco' }));
  const titulo = el('h2', { id: 'ajuda-titulo', class: 'ajuda-titulo' }, 'Como usar o site');
  const trocar = el('button', { type: 'button', class: 'ajuda-trocar' });
  const fechar = el('button', { type: 'button', class: 'x ajuda-fechar', 'aria-label': 'Fechar ajuda' }, '×');
  const corpo = el('div', { class: 'ajuda-corpo' });
  const painel = el('aside', {
    id: 'ajuda-painel', class: 'ajuda', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ajuda-titulo', hidden: true,
  }, alca, el('div', { class: 'ajuda-caixa' },
    el('div', { class: 'ajuda-topo' }, titulo, trocar, fechar),
    corpo));
  const veu = el('div', { class: 'ajuda-veu', hidden: true, 'aria-hidden': 'true' });

  // ---------- Desenho ----------
  function linkPagina(parte) {
    if (!parte.pagina || parte.pagina.replace(/\.html$/, '') === pagina) return null;
    // A tela da grade abre pelo curso; quem já está na grade fica nela.
    if (parte.pagina === 'curso.html' && pagina === 'grade') return null;
    return el('a', { class: 'ajuda-ir', href: parte.pagina }, `Ir para ${parte.paginaNome}`);
  }

  function desenharPasso() {
    const s = PASSOS[atual];
    const doTotal = s.parte.passos.length;
    const n = PARTES.indexOf(s.parte);
    corpo.replaceChildren(
      el('nav', { class: 'ajuda-partes', 'aria-label': 'Partes do guia' },
        PARTES.map((p, k) => el('button', {
          type: 'button', class: 'ajuda-parte', 'aria-current': k === n ? 'step' : null, title: p.titulo,
          'aria-label': `${k + 1}. ${p.titulo}`, onclick: () => { atual = primeiroDe(p.id); desenhar(); focarPasso(); },
        }, String(k + 1)))),
      el('p', { class: 'ajuda-secao' }, `${n + 1}. ${s.parte.titulo} · passo ${s.i + 1} de ${doTotal}`),
      el('article', { class: 'ajuda-passo', tabindex: '-1', 'aria-live': 'polite' },
        el('h3', {}, s.titulo),
        el('p', { html: s.texto }),
        linkPagina(s.parte)),
      el('div', { class: 'ajuda-navegar' },
        el('button', { type: 'button', class: 'botao-secundario', disabled: atual === 0, onclick: () => ir(-1) }, 'Anterior'),
        el('span', { class: 'ajuda-contagem' }, `${atual + 1} / ${PASSOS.length}`),
        atual === PASSOS.length - 1
          ? el('button', { type: 'button', class: 'botao-principal botao-pequeno', onclick: fecharPainel }, 'Concluir')
          : el('button', { type: 'button', class: 'botao-principal botao-pequeno', onclick: () => ir(1) }, 'Próximo')),
      el('p', { class: 'ajuda-dica' }, matchMedia('(max-width: 640px)').matches
        ? 'Toque em Ver guia completo para ler tudo de uma vez. Arraste a alça da esquerda para a direita para fechar.'
        : 'Arraste a alça da esquerda para o meio da tela para ver tudo de uma vez.'),
    );
  }

  function desenharCompleto() {
    const marcada = PASSOS[atual].parte.id;
    corpo.replaceChildren(
      el('nav', { class: 'ajuda-sumario', 'aria-label': 'Sumário' },
        el('ol', {}, PARTES.map((p) => el('li', {},
          el('a', { href: `#ajuda-${p.id}`, onclick: (ev) => { ev.preventDefault(); rolarPara(p.id); } }, p.titulo))))),
      el('div', { class: 'ajuda-tudo' }, PARTES.map((p, k) => el('section', { id: `ajuda-${p.id}`, class: 'ajuda-bloco', 'aria-labelledby': `ajuda-t-${p.id}` },
        el('h3', { id: `ajuda-t-${p.id}` }, `${k + 1}. ${p.titulo}`),
        el('ol', { class: 'ajuda-lista' }, p.passos.map(([t, texto]) => el('li', {}, el('b', {}, t), el('p', { html: texto })))),
        linkPagina(p)))),
    );
    // Espera o painel terminar de alargar: antes disso o texto quebra em mais linhas e a posição muda.
    rolarPara(marcada, true);
    setTimeout(() => rolarPara(marcada, true), 300);
  }

  function desenhar() {
    painel.classList.toggle('completo', modo === 'completo');
    // No passo a passo a página continua usável ao lado; no guia completo ela fica escurecida.
    veu.classList.toggle('mostrar', aberto && modo === 'completo');
    titulo.textContent = modo === 'completo' ? 'Guia completo' : 'Passo a passo';
    trocar.textContent = modo === 'completo' ? 'Passo a passo' : 'Ver guia completo';
    if (modo === 'completo') desenharCompleto(); else desenharPasso();
  }

  function rolarPara(id, instantaneo = false) {
    const alvo = corpo.querySelector(`#ajuda-${id}`);
    if (!alvo) return;
    alvo.scrollIntoView({ block: 'start', behavior: instantaneo ? 'instant' : 'smooth' });
  }

  function focarPasso() { corpo.querySelector('.ajuda-passo')?.focus({ preventScroll: true }); }
  function ir(d) { atual = Math.min(PASSOS.length - 1, Math.max(0, atual + d)); desenhar(); focarPasso(); }

  function definirModo(m) { modo = m; painel.style.width = ''; desenhar(); }

  // ---------- Abrir e fechar ----------
  function abrirPainel(m = modo) {
    quemAbriu = document.activeElement;
    aberto = true;
    modo = m;
    painel.hidden = false; veu.hidden = false;
    painel.style.width = ''; painel.style.transform = '';
    botao.setAttribute('aria-expanded', 'true');
    desenhar();
    requestAnimationFrame(() => { painel.classList.add('aberto'); veu.classList.add('aberto'); });
    (modo === 'passo' ? corpo.querySelector('.ajuda-passo') : fechar).focus({ preventScroll: true });
  }

  function fecharPainel() {
    if (!aberto) return;
    aberto = false;
    painel.classList.remove('aberto'); veu.classList.remove('aberto');
    botao.setAttribute('aria-expanded', 'false');
    const fim = () => { if (!aberto) { painel.hidden = true; veu.hidden = true; painel.style.width = ''; painel.style.transform = ''; } };
    painel.addEventListener('transitionend', fim, { once: true });
    setTimeout(fim, 350);
    (quemAbriu && document.contains(quemAbriu) ? quemAbriu : botao).focus({ preventScroll: true });
  }

  // ---------- Arrastar a alça ----------
  // Para a esquerda: o painel cresce; soltando além da metade da tela, vira o guia completo.
  // Para a direita: o painel sai; soltando com mais de 1/3 da largura, fecha.
  let arraste = null;
  function larguraBase() { return painel.getBoundingClientRect().width; }
  function inicioArraste(ev) {
    if (ev.button != null && ev.button !== 0) return;
    arraste = { x: ev.clientX, largura: larguraBase(), moveu: false };
    painel.classList.add('arrastando');
    alca.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  }
  function moverArraste(ev) {
    if (!arraste) return;
    const dx = ev.clientX - arraste.x;
    if (Math.abs(dx) > 4) arraste.moveu = true;
    const max = window.innerWidth;
    if (dx < 0) {
      painel.style.transform = '';
      painel.style.width = `${Math.min(max, arraste.largura - dx)}px`;
    } else {
      painel.style.width = '';
      painel.style.transform = `translateX(${dx}px)`;
    }
  }
  function fimArraste(ev) {
    if (!arraste) return;
    const dx = ev.clientX - arraste.x;
    const { largura, moveu } = arraste;
    arraste = null;
    painel.classList.remove('arrastando');
    if (!moveu) { definirModo(modo === 'completo' ? 'passo' : 'completo'); return; }
    if (dx > largura / 3) { fecharPainel(); return; }
    painel.style.transform = '';
    const nova = largura - dx;
    if (dx < 0 && nova > Math.min(window.innerWidth * 0.5, 560) && modo === 'passo') definirModo('completo');
    else if (dx > 40 && modo === 'completo') definirModo('passo');
    else painel.style.width = '';
  }
  alca.addEventListener('pointerdown', inicioArraste);
  alca.addEventListener('pointermove', moverArraste);
  alca.addEventListener('pointerup', fimArraste);
  alca.addEventListener('pointercancel', () => { arraste = null; painel.classList.remove('arrastando'); painel.style.width = ''; painel.style.transform = ''; });
  alca.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); definirModo(ev.key === 'ArrowLeft' || modo === 'passo' ? 'completo' : 'passo'); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); if (modo === 'completo') definirModo('passo'); else fecharPainel(); }
  });

  // ---------- Eventos ----------
  botao.addEventListener('click', () => (aberto ? fecharPainel() : abrirPainel()));
  fechar.addEventListener('click', fecharPainel);
  trocar.addEventListener('click', () => definirModo(modo === 'completo' ? 'passo' : 'completo'));
  veu.addEventListener('click', fecharPainel);
  document.addEventListener('keydown', (ev) => {
    if (!aberto) return;
    if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) { ev.preventDefault(); fecharPainel(); return; }
    if (modo !== 'passo' || !painel.contains(document.activeElement)) return;
    if (ev.target.closest?.('input, textarea, select')) return;
    if (ev.key === 'ArrowRight' && document.activeElement !== alca) { ev.preventDefault(); ir(1); }
    if (ev.key === 'ArrowLeft' && document.activeElement !== alca) { ev.preventDefault(); ir(-1); }
  });

  // ---------- Montagem ----------
  function montar() {
    const topo = document.querySelector('.topo');
    const antes = topo?.querySelector('#conta') || topo?.querySelector('#tema');
    if (antes) topo.insertBefore(botao, antes);
    else if (topo) topo.append(botao);
    else { botao.classList.add('ajuda-flutuante'); document.body.append(botao); }
    document.body.append(veu, painel);
    // ?ajuda=1 (ou #ajuda) abre direto; ?ajuda=completo abre o guia completo.
    const q = new URLSearchParams(location.search).get('ajuda');
    if (q || location.hash === '#ajuda') abrirPainel(q === 'completo' ? 'completo' : 'passo');
  }
  window.Ajuda = { abrir: abrirPainel, fechar: fecharPainel };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();
