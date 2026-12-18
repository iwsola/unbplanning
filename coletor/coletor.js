// Coletor do SIGAA (UnB) para rodar no navegador, numa aba já aberta em
// https://sigaa.unb.br/sigaa/public/turmas/listar.jsf
//
// Ele usa as mesmas páginas públicas que uma pessoa usaria, uma requisição
// por vez e com pausa entre elas, e no fim baixa um arquivo JSON que o
// importador (python -m extrator --json ...) grava no banco SQLite.
//
// Exemplo (cole no console da aba):
//   await SIGAA.coletar({
//     cursos: [414599, 414610],     // ids de curso (veja a tabela curso do banco)
//     deptos: 'graduacao',          // ou uma lista de ids do dropdown, ex.: [508, 443]
//     ano: 2026, periodo: 2,
//   });                             // baixa sigaa-2026-2.json
//
// Pré-requisitos (abra /sigaa/public/componentes/busca_componentes.jsf):
//   await SIGAA.coletarRequisitos(['CIC0004', 'MAT0025']);   // baixa sigaa-requisitos.json
//   (retoma de onde parou; baixa sigaa-requisitos-001.json etc. a cada 300 disciplinas)
// A lista de códigos sai de: python -m extrator --listar-codigos
//
// Vagas reservadas por curso (precisa estar logado no SIGAA; ver coletarReservas):
//   await SIGAA.coletarReservas(SIGAA.idsDaPagina());     // baixa sigaa-reservas.json
//
// Para acrescentar cursos depois, rode de novo só com os cursos novos
// (deptos: []) e importe o JSON: o importador atualiza sem duplicar.

window.SIGAA = (() => {
  const PAUSA_MS = 2500;
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const limpa = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const progresso = { etapa: '', feitos: 0, total: 0, erros: [] };

  async function pagina(url, opts = {}) {
    const resp = await fetch(url, { credentials: 'same-origin', ...opts });
    const html = new TextDecoder('iso-8859-1').decode(await resp.arrayBuffer());
    if (!resp.ok || html.includes('Acesso bloqueado')) {
      throw new Error(`SIGAA respondeu ${resp.status} (bloqueio ou erro) em ${url}`);
    }
    // Sessão JSF quebrada devolve 200 com corpo vazio: para em vez de gravar lixo.
    if (!html.trim()) throw new Error(`página vazia em ${url} (sessão do SIGAA quebrada?)`);
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function postarForm(form, extras) {
    const fd = new FormData(form);
    for (const [k, v] of Object.entries(extras)) fd.set(k, v);
    return pagina(new URL(form.getAttribute('action'), location.origin), {
      method: 'POST', body: new URLSearchParams(fd),
    });
  }

  // Texto da página com uma linha por bloco/linha de tabela.
  function linhasDeTexto(doc) {
    const b = doc.body.cloneNode(true);
    b.querySelectorAll('script,style').forEach((e) => e.remove());
    b.querySelectorAll('br,p,div,tr,li,h1,h2,h3,h4,caption,table')
      .forEach((e) => e.insertAdjacentText('afterend', '\n'));
    b.querySelectorAll('td,th').forEach((e) => e.insertAdjacentText('afterend', ' '));
    return b.textContent.split('\n').map(limpa).filter(Boolean);
  }

  // Links JSF chamam jsfcljs(form, {param: valor, ...}).
  function paramsDoLink(a) {
    const m = (a.getAttribute('onclick') || '').match(/jsfcljs\([^{]*\{([^}]*)\}/);
    const p = {};
    if (m) for (const x of m[1].matchAll(/'([^']*)'\s*:\s*'([^']*)'/g)) p[x[1]] = x[2];
    return p;
  }

  // ---------- Turmas ----------
  function lerTabelaTurmas(doc) {
    const tab = doc.querySelector('table.listagem');
    if (!tab) return [];
    tab.querySelectorAll('script,style').forEach((e) => e.remove());
    const turmas = [];
    let codigo = null, nome = null;
    for (const tr of tab.tBodies[0]?.rows || []) {
      if (tr.classList.contains('agrupador')) {
        const txt = limpa(tr.textContent);
        const i = txt.indexOf(' - ');
        codigo = txt.slice(0, i); nome = txt.slice(i + 3);
        continue;
      }
      const c = [...tr.cells].map((td) => limpa(td.textContent));
      if (c.length < 7 || !codigo) continue;
      const [turma, anoPeriodo, docente, horarioBruto] = c;
      const [vagasOfertadas, vagasOcupadas, local] = c.slice(-3);
      // A célula de horário traz um texto oculto ("Terça-feira 14:00 às 15:50"):
      // guardamos só os códigos (ex.: 35T23) e o período de aulas.
      const codigos = horarioBruto.match(/\b[2-7]+[MTN][1-7]+\b/g) || [];
      const datas = horarioBruto.match(/(\d{2}\/\d{2}\/\d{4}) - (\d{2}\/\d{2}\/\d{4})/);
      turmas.push({
        componente: codigo, nome, turma, ano_periodo: anoPeriodo, docente,
        horario: codigos.join(' '), inicio: datas?.[1] ?? null, fim: datas?.[2] ?? null,
        vagas_ofertadas: Number(vagasOfertadas) || null,
        vagas_ocupadas: Number(vagasOcupadas) || null, local,
      });
    }
    return turmas;
  }

  function deptosGraduacao() {
    const sel = document.getElementById('formTurma:inputDepto');
    return [...sel.options]
      .filter((o) => o.value !== '0' && !/PROGRAMA DE PÓS|PÓS-GRADUAÇÃO/i.test(o.text))
      .map((o) => Number(o.value));
  }

  async function coletarTurmas(deptos, ano, periodo, nivel = 'G') {
    const form = document.getElementById('formTurma');
    if (!form) throw new Error('Abra /sigaa/public/turmas/listar.jsf primeiro');
    const botao = [...form.elements].find((e) => e.type === 'submit' && e.value === 'Buscar');
    const sel = document.getElementById('formTurma:inputDepto');
    const nomes = Object.fromEntries([...sel.options].map((o) => [o.value, limpa(o.text)]));
    const saida = [];
    Object.assign(progresso, { etapa: 'turmas', feitos: 0, total: deptos.length });
    for (const d of deptos) {
      try {
        const doc = await postarForm(form, {
          'formTurma:inputNivel': nivel, 'formTurma:inputDepto': String(d),
          'formTurma:inputAno': String(ano), 'formTurma:inputPeriodo': String(periodo),
          [botao.name]: botao.value,
        });
        saida.push({ depto_id: Number(d), depto: nomes[d], ano, periodo, turmas: lerTabelaTurmas(doc) });
      } catch (e) {
        progresso.erros.push(`depto ${d}: ${e.message}`);
        if (/bloqueio/.test(e.message)) throw e; // parar se o firewall reclamar
      }
      progresso.feitos++;
      await dormir(PAUSA_MS);
    }
    return saida;
  }

  // ---------- Currículos ----------
  function lerRelatorioCurriculo(doc) {
    const L = linhasDeTexto(doc);
    const pega = (rot) => {
      const i = L.findIndex((l) => l.startsWith(rot));
      if (i < 0) return null;
      return L[i].slice(rot.length).trim() || L[i + 1] || null;
    };
    const componentes = [];
    let secao = null;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      const nv = l.match(/^(\d+)º Nível$/);
      if (nv) { secao = Number(nv[1]); continue; }
      if (l === 'Optativas') { secao = 'optativa'; continue; }
      if (l === 'Complementares') { secao = 'complementar'; continue; }
      const m = l.match(/^([A-Z]{3}\d{4}) - (.*) - (\d+)h(?:\s+(Obrigatória|Optativa|Complementar))?$/);
      if (!m || secao === null) continue;
      const nat = m[4] || (/^(Obrigatória|Optativa|Complementar)$/.test(L[i + 1] || '') ? L[i + 1] : null);
      const tipo = { 'Obrigatória': 'obrigatoria', 'Optativa': 'optativa', 'Complementar': 'complementar' }[nat]
        || (typeof secao === 'number' ? 'obrigatoria' : secao);
      componentes.push({
        codigo: m[1], nome: m[2], ch: Number(m[3]), tipo,
        nivel: typeof secao === 'number' ? secao : null,
      });
    }
    return {
      codigo: pega('Código:'), matriz: pega('Matriz Curricular:'),
      vigor: pega('Período Letivo de Entrada em Vigor:'),
      ch_total_minima: parseInt(pega('Total Mínima:')) || null,
      ch_optativa_minima: parseInt(pega('Carga Horária Optativa Mínima:')) || null,
      componentes,
    };
  }

  async function coletarCurriculosDoCurso(cursoId, { soAtivos = true } = {}) {
    const lista = await pagina(`/sigaa/public/curso/curriculo.jsf?lc=pt_BR&id=${cursoId}`);
    const linhas = [...lista.querySelectorAll('tr')].filter((tr) => !tr.querySelector('tr')
      && /Estrutura Curricular .*Criado em/.test(limpa(tr.textContent))
      && tr.querySelector('a[title*="Relat"]'));
    const saida = [];
    for (const tr of linhas) {
      const ativo = /\bAtiva\b/.test(limpa(tr.textContent));
      if (soAtivos && !ativo) continue;
      const a = tr.querySelector('a[title*="Relat"]');
      const p = paramsDoLink(a);
      await dormir(PAUSA_MS);
      const rel = await postarForm(a.closest('form'), p);
      saida.push({ curso_id: cursoId, curriculo_id: Number(p.id) || null, ativo, ...lerRelatorioCurriculo(rel) });
    }
    return saida;
  }

  async function coletarCurriculos(cursos, opcoes) {
    const saida = [];
    Object.assign(progresso, { etapa: 'curriculos', feitos: 0, total: cursos.length });
    for (const c of cursos) {
      try {
        saida.push(...await coletarCurriculosDoCurso(c, opcoes));
      } catch (e) {
        progresso.erros.push(`curso ${c}: ${e.message}`);
        if (/bloqueio/.test(e.message)) throw e;
      }
      progresso.feitos++;
      await dormir(PAUSA_MS);
    }
    return saida;
  }

  // ---------- Pré-requisitos (Consulta de Componentes Curriculares) ----------
  // Página: /sigaa/public/componentes/busca_componentes.jsf. Busca por código e
  // abre "Detalhes do Componente Curricular", que traz as expressões de
  // Pré-Requisitos, Co-Requisitos e Equivalências, ex.: "( CIC0004 E MAT0025 ) OU ( CIC0007 )".
  function lerDetalheComponente(doc) {
    const campo = (rot) => {
      const th = [...doc.querySelectorAll('th')].find((e) => limpa(e.textContent) === rot);
      const v = th ? limpa(th.nextElementSibling?.textContent) : '';
      return v && v !== '-' ? v : null;
    };
    return {
      codigo: campo('Código:'), nome: campo('Nome:'),
      pre_requisitos: campo('Pré-Requisitos:'), co_requisitos: campo('Co-Requisitos:'),
      equivalencias: campo('Equivalências:'),
    };
  }

  async function buscarComponente(codigo, nivel = 'G') {
    const busca = await pagina('/sigaa/public/componentes/busca_componentes.jsf');
    const form = busca.getElementById('form');
    if (!form) throw new Error('formulário de busca de componentes não encontrado');
    const campoCodigo = form.querySelector('input[type=text]');
    const extras = {
      'form:nivel': nivel, 'form:checkCodigo': 'on', [campoCodigo.name]: codigo,
      'form:btnBuscarComponentes': 'Buscar Componentes',
    };
    const fd = new FormData(form);
    fd.delete('form:btnCancelarBuscarComponentes');
    for (const [k, v] of Object.entries(extras)) fd.set(k, v);
    const lista = await pagina(new URL(form.getAttribute('action'), location.origin), {
      method: 'POST', body: new URLSearchParams(fd),
    });
    const linha = [...lista.querySelectorAll('table.listagem tr')]
      .find((tr) => limpa(tr.cells?.[0]?.textContent) === codigo);
    const a = linha?.querySelector('a[title*="Detalhes"]');
    if (!a) return { codigo, nao_encontrado: true };
    await dormir(PAUSA_MS);
    const det = await postarForm(a.closest('form'), paramsDoLink(a));
    return lerDetalheComponente(det);
  }

  // Coleta longa (milhares de disciplinas): guarda cada resultado no localStorage
  // do SIGAA e retoma de onde parou se a aba recarregar ou a coleta for chamada de
  // novo com a mesma lista. A cada `lote` disciplinas baixa um arquivo parcial
  // (sigaa-requisitos-001.json, ...), então nada se perde se o computador dormir.
  const CHAVE_PARCIAL = 'coletor-requisitos-parcial';
  const lerParcial = () => { try { return JSON.parse(localStorage.getItem(CHAVE_PARCIAL)) || {}; } catch { return {}; } };
  async function coletarRequisitos(codigos, { arquivo = 'sigaa-requisitos.json', lote = 300, retomar = true } = {}) {
    progresso.erros = [];
    const feitos = retomar ? lerParcial() : {};
    const faltam = codigos.filter((c) => !feitos[c]);
    Object.assign(progresso, { etapa: 'requisitos', feitos: codigos.length - faltam.length, total: codigos.length });
    let novos = [], parte = Math.floor((codigos.length - faltam.length) / lote);
    const baixarLote = () => {
      if (!novos.length) return;
      parte++;
      baixar({ coletado_em: new Date().toISOString(), requisitos: novos, erros: [] }, arquivo.replace(/\.json$/, `-${String(parte).padStart(3, '0')}.json`));
      novos = [];
    };
    for (const c of faltam) {
      try {
        const r = await buscarComponente(c);
        feitos[c] = r; novos.push(r);
        try { localStorage.setItem(CHAVE_PARCIAL, JSON.stringify(feitos)); } catch { /* cheio: segue só com os lotes */ }
      } catch (e) {
        progresso.erros.push(`componente ${c}: ${e.message}`);
        if (/bloqueio|vazia/.test(e.message)) break;
      }
      progresso.feitos++;
      if (novos.length >= lote) baixarLote();
      await dormir(PAUSA_MS);
    }
    baixarLote();
    const saida = codigos.map((c) => feitos[c]).filter(Boolean);
    const dados = { coletado_em: new Date().toISOString(), requisitos: saida, erros: progresso.erros };
    progresso.etapa = 'pronto';
    if (arquivo) baixar(dados, arquivo);
    return dados;
  }

  // ---------- Vagas reservadas por curso (área logada) ----------
  // A lista pública de turmas não mostra reservas. Elas aparecem no painel
  // "Informações da Turma" do Portal do Discente (PainelTurma.show(id)), que
  // carrega /sigaa/graduacao/turma/view_painel.jsf?id=<id da turma>.
  // Os ids aparecem em telas com turmas (Plano de Matrícula, Realizar Matrícula,
  // Matrícula Extraordinária). Com uma dessas telas aberta:
  //   await SIGAA.coletarReservas(SIGAA.idsDaPagina());   // baixa sigaa-reservas.json
  function idsDaPagina(doc = document) {
    const ids = [...doc.documentElement.innerHTML.matchAll(/PainelTurma\.show\((\d+)\)/g)].map((m) => Number(m[1]));
    return [...new Set(ids)];
  }

  function campoPainel(doc, rotulo) {
    const th = [...doc.querySelectorAll('th')].find((e) => limpa(e.textContent).replace(/:$/, '') === rotulo);
    return th ? limpa(th.nextElementSibling?.textContent) : null;
  }

  // Lê o painel de uma turma. As reservas vêm por curso/matriz, com vagas para
  // ingressantes e para os demais alunos ("Ingressantes/Demais").
  function lerPainelTurma(doc) {
    doc.querySelectorAll('script,style').forEach((e) => e.remove());
    const comp = campoPainel(doc, 'Componente e Turma') || '';
    const m = comp.match(/^([A-Z]{2,}\d{3,})\s*-\s*(.*?)\s*-\s*Turma\s+(\S+)$/);
    const ap = campoPainel(doc, 'Ano-Período');
    const cap = campoPainel(doc, 'Capacidade');
    const titulo = [...doc.querySelectorAll('table, caption, th, td')]
      .find((e) => /^Vagas Reservadas/i.test(limpa(e.textContent)) && e.tagName !== 'TABLE');
    const tabela = titulo?.closest('table');
    const reservas = [];
    if (tabela && !/Não há reservas/i.test(tabela.textContent)) {
      for (const tr of tabela.querySelectorAll('tr')) {
        const celulas = [...tr.cells].map((td) => limpa(td.textContent));
        if (tr.querySelector('th') || celulas.length < 2 || !/\d/.test(celulas.slice(1).join(' '))) continue;
        const resto = celulas.slice(1).join(' ');
        const par = resto.match(/(\d+)\s*\/\s*(\d+)/);
        const nums = (resto.match(/\d+/g) || []).map(Number);
        const ingressantes = par ? Number(par[1]) : nums.length >= 2 ? nums[0] : null;
        const demais = par ? Number(par[2]) : nums.length >= 2 ? nums[1] : null;
        const vagas = ingressantes != null ? ingressantes + demais : nums[0] ?? null;
        reservas.push({ curso: celulas[0], vagas, ingressantes, demais, celulas });
      }
    }
    return {
      componente: m?.[1] ?? null, nome: m?.[2] ?? null, turma: m?.[3] ?? null, ano_periodo: ap,
      capacidade: cap ? Number(cap.match(/\d+/)?.[0]) || null : null, reservas,
    };
  }

  async function coletarReservas(ids, { arquivo = 'sigaa-reservas.json' } = {}) {
    progresso.erros = [];
    Object.assign(progresso, { etapa: 'reservas', feitos: 0, total: ids.length });
    const turmas = [];
    for (const id of ids) {
      try {
        const doc = await pagina(`/sigaa/graduacao/turma/view_painel.jsf?ajaxRequest=true&id=${id}`);
        const t = lerPainelTurma(doc);
        if (!t.componente) throw new Error('painel sem turma (sessão expirou?)');
        turmas.push({ id, ...t });
      } catch (e) {
        progresso.erros.push(`turma ${id}: ${e.message}`);
        if (/bloqueio|vazia|sessão/.test(e.message)) break;
      }
      progresso.feitos++;
      await dormir(PAUSA_MS);
    }
    const dados = { coletado_em: new Date().toISOString(), reservas: turmas, erros: progresso.erros };
    progresso.etapa = 'pronto';
    if (arquivo) baixar(dados, arquivo);
    return dados;
  }

  // O SIGAA carrega o Prototype.js, que define Array.prototype.toJSON e faz o
  // JSON.stringify transformar listas em texto. Desligamos isso só na hora de salvar.
  function paraJSON(obj) {
    const orig = Array.prototype.toJSON;
    delete Array.prototype.toJSON;
    try { return JSON.stringify(obj); } finally { if (orig) Array.prototype.toJSON = orig; }
  }

  function baixar(obj, nome) {
    const blob = new Blob([paraJSON(obj)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome });
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function coletar({ cursos = [], deptos = [], ano, periodo, soAtivos = true, arquivo } = {}) {
    progresso.erros = [];
    const lista = deptos === 'graduacao' ? deptosGraduacao() : deptos;
    const dados = {
      coletado_em: new Date().toISOString(), ano, periodo,
      curriculos: await coletarCurriculos(cursos, { soAtivos }),
      departamentos: lista.length ? await coletarTurmas(lista, ano, periodo) : [],
      erros: progresso.erros,
    };
    progresso.etapa = 'pronto';
    baixar(dados, arquivo || `sigaa-${ano}-${periodo}.json`);
    return dados;
  }

  return {
    coletar, coletarTurmas, coletarRequisitos, buscarComponente, lerDetalheComponente, coletarCurriculos, coletarCurriculosDoCurso,
    lerTabelaTurmas, lerRelatorioCurriculo, deptosGraduacao, progresso, baixar,
    coletarReservas, lerPainelTurma, idsDaPagina,
  };
})();
