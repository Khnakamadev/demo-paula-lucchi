(() => {
  const tema = new URLSearchParams(location.search).get('tema');
  if (!['champanhe', 'nude-rose', 'verde-salvia'].includes(tema)) return;

  document.documentElement.dataset.tema = tema;
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('a[href$=".html"]').forEach(link => {
      const destino = new URL(link.getAttribute('href'), location.href);
      if (destino.origin !== location.origin) return;
      destino.searchParams.set('tema', tema);
      link.href = destino.href;
    });
  });
})();
