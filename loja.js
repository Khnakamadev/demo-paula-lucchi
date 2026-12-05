const chave = 'paula-lucchi-carrinho-v1';
let produtos = [];
let carrinho = new Map();
let cupom = '';
let ajustes = '';
let enviando = false;
const ids = new Map();
const eventos = [];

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

function imagem(produto) {
  const alternativa = ilustracao(produto.categoria);
  const foto = urlWeb(produto.foto_url, true) || alternativa;
  return `<img class="produto-img" width="320" height="320" alt="${foto === alternativa ? '' : escapar(produto.nome)}" loading="lazy" decoding="async" src="${escapar(foto)}" data-alternativa="${escapar(alternativa)}">`;
}

document.addEventListener('error', evento => {
  const img = evento.target;
  if (!img.dataset?.alternativa || img.src === img.dataset.alternativa) return;
  img.src = img.dataset.alternativa;
  img.alt = '';
}, true);

function precoProduto(produto) {
  const antigo = produto.precoAntigo > produto.preco ? ` <del>${moeda(produto.precoAntigo)}</del>` : '';
  return `<span class="preco">${moeda(produto.preco)}</span>${antigo}`;
}

function cartao(produto) {
  const selo = !produto.estoque ? 'Esgotado' : produto.destaque ? 'Destaque' : '';
  return `<article class="card"><button type="button" data-produto="${escapar(produto.id)}">
    ${imagem(produto)}${selo ? `<span class="selo">${selo}</span>` : ''}
    <span class="produto-nome">${escapar(produto.nome)}</span>${precoProduto(produto)}</button></article>`;
}

function montarCatalogo() {
  const categoria = $('categoria').value;
  const busca = normalizar($('busca').value);
  const ordem = $('ordem').value;
  const visiveis = produtos.filter(produto => (!categoria || categoria === produto.categoria) &&
    normalizar([produto.nome, produto.categoria, produto.descricao].join(' ')).includes(busca));
  if (ordem) visiveis.sort((a, b) => ordem === 'asc' ? a.preco - b.preco : b.preco - a.preco);
  $('produtos').innerHTML = visiveis.map(cartao).join('');
  $('resultado').textContent = visiveis.length ? visiveis.length + (visiveis.length === 1 ? ' produto' : ' produtos') : 'Nenhum produto encontrado.';
  $('categorias').querySelectorAll('button').forEach(botao => {
    botao.setAttribute('aria-pressed', String(botao.dataset.categoria === categoria));
  });
}

function abrirProduto(produto) {
  const saldo = produto.estoque - (carrinho.get(produto.id) || 0);
  const aviso = whatsapp('Olá, Paula! Pode me avisar quando ' + produto.nome + ' voltar ao estoque?');
  let acao;
  if (!produto.estoque) {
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
    <p class="rotulo">${produto.categoria}</p><h2 id="produto-titulo">${escapar(produto.nome)}</h2>
    <p>${escapar(produto.descricao)}</p><p><strong>Modo de uso</strong><br>${escapar(produto.modo_de_uso)}</p>
    <p>${precoProduto(produto)}</p>${acao}</div></div>`;
  $('adicionar')?.addEventListener('submit', evento => {
    evento.preventDefault();
    const quantidade = evento.currentTarget.querySelector('input').valueAsNumber;
    carrinho.set(produto.id, (carrinho.get(produto.id) || 0) + quantidade);
    salvarCarrinho();
    montarCarrinho();
    contar('adicionar-ao-carrinho');
    $('produto-dialog').close();
    $('aviso').textContent = quantidade + ' × ' + produto.nome + ' no carrinho.';
  });
  $('produto-dialog').showModal();
  contar('ver-produto');
}

function percentual(codigo) {
  const cupons = CONFIG.CUPONS || {};
  const valor = Object.hasOwn(cupons, codigo) ? Number(cupons[codigo]) : 0;
  return valor > 0 && valor <= 100 ? valor : 0;
}

function restaurarCarrinho() {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave) || '{}');
    cupom = percentual(salvo.cupom) ? salvo.cupom : '';
    for (const [id, quantidade] of Object.entries(salvo.itens || {})) {
      const limite = ids.get(id)?.estoque || 0;
      if (!Number.isSafeInteger(quantidade) || quantidade < 1) continue;
      if (quantidade > limite) ajustes = 'Atualizamos seu carrinho conforme o estoque disponível.';
      if (limite) carrinho.set(id, Math.min(limite, quantidade));
    }
    salvarCarrinho();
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
  $('contador').textContent = linhas.reduce((soma, linha) => soma + linha.quantidade, 0);
  $('subtotal').textContent = moeda(subtotal);
  $('desconto').textContent = '− ' + moeda(desconto);
  $('linha-desconto').hidden = !desconto;
  $('total').textContent = moeda(total);
}

function montarCarrinho() {
  const { linhas } = resumo();
  $('itens').innerHTML = linhas.length ? linhas.map(({ produto, quantidade }) => {
    const id = escapar(produto.id);
    const nome = escapar(produto.nome);
    return `<div class="item"><strong>${nome}</strong><div>${moeda(produto.preco)} por unidade</div>
      <div class="item-acoes"><input type="number" min="1" max="${produto.estoque}" value="${quantidade}" data-quantidade="${id}" aria-label="Quantidade de ${nome}">
      <button type="button" data-remover="${id}" aria-label="Remover ${nome}">Remover</button></div></div>`;
  }).join('') : '<p>Seu carrinho está vazio.</p>';
  $('pedido').hidden = !linhas.length;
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

async function finalizar(evento) {
  evento.preventDefault();
  if (!carrinho.size || enviando) return;
  const nome = $('nome').value.trim();
  if (!nome) {
    $('nome').setCustomValidity('Digite seu nome.');
    $('nome').reportValidity();
    return;
  }
  if (!numeroWhatsApp()) {
    $('carrinho-aviso').textContent = 'O WhatsApp da loja ainda precisa ser configurado.';
    return;
  }
  const { linhas, subtotal, desconto, total } = resumo();
  const itens = linhas.map(({ produto, quantidade }) =>
    quantidade + ' × ' + produto.nome + ' — ' + moeda(produto.preco * quantidade)).join('\n');
  const retirada = $('retirada').value;
  const pagamento = $('pagamento').value;
  const observacao = $('observacao').value.trim();
  const mensagem = ['Olá, Paula! Quero confirmar este pedido:', '', itens, '',
    'Subtotal: ' + moeda(subtotal), desconto ? 'Cupom ' + cupom + ': − ' + moeda(desconto) : '',
    'Total dos produtos: ' + moeda(total), 'Recebimento: ' + retirada, 'Pagamento: ' + pagamento,
    'Nome: ' + nome, observacao ? 'Observação: ' + observacao : ''].filter((linha, i) => linha || i === 1 || i === 3).join('\n');
  enviando = true;
  $('finalizar').disabled = true;
  const formulario = formularioPedido();
  if (formulario) {
    $('carrinho-aviso').textContent = 'Preparando pedido para o WhatsApp…';
    await registrar(formulario, { itens, total: moeda(total), retirada, pagamento, nome: nome.split(/\s+/)[0] });
  }
  contar('finalizar-pedido');
  // Navegar na própria aba evita bloqueio de pop-up depois do envio assíncrono.
  location.assign(whatsapp(mensagem));
  enviando = false;
  $('finalizar').disabled = false;
  $('carrinho-aviso').textContent = '';
}

$('categorias').innerHTML = categorias.map(categoria => `<button type="button" data-categoria="${categoria}" aria-pressed="false">${categoria}</button>`).join('');
$('categoria').innerHTML = '<option value="">Todas</option>' + categorias.map(categoria => `<option>${categoria}</option>`).join('');
$('categorias').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-categoria]');
  if (!botao) return;
  $('categoria').value = botao.dataset.categoria;
  montarCatalogo();
  location.hash = 'catalogo';
});
$('busca-form').addEventListener('submit', evento => {
  evento.preventDefault();
  location.hash = 'catalogo';
});
$('busca').addEventListener('input', montarCatalogo);
$('categoria').addEventListener('change', montarCatalogo);
$('ordem').addEventListener('change', montarCatalogo);
document.querySelector('main').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-produto]');
  if (botao) abrirProduto(ids.get(botao.dataset.produto));
});
$('abrir-carrinho').addEventListener('click', () => {
  $('carrinho-aviso').textContent = ajustes;
  $('carrinho').showModal();
});
$('itens').addEventListener('change', evento => {
  const campo = evento.target;
  const produto = ids.get(campo.dataset.quantidade);
  if (!produto) return;
  const valor = campo.valueAsNumber;
  const quantidade = Number.isInteger(valor) ? Math.max(1, Math.min(valor, produto.estoque)) : carrinho.get(produto.id);
  carrinho.set(produto.id, quantidade);
  campo.value = quantidade;
  salvarCarrinho();
  atualizarTotais();
});
$('itens').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-remover]');
  if (!botao) return;
  const nome = ids.get(botao.dataset.remover).nome;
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
$('pedido').addEventListener('submit', finalizar);
montarCarrinho();
iniciarEstatisticas();

carregarCatalogo().then(dados => {
  produtos = dados;
  produtos.forEach(produto => ids.set(produto.id, produto));
  restaurarCarrinho();
  $('cupom').value = cupom;
  montarCarrinho();
  $('destaques').innerHTML = produtos.filter(produto => produto.destaque).map(cartao).join('') || '<p>Nenhum destaque no momento.</p>';
  montarCatalogo();
}).catch(() => {
  $('resultado').textContent = 'O catálogo está indisponível no momento.';
  $('destaques').textContent = 'Os destaques estarão disponíveis quando o catálogo carregar.';
  ['busca', 'categoria', 'ordem'].forEach(id => { $(id).disabled = true; });
  $('categorias').querySelectorAll('button').forEach(botao => { botao.disabled = true; });
});

