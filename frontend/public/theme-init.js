// Aplica o modo noturno salvo antes do React montar (evita flash de tema claro).
(function () {
  try {
    var scheme = localStorage.getItem('mantine-color-scheme-value');
    if (scheme === 'auto') {
      scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute(
      'data-mantine-color-scheme',
      scheme === 'dark' ? 'dark' : 'light'
    );
  } catch (e) {}
})();
