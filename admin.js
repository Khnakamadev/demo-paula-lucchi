document.querySelectorAll('[data-painel]').forEach(item => {
  const url = urlWeb(CONFIG[item.dataset.painel]);
  if (!url) {
    item.append(' · A configurar');
    return;
  }
  const link = document.createElement('a');
  link.className = 'botao';
  link.textContent = item.textContent;
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  item.replaceWith(link);
});

carregarCatalogo().then(produtos => {
  $('total-produtos').textContent = produtos.length;
  $('total-esgotados').textContent = produtos.filter(produto => produto.estoque === 0).length;
  $('total-destaques').textContent = produtos.filter(produto => produto.destaque).length;
  $('metricas').hidden = false;
  $('previsao').textContent = CONFIG.PRODUTOS_CSV_URL ? 'Fonte: planilha de produtos.' : 'Fonte: catálogo local de exemplo.';
}).catch(() => {
  $('previsao').textContent = 'Catálogo indisponível. Confira os dados e o link CSV no config.js.';
});
