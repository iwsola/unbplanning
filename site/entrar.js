'use strict';
// Tela de login: "Fazer login com o Google" ou "Usar como convidado".
// Depois de escolher, a pessoa vai para o painel (painel.html).

const PAINEL = 'painel.html';
let googleDesenhado = false;

function irParaPainel() { location.replace(PAINEL); }

function renderEntrar() {
  // Já entrou (sessão salva neste navegador): não precisa escolher de novo.
  if (Nuvem.usuario) { irParaPainel(); return; }
  const aviso = $('aviso-entrar');
  const erro = Nuvem.estado.erro && Nuvem.estado.texto;
  aviso.hidden = !erro;
  aviso.textContent = erro || '';
  // Site sem login configurado: só existe o modo convidado.
  const semLogin = !Nuvem.configurado;
  $('entrar-google').hidden = semLogin;
  $('entrar-ou').hidden = semLogin;
  $('convidado').textContent = semLogin ? 'Continuar' : 'Usar como convidado';
  if (!semLogin && !googleDesenhado) {
    googleDesenhado = true;
    Nuvem.botaoGoogle($('slot-google'), { largura: 300, destino: `/${PAINEL}` });
  }
}

$('convidado').addEventListener('click', () => { Nuvem.usarComoConvidado(); irParaPainel(); });
document.addEventListener('conta-mudou', renderEntrar);
document.addEventListener('login-concluido', irParaPainel);
renderEntrar();
