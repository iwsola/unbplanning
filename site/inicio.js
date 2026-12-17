'use strict';
// Página inicial: fotos do campus em sequência e números do semestre.

async function fotosDoCampus() {
  // img/campus/fotos.json: [{ "url" ou "arquivo", "credito", "fonte" }, ...]
  // "url" aponta para o Wikimedia Commons; "arquivo" é uma foto em img/campus/.
  let fotos = [];
  try { fotos = await (await fetch('img/campus/fotos.json')).json(); } catch { return; }
  if (!fotos.length) return;
  const caixa = $('fotos');
  const camadas = fotos.map((f, i) => {
    const d = el('div', { class: `hero-foto${i === 0 ? ' visivel' : ''}` });
    d.style.backgroundImage = `url("${f.url || `img/campus/${f.arquivo}`}")`;
    caixa.append(d);
    return d;
  });
  let atual = 0;
  const credito = () => {
    const f = fotos[atual];
    $('credito').replaceChildren(f.fonte ? el('a', { href: f.fonte, target: '_blank', rel: 'noopener' }, f.credito) : (f.credito || ''));
  };
  credito();
  if (fotos.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(() => {
    camadas[atual].classList.remove('visivel');
    atual = (atual + 1) % camadas.length;
    camadas[atual].classList.add('visivel');
    credito();
  }, 7000);
}

async function numeros() {
  try {
    const { ano, periodo, cursos } = await carregarIndice();
    const curriculos = cursos.reduce((s, c) => s + c.curriculos.length, 0);
    $('numeros').textContent = `${cursos.length} cursos e ${curriculos} currículos de TI, engenharias e exatas` +
      (ano ? ` · turmas de ${ano}.${periodo}` : '');
    if (ano) $('selo').textContent = `Universidade de Brasília · Graduação · ${ano}.${periodo}`;
  } catch { /* página funciona sem os números */ }
}

fotosDoCampus();
numeros();

// Topo da página: com login configurado, oferece "Entrar com Google" ou
// "Usar como convidado" (tudo fica só neste navegador). Sem configuração,
// fica o botão "Organizar minha grade" de sempre.
function renderAcoesHero() {
  const caixa = $('acoes-hero');
  if (!caixa || !Nuvem.configurado) return;
  const comoFunciona = el('a', { class: 'botao-fantasma', href: '#como-funciona' }, 'Como funciona');
  const u = Nuvem.usuario;
  if (u) {
    caixa.replaceChildren(
      el('a', { class: 'botao-principal botao-grande', href: 'curso.html' }, 'Organizar minha grade'),
      comoFunciona,
      el('p', { class: 'hero-conta' }, `Conectado como ${u.email || 'sua conta Google'}. Suas grades ficam no PC e no celular.`));
    return;
  }
  const aviso = Nuvem.estado.erro && Nuvem.estado.texto ? el('p', { class: 'hero-conta erro', role: 'status' }, Nuvem.estado.texto) : null;
  caixa.replaceChildren(
    el('button', { type: 'button', class: 'botao-principal botao-grande botao-google', disabled: !Nuvem.disponivel,
      onclick: () => Nuvem.entrar('/curso.html') },
      el('span', { class: 'g-logo', 'aria-hidden': 'true' }, 'G'), 'Entrar com Google'),
    el('a', { class: 'botao-fantasma botao-grande', href: 'curso.html', onclick: () => Nuvem.usarComoConvidado() }, 'Usar como convidado'),
    el('p', { class: 'hero-conta' }, 'Com login, suas grades ficam salvas no PC e no celular. Como convidado, ficam só neste navegador. Ao entrar, você concorda com os ',
      el('a', { href: 'termos.html' }, 'termos de uso'), ' e a ', el('a', { href: 'privacidade.html' }, 'política de privacidade'), '.'),
    ...(aviso ? [aviso] : []));
}
document.addEventListener('conta-mudou', renderAcoesHero);
