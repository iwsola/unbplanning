'use strict';
// Página inicial: fotos do campus em sequência e números do semestre.

async function fotosDoCampus() {
  // img/campus/fotos.json: [{ "arquivo": "ceubinho.jpg", "credito": "Foto: Fulano, CC BY-SA 4.0" }, ...]
  let fotos = [];
  try { fotos = await (await fetch('img/campus/fotos.json')).json(); } catch { return; }
  if (!fotos.length) return;
  const caixa = $('fotos');
  const camadas = fotos.map((f, i) => {
    const d = el('div', { class: `hero-foto${i === 0 ? ' visivel' : ''}` });
    d.style.backgroundImage = `url("img/campus/${f.arquivo}")`;
    caixa.append(d);
    return d;
  });
  let atual = 0;
  const credito = () => { $('credito').textContent = fotos[atual].credito || ''; };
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
