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
  // registros: [{codigo, nome, periodo, mencao, situacao}] na ordem do histórico.
  function ler(texto) {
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

  return { ler, resumir, textoDoPdf, APROVADAS, CURSANDO, REPROVADAS };
})();

if (typeof module !== 'undefined') module.exports = Historico;
