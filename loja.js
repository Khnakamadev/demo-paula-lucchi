const chave = 'paula-lucchi-carrinho-v1';
let produtos = [];
let carrinho = new Map();
let cupom = '';
let ajustes = '';
let enviando = false;
let pedidoPix = null;
let esperaBusca;
let esperaAviso;
let origemAviso;
let loja = ajustesLoja();
let catalogoAtual;
let catalogoPendente;
let tentativaPedido;
let relogioLoja;
let natalAtivo = false;
const telaPixMovel = matchMedia('(max-width: 768px), (any-pointer: coarse)');
const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
const ids = new Map();
const eventos = [];
const fotosNatal = new Set(['absolut-mascara-500g', 'pro-leavein-150ml', 'dark-shampoo-1l', 'dark-cond-1l']);
let cupons = cuponsAtivos(loja);
const aberta = () => loja.ABERTA && !loja.FERIAS;
const whatsappLoja = mensagem => whatsapp(mensagem, loja);

function atualizarFaixas() {
  const hoje = diaLoja();
  const ativas = campanhasAtivas(loja, hoje);
  natalAtivo = ativas.some(({ chave }) => chave === 'NATAL');
  cupons = cuponsAtivos(loja, hoje);
  const aviso = $('avisos-loja');
  const volta = dataCurta(loja.FERIAS_VOLTA);
  const mensagens = [
    loja.FERIAS ? `Estamos de férias.${volta ? ' Voltamos em ' + volta + '.' : ''}` : !loja.ABERTA ? 'A loja está fechada no momento.' : '',
    loja.AVISO_ATIVO ? loja.AVISO_TEXTO : ''
  ].filter(Boolean);
  aviso.innerHTML = mensagens.map(texto => `<p class="container">${escapar(texto)}</p>`).join('');
  aviso.hidden = !mensagens.length;
  const campanhas = $('campanhas-loja');
  campanhas.innerHTML = ativas.map(({ nome, data, codigo }) => {
    const dias = (Date.parse(data) - Date.parse(hoje)) / 86_400_000;
    const contagem = dias === 0 ? 'Último dia' : `Falta${dias === 1 ? '' : 'm'} ${dias} dia${dias === 1 ? '' : 's'}`;
    const desconto = percentual(codigo);
    return `<aside class="faixa-natal"><div class="container faixa-natal-conteudo">
      <span><strong>${nome} Paula Lucchi</strong> · Até <time datetime="${data}">${dataCurta(data).slice(0, 5)}</time></span>
      <span class="natal-contagem">${contagem}</span>${desconto ? `<span class="natal-oferta">Use ${escapar(codigo)} e ganhe ${desconto.toLocaleString('pt-BR')}% de desconto</span>` : ''}
    </div></aside>`;
  }).join('');
  campanhas.hidden = !ativas.length;
  $('abrir-carrinho').disabled = !aberta();
  if (cupom && !percentual(cupom)) {
    cupom = '';
    $('cupom').value = '';
    $('cupom-aviso').textContent = 'O cupom saiu de validade.';
    salvarCarrinho();
  }
  relogioLoja = hoje;
}

function iniciarEstatisticas() {
  const codigo = CONFIG.GOATCOUNTER_CODE.trim();
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(codigo)) return;
  window.goatcounter = { path: location.pathname, referrer: '' };
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = 'https://' + codigo + '.goatcounter.com/count';
  script.addEventListener('load', () => eventos.splice(0).forEach(contar));
  document.head.append(script);
}

function contar(path) {
  if (!CONFIG.GOATCOUNTER_CODE) return;
  if (window.goatcounter?.count) window.goatcounter.count({ path, event: true, referrer: '' });
  else if (eventos.length < 30) eventos.push(path);
}

function imagem(produto, miniatura = false, natal = false) {
  const alternativa = ilustracao(produto.categoria);
  const fotoCatalogo = urlWeb(produto.foto_url, true) || alternativa;
  const foto = natal ? 'fotos-natal/' + produto.id + '.jpg' : fotoCatalogo;
  const tamanho = miniatura ? 52 : 320;
  const alt = miniatura || foto === alternativa ? '' : escapar(produto.nome);
  return `<img class="produto-img" width="${tamanho}" height="${tamanho}" alt="${alt}" loading="${miniatura ? 'eager' : 'lazy'}" decoding="async" src="${escapar(foto)}" data-alternativa="${escapar(alternativa)}"${natal ? ` data-foto-catalogo="${escapar(fotoCatalogo)}"` : ''}${produto.foto_firestore ? ` data-foto-remota="${escapar(produto.id)}"${natal ? '' : ` data-foto-firestore="${escapar(produto.id)}"`}` : ''}>`;
}

document.addEventListener('error', evento => {
  const img = evento.target;
  if (!img.dataset?.alternativa || img.src === img.dataset.alternativa) return;
  if (img.dataset.fotoCatalogo && img.dataset.fotoCatalogo !== img.dataset.alternativa) {
    img.src = img.dataset.fotoCatalogo;
    delete img.dataset.fotoCatalogo;
    if (img.dataset.fotoRemota) {
      img.dataset.fotoFirestore = img.dataset.fotoRemota;
      mostrarFotoRemota(img);
    }
    return;
  }
  img.src = img.dataset.alternativa;
  img.alt = '';
}, true);

function precoProduto(produto) {
  const antigo = produto.precoAntigo > produto.preco ? ` <del>${moeda(produto.precoAntigo)}</del>` : '';
  return `<span class="preco">${moeda(produto.preco)}</span>${antigo}`;
}

function botaoAdicionar(produto, id, nome, texto = '+ Adicionar') {
  return aberta() && produto.estoque ? `<button class="adicionar-direto" type="button" data-adicionar="${id}"
    aria-label="${texto === '+ Adicionar' ? 'Adicionar' : texto} ${nome}" aria-disabled="${saldoProduto(produto) <= 0}">${texto}</button>` : '';
}

function cartao(produto) {
  const kitNatal = produto.categoria === categoriaKitNatal;
  const itensKit = kitNatal ? produto.itens_kit.map(id => ids.get(id)?.nome).filter(Boolean) : [];
  const selo = !produto.estoque ? 'Esgotado' : produto.destaque ? 'Destaque' : '';
  const id = escapar(produto.id);
  const nome = escapar(produto.nome);
  const acao = botaoAdicionar(produto, id, nome);
  return `<article class="card"><button class="card-detalhes" type="button" data-produto="${id}">
    ${imagem(produto)}${(selo || kitNatal) ? `<span class="selo">${kitNatal ? 'Embalagem de presente' : selo}</span>` : ''}
    ${produto.marca ? `<span class="produto-marca">${escapar(produto.marca)}</span>` : ''}
    <span class="produto-nome">${nome}</span>
    ${itensKit.length ? `<span class="kit-natal-itens">Inclui ${escapar(itensKit.join(' · '))}</span>` : ''}
    ${kitNatal && !produto.estoque ? '<span class="kit-natal-itens">Esgotado</span>' : ''}
    ${precoProduto(produto)}</button>${acao}</article>`;
}

function cartaoDestaque(produto) {
  const id = escapar(produto.id);
  const nome = escapar(produto.nome);
  const temDesconto = produto.precoAntigo > produto.preco;
  const desconto = temDesconto ? Math.floor((produto.precoAntigo - produto.preco) * 100 / produto.precoAntigo) : 0;
  return `<li class="destaque-card">
    <button class="destaque-detalhes" type="button" data-produto="${id}" aria-label="Ver detalhes de ${nome}">
      <span class="destaque-foto">${imagem(produto, false, loja.FOTOS_NATAL && natalAtivo && fotosNatal.has(produto.id))}
        <span class="destaque-selo">Favorito da Paula</span>
        ${temDesconto ? `<span class="destaque-desconto">${desconto ? `-${desconto}%` : '&lt;1% OFF'}</span>` : ''}
        ${loja.PRESENTE ? '<span class="destaque-presente">Presente perfeito</span>' : ''}
      </span>
      ${produto.marca ? `<span class="destaque-marca">${escapar(produto.marca)}</span>` : ''}
      <span class="destaque-nome">${nome}</span>
    </button>
    <p class="destaque-preco">
      ${temDesconto ? `<span class="destaque-preco-antigo">De <del>${moeda(produto.precoAntigo)}</del></span>` : ''}
      ${temDesconto ? '<span class="destaque-por">Por</span> ' : ''}<span class="preco">${moeda(produto.preco)}</span>
    </p>
    ${botaoAdicionar(produto, id, nome, 'Comprar') || (!produto.estoque ? '<span class="destaque-esgotado">Esgotado</span>' : '')}
  </li>`;
}

function mostrarMensagemDestaques(mensagem) {
  $('destaques-mensagem').textContent = mensagem;
  $('destaques-mensagem').hidden = false;
}

function montarDestaques() {
  const destaques = produtos.filter(produto => produto.destaque)
    .sort((a, b) => a.ordem_destaque - b.ordem_destaque).slice(0, 4);
  const lista = $('destaques');
  lista.hidden = $('destaques-mensagem').hidden = true;
  lista.replaceChildren();
  if (!destaques.length) {
    mostrarMensagemDestaques('Nenhum destaque no momento.');
    return;
  }

  lista.innerHTML = destaques.map(cartaoDestaque).join('');
  lista.hidden = false;
  observarFotos(lista);
}

function montarCatalogo() {
  const categoria = $('categoria').value;
  const busca = normalizar($('busca').value);
  const filtrando = Boolean(categoria || busca);
  const ordem = $('ordem').value;
  const visiveis = produtos.filter(produto => (!categoria || categoria === produto.categoria) &&
    normalizar([produto.nomeCompleto, produto.categoria, produto.descricao].join(' ')).includes(busca));
  if (ordem) visiveis.sort((a, b) => ordem === 'asc' ? a.preco - b.preco : b.preco - a.preco);
  $('secao-destaques').hidden = filtrando;
  $('limpar-filtro').hidden = !filtrando;
  $('catalogo-titulo').textContent = filtrando ? `${categoria || 'Resultados da busca'} (${visiveis.length})` : 'Todos os produtos';
  $('produtos').innerHTML = visiveis.map(cartao).join('');
  observarFotos($('produtos'));
  $('resultado').textContent = visiveis.length ? visiveis.length + (visiveis.length === 1 ? ' produto' : ' produtos') : 'Nenhum produto encontrado.';
  $('categorias').querySelectorAll('button').forEach(botao => {
    botao.setAttribute('aria-pressed', String(botao.dataset.categoria === categoria));
  });
}

function rolarPara(id) {
  $(id).scrollIntoView({ behavior: movimentoReduzido.matches ? 'auto' : 'smooth' });
}

function limparFiltros(foco) {
  clearTimeout(esperaBusca);
  $('categoria').value = '';
  $('busca').value = '';
  montarCatalogo();
  foco.focus({ preventScroll: true });
  rolarPara('categorias');
}

function abrirProduto(produto, origem) {
  if (!produto) return;
  const saldo = saldoProduto(produto);
  const aviso = whatsappLoja('Olá, Paula! Pode me avisar quando ' + produto.nomeCompleto + ' voltar ao estoque?');
  let acao;
  if (!aberta()) {
    acao = '<p>A loja está fechada no momento.</p>';
  } else if (!produto.estoque) {
    acao = '<p><strong>Esgotado</strong></p>' + (aviso ?
      `<a class="botao" href="${escapar(aviso)}" target="_blank" rel="noopener noreferrer">Avise-me pelo WhatsApp</a>` :
      '<button class="botao" disabled>Avise-me pelo WhatsApp</button><p>WhatsApp a configurar.</p>');
  } else if (saldo <= 0) {
    acao = '<p>Todas as unidades disponíveis já estão no carrinho.</p>';
  } else {
    acao = `<form id="adicionar"><label>Quantidade <input type="number" min="1" max="${saldo}" value="1" required></label>
      <button class="botao">Adicionar ao carrinho</button></form>`;
  }
  $('produto-detalhes').innerHTML = `<div class="detalhe">${imagem(produto)}<div>
    <p class="rotulo">${escapar(produto.categoria)}</p><h2 id="produto-titulo">${escapar(produto.nomeCompleto)}</h2>
    <p>${escapar(produto.descricao)}</p><p><strong>Modo de uso</strong><br>${escapar(produto.modo_de_uso)}</p>
    <p>${precoProduto(produto)}</p>${acao}</div></div>`;
  $('adicionar')?.addEventListener('submit', evento => {
    evento.preventDefault();
    const quantidade = evento.currentTarget.querySelector('input').valueAsNumber;
    $('produto-dialog').close();
    adicionarProduto(produto, quantidade, origem);
  });
  $('produto-dialog').showModal();
  observarFotos($('produto-detalhes'));
  contar('ver-produto');
}

function saldoProduto(produto) {
  return Math.min(produto.estoque, MAX_QUANTIDADE) - (carrinho.get(produto.id) || 0);
}

function adicionarProduto(produto, quantidade, origem) {
  if (!aberta() || !produto || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > saldoProduto(produto)) return;
  if (!carrinho.has(produto.id) && carrinho.size >= MAX_ITENS) {
    $('aviso').textContent = 'O carrinho já tem 50 produtos diferentes.';
    abrirCarrinho();
    $('carrinho-aviso').textContent = $('aviso').textContent || 'O carrinho já tem 50 produtos diferentes.';
    return;
  }
  carrinho.set(produto.id, (carrinho.get(produto.id) || 0) + quantidade);
  salvarCarrinho();
  montarCarrinho();
  contar('adicionar-ao-carrinho');
  const contador = $('contador');
  if (!movimentoReduzido.matches) {
    contador.getAnimations().forEach(animacao => animacao.cancel());
    contador.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.4)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' });
  }
  origemAviso = origem;
  const nome = `${quantidade} × ${produto.nomeCompleto}`;
  $('aviso-foto').innerHTML = imagem(produto, true);
  $('aviso-nome').textContent = nome;
  $('aviso-adicao').hidden = false;
  observarFotos($('aviso-foto'));
  $('aviso').textContent = `Adicionado ao carrinho. ${nome}. Carrinho com ${$('barra-itens').textContent}.`;
  programarFechamentoAviso();
}

function fecharAviso() {
  clearTimeout(esperaAviso);
  $('aviso-adicao').hidden = true;
  $('aviso').textContent = '';
}

function programarFechamentoAviso() {
  clearTimeout(esperaAviso);
  if (!$('aviso-adicao').matches(':hover, :focus-within')) {
    esperaAviso = setTimeout(fecharAviso, 9000);
  }
}

function percentual(codigo) {
  return Number(cupons.get(codigo) || 0);
}

function restaurarCarrinho() {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave) || '{}');
    cupom = percentual(salvo.cupom) ? salvo.cupom : '';
    for (const [id, quantidade] of Object.entries(salvo.itens || {})) {
      if (carrinho.size >= MAX_ITENS) break;
      const limite = Math.min(ids.get(id)?.estoque || 0, MAX_QUANTIDADE);
      if (!Number.isSafeInteger(quantidade) || quantidade < 1) continue;
      if (quantidade > limite) ajustes = 'Atualizamos seu carrinho conforme o estoque disponível.';
      if (limite) carrinho.set(id, Math.min(limite, quantidade));
    }
  } catch {
    // A loja continua funcionando se o navegador bloquear o armazenamento.
  }
}

function salvarCarrinho() {
  try {
    localStorage.setItem(chave, JSON.stringify({ itens: Object.fromEntries(carrinho), cupom }));
  } catch {
    // O carrinho continua disponível nesta aba.
  }
}

function resumo() {
  const linhas = Array.from(carrinho, ([id, quantidade]) => ({ produto: ids.get(id), quantidade }));
  const subtotal = linhas.reduce((soma, { produto, quantidade }) => soma + produto.preco * quantidade, 0);
  const desconto = Math.round(subtotal * percentual(cupom) / 100);
  return { linhas, subtotal, desconto, total: subtotal - desconto };
}

function atualizarTotais() {
  const { linhas, subtotal, desconto, total } = resumo();
  const quantidade = linhas.reduce((soma, linha) => soma + linha.quantidade, 0);
  const valor = moeda(total);
  $('contador').textContent = quantidade;
  $('barra-carrinho').hidden = !quantidade || !aberta();
  $('barra-itens').textContent = quantidade + (quantidade === 1 ? ' item' : ' itens');
  $('barra-total').textContent = valor;
  $('subtotal').textContent = moeda(subtotal);
  $('desconto').textContent = '− ' + moeda(desconto);
  $('linha-desconto').hidden = !desconto;
  $('total').textContent = valor;
  document.querySelectorAll('[data-adicionar]').forEach(botao => {
    botao.setAttribute('aria-disabled', String(saldoProduto(ids.get(botao.dataset.adicionar)) <= 0));
  });
  atualizarPagamento(total);
}

function atualizarPagamento(total = resumo().total) {
  const recebimento = $('retirada');
  selecionarDisponiveis(recebimento, [loja.RETIRADA_ATIVA, loja.ENTREGA_ATIVA]);
  const entrega = $('retirada').value === 'Combinar entrega';
  const possuiPix = loja.PIX_ATIVO && Boolean(loja.PIX_CHAVE.trim() && loja.PIX_NOME.trim() && loja.PIX_CIDADE.trim());
  const pagamento = $('pagamento');
  selecionarDisponiveis(pagamento, [loja.CARTAO_ATIVO, possuiPix && !entrega && total > 0, loja.PAGAR_RETIRADA && !entrega]);
  const pix = pagamento.value === 'Pix';
  const pronto = Boolean(recebimento.value && pagamento.value);
  $('finalizar').disabled = enviando || !aberta() || !pronto;
  $('finalizar').textContent = pix ? 'Finalizar com Pix' : 'Finalizar pelo WhatsApp';
  $('pagamento-aviso').textContent = !pronto ? 'Não há uma combinação de recebimento e pagamento disponível.' : pix
    ? 'A loja confirma o pedido quando recebe e confere o comprovante.'
    : entrega
      ? 'A loja confirma estoque e frete pelo WhatsApp antes do pagamento.' +
        (possuiPix ? ' O Pix pelo site está disponível para retirada no salão.' : '')
      : pagamento.value === 'Cartão de crédito'
        ? 'A loja confirma o estoque e envia o link para pagar com cartão pelo WhatsApp.'
        : 'A loja confirma o estoque pelo WhatsApp. Você paga ao retirar no salão.';
  if (entrega && pagamento.value === 'Cartão de crédito') {
    $('pagamento-aviso').textContent += ' Você recebe o link para pagar com cartão pelo WhatsApp.';
  }
  const horario = $('horario-carrinho');
  horario.textContent = loja.HORARIO_RETIRADA ? 'Horário de retirada: ' + loja.HORARIO_RETIRADA : '';
  horario.hidden = entrega || !recebimento.value || !horario.textContent;
  const frete = $('frete-aviso');
  const minimo = Math.round(loja.FRETE_MINIMO * 100);
  frete.hidden = !(loja.ENTREGA_ATIVA && loja.FRETE_GRATIS && minimo > 0);
  frete.textContent = total < minimo ? `Faltam ${moeda(minimo - total)} para frete grátis.` : 'Seu pedido tem frete grátis na entrega combinada.';
}

function selecionarDisponiveis(select, disponibilidade) {
  const opcoes = [...select.options];
  opcoes.forEach((opcao, indice) => { opcao.hidden = opcao.disabled = !disponibilidade[indice]; });
  if (!disponibilidade[select.selectedIndex]) select.selectedIndex = disponibilidade.indexOf(true);
}

function montarCarrinho() {
  const { linhas } = resumo();
  $('itens').innerHTML = linhas.length ? linhas.map(({ produto, quantidade }) => {
    const id = escapar(produto.id);
    const nome = escapar(produto.nomeCompleto);
    return `<div class="item"><strong>${nome}</strong><div>${moeda(produto.preco)} por unidade</div>
      <div class="item-acoes"><input type="number" min="1" max="${Math.min(produto.estoque, MAX_QUANTIDADE)}" value="${quantidade}" data-quantidade="${id}" aria-label="Quantidade de ${nome}">
      <button type="button" data-remover="${id}" aria-label="Remover ${nome}">Remover</button></div></div>`;
  }).join('') : '<p>Seu carrinho está vazio.</p>';
  $('pedido').hidden = !linhas.length;
  $('carrinho-resumo').hidden = !linhas.length;
  $('passo-produtos').hidden = !linhas.length;
  atualizarTotais();
}

function aplicarCupom() {
  const codigo = $('cupom').value.trim().toUpperCase();
  cupom = percentual(codigo) ? codigo : '';
  $('cupom-aviso').textContent = cupom ? 'Cupom aplicado: ' + percentual(cupom) + '%.' : codigo ? 'Cupom inválido.' : 'Cupom removido.';
  salvarCarrinho();
  atualizarTotais();
}

function formularioPedido() {
  const url = urlWeb(CONFIG.PEDIDOS_FORM_URL);
  const entries = CONFIG.PEDIDOS_ENTRIES;
  const chaves = ['itens', 'total', 'retirada', 'pagamento', 'nome'];
  if (!url || !entries || !chaves.every(chave => /^entry\.\d+$/.test(entries[chave]))) return null;
  if (!/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/formResponse\/?$/.test(url)) return null;
  return { url, entries, chaves };
}

async function registrar(formulario, dados) {
  const corpo = new URLSearchParams(formulario.chaves.map(chave => [formulario.entries[chave], dados[chave]]));
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), 2200);
  try {
    await fetch(formulario.url, { method: 'POST', mode: 'no-cors', body: corpo, credentials: 'omit', signal: controle.signal, keepalive: true });
  } catch {
    // A integração de registro é opcional e o atendimento continua pelo WhatsApp.
  } finally {
    clearTimeout(prazo);
  }
}

function finalizar(evento) {
  evento.preventDefault();
  if (!carrinho.size || enviando || !aberta() || !$('pedido').reportValidity()) return;
  if (relogioLoja !== diaLoja()) atualizarFaixas();
  atualizarPagamento();
  if ($('finalizar').disabled) return;
  const nome = $('nome').value.trim();
  if (!nome) {
    $('nome').setCustomValidity('Digite seu nome.');
    $('nome').reportValidity();
    return;
  }
  if (!numeroWhatsApp(loja)) {
    $('carrinho-aviso').textContent = 'O WhatsApp da loja ainda precisa ser configurado.';
    return;
  }
  const { linhas, subtotal, desconto, total } = resumo();
  const itens = linhas.map(({ produto, quantidade }) =>
    quantidade + ' × ' + produto.nomeCompleto + ' — ' + moeda(produto.preco * quantidade)).join('\n');
  const retirada = $('retirada').value;
  const pagamento = $('pagamento').value;
  const telefone = telefoneCliente($('whatsapp-cliente').value);
  if (!telefone) {
    $('whatsapp-cliente').setCustomValidity('Informe um WhatsApp válido com DDD.');
    $('whatsapp-cliente').reportValidity();
    return;
  }
  const observacao = $('observacao').value.trim();
  const dados = { itens, total: moeda(total), retirada, pagamento, nome: nome.split(/\s+/)[0] };
  const pedido = { itens: linhas.map(({ produto, quantidade }) => ({
    id: produto.id, nome: produto.nomeCompleto, quantidade, preco: produto.preco / 100
  })), total: total / 100, retirada, pagamento, nome, whatsapp: telefone, cupom };
  const assinatura = JSON.stringify(pedido);
  if (tentativaPedido?.assinatura !== assinatura) tentativaPedido = { assinatura };
  const tentativa = tentativaPedido;
  const freteGratis = retirada === 'Combinar entrega' && loja.FRETE_GRATIS && loja.FRETE_MINIMO > 0 && total >= Math.round(loja.FRETE_MINIMO * 100);
  const mensagem = ['Olá, Paula! Quero confirmar este pedido:', '', itens, '',
    'Subtotal: ' + moeda(subtotal), desconto ? 'Cupom ' + cupom + ': − ' + moeda(desconto) : '',
    'Total dos produtos: ' + dados.total, 'Recebimento: ' + retirada, 'Pagamento: ' + pagamento,
    freteGratis ? 'Frete grátis na entrega combinada' : '', 'Nome: ' + nome,
    'WhatsApp: ' + mascaraWhatsApp(telefone.slice(2)), observacao ? 'Observação: ' + observacao : ''].filter((linha, i) => linha || i === 1 || i === 3).join('\n');
  if (pagamento === 'Pix') {
    if ($('opcao-pix').disabled) return;
    try {
      const sorteio = crypto.getRandomValues(new Uint8Array(10));
      tentativa.txid ??= 'PL' + Array.from(sorteio, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      const txid = tentativa.txid;
      const codigo = gerarCodigoPix({ chave: loja.PIX_CHAVE.trim(), nome: loja.PIX_NOME, cidade: loja.PIX_CIDADE, total, txid });
      $('pix-qr').src = imagemPix(codigo);
      $('pix-total').textContent = dados.total;
      $('pix-codigo').value = codigo;
      $('pix-copia-manual').hidden = true;
      $('pix-copia-aviso').textContent = '';
      $('pix-aviso').textContent = '';
      ajustarQrPix();
      pedido.pix_txid = txid;
      pedidoPix = { dados, pedido, tentativa, mensagem: mensagem + '\nIdentificador Pix: ' + txid + '\nVou anexar o comprovante aqui.' };
      registrarCheckout(pedido, tentativa);
      $('carrinho-conteudo').hidden = true;
      $('carrinho-titulo').hidden = true;
      $('pix-titulo').hidden = false;
      $('pix-pagamento').hidden = false;
      $('carrinho').setAttribute('aria-labelledby', 'pix-titulo');
      $('pix-rolagem').scrollTop = 0;
      $('pix-titulo').focus();
    } catch {
      $('carrinho-aviso').textContent = 'O Pix está indisponível. Escolha outra forma de pagamento.';
    }
    return;
  }
  enviarPedido(dados, mensagem, pedido, tentativa);
}

function registrarCheckout(pedido, tentativa) {
  tentativa.envio ??= conectarFirebase().then(banco => banco.registrarPedido(pedido, tentativa))
    .then(() => true, () => {
      tentativa.envio = null;
      return false;
    });
  return tentativa.envio;
}

async function enviarPedido(dados, mensagem, pedido, tentativa) {
  if (enviando) return;
  enviando = true;
  $('finalizar').disabled = true;
  $('pix-enviar').disabled = true;
  const aviso = $(dados.pagamento === 'Pix' ? 'pix-aviso' : 'carrinho-aviso');
  let prazo;
  try {
    const destino = whatsappLoja(mensagem);
    const formulario = formularioPedido();
    aviso.textContent = 'Preparando pedido para o WhatsApp…';
    await Promise.race([
      Promise.all([registrarCheckout(pedido, tentativa), formulario && registrar(formulario, dados)]),
      new Promise(resolve => { prazo = setTimeout(resolve, 2200); })
    ]);
    contar('finalizar-pedido');
    // Navegar na própria aba evita bloqueio de pop-up depois do envio assíncrono.
    location.assign(destino);
  } finally {
    clearTimeout(prazo);
    enviando = false;
    atualizarPagamento();
    $('pix-enviar').disabled = false;
    aviso.textContent = '';
  }
}

function ajustarQrPix() {
  $('pix-qr-detalhes').open = !telaPixMovel.matches;
}

async function copiarPix() {
  const pedido = pedidoPix;
  const campo = $('pix-codigo');
  const manual = $('pix-copia-manual');
  const aviso = $('pix-copia-aviso');
  try {
    await navigator.clipboard.writeText(campo.value);
  } catch {
    if (pedido !== pedidoPix) return;
    manual.hidden = false;
    campo.focus();
    campo.select();
    let copiado = false;
    try {
      copiado = document.execCommand('copy');
    } catch {
      // A seleção permanece disponível para copiar manualmente.
    }
    if (!copiado) {
      aviso.textContent = 'Código selecionado. Use a opção Copiar do seu dispositivo.';
      return;
    }
    $('pix-copiar').focus();
  }
  if (pedido !== pedidoPix) return;
  manual.hidden = true;
  aviso.textContent = 'Código copiado!';
}

function voltarAoCarrinho() {
  pedidoPix = null;
  $('pix-pagamento').hidden = true;
  $('pix-qr').removeAttribute('src');
  $('pix-codigo').value = '';
  $('pix-titulo').hidden = true;
  $('carrinho-titulo').hidden = false;
  $('carrinho-conteudo').hidden = false;
  $('carrinho').setAttribute('aria-labelledby', 'carrinho-titulo');
}

function abrirCarrinho() {
  if (!aberta() || $('carrinho').open) return;
  if ($('aviso-adicao').contains(document.activeElement)) {
    (origemAviso?.isConnected ? origemAviso : $('abrir-carrinho')).focus({ preventScroll: true });
  }
  fecharAviso();
  atualizarTotais();
  $('carrinho-aviso').textContent = ajustes;
  $('carrinho').showModal();
  $('carrinho-rolagem').scrollTop = 0;
  $('carrinho-titulo').focus();
}

$('categoria').innerHTML = '<option value="">Todas</option>';
$('categorias').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-categoria]');
  if (!botao) return;
  if (botao.dataset.categoria === $('categoria').value) {
    limparFiltros(botao);
    return;
  }
  clearTimeout(esperaBusca);
  $('categoria').value = botao.dataset.categoria;
  montarCatalogo();
  rolarPara('catalogo');
});
$('limpar-filtro').addEventListener('click', () => {
  limparFiltros($('categorias').querySelector('[aria-pressed="true"]') || $('categorias'));
});
$('busca-form').addEventListener('submit', evento => {
  evento.preventDefault();
  clearTimeout(esperaBusca);
  rolarPara('catalogo');
});
$('busca').addEventListener('input', () => {
  clearTimeout(esperaBusca);
  montarCatalogo();
  if (normalizar($('busca').value)) esperaBusca = setTimeout(() => rolarPara('catalogo'), 400);
});
$('categoria').addEventListener('change', () => {
  clearTimeout(esperaBusca);
  montarCatalogo();
  rolarPara($('categoria').value || normalizar($('busca').value) ? 'catalogo' : 'categorias');
});
$('ordem').addEventListener('change', montarCatalogo);
document.querySelector('main').addEventListener('click', evento => {
  const adicionar = evento.target.closest('[data-adicionar]');
  if (adicionar) {
    adicionarProduto(ids.get(adicionar.dataset.adicionar), 1, adicionar);
    return;
  }
  const botao = evento.target.closest('[data-produto]');
  if (botao) {
    fecharAviso();
    abrirProduto(ids.get(botao.dataset.produto), botao);
  }
});
['abrir-carrinho', 'barra-finalizar', 'aviso-ver'].forEach(id => {
  $(id).addEventListener('click', abrirCarrinho);
});
$('aviso-continuar').addEventListener('click', () => {
  fecharAviso();
  (origemAviso?.isConnected ? origemAviso : $('abrir-carrinho')).focus({ preventScroll: true });
});
['pointerenter', 'focusin'].forEach(tipo => {
  $('aviso-adicao').addEventListener(tipo, () => clearTimeout(esperaAviso));
});
['pointerleave', 'focusout'].forEach(tipo => {
  $('aviso-adicao').addEventListener(tipo, () => requestAnimationFrame(programarFechamentoAviso));
});
$('carrinho-continuar').addEventListener('click', () => $('carrinho').close());
const medirBarras = new ResizeObserver(() => {
  document.documentElement.style.setProperty('--altura-topo', document.querySelector('.topo-loja').offsetHeight + 'px');
  document.documentElement.style.setProperty('--altura-barra-carrinho', $('barra-carrinho').offsetHeight + 'px');
});
medirBarras.observe(document.querySelector('.topo-loja'));
medirBarras.observe($('barra-carrinho'));
$('itens').addEventListener('change', evento => {
  const campo = evento.target;
  const produto = ids.get(campo.dataset.quantidade);
  if (!produto) return;
  const valor = campo.valueAsNumber;
  const quantidade = Number.isInteger(valor) ? Math.max(1, Math.min(valor, produto.estoque, MAX_QUANTIDADE)) : carrinho.get(produto.id);
  carrinho.set(produto.id, quantidade);
  campo.value = quantidade;
  salvarCarrinho();
  atualizarTotais();
});
$('itens').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-remover]');
  if (!botao) return;
  const nome = ids.get(botao.dataset.remover).nomeCompleto;
  carrinho.delete(botao.dataset.remover);
  salvarCarrinho();
  montarCarrinho();
  $('carrinho-aviso').textContent = nome + ' removido.';
  ($('itens').querySelector('button') || $('carrinho').querySelector('.fechar button')).focus();
});
$('aplicar-cupom').addEventListener('click', aplicarCupom);
$('cupom').addEventListener('keydown', evento => {
  if (evento.key === 'Enter') {
    evento.preventDefault();
    aplicarCupom();
  }
});
$('nome').addEventListener('input', () => $('nome').setCustomValidity(''));
$('whatsapp-cliente').addEventListener('input', evento => {
  const campo = evento.currentTarget;
  const digitado = campo.value;
  const digitos = digitado.replace(/\D/g, '');
  const formatado = mascaraWhatsApp(digitos.length > 11 && digitos.startsWith('55') ? digitos.slice(2) : digitos);
  campo.setCustomValidity('');
  if (digitado !== formatado) {
    const antes = digitado.slice(0, campo.selectionStart).replace(/\D/g, '').length;
    campo.value = formatado;
    if (antes < digitos.length) {
      let posicao = 0, vistos = 0;
      while (posicao < formatado.length && vistos < antes) if (/\d/.test(formatado[posicao++])) vistos++;
      campo.setSelectionRange(posicao, posicao);
    }
  }
});
$('retirada').addEventListener('change', () => atualizarPagamento());
$('pagamento').addEventListener('change', () => atualizarPagamento());
$('pedido').addEventListener('submit', finalizar);
telaPixMovel.addEventListener('change', ajustarQrPix);
$('pix-copiar').addEventListener('click', copiarPix);
$('pix-enviar').addEventListener('click', () => {
  if (pedidoPix) enviarPedido(pedidoPix.dados, pedidoPix.mensagem, pedidoPix.pedido, pedidoPix.tentativa);
});
$('pix-voltar').addEventListener('click', () => {
  voltarAoCarrinho();
  aplicarAtualizacaoPendente();
  $('finalizar').focus();
});
$('carrinho').addEventListener('close', () => {
  voltarAoCarrinho();
  aplicarAtualizacaoPendente();
  if (document.activeElement === document.body) $('abrir-carrinho').focus({ preventScroll: true });
});
montarCarrinho();
iniciarEstatisticas();
atualizarFaixas();
$('produto-dialog').addEventListener('close', aplicarAtualizacaoPendente);

function aplicarAtualizacaoPendente() {
  if (!catalogoPendente || pedidoPix || $('produto-dialog').open) return;
  const { dados, config } = catalogoPendente;
  catalogoPendente = null;
  aplicarVitrine(dados, config);
}

function aplicarVitrine(dados, config) {
  const primeiraVez = !catalogoAtual;
  const lojaMudou = JSON.stringify(loja) !== JSON.stringify(config);
  const fonteMudou = comparacaoCatalogo(dados) !== comparacaoCatalogo(catalogoAtual || []);
  loja = config;
  configurarContatos({ ...CONFIG, ...loja });
  atualizarFaixas();
  if (!dados || (!primeiraVez && !lojaMudou && !fonteMudou)) return;
  catalogoAtual = dados;
  produtos = loja.KITS_NATAL ? dados : dados.filter(produto => produto.categoria !== categoriaKitNatal);
  const disponiveis = new Set(produtos.map(produto => produto.categoria));
  const nomes = [...categorias.filter(categoria => disponiveis.has(categoria)),
    ...Array.from(disponiveis).filter(categoria => !categorias.includes(categoria))];
  const opcoes = nomes.map(escapar);
  $('categorias').innerHTML = opcoes.map(nome =>
    `<button type="button" data-categoria="${nome}" aria-controls="produtos" aria-pressed="false">${nome}</button>`).join('');
  const categoriaAnterior = $('categoria').value;
  $('categoria').innerHTML = '<option value="">Todas</option>' + opcoes.map(nome => `<option>${nome}</option>`).join('');
  $('categoria').value = disponiveis.has(categoriaAnterior) ? categoriaAnterior : '';
  ids.clear();
  produtos.forEach(produto => ids.set(produto.id, produto));
  if (primeiraVez) {
    restaurarCarrinho();
    const natal = campanhasAtivas(loja).find(({ chave }) => chave === 'NATAL');
    if (!cupom && natal && percentual(natal.codigo)) cupom = natal.codigo;
    $('cupom').value = cupom;
  } else {
    for (const [id, quantidade] of carrinho) {
      const limite = Math.min(quantidade, ids.get(id)?.estoque || 0);
      if (limite === quantidade) continue;
      ajustes = 'Atualizamos seu carrinho conforme o estoque disponível.';
      if (limite) carrinho.set(id, limite);
      else carrinho.delete(id);
    }
  }
  if (!aberta() && $('carrinho').open) $('carrinho').close();
  if ($('carrinho').open) $('carrinho-aviso').textContent = ajustes;
  ['busca', 'categoria', 'ordem'].forEach(id => { $(id).disabled = false; });
  salvarCarrinho();
  montarCarrinho();
  montarDestaques();
  montarCatalogo();
}

function comparacaoCatalogo(dados) {
  return JSON.stringify(dados?.map(p => [p.id, p.nome, p.marca, p.categoria, p.estoque, p.preco, p.precoAntigo,
    p.descricao, p.modo_de_uso, p.destaque, p.ordem_destaque, p.itens_kit, p.foto_url, Boolean(p.foto_firestore)]));
}

const catalogoLocal = carregarCatalogo().then(dados => aplicarVitrine(dados, loja)).catch(() => {
  $('resultado').textContent = 'O catálogo está indisponível no momento.';
  mostrarMensagemDestaques('Os destaques estarão disponíveis quando o catálogo carregar.');
  ['busca', 'categoria', 'ordem'].forEach(id => { $(id).disabled = true; });
  $('categorias').querySelectorAll('button').forEach(botao => { botao.disabled = true; });
});

Promise.all([catalogoLocal, configuracaoRemota(), conectarFirebase().then(banco => banco.lerProdutos()).catch(() => [])])
  .then(([, config, linhas]) => {
    let dados = catalogoAtual;
    if (linhas.length) {
      try {
        dados = normalizarCatalogo(linhas.sort((a, b) => (a.ordem_catalogo ?? Infinity) - (b.ordem_catalogo ?? Infinity)));
      } catch {
        // Dados incompletos no Firestore: mantém o catálogo anterior.
      }
    }
    catalogoPendente = { dados, config: ajustesLoja(config) };
    aplicarAtualizacaoPendente();
  });

setInterval(() => {
  if (relogioLoja === diaLoja() || pedidoPix) return;
  atualizarFaixas();
  if (catalogoAtual) montarDestaques();
  atualizarTotais();
}, 60_000);

