'use strict';
// Leitura do histórico escolar do SIGAA, toda feita no navegador.
// A pessoa envia o PDF do histórico ("Emitir Histórico" no SIGAA) ou cola o texto dele.
// Nada sai do aparelho: o PDF é aberto aqui mesmo com o pdf.js (vendor/pdfjs) e só os
// códigos das disciplinas aprovadas vão para o perfil. Não pedimos a senha do SIGAA.
//
// Formato da tabela "Componentes Curriculares Cursados/Cursando" (uma linha por matrícula):
//   2024.1 * MAT0001 ÁLGEBRA 1 60 01 40,0 MI REP
//   -- # MAT0002 GEOMETRIA 60 -- -- -- CUMP
//   2025.2 MAT0007 Dr. FULANO (30h) 60 02 75,0 SR REPF
// A situação é sempre a última palavra da linha; a menção vem logo antes dela.
// O nome pode quebrar em várias linhas e há linhas de professores no meio: só importam
// o código e a situação.

const Historico = (function () {
  const APROVADAS = new Set(['APR', 'APRN', 'CUMP', 'DISP', 'INCORP']);
  const CURSANDO = new Set(['MATR']);
  const REPROVADAS = new Set(['REP', 'REPF', 'REPMF', 'REPN', 'REPNF', 'TRANC', 'CANC']);
  const SITUACOES = new Set([...APROVADAS, ...CURSANDO, ...REPROVADAS]);
  const MENCOES = new Set(['SS', 'MS', 'MM', 'MI', 'II', 'SR']);
  const RE_COD = /^[A-Z]{2,5}\d{3,5}$/;
  const RE_PERIODO = /^\d{4}\.\d$/;
  const RE_MARCA = /^[*#@&%+e§]+$/;
  const RE_INICIO_TABELA = /Componentes\s+Curriculares\s+Cursados\s*\/\s*Cursando/i;
  const RE_FIM_TABELA = /^(?:Legenda\b|Componentes\s+Curriculares\s+Obrigat[óo]rios\s+Pendentes|Equival[êe]ncias\s*:|Observa[çc][õo]es\s*:|Carga\s+Hor[áa]ria\b)/i;
  const LISTA_SIT = [...SITUACOES].sort((a, b) => b.length - a.length).join('|');
  // Texto colado sem quebras de linha: acha cada "CÓDIGO ... CH turma freq [menção] SITUAÇÃO" no texto corrido.
  const RE_CORRIDO = new RegExp('(?:(\\d{4}\\.\\d)\\s+|-+\\s+)?(?:[*#@&%+e§]+\\s+)?\\b([A-Z]{2,5}\\d{3,5})\\b'
    + '((?:(?!\\b[A-Z]{2,5}\\d{3,5}\\b).)*?)\\s(\\d+)\\s+(\\S+)\\s+(-+|\\d+(?:[.,]\\d+)?%?)\\s+(?:(SS|MS|MM|MI|II|SR|-+)\\s+)?'
    + `(${LISTA_SIT})(?![\\wÀ-ÿ])`, 'g');

  // Começo de uma linha da tabela: [período ou --] [marcas] CÓDIGO
  function comecaLinha(tokens) {
    let i = 0;
    if (RE_PERIODO.test(tokens[i]) || /^-+$/.test(tokens[i] || '')) i++;
    while (i < tokens.length && RE_MARCA.test(tokens[i]) && !RE_COD.test(tokens[i])) i++;
    return RE_COD.test(tokens[i] || '');
  }

  // Lê o texto do histórico. Devolve {curriculo, curso, achouTabela, registros}.
  // registros: [{codigo, nome, periodo, mencao, situacao, via?}] na ordem do histórico.
  function ler(texto) {
    const r = lerTabela(texto);
    r.registros.push(...lerEquivalencias(texto));
    return r;
  }

  // Seção "Equivalências:" do fim do histórico, com as equivalências do currículo da pessoa:
  //   Cumpriu ENE0177 - ELETROMAGNETISMO 1 (60h) através de IFD0179 - FISICA 3 (60h)
  // A disciplina cumprida (ENE0177) não aparece na tabela; só a que foi cursada (marcada com "e").
  function lerEquivalencias(texto) {
    const t = String(texto || '').replace(/\s+/g, ' ');
    const registros = [];
    const re = /Cumpriu\s+([A-Z]{2,5}\d{3,5})\s*-\s*(.+?)\s*\(\s*\d+\s*h\s*\)\s*atrav[ée]s\s+d[eo]s?\s+(.{0,400}?)(?=\s*Cumpriu\s|\s*Aten[çc][ãa]o\b|\s*Para verificar\b|$)/gi;
    for (const m of t.matchAll(re)) {
      const via = [...new Set(m[3].match(/\b[A-Z]{2,5}\d{3,5}\b/g) || [])];
      if (!via.length) continue;
      registros.push({ codigo: m[1], nome: m[2].trim(), periodo: null, mencao: null, situacao: 'CUMP', via });
    }
    return registros;
  }

  function lerTabela(texto) {
    const limpo = String(texto || '').replace(/\r\n?/g, '\n').replace(/[\u00a0\t]/g, ' ');
    const cur = limpo.match(/Curr[íi]culo\s*:\s*(\S+)\s*-\s*(\d{4}\.\d)/i);
    const curso = limpo.match(/Curso\s*:\s*([^\n]+?)(?:\s{2,}|\n|$)/i);
    const linhas = limpo.split('\n');
    // Poucas quebras para muitas situações: veio tudo numa linha só (cópia de alguns leitores de PDF).
    const nSit = (limpo.match(new RegExp(`\\b(?:${LISTA_SIT})\\b`, 'g')) || []).length;
    if (nSit > linhas.length) return { ...resultado(cur, curso), ...lerCorrido(limpo) };

    const achouTabela = linhas.some((l) => RE_INICIO_TABELA.test(l));
    const registros = [];
    let dentro = !achouTabela; // sem o título da tabela, lê tudo
    let buffer = [];
    for (const bruta of linhas) {
      let linha = bruta.replace(/\s+/g, ' ').trim();
      if (!linha) continue;
      if (achouTabela && RE_INICIO_TABELA.test(linha)) {
        dentro = true; buffer = [];
        linha = linha.replace(/.*?Cursados\s*\/\s*Cursando/i, '').trim();
        if (!linha) continue;
      }
      if (!dentro) continue;
      if (RE_FIM_TABELA.test(linha)) {
        if (achouTabela) { dentro = false; buffer = []; continue; }
        break;
      }
      const tokens = linha.split(' ');
      if (comecaLinha(tokens)) buffer = []; // nova linha da tabela: o que sobrou antes era nome quebrado ou professor
      buffer.push(...tokens);
      const ultima = tokens[tokens.length - 1];
      if (!SITUACOES.has(ultima)) continue;
      const r = fechar(buffer);
      if (r) registros.push(r);
      buffer = [];
    }
    // Conferência: lido como texto corrido, achou mais linhas? (PDF com colunas fora de ordem)
    const corrido = lerCorrido(limpo);
    if (corrido.registros.length > registros.length) return { ...resultado(cur, curso), ...corrido };
    return { ...resultado(cur, curso), achouTabela, registros };
  }

  const resultado = (cur, curso) => ({
    curriculo: cur ? { codigo: cur[1], vigor: cur[2] } : null,
    curso: curso ? curso[1].trim() : null,
  });

  function lerCorrido(texto) {
    let t = texto.replace(/\s+/g, ' ');
    const ini = t.search(RE_INICIO_TABELA);
    if (ini >= 0) t = t.slice(ini);
    const fim = t.search(/\b(?:Legenda\b|Componentes\s+Curriculares\s+Obrigat[óo]rios\s+Pendentes)/i);
    if (fim >= 0) t = t.slice(0, fim);
    const registros = [];
    for (const m of t.matchAll(RE_CORRIDO)) {
      const nome = m[3].replace(/\b(?:Dra?|Prof[ªa]?|MSc|Me|Ma)\..*$/, '').trim();
      registros.push({ codigo: m[2], nome, periodo: m[1] || null, mencao: MENCOES.has(m[7]) ? m[7] : null, situacao: m[8] });
    }
    return { achouTabela: ini >= 0, registros };
  }

  function fechar(tokens) {
    const situacao = tokens[tokens.length - 1];
    const iCod = tokens.findIndex((t) => RE_COD.test(t));
    if (iCod < 0) return null; // ex.: ENADE
    const periodo = tokens.slice(0, iCod).find((t) => RE_PERIODO.test(t)) || null;
    const antes = tokens[tokens.length - 2];
    const mencao = MENCOES.has(antes) ? antes : null;
    // Nome: palavras depois do código até a carga horária (primeiro número sozinho).
    const nome = [];
    for (const t of tokens.slice(iCod + 1, -1)) {
      if (/^\d+$/.test(t)) break;
      nome.push(t);
    }
    return { codigo: tokens[iCod], nome: nome.join(' ').replace(/\b(?:Dra?|Prof[ªa]?|MSc|Me|Ma)\..*$/, '').trim(), periodo, mencao, situacao };
  }

  // Junta as várias vezes que a mesma disciplina aparece (reprovou e depois passou, por exemplo).
  // estado: 'aprovada' | 'cursando' | 'reprovada'
  function resumir(registros) {
    const porCodigo = new Map();
    for (const r of registros) {
      const atual = porCodigo.get(r.codigo) || { codigo: r.codigo, nome: '', situacoes: [], periodo: null };
      atual.situacoes.push(r.situacao);
      if (r.nome && !atual.nome) atual.nome = r.nome;
      if (r.via) atual.via = r.via;
      if (APROVADAS.has(r.situacao)) { atual.periodo = r.periodo || atual.periodo; atual.mencao = r.mencao || atual.mencao; }
      porCodigo.set(r.codigo, atual);
    }
    for (const d of porCodigo.values()) {
      d.estado = d.situacoes.some((s) => APROVADAS.has(s)) ? 'aprovada'
        : d.situacoes.some((s) => CURSANDO.has(s)) ? 'cursando' : 'reprovada';
    }
    return [...porCodigo.values()];
  }

  // Texto do PDF, linha a linha, montado pela posição de cada trecho na página.
  let pdfjs = null;
  async function textoDoPdf(arquivo) {
    if (!pdfjs) {
      pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
    }
    const dados = new Uint8Array(await arquivo.arrayBuffer());
    const tarefa = pdfjs.getDocument({ data: dados, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
    const doc = await tarefa.promise;
    const paginas = [];
    try {
      for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
        const pagina = await doc.getPage(n);
        const { items } = await pagina.getTextContent();
        const linhas = [];
        for (const it of items) {
          if (!it.str || !it.str.trim()) continue;
          const x = it.transform[4], y = it.transform[5];
          let l = linhas.find((ll) => Math.abs(ll.y - y) <= Math.max(2, (it.height || 8) * 0.35));
          if (!l) { l = { y, partes: [] }; linhas.push(l); }
          l.partes.push({ x, s: it.str });
        }
        linhas.sort((a, b) => b.y - a.y);
        paginas.push(linhas.map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s.trim()).join(' ')).join('\n'));
      }
    } finally {
      tarefa.destroy();
    }
    return paginas.join('\n');
  }

  // ---------- Alertas de risco de desligamento ----------
  // Regras do Manual do Estudante / Manual do Calouro da UnB (DEG, 2026.2):
  //  - 3 reprovações na mesma disciplina obrigatória: desligamento;
  //  - menos de 4 aprovações em dois semestres regulares seguidos: desligamento;
  //  - trancamento parcial (TR) só uma vez por disciplina; depois, só justificado.
  // 2022.1 e 2022.2 não contam para a regra das 4 aprovações (resolução do CEPE de fev/2023).
  // É um alerta calculado aqui, não decisão oficial.
  const REPROVOU = new Set(['REP', 'REPF', 'REPMF', 'REPN', 'REPNF']);
  const IGNORADOS = new Set(['2022.1', '2022.2']);
  const regular = (p) => /^\d{4}\.[12]$/.test(p || '');
  const seguinte = (p) => { const [a, s] = p.split('.').map(Number); return s === 1 ? `${a}.2` : `${a + 1}.1`; };
  const ordem = (a, b) => a.localeCompare(b);

  // opcoes: {obrigatoria(codigo) -> true|false|null, feita(codigo) -> bool}
  function riscos(registros, opcoes = {}) {
    const obrigatoria = opcoes.obrigatoria || (() => null);
    const feita = opcoes.feita || (() => false);
    const alertas = [];
    const porCodigo = new Map();
    for (const r of registros) {
      if (!porCodigo.has(r.codigo)) porCodigo.set(r.codigo, []);
      porCodigo.get(r.codigo).push(r);
    }
    let totalRep = 0, totalTranc = 0;
    for (const [codigo, rs] of porCodigo) {
      const rep = rs.filter((r) => REPROVOU.has(r.situacao)).length;
      const tranc = rs.filter((r) => r.situacao === 'TRANC').length;
      totalRep += rep; totalTranc += tranc;
      const aprovada = rs.some((r) => APROVADAS.has(r.situacao)) || feita(codigo);
      if (aprovada) continue;
      const cursando = rs.some((r) => CURSANDO.has(r.situacao));
      const obr = obrigatoria(codigo);
      if (rep >= 3) {
        alertas.push({ nivel: 'alto', tipo: 'reprovacoes', codigo, rep, cursando, obrigatoria: obr });
      } else if (rep === 2) {
        alertas.push({ nivel: obr === false ? 'medio' : 'alto', tipo: 'reprovacoes', codigo, rep, cursando, obrigatoria: obr });
      } else if (rep === 1 && obr !== false) {
        alertas.push({ nivel: 'baixo', tipo: 'reprovacoes', codigo, rep, cursando, obrigatoria: obr });
      }
      if (tranc >= 1) alertas.push({ nivel: 'baixo', tipo: 'trancamento', codigo, tranc, cursando });
    }

    // Regra das 4 aprovações em dois semestres regulares seguidos.
    const periodos = new Map(); // período -> {aprov, concluido}
    for (const r of registros) {
      if (!regular(r.periodo) || IGNORADOS.has(r.periodo)) continue;
      const p = periodos.get(r.periodo) || { aprov: 0, matr: 0, outros: 0 };
      if (APROVADAS.has(r.situacao)) p.aprov++;
      else if (CURSANDO.has(r.situacao)) p.matr++;
      else p.outros++;
      periodos.set(r.periodo, p);
    }
    // Semestre atual: o mais recente com matrícula em aberto (MATR). Os anteriores estão concluídos.
    const atual = [...periodos].filter(([, p]) => p.matr > 0).map(([k]) => k).sort(ordem).pop() || null;
    const concluidos = [...periodos.keys()].filter((k) => !atual || k < atual).sort(ordem);
    const ultimo = concluidos[concluidos.length - 1];
    if (ultimo) {
      const aprovUltimo = periodos.get(ultimo).aprov;
      const proximo = atual && atual > ultimo ? atual : null;
      const anterior = concluidos[concluidos.length - 2];
      if (anterior && seguinte(anterior) === ultimo) {
        const soma = periodos.get(anterior).aprov + aprovUltimo;
        if (soma < 4) alertas.push({ nivel: 'alto', tipo: 'quatro-passou', periodos: [anterior, ultimo], aprov: soma });
      }
      const precisa = 4 - aprovUltimo;
      if (precisa > 0) {
        const matr = proximo ? periodos.get(proximo).matr : null;
        alertas.push({
          nivel: proximo && matr < precisa ? 'alto' : (precisa >= 3 ? 'medio' : 'baixo'),
          tipo: 'quatro', ultimo, aprovUltimo, precisa, proximo: proximo || seguinte(ultimo), matriculado: matr, emCurso: !!proximo,
        });
      }
    }
    const peso = { alto: 0, medio: 1, baixo: 2 };
    alertas.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
    return { alertas, totalRep, totalTranc };
  }

  return { ler, resumir, riscos, textoDoPdf, APROVADAS, CURSANDO, REPROVADAS };
})();

if (typeof module !== 'undefined') module.exports = Historico;
