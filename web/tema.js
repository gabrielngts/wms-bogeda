// O que roda antes de tudo. Não é módulo de propósito: os módulos só rodam depois.

// Claro ou escuro, antes de pintar a tela.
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

// Sinal ruim na primeira visita: sem o desenho ou sem um módulo a tela sairia crua ou em branco. Pede tudo outra vez, até três.
(() => {
  let falto = false;
  addEventListener('error', ({ target }) => {
    if (falto || !target.matches?.('script[type=module], link[rel=stylesheet]')) return;
    falto = true;
    const van = Number(sessionStorage.getItem('otra-vez')) + 1;
    if (van > 3) return;
    sessionStorage.setItem('otra-vez', van);
    setTimeout(() => location.reload(), van * 1000);
  }, true);
  addEventListener('load', () => falto || sessionStorage.removeItem('otra-vez'));
})();
