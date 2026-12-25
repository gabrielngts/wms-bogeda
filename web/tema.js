// Claro ou escuro, antes de pintar a tela. Não é módulo de propósito: os módulos só rodam depois.
(() => {
  const noche = matchMedia('(prefers-color-scheme: dark)'), barra = document.querySelector('meta[name=theme-color]');
  function poner() {
    let tema = null;
    try { tema = localStorage.getItem('tema'); } catch { /* navegador que não guarda nada: vale o do aparelho */ }
    tema ||= noche.matches ? 'oscuro' : 'claro';
    document.documentElement.dataset.tema = tema;
    barra.content = tema === 'oscuro' ? '#005c3e' : '#007a52';
  }
  noche.addEventListener('change', poner);
  addEventListener('storage', poner); // mudou em outra aba
  addEventListener('tema', poner);
  poner();
})();
