'use strict';
// Login com Google (Supabase Auth, fluxo PKCE) e sincronização das grades salvas.
//
// O modo local continua sendo o padrão: sem login, nada sai do navegador.
// Com login, as grades salvas vão para a tabela public.grades, protegida por
// RLS (cada usuário só lê e escreve as próprias linhas).
//
// Regras de sincronização:
// - grade só local (sem nuvemEm) → sobe para a nuvem;
// - grade nos dois lados → fica a versão com atualizadaEm mais recente;
// - grade que já esteve na nuvem (tem nuvemEm) e sumiu de lá → foi apagada em
//   outro aparelho, então sai daqui também;
// - exclusões feitas aqui (registrarExclusao) são apagadas na nuvem.

const Nuvem = (() => {
  const cfg = window.GRADE_CONFIG || {};
  const configurado = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.supabaseUrl || '')
    && typeof cfg.supabaseAnonKey === 'string' && cfg.supabaseAnonKey.length > 20;
  const BIBLIOTECA = 'vendor/supabase-2.120.1.js';
  const CHAVE_MODO = 'grade-unb-modo'; // 'convidado' | 'conta'
  const LIMITE_GRADES = 100;
  // Botão oficial do Google (Google Identity Services). O login acontece numa
  // janela do Google que mostra o endereço DESTE site, e o Supabase recebe só o
  // ID token assinado pelo Google (com nonce, contra reuso).
  const GSI = 'https://accounts.google.com/gsi/client';
  const googleClientId = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(cfg.googleClientId || '') ? cfg.googleClientId : null;

  let cliente = null;
  let usuario = null;
  let pronto = null;
  let sincronizando = false, pendente = false, timer = null;
  let estadoSync = { texto: '', erro: false };

  const emitir = (nome) => document.dispatchEvent(new CustomEvent(nome));
  const lerModo = () => { try { return localStorage.getItem(CHAVE_MODO); } catch { return null; } };
  const gravarModo = (m) => { try { localStorage.setItem(CHAVE_MODO, m); } catch { /* sem armazenamento */ } };

  function carregarBiblioteca() {
    if (window.supabase?.createClient) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = BIBLIOTECA;
      s.onload = ok;
      s.onerror = () => falha(new Error('não foi possível carregar a biblioteca de login'));
      document.head.append(s);
    });
  }

  async function iniciar() {
    if (!configurado) { emitir('conta-mudou'); return; }
    try {
      await carregarBiblioteca();
      cliente = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: {
          flowType: 'pkce',          // troca de código com verificador, nada de token na URL
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,  // conclui o login ao voltar do Google (?code=...)
          storageKey: 'grade-unb-auth',
        },
      });
      // Erro devolvido pelo provedor (ex.: usuário cancelou no Google).
      const params = new URLSearchParams(location.search);
      if (params.has('error')) {
        estadoSync = { texto: 'O login não foi concluído. Tente de novo.', erro: true };
      }
      const { data } = await cliente.auth.getSession();
      usuario = data.session?.user ?? null;
      // Tira ?code=/?error= da barra de endereço depois da troca.
      if (params.has('code') || params.has('error')) history.replaceState(null, '', location.pathname + location.hash);

      cliente.auth.onAuthStateChange((_evento, sessao) => {
        const antes = usuario?.id;
        usuario = sessao?.user ?? null;
        if (usuario && usuario.id !== antes) agendar(0);
        emitir('conta-mudou');
      });
      document.addEventListener('grades-mudaram', () => agendar());
      document.addEventListener('perfil-mudou', () => agendar());
      window.addEventListener('online', () => agendar(0));
      if (usuario) { gravarModo('conta'); agendar(0); }
    } catch (e) {
      console.warn('[nuvem]', e);
      estadoSync = { texto: 'Login indisponível no momento. Suas grades continuam salvas neste navegador.', erro: true };
      cliente = null;
    }
    emitir('conta-mudou');
  }

  function agendar(ms = 800) {
    if (!usuario || !cliente) return;
    clearTimeout(timer);
    timer = setTimeout(sincronizar, ms);
  }

  const lerExcluidas = () => { try { return JSON.parse(localStorage.getItem(CHAVE_EXCLUIDAS)) || []; } catch { return []; } };
  const limparExcluidas = (ids) => {
    try { localStorage.setItem(CHAVE_EXCLUIDAS, JSON.stringify(lerExcluidas().filter((x) => !ids.includes(x)))); } catch { /* */ }
  };
  const dadosDe = (g) => ({
    curso: g.curso, curriculo: g.curriculo, semestre: g.semestre, atrasadas: g.atrasadas,
    extras: g.extras, escolhidas: g.escolhidas, periodo: g.periodo, criadaEm: g.criadaEm,
    ...(g.compromissos?.length ? { compromissos: g.compromissos } : {}),
    ...(g.ativa ? { ativa: true } : {}), ...(g.frequencia ? { frequencia: g.frequencia } : {}),
  });

  async function sincronizar() {
    if (!usuario || !cliente) return;
    if (sincronizando) { pendente = true; return; }
    if (!navigator.onLine) { estadoSync = { texto: 'Sem internet: sincroniza quando a conexão voltar.', erro: false }; emitir('conta-mudou'); return; }
    sincronizando = true;
    estadoSync = { texto: 'Sincronizando…', erro: false };
    emitir('conta-mudou');
    try {
      // 1. Exclusões feitas neste navegador.
      const excluidas = lerExcluidas().filter((id) => RE_ID.test(id));
      if (excluidas.length) {
        const { error } = await cliente.from('grades').delete().in('id', excluidas);
        if (error) throw error;
        limparExcluidas(excluidas);
      }
      // 2. O que está na nuvem (RLS devolve só as linhas deste usuário).
      const { data, error } = await cliente.from('grades')
        .select('id, nome, dados, atualizada_em').order('atualizada_em', { ascending: false }).limit(LIMITE_GRADES);
      if (error) throw error;
      const remotas = new Map();
      for (const r of data || []) {
        const g = validarGrade({ ...(r.dados || {}), id: r.id, nome: r.nome, atualizadaEm: r.atualizada_em }, { exigeId: true });
        if (g) remotas.set(g.id, g);
      }
      // 3. Junta com as locais.
      const agora = new Date().toISOString();
      const final = [], subir = [];
      for (const l of listarGrades()) {
        const r = remotas.get(l.id);
        if (!r) {
          if (l.nuvemEm) continue; // apagada em outro aparelho
          subir.push(l); final.push(l);
          continue;
        }
        remotas.delete(l.id);
        if ((l.atualizadaEm || '') > (r.atualizadaEm || '')) { subir.push(l); final.push(l); }
        else final.push({ ...r, nuvemEm: r.atualizadaEm });
      }
      for (const r of remotas.values()) final.push({ ...r, nuvemEm: r.atualizadaEm });
      // 4. Sobe o que é novo ou mais recente aqui.
      if (subir.length) {
        const linhas = subir.slice(0, LIMITE_GRADES).map((g) => ({
          user_id: usuario.id, id: g.id, nome: g.nome || 'Sem nome', dados: dadosDe(g), atualizada_em: g.atualizadaEm || agora,
        }));
        const { error: erroUp } = await cliente.from('grades').upsert(linhas, { onConflict: 'user_id,id' });
        if (erroUp) throw erroUp;
        for (const g of subir) g.nuvemEm = g.atualizadaEm || agora;
      }
      final.sort((a, b) => (b.atualizadaEm || '').localeCompare(a.atualizadaEm || ''));
      gravarGrades(final, { silencioso: true });
      estadoSync = { texto: 'Grades sincronizadas', erro: false };
      emitir('grades-sincronizadas');
      await sincronizarPerfil();
    } catch (e) {
      console.warn('[nuvem] sincronização', e);
      estadoSync = { texto: 'Não foi possível sincronizar agora. Suas grades continuam salvas neste navegador.', erro: true };
    } finally {
      sincronizando = false;
      emitir('conta-mudou');
      if (pendente) { pendente = false; agendar(); }
    }
  }

  // Perfil (curso, currículo e matérias feitas): uma linha por usuário em public.perfis.
  // Vale o lado com atualizadoEm mais recente. Se a tabela ainda não existir no
  // banco, o perfil continua só neste navegador e as grades sincronizam normalmente.
  async function sincronizarPerfil() {
    try {
      const { data, error } = await cliente.from('perfis').select('dados, atualizado_em').maybeSingle();
      if (error) throw error;
      const remoto = data ? validarPerfil({ ...(data.dados || {}), atualizadoEm: data.atualizado_em }) : null;
      const local = carregarPerfil();
      if (local && (!remoto || (local.atualizadoEm || '') > (remoto.atualizadoEm || ''))) {
        const agora = local.atualizadoEm || new Date().toISOString();
        const { error: e2 } = await cliente.from('perfis').upsert({
          user_id: usuario.id, atualizado_em: agora,
          dados: { curso: local.curso, curriculo: local.curriculo, feitas: local.feitas },
        }, { onConflict: 'user_id' });
        if (e2) throw e2;
        gravarPerfil({ ...local, nuvemEm: agora }, { silencioso: true });
      } else if (remoto && (!local || (remoto.atualizadoEm || '') > (local.atualizadoEm || ''))) {
        gravarPerfil({ ...remoto, nuvemEm: remoto.atualizadoEm }, { silencioso: true });
        emitir('perfil-sincronizado');
      }
    } catch (e) {
      console.warn('[nuvem] perfil', e);
    }
  }

  async function entrar(destino = location.pathname) {
    if (!cliente) return;
    gravarModo('conta');
    const pagina = /\/(curso|grade|perfil|painel|ativa)\.html$/.test(destino) ? destino : '/painel.html';
    const { error } = await cliente.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: new URL(pagina, location.origin).href,
        queryParams: { prompt: 'select_account' }, // computador compartilhado: sempre pergunta a conta
      },
    });
    if (error) { estadoSync = { texto: 'Não foi possível abrir o login do Google.', erro: true }; emitir('conta-mudou'); }
  }

  // Sair tira deste navegador as grades que estão na conta (importante em
  // computador compartilhado). Grades que nunca foram para a nuvem ficam.
  async function sair() {
    if (!cliente) return;
    // Antes de sair, tenta subir o que mudou aqui para não perder nada.
    try { await sincronizar(); } catch { /* segue saindo */ }
    await cliente.auth.signOut({ scope: 'local' });
    gravarGrades(listarGrades().filter((g) => !g.nuvemEm), { silencioso: true });
    if (carregarPerfil()?.nuvemEm) gravarPerfil(null, { silencioso: true });
    try { localStorage.removeItem(CHAVE_EXCLUIDAS); } catch { /* */ }
    // Reprovações e trancamentos importados do histórico (só neste aparelho): saem junto.
    try { localStorage.removeItem('grade-unb-historico'); localStorage.removeItem('grade-unb-historico-info'); } catch { /* */ }
    gravarModo('convidado');
    usuario = null;
    estadoSync = { texto: '', erro: false };
    emitir('grades-sincronizadas');
    emitir('conta-mudou');
  }

  // Apaga a conta e todas as grades da nuvem (função apagar_minha_conta no banco).
  // As grades continuam neste navegador, só que locais.
  async function apagarConta() {
    if (!cliente || !usuario) return false;
    const { error } = await cliente.rpc('apagar_minha_conta');
    if (error) { estadoSync = { texto: 'Não foi possível apagar seus dados agora.', erro: true }; emitir('conta-mudou'); return false; }
    gravarGrades(listarGrades().map(({ nuvemEm, ...g }) => g), { silencioso: true });
    const p = carregarPerfil();
    if (p) { const { nuvemEm, ...resto } = p; gravarPerfil(resto, { silencioso: true }); }
    await cliente.auth.signOut({ scope: 'local' });
    gravarModo('convidado');
    usuario = null;
    estadoSync = { texto: 'Conta e grades da nuvem apagadas. As grades continuam neste navegador.', erro: false };
    emitir('grades-sincronizadas');
    emitir('conta-mudou');
    return true;
  }

  function usarComoConvidado() { gravarModo('convidado'); }

  // ---------- Botão "Fazer login com o Google" ----------
  let gsiPronto = null;
  let nonceBruto = null;
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

  function carregarGsi() {
    if (window.google?.accounts?.id) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = GSI;
      s.async = true;
      const t = setTimeout(() => falha(new Error('Google demorou para responder')), 15000);
      s.onload = () => { clearTimeout(t); ok(); };
      s.onerror = () => { clearTimeout(t); falha(new Error('script do Google bloqueado')); };
      document.head.append(s);
    });
  }

  // Cada login usa um nonce novo: o Google assina o hash dele dentro do token e o
  // Supabase confere com o valor original, então um token roubado não serve de novo.
  function prepararGoogle() {
    if (gsiPronto) return gsiPronto;
    gsiPronto = (async () => {
      await carregarGsi();
      nonceBruto = hex(crypto.getRandomValues(new Uint8Array(32)));
      const hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonceBruto)));
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: aoReceberCredencial,
        nonce: hash,
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
        use_fedcm_for_button: true,
        context: 'signin',
        ux_mode: 'popup',
      });
    })();
    gsiPronto.catch(() => { gsiPronto = null; });
    return gsiPronto;
  }

  async function aoReceberCredencial(resposta) {
    const nonce = nonceBruto;
    gsiPronto = null; // nonce é de uso único
    if (!cliente || typeof resposta?.credential !== 'string') return;
    const { error } = await cliente.auth.signInWithIdToken({ provider: 'google', token: resposta.credential, nonce });
    if (error) {
      console.warn('[nuvem] login', error);
      estadoSync = { texto: 'Não foi possível entrar agora. Tente de novo.', erro: true };
      emitir('conta-mudou');
      return;
    }
    gravarModo('conta');
    emitir('login-concluido');
  }

  // Desenha o botão oficial do Google em `caixa`. Se o script do Google não
  // carregar (bloqueador, rede), cai no login por redirecionamento.
  async function botaoGoogle(caixa, { largura = 260, destino, tema = 'outline' } = {}) {
    const reserva = () => caixa.classList.remove('carregando') || caixa.replaceChildren(el('button', {
      type: 'button', class: 'botao-principal botao-google', disabled: !cliente, onclick: () => entrar(destino),
    }, el('span', { class: 'g-logo', 'aria-hidden': 'true' }, 'G'), 'Entrar com Google'));
    if (!cliente || !googleClientId) { reserva(); return; }
    caixa.classList.add('carregando'); // contorno no lugar enquanto o Google carrega
    try {
      await prepararGoogle();
      if (!caixa.isConnected) return; // a página redesenhou enquanto o Google carregava
      caixa.replaceChildren();
      window.google.accounts.id.renderButton(caixa, {
        type: 'standard', theme: tema, size: 'large', text: 'signin_with',
        shape: 'rectangular', logo_alignment: 'left', locale: 'pt-BR', width: largura,
      });
      // O iframe do Google desenha um "G" enorme antes de carregar o próprio CSS:
      // fica invisível (com um contorno no lugar) até terminar de carregar.
      const iframe = caixa.querySelector('iframe');
      if (!iframe) caixa.classList.remove('carregando');
      else {
        const mostrar = () => setTimeout(() => caixa.classList.remove('carregando'), 120);
        iframe.addEventListener('load', mostrar, { once: true });
        setTimeout(mostrar, 5000);
      }
    } catch (e) {
      console.warn('[nuvem]', e);
      if (caixa.isConnected) reserva();
    }
  }

  pronto = iniciar();
  return {
    get configurado() { return configurado; },
    get disponivel() { return !!cliente; },
    get usuario() { return usuario; },
    get estado() { return estadoSync; },
    get modo() { return lerModo(); },
    pronto, entrar, sair, apagarConta, sincronizar, usarComoConvidado, botaoGoogle,
  };
})();

// ---------- Botão de conta no cabeçalho (curso.html e grade.html) ----------
function renderConta() {
  const caixa = $('conta');
  if (!caixa) return;
  caixa.replaceChildren();
  caixa.hidden = !Nuvem.configurado;
  if (!Nuvem.configurado) return;
  const u = Nuvem.usuario;
  if (!u) {
    // Na página inicial os botões grandes do topo já oferecem o login.
    if (document.body.classList.contains('pagina-inicio')) { caixa.hidden = true; return; }
    const slot = el('div', { class: 'slot-google' });
    const menuEntrar = el('details', { class: 'menu-conta' },
      el('summary', { class: 'botao-conta botao-entrar', title: 'Entre para ter suas grades no PC e no celular' }, 'Entrar'),
      el('div', { class: 'menu-conta-painel' },
        el('p', { class: 'conta-aviso' }, 'Entre para ter suas grades e o seu perfil salvos no PC e no celular.'),
        slot,
        el('p', { class: 'pequeno suave' }, 'Ao entrar, você concorda com os ', el('a', { href: 'termos.html' }, 'termos'),
          ' e a ', el('a', { href: 'privacidade.html' }, 'política de privacidade'), '.')));
    let desenhado = false;
    menuEntrar.addEventListener('toggle', () => { if (menuEntrar.open && !desenhado) { desenhado = true; Nuvem.botaoGoogle(slot, { largura: 270 }); } });
    if (!document.body.classList.contains('pagina-perfil')) {
      caixa.append(el('a', { class: 'botao-conta botao-perfil', href: 'perfil.html', title: 'Curso, currículo e matérias que você já fez' },
        'Meu perfil'));
    }
    caixa.append(menuEntrar);
    if (Nuvem.estado.erro && Nuvem.estado.texto) caixa.append(el('span', { class: 'conta-aviso erro', role: 'status' }, Nuvem.estado.texto));
    return;
  }
  const email = u.email || 'Conta Google';
  const apagar = el('button', { type: 'button', class: 'perigo', onclick: async () => {
    if (!apagar.classList.contains('confirmar')) {
      apagar.classList.add('confirmar');
      apagar.textContent = 'Confirmar: apagar conta e grades da nuvem';
      setTimeout(() => { apagar.classList.remove('confirmar'); apagar.textContent = 'Apagar minha conta e dados'; }, 5000);
      return;
    }
    await Nuvem.apagarConta();
  } }, 'Apagar minha conta e dados');
  const menu = el('details', { class: 'menu-conta' },
    el('summary', { class: 'botao-conta', title: email, 'aria-label': `Conta: ${email}` },
      el('span', { class: 'avatar', 'aria-hidden': 'true' }, email[0].toUpperCase()),
      el('span', { class: 'conta-texto' }, Nuvem.estado.erro ? 'Não sincronizado' : 'Na nuvem')),
    el('div', { class: 'menu-conta-painel' },
      el('p', { class: 'conta-email' }, email),
      el('p', { class: `conta-aviso${Nuvem.estado.erro ? ' erro' : ''}`, role: 'status' }, Nuvem.estado.texto || 'Grades sincronizadas'),
      el('a', { class: 'item-menu', href: 'perfil.html' }, 'Meu perfil e matérias feitas'),
      el('button', { type: 'button', onclick: () => Nuvem.sincronizar() }, 'Sincronizar agora'),
      el('button', { type: 'button', onclick: () => Nuvem.sair() }, 'Sair'),
      el('p', { class: 'pequeno suave' }, 'Ao sair, as grades da conta são removidas deste navegador.'),
      apagar));
  if (!document.body.classList.contains('pagina-perfil')) {
    caixa.append(el('a', { class: 'botao-conta botao-perfil', href: 'perfil.html', title: 'Curso, currículo e matérias que você já fez' },
      'Meu perfil'));
  }
  // Grade ativa e controle de faltas: só para quem entrou.
  if (!document.body.classList.contains('pagina-ativa')) {
    caixa.append(el('a', { class: 'botao-conta botao-ativa', href: 'ativa.html', title: 'Sua grade do semestre e o controle de faltas' },
      'Grade ativa'));
  }
  caixa.append(menu);
}
document.addEventListener('conta-mudou', renderConta);

// Quem já passou pela tela de login volta ao painel pelo logo, não à capa.
function logoParaPainel() {
  if (!Nuvem.usuario && !Nuvem.modo) return;
  for (const a of document.querySelectorAll('.topo:not(.topo-hero) .marca')) a.href = 'painel.html';
}
document.addEventListener('conta-mudou', logoParaPainel);
document.addEventListener('DOMContentLoaded', renderConta);
document.addEventListener('click', (ev) => {
  const m = document.querySelector('.menu-conta[open]');
  if (m && !m.contains(ev.target)) m.open = false;
});
