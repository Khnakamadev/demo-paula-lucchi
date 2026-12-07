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
const chavePix = CONFIG.PIX_CHAVE.trim();
const telaPixMovel = matchMedia('(max-width: 768px), (any-pointer: coarse)');
const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
const ids = new Map();
const eventos = [];
const fotosNatal = new Set(['absolut-mascara-500g', 'pro-leavein-150ml', 'dark-shampoo-1l', 'dark-cond-1l']);
const cupomNatal = String(CONFIG.NATAL_CUPOM ?? '').trim().toUpperCase();
const cupons = { ...CONFIG.CUPONS };
if (cupomNatal) delete cupons[cupomNatal];

function iniciarNatal() {
  if (!CONFIG.NATAL) return;

  const dia = 86_400_000;
  const dataLimite = CONFIG.NATAL_DATA_LIMITE;
  const limite = Date.parse(dataLimite + 'T00:00:00Z');
  if (!Number.isFinite(limite) || new Date(limite).toISOString().slice(0, 10) !== dataLimite) return;

  const dataLocal = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const faixa = $('faixa-natal');
  const data = $('natal-data');
  const oferta = $('natal-oferta');
  data.dateTime = dataLimite;
  data.textContent = dataLimite.slice(5).split('-').reverse().join('/');

  function atualizarFaixa() {
    const hoje = Date.parse(dataLocal.format(new Date()) + 'T00:00:00Z');
    const dias = (limite - hoje) / dia;
    faixa.hidden = dias < 0;
    if (faixa.hidden) {
      if (cupomNatal) delete cupons[cupomNatal];
      if (cupomNatal && cupom === cupomNatal) {
        cupom = '';
        $('cupom').value = '';
        $('cupom-aviso').textContent = 'O cupom de Natal expirou.';
        salvarCarrinho();
        montarCarrinho();
      }
      return false;
    }

    $('natal-contagem').textContent = dias === 0 ? 'Último dia' : dias === 1 ? 'Falta 1 dia' : 'Faltam ' + dias + ' dias';
    if (cupomNatal) cupons[cupomNatal] = CONFIG.NATAL_DESCONTO;
    const desconto = percentual(cupomNatal);
    oferta.hidden = !desconto;
    if (desconto) oferta.textContent = 'Use o cupom ' + cupomNatal + ' e ganhe ' + desconto.toLocaleString('pt-BR') + '% off';
    return true;
  }

  if (atualizarFaixa()) {
    const relogio = setInterval(() => {
      if (!atualizarFaixa()) clearInterval(relogio);
    }, 60_000);
  }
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
  return `<img class="produto-img" width="${tamanho}" height="${tamanho}" alt="${alt}" loading="${miniatura ? 'eager' : 'lazy'}" decoding="async" src="${escapar(foto)}" data-alternativa="${escapar(alternativa)}"${natal ? ` data-foto-catalogo="${escapar(fotoCatalogo)}"` : ''}>`;
}

document.addEventListener('error', evento => {
  const img = evento.target;
  if (!img.dataset?.alternativa || img.src === img.dataset.alternativa) return;
  if (img.dataset.fotoCatalogo && img.dataset.fotoCatalogo !== img.dataset.alternativa) {
    img.src = img.dataset.fotoCatalogo;
    delete img.dataset.fotoCatalogo;
    return;
  }
  img.src = img.dataset.alternativa;
  img.alt = '';
}, true);

function precoProduto(produto) {
  const antigo = produto.precoAntigo > produto.preco ? ` <del>${moeda(produto.precoAntigo)}</del>` : '';
  return `<span class="preco">${moeda(produto.preco)}</span>${antigo}`;
}

function botaoAdicionar(produto, id, nome) {
  return produto.estoque ? `<button class="adicionar-direto" type="button" data-adicionar="${id}"
    aria-label="Adicionar ${nome}" aria-disabled="${saldoProduto(produto) <= 0}">+ Adicionar</button>` : '';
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

function cartaoDestaque(produto, indice) {
  const id = escapar(produto.id);
  const nome = escapar(produto.nome);
  const numero = String(indice + 1).padStart(2, '0');
  const [primeiraFrase, segundaFrase] = String(produto.descricao ?? '').trim().split(/(?<=[.!?])\s+/);
  const beneficio = segundaFrase || primeiraFrase;
  return `<li class="destaque-card">
    <button class="destaque-detalhes" type="button" data-produto="${id}" aria-label="Ver detalhes de ${nome}">
      <span class="destaque-foto">${imagem(produto, false, CONFIG.NATAL && fotosNatal.has(produto.id))}<span class="destaque-numero" aria-hidden="true">${numero}</span></span>
      ${produto.marca ? `<span class="destaque-marca">${escapar(produto.marca)}</span>` : ''}
      <span class="destaque-nome">${nome}</span>
    </button>
    ${beneficio ? `<p class="destaque-beneficio">${escapar(beneficio)}</p>` : ''}
    <p class="destaque-preco">${precoProduto(produto)}</p>
    ${botaoAdicionar(produto, id, nome) || '<span class="destaque-esgotado">Esgotado</span>'}
  </li>`;
}

function mostrarMensagemDestaques(mensagem) {
  $('destaques-mensagem').textContent = mensagem;
  $('destaques-mensagem').hidden = false;
}

function montarDestaques() {
  const destaques = produtos.filter(produto => produto.destaque)
    .sort((a, b) => a.ordem_destaque - b.ordem_destaque).slice(0, 4);
  if (!destaques.length) {
    mostrarMensagemDestaques('Nenhum destaque no momento.');
    return;
  }

  const lista = $('destaques');
  lista.innerHTML = destaques.map(cartaoDestaque).join('');
  lista.hidden = false;
  if (destaques.length === 1) return;

  const pontos = $('destaques-pontos');
  pontos.innerHTML = destaques.map((produto, indice) =>
    `<button type="button" aria-controls="destaques" aria-label="Mostrar destaque ${indice + 1}: ${escapar(produto.nome)}"></button>`).join('');
  pontos.hidden = false;

  const botoes = [...pontos.children];
  const cartoes = [...lista.children];
  let ativo = 0;
  botoes[ativo].setAttribute('aria-current', 'true');
  const posicao = indice => cartoes[indice].offsetLeft - cartoes[0].offsetLeft;

  botoes.forEach((botao, indice) => botao.addEventListener('click', () => {
    lista.scrollLeft = posicao(indice);
  }));
  lista.addEventListener('scroll', () => {
    if (!lista.clientWidth) return;
    const passo = posicao(1);
    const indice = Math.max(0, Math.min(botoes.length - 1, Math.round(lista.scrollLeft / passo)));
    if (indice === ativo) return;
    botoes[ativo].removeAttribute('aria-current');
    ativo = indice;
    botoes[ativo].setAttribute('aria-current', 'true');
  }, { passive: true });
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
  const saldo = saldoProduto(produto);
  const aviso = whatsapp('Olá, Paula! Pode me avisar quando ' + produto.nomeCompleto + ' voltar ao estoque?');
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
  contar('ver-produto');
}

function saldoProduto(produto) {
  return produto.estoque - (carrinho.get(produto.id) || 0);
}

function adicionarProduto(produto, quantidade, origem) {
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > saldoProduto(produto)) return;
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
  $('barra-carrinho').hidden = !quantidade;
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
  const entrega = $('retirada').value === 'Combinar entrega';
  const possuiPix = Boolean(chavePix);
  $('opcao-pix').hidden = !possuiPix;
  $('opcao-pix').disabled = !possuiPix || entrega || total <= 0;
  $('opcao-retirada').disabled = entrega;
  const pagamento = $('pagamento');
  if (pagamento.selectedOptions[0]?.disabled) pagamento.selectedIndex = 0;
  const pix = pagamento.value === 'Pix';
  $('finalizar').textContent = pix ? 'Finalizar com Pix' : 'Finalizar pelo WhatsApp';
  $('pagamento-aviso').textContent = pix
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
}

function montarCarrinho() {
  const { linhas } = resumo();
  $('itens').innerHTML = linhas.length ? linhas.map(({ produto, quantidade }) => {
    const id = escapar(produto.id);
    const nome = escapar(produto.nomeCompleto);
    return `<div class="item"><strong>${nome}</strong><div>${moeda(produto.preco)} por unidade</div>
      <div class="item-acoes"><input type="number" min="1" max="${produto.estoque}" value="${quantidade}" data-quantidade="${id}" aria-label="Quantidade de ${nome}">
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
    quantidade + ' × ' + produto.nomeCompleto + ' — ' + moeda(produto.preco * quantidade)).join('\n');
  const retirada = $('retirada').value;
  const pagamento = $('pagamento').value;
  const observacao = $('observacao').value.trim();
  const dados = { itens, total: moeda(total), retirada, pagamento, nome: nome.split(/\s+/)[0] };
  const mensagem = ['Olá, Paula! Quero confirmar este pedido:', '', itens, '',
    'Subtotal: ' + moeda(subtotal), desconto ? 'Cupom ' + cupom + ': − ' + moeda(desconto) : '',
    'Total dos produtos: ' + dados.total, 'Recebimento: ' + retirada, 'Pagamento: ' + pagamento,
    'Nome: ' + nome, observacao ? 'Observação: ' + observacao : ''].filter((linha, i) => linha || i === 1 || i === 3).join('\n');
  if (pagamento === 'Pix') {
    if ($('opcao-pix').disabled) return;
    try {
      const sorteio = crypto.getRandomValues(new Uint8Array(10));
      const txid = 'PL' + Array.from(sorteio, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      const codigo = gerarCodigoPix({ chave: chavePix, nome: CONFIG.PIX_NOME, cidade: CONFIG.PIX_CIDADE, total, txid });
      $('pix-qr').src = imagemPix(codigo);
      $('pix-total').textContent = dados.total;
      $('pix-codigo').value = codigo;
      $('pix-copia-manual').hidden = true;
      $('pix-copia-aviso').textContent = '';
      $('pix-aviso').textContent = '';
      ajustarQrPix();
      pedidoPix = { dados, mensagem: mensagem + '\nIdentificador Pix: ' + txid + '\nVou anexar o comprovante aqui.' };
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
  enviarPedido(dados, mensagem);
}

async function enviarPedido(dados, mensagem) {
  if (enviando) return;
  enviando = true;
  $('finalizar').disabled = true;
  $('pix-enviar').disabled = true;
  const aviso = $(dados.pagamento === 'Pix' ? 'pix-aviso' : 'carrinho-aviso');
  try {
    const formulario = formularioPedido();
    if (formulario) {
      aviso.textContent = 'Preparando pedido para o WhatsApp…';
      await registrar(formulario, dados);
    }
    contar('finalizar-pedido');
    // Navegar na própria aba evita bloqueio de pop-up depois do envio assíncrono.
    location.assign(whatsapp(mensagem));
  } finally {
    enviando = false;
    $('finalizar').disabled = false;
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
  const quantidade = Number.isInteger(valor) ? Math.max(1, Math.min(valor, produto.estoque)) : carrinho.get(produto.id);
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
$('retirada').addEventListener('change', () => atualizarPagamento());
$('pagamento').addEventListener('change', () => atualizarPagamento());
$('pedido').addEventListener('submit', finalizar);
telaPixMovel.addEventListener('change', ajustarQrPix);
$('pix-copiar').addEventListener('click', copiarPix);
$('pix-enviar').addEventListener('click', () => {
  if (pedidoPix) enviarPedido(pedidoPix.dados, pedidoPix.mensagem);
});
$('pix-voltar').addEventListener('click', () => {
  voltarAoCarrinho();
  $('finalizar').focus();
});
$('carrinho').addEventListener('close', () => {
  voltarAoCarrinho();
  if (document.activeElement === document.body) $('abrir-carrinho').focus({ preventScroll: true });
});
montarCarrinho();
iniciarEstatisticas();
iniciarNatal();

carregarCatalogo().then(dados => {
  produtos = CONFIG.NATAL ? dados : dados.filter(produto => produto.categoria !== categoriaKitNatal);
  const disponiveis = new Set(produtos.map(produto => produto.categoria));
  const nomes = [...categorias.filter(categoria => disponiveis.has(categoria)),
    ...Array.from(disponiveis).filter(categoria => !categorias.includes(categoria))];
  const opcoes = nomes.map(escapar);
  $('categorias').innerHTML = opcoes.map(nome =>
    `<button type="button" data-categoria="${nome}" aria-controls="produtos" aria-pressed="false">${nome}</button>`).join('');
  $('categoria').insertAdjacentHTML('beforeend', opcoes.map(nome => `<option>${nome}</option>`).join(''));
  produtos.forEach(produto => ids.set(produto.id, produto));
  restaurarCarrinho();
  if (!cupom && percentual(cupomNatal)) cupom = cupomNatal;
  $('cupom').value = cupom;
  salvarCarrinho();
  montarCarrinho();
  montarDestaques();
  montarCatalogo();
}).catch(() => {
  $('resultado').textContent = 'O catálogo está indisponível no momento.';
  mostrarMensagemDestaques('Os destaques estarão disponíveis quando o catálogo carregar.');
  ['busca', 'categoria', 'ordem'].forEach(id => { $(id).disabled = true; });
  $('categorias').querySelectorAll('button').forEach(botao => { botao.disabled = true; });
});

