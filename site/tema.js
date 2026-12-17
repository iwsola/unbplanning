// Aplica o tema antes de desenhar a página (evita piscar branco no modo escuro).
// Arquivo separado, e não <script> inline, para a CSP poder bloquear scripts inline.
(function () {
  var t = null;
  try { t = localStorage.getItem('grade-unb-tema'); } catch (e) { /* sem armazenamento */ }
  if (t !== 'claro' && t !== 'escuro') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = t;
})();
