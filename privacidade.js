configuracaoRemota().then(config => configurarContatos({ ...CONFIG, ...ajustesLoja(config) }));
