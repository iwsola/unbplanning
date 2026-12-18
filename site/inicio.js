'use strict';
// Página inicial (e fundo da tela de login): fotos do campus em sequência e
// números do semestre.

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
  if (!$('numeros')) return;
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

// "Começar": quem já entrou (ou já escolheu usar como convidado) vai direto
// para o painel; quem chega pela primeira vez passa pela tela de login.
function destinoComecar() {
  const b = $('comecar');
  if (!b) return;
  b.href = Nuvem.usuario || Nuvem.modo ? 'painel.html' : 'entrar.html';
}
destinoComecar();
document.addEventListener('conta-mudou', destinoComecar);
