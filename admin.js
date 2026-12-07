const ADMIN_UID = '2uHXSZW5xfM7YVcXyNEKpIXCivK2';
const SEM_DADOS = 'Ainda não há dados para mostrar.';
let banco, autenticacao, auth;
let sessao = 0;
let administradora = false;
let ocupado = false;
let pedidos = [], inventario = [], estatisticas;
let lojaAlterada = false;
let revisaoLoja = 0;
let editor, novaFoto, preparoFoto;

function aviso(alvo, texto = '', erro = false) {
  const elemento = $(alvo);
  elemento.textContent = texto;
  elemento.dataset.erro = erro;
  elemento.hidden = !texto;
}

function erroFirebase(erro) {
  const mensagens = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'Confira o endereço de e-mail.',
    'auth/user-disabled': 'Esta conta está desativada.',
    'auth/too-many-requests': 'Foram feitas muitas tentativas. Tente novamente mais tarde.',
    'auth/network-request-failed': 'Falha de conexão. Confira a internet e tente novamente.',
    'auth/operation-not-allowed': 'O acesso por e-mail e senha precisa estar ativado no Firebase.',
    'auth/unauthorized-domain': 'Este endereço do painel precisa ser autorizado no Firebase Authentication.',
    'permission-denied': 'O Firebase recusou o acesso. Confira se as regras da loja estão publicadas.',
    unavailable: 'Banco indisponível. Confira a internet e tente novamente.'
  };
  return mensagens[erro.code] || (erro.code ? 'Não foi possível concluir. Tente novamente.' : erro.message);
}

function alternarLogin(habilitar) {
  ['entrar', 'redefinir'].forEach(id => { $(id).disabled = !habilitar; });
}

async function iniciarPainel() {
  try {
    [banco, autenticacao] = await Promise.all([
      conectarFirebase(), import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js')
    ]);
    auth = autenticacao.initializeAuth(banco.app, { persistence: autenticacao.browserSessionPersistence });
    autenticacao.onAuthStateChanged(auth, usuario => {
      sessao++;
      administradora = usuario?.uid === ADMIN_UID;
      ocupado = false;
      $('atualizar-painel').disabled = false;
      $('entrada-painel').hidden = administradora;
      $('area-painel').hidden = !administradora;
      $('sair').hidden = !usuario;
      alternarLogin(true);
      if (administradora) {
        $('login').reset();
        carregarPainel();
      } else {
        apagarDadosDaTela();
        aviso('login-retorno', usuario ? 'Sem permissão. Entre com a conta da administradora.' : '', Boolean(usuario));
      }
    });
  } catch {
    aviso('login-retorno', 'O Firebase está indisponível. Confira a internet e recarregue a página.', true);
  }
}

$('login').addEventListener('submit', async evento => {
  evento.preventDefault();
  if (!auth || $('entrar').disabled) return;
  alternarLogin(false);
  aviso('login-retorno', 'Entrando…');
  try {
    await autenticacao.signInWithEmailAndPassword(auth, $('login-email').value.trim(), $('login-senha').value);
    $('login-senha').value = '';
  } catch (erro) {
    aviso('login-retorno', erroFirebase(erro), true);
  } finally {
    alternarLogin(true);
  }
});

$('redefinir').addEventListener('click', async () => {
  if (!auth) return;
  const email = $('login-email');
  if (!email.reportValidity()) return;
  alternarLogin(false);
  try {
    await autenticacao.sendPasswordResetEmail(auth, email.value.trim());
    aviso('login-retorno', 'Se o e-mail estiver cadastrado, você receberá o link para trocar a senha.');
  } catch (erro) {
    aviso('login-retorno', erro.code === 'auth/user-not-found' ? 'Se o e-mail estiver cadastrado, você receberá o link para trocar a senha.' : erroFirebase(erro), erro.code !== 'auth/user-not-found');
  } finally {
    alternarLogin(true);
  }
});

$('sair').addEventListener('click', async () => {
  try {
    await autenticacao.signOut(auth);
  } catch (erro) {
    aviso(administradora ? 'painel-retorno' : 'login-retorno', erroFirebase(erro), true);
  }
});

function apagarDadosDaTela() {
  pedidos = [];
  inventario = [];
  estatisticas = null;
  lojaAlterada = false;
  fotosEmMemoria.clear();
  $('painel-paginas').hidden = true;
  if ($('editor-produto').open) $('editor-produto').close();
  ['lista-pedidos', 'lista-clientes', 'lista-produtos', 'indicadores', 'grafico-vendas', 'estoque-baixo', 'mais-vendidos', 'lista-cupons', 'campos-loja'].forEach(id => $(id).replaceChildren());
  ['painel-retorno', 'loja-retorno', 'produto-retorno'].forEach(id => aviso(id));
}

async function lerPainel(sessaoAtual) {
  const [novosPedidos, produtos, config] = await Promise.all([banco.lerPedidos(), banco.lerProdutos(), banco.lerConfig()]);
  if (sessaoAtual !== sessao) return;
  pedidos = novosPedidos;
  inventario = produtos;
  estatisticas = calcularPainel(pedidos);
  if (!lojaAlterada) montarLoja(ajustesLoja(config));
  renderizarPainel();
  $('painel-paginas').hidden = false;
}

async function carregarPainel() {
  if (!administradora || ocupado) return;
  const sessaoAtual = sessao;
  ocupado = $('atualizar-painel').disabled = true;
  aviso('painel-retorno', 'Atualizando dados…');
  try {
    await lerPainel(sessaoAtual);
    if (sessaoAtual === sessao) aviso('painel-retorno');
  } catch (erro) {
    if (sessaoAtual === sessao) aviso('painel-retorno', erroFirebase(erro), true);
  } finally {
    if (sessaoAtual === sessao) ocupado = $('atualizar-painel').disabled = false;
  }
}

async function salvarNoPainel(botao, trabalho, retorno = 'painel-retorno', aoSalvar) {
  if (!administradora || ocupado) return;
  const sessaoAtual = sessao;
  ocupado = botao.disabled = $('atualizar-painel').disabled = true;
  aviso(retorno, 'Salvando…');
  try {
    await trabalho();
    if (sessaoAtual !== sessao) return;
    aoSalvar?.();
    await lerPainel(sessaoAtual).catch(() => {
      if (sessaoAtual === sessao) aviso('painel-retorno', 'Salvo! Toque em Atualizar dados para atualizar a lista.', true);
    });
    if (sessaoAtual === sessao && !($('painel-retorno').dataset.erro === 'true' && retorno === 'painel-retorno')) aviso(retorno, 'Salvo!');
  } catch (erro) {
    if (sessaoAtual === sessao) aviso(retorno, erroFirebase(erro), true);
  } finally {
    botao.disabled = false;
    if (sessaoAtual === sessao) ocupado = $('atualizar-painel').disabled = false;
  }
}

$('atualizar-painel').addEventListener('click', carregarPainel);
document.querySelector('.painel-abas').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-aba]');
  if (!botao) return;
  for (const item of evento.currentTarget.querySelectorAll('[data-aba]')) {
    if (item === botao) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
    $('aba-' + item.dataset.aba).hidden = item !== botao;
  }
  window.scrollTo(0, 0);
});

const reais = valor => moeda(Math.round((Number(valor) || 0) * 100));
const dataCompleta = data => data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const textoVazio = mensagem => `<p class="painel-cartao">${mensagem}</p>`;
const produtosVisiveis = () => inventario.filter(produto => !produto.excluido);

function mostrarInicio() {
  const { dias, hoje, semana, mes, novos, top } = estatisticas;
  const maximo = Math.max(1, ...dias.map(dia => dia.total));
  $('indicadores').innerHTML = [['Hoje', moeda(hoje)], ['Últimos 7 dias', moeda(semana)], ['Este mês', moeda(mes)], ['Pedidos novos', novos]]
    .map(([rotulo, valor]) => `<div class="painel-cartao"><span>${rotulo}</span><strong>${valor}</strong></div>`).join('');
  $('grafico-vendas').innerHTML = `<ol class="painel-grafico" aria-hidden="true">${dias.map(({ dia, total }) =>
    `<li title="${dataCurta(dia)} · ${moeda(total)}"><div class="grafico-coluna"><span style="height:${100 * total / maximo}%"></span></div><span>${dia.slice(8)}</span></li>`).join('')}</ol>
    <details><summary>Ver totais por dia</summary><ul class="grafico-dados">${dias.map(({ dia, total }) => `<li>${dataCurta(dia).slice(0, 5)} · ${moeda(total)}</li>`).join('')}</ul></details>`;
  const baixos = produtosVisiveis().filter(produto => produto.estoque <= 2)
    .sort((a, b) => a.estoque - b.estoque);
  $('estoque-baixo').innerHTML = baixos.length ? `<ul>${baixos.map(produto => `<li>${escapar(produto.nome)} · ${produto.estoque} un.</li>`).join('')}</ul>` : '<p>Nenhum produto com estoque de até 2 unidades.</p>';
  $('mais-vendidos').innerHTML = top.length ? `<ol>${top.map(produto => `<li>${escapar(produto.nome)} · ${produto.unidades} un.</li>`).join('')}</ol>` : `<p>${SEM_DADOS}</p>`;
}

function contatoCliente(telefone, mensagem, texto = 'Chamar no WhatsApp') {
  const numero = telefoneCliente(telefone);
  return numero ? `<a class="botao" href="https://wa.me/${numero}?text=${escapar(encodeURIComponent(mensagem))}" target="_blank" rel="noopener noreferrer">${texto}</a>` : '';
}

function mostraPedidos() {
  const filtro = $('filtrar-pedidos').value;
  const lista = pedidos.filter(pedido => !filtro || pedido.status === filtro);
  $('lista-pedidos').innerHTML = lista.length ? lista.map(pedido => {
    const id = escapar(pedido.id);
    const status = STATUS_PEDIDO[pedido.status] || 'Situação desconhecida';
    const opcoes = Object.entries(STATUS_PEDIDO).filter(([valor]) =>
      valor !== pedido.status && (valor !== 'novo' || pedido.status === 'cancelado'));
    const itens = Array.isArray(pedido.itens) ? pedido.itens : [];
    return `<article class="painel-cartao"><div class="painel-linha"><strong>${escapar(pedido.nome)}</strong><span class="painel-etiqueta">${status}</span></div>
      <p class="painel-meta">${dataCompleta(dataPedido(pedido))} · ${mascaraWhatsApp(telefoneCliente(pedido.whatsapp).slice(2))}</p>
      <p><strong>${reais(pedido.total)}</strong> · ${escapar(pedido.pagamento)} · ${escapar(pedido.retirada)}</p>
      ${pedido.cupom ? `<p>Cupom ${escapar(pedido.cupom)}</p>` : ''}${pedido.pix_txid ? `<p>Identificador Pix ${escapar(pedido.pix_txid)}</p>` : ''}
      <details><summary>Ver itens do pedido</summary><ul>${itens.map(item =>
        `<li>${escapar(item?.quantidade)} × ${escapar(item?.nome)} · ${reais(item?.preco)} por unidade</li>`).join('')}</ul></details>
      <div class="painel-acoes"><form data-pedido="${id}"><label>Mudar situação <select required name="status"><option value="">Selecione</option>${opcoes.map(([valor, nome]) =>
        `<option value="${valor}">${nome}</option>`).join('')}</select></label><button type="submit">Aplicar situação</button></form>
      ${contatoCliente(pedido.whatsapp, `Olá, ${pedido.nome}! Aqui é a Paula. Estou entrando em contato sobre seu pedido de ${reais(pedido.total)}.`)}
      <button type="button" class="acao-apagar" data-apagar-pedido="${id}">Excluir registro</button></div></article>`;
  }).join('') : textoVazio('Nenhum pedido com esta situação.');
}

$('filtrar-pedidos').innerHTML = '<option value="">Todas as situações</option>' + Object.entries(STATUS_PEDIDO)
  .map(([id, nome]) => `<option value="${id}">${nome}</option>`).join('');
$('filtrar-pedidos').addEventListener('change', mostraPedidos);
$('lista-pedidos').addEventListener('submit', evento => {
  evento.preventDefault();
  const pedido = pedidos.find(item => item.id === evento.target.dataset.pedido);
  if (!pedido || !evento.submitter || ocupado) return;
  const status = evento.target.elements.status.value;
  if (status === 'cancelado' && !confirm('Cancelar este pedido? Se o estoque já foi baixado, as unidades serão devolvidas.')) return;
  if (mudancaEstoque(pedido, status) < 0 && !confirm('Confirme os itens, os valores e o pagamento. Aplicar esta situação e baixar o estoque?')) return;
  salvarNoPainel(evento.submitter, () => banco.mudarStatus(pedido.id, status, pedido.status));
});
$('lista-pedidos').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-apagar-pedido]');
  if (!botao || ocupado || !confirm('Excluir o registro e os dados pessoais deste pedido? O estoque não será alterado.')) return;
  salvarNoPainel(botao, () => banco.apagarPedido(botao.dataset.apagarPedido));
});

function mostraClientes() {
  const busca = normalizar($('buscar-clientes').value);
  const digitos = busca.replace(/\D/g, '');
  const clientes = (estatisticas?.clientes || []).filter(cliente => normalizar(cliente.nome).includes(busca) || (digitos && cliente.telefone.includes(digitos)));
  $('lista-clientes').innerHTML = clientes.length ? clientes.map(cliente => `<article class="painel-cartao">
    <div class="painel-linha"><strong>${escapar(cliente.nome)}</strong><span class="painel-etiqueta">${cliente.pedidos} ${cliente.pedidos === 1 ? 'pedido' : 'pedidos'}</span></div>
    <p>${mascaraWhatsApp(cliente.telefone.slice(2))} · ${moeda(cliente.gasto)} em compras</p>
    <p class="painel-meta">Último pedido em ${dataCompleta(cliente.ultimo)}</p>
    <div class="painel-acoes">${contatoCliente(cliente.telefone, `Olá, ${cliente.nome}! Aqui é a Paula, da loja Paula Lucchi.`)}</div></article>`).join('') : textoVazio('Nenhum cliente encontrado.');
}
$('buscar-clientes').addEventListener('input', mostraClientes);

function exportar(tipo) {
  let linhas;
  if (tipo === 'clientes') {
    linhas = [['Nome', 'WhatsApp', 'Pedidos', 'Total em pedidos', 'Último pedido'], ...estatisticas.clientes.map(cliente =>
      [cliente.nome, mascaraWhatsApp(cliente.telefone.slice(2)), cliente.pedidos, moeda(cliente.gasto), dataCompleta(cliente.ultimo)])];
  } else {
    linhas = [['Código', 'Data', 'Nome', 'WhatsApp', 'Itens', 'Total', 'Pagamento', 'Recebimento', 'Situação', 'Cupom', 'Identificador Pix'], ...pedidos.map(pedido =>
      [pedido.id, dataCompleta(dataPedido(pedido)), pedido.nome, mascaraWhatsApp(telefoneCliente(pedido.whatsapp).slice(2)),
        (Array.isArray(pedido.itens) ? pedido.itens : []).map(item => `${item?.quantidade} × ${item?.nome}`).join(' | '), reais(pedido.total), pedido.pagamento,
        pedido.retirada, STATUS_PEDIDO[pedido.status], pedido.cupom, pedido.pix_txid])];
  }
  const url = URL.createObjectURL(new Blob([textoCsv(linhas)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `paula-lucchi-${tipo}-${diaLoja()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.querySelectorAll('[data-exportar]').forEach(botao => botao.addEventListener('click', () => exportar(botao.dataset.exportar)));

function imgProduto(produto) {
  const foto = urlWeb(produto.foto_url, true) || ilustracao(produto.categoria || 'Produto');
  return `<img src="${escapar(foto)}" width="66" height="66" alt="" loading="lazy"${produto.foto_firestore ? ` data-foto-firestore="${escapar(produto.id)}"` : ''}>`;
}

function mostraProdutos() {
  const busca = normalizar($('buscar-produtos').value);
  const lista = produtosVisiveis().filter(produto => normalizar([produto.nome, produto.marca, produto.categoria, produto.id].join(' ')).includes(busca));
  $('importar-produtos').hidden = inventario.length !== 0;
  $('lista-produtos').innerHTML = lista.length ? lista.map(produto => {
    const id = escapar(produto.id);
    const destaque = produto.destaque === true || produto.destaque === 'sim';
    return `<article class="painel-cartao" data-id-produto="${id}"><div class="painel-item">${imgProduto(produto)}<div>
      <h3>${escapar(produto.nome)}</h3><p class="painel-meta">${escapar(produto.marca)} · ${escapar(produto.categoria)}</p>
      <p><strong>${reais(produto.preco)}</strong> · ${produto.estoque} em estoque</p>
      ${destaque && produto.ordem_destaque ? `<p class="painel-meta">Destaque na posição ${escapar(produto.ordem_destaque)}</p>` : ''}
      <p class="painel-meta">Código <code>${id}</code></p></div></div>
      <div class="painel-acoes"><button type="button" data-produto-acao="menos" ${produto.estoque <= 0 ? 'disabled' : ''}>− Estoque</button>
      <button type="button" data-produto-acao="mais" ${produto.estoque >= MAX_QUANTIDADE ? 'disabled' : ''}>+ Estoque</button>
      <button type="button" data-produto-acao="ativo" aria-pressed="${produto.ativo !== false}">${produto.ativo === false ? 'Exibir na loja' : 'Ocultar da loja'}</button>
      <button type="button" data-produto-acao="destaque" class="estrela" aria-pressed="${destaque}">${destaque ? '★ Destaque' : '☆ Destaque'}</button>
      <button type="button" data-produto-acao="editar">Editar</button><button type="button" class="acao-apagar" data-produto-acao="apagar">Apagar</button></div></article>`;
  }).join('') : textoVazio(inventario.length ? 'Nenhum produto encontrado.' : 'O catálogo do painel está vazio. Importe os produtos atuais para começar.');
  observarFotos($('lista-produtos'));
}

$('buscar-produtos').addEventListener('input', mostraProdutos);
$('lista-produtos').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-produto-acao]');
  if (!botao || ocupado) return;
  const produto = inventario.find(item => item.id === botao.closest('[data-id-produto]').dataset.idProduto);
  const acao = botao.dataset.produtoAcao;
  if (acao === 'editar') return abrirEditor(produto);
  if (acao === 'apagar') {
    if (!confirm(`Apagar “${produto.nome}” do catálogo?`)) return;
    salvarNoPainel(botao, async () => {
      await banco.apagarProduto(produto.id);
      fotosEmMemoria.delete(produto.id);
    });
    return;
  }
  const alteracoes = {
    menos: atual => ({ estoque: Math.max(0, atual.estoque - 1) }),
    mais: atual => ({ estoque: Math.min(MAX_QUANTIDADE, atual.estoque + 1) }),
    ativo: atual => ({ ativo: atual.ativo === false }),
    destaque: atual => ({ destaque: atual.destaque === true || atual.destaque === 'sim' ? 'nao' : 'sim' })
  };
  salvarNoPainel(botao, () => banco.alterarProduto(produto.id, alteracoes[acao]));
});

$('importar-produtos').addEventListener('click', evento => salvarNoPainel(evento.currentTarget, async () => {
  const dados = await lerCatalogoLocal(true);
  normalizarCatalogo(dados);
  await banco.importarCatalogo(dados.map((produto, ordem_catalogo) => ({ ...produto, ordem_catalogo })));
}));

function renderizarPainel() {
  mostrarInicio();
  mostraPedidos();
  mostraProdutos();
  mostraClientes();
}

function abrirEditor(produto) {
  const form = $('form-produto');
  form.reset();
  editor = produto || { estoque: 0, ativo: true, itens_kit: [] };
  novaFoto = undefined;
  preparoFoto = null;
  $('titulo-editor').textContent = produto ? 'Editar produto' : 'Novo produto';
  $('editor-categorias').innerHTML = [...new Set([...categorias, ...produtosVisiveis().map(item => item.categoria)])]
    .map(categoria => `<option value="${escapar(categoria)}"></option>`).join('');
  for (const campo of form.elements) {
    if (!campo.name) continue;
    if (campo.type === 'checkbox') campo.checked = campo.name === 'ativo' ? editor.ativo !== false : editor.destaque === 'sim' || editor.destaque === true;
    else campo.value = campo.name === 'itens_kit' ? (editor.itens_kit || []).join(', ') : editor[campo.name] ?? '';
  }
  aviso('produto-retorno');
  previaFoto(urlWeb(editor.foto_url, true), editor.foto_firestore);
  const registro = editor;
  if (registro.foto_firestore) baixarFoto(registro.id).then(data => {
    if (data && editor === registro && novaFoto === undefined && !preparoFoto) previaFoto(data, true);
  });
  $('editor-produto').showModal();
  $('titulo-editor').focus();
}

function previaFoto(url, removivel = Boolean(url)) {
  const img = $('foto-previa');
  if (url) img.src = url;
  else img.removeAttribute('src');
  img.hidden = !url;
  $('remover-foto').hidden = !removivel;
}

async function comprimirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const contexto = canvas.getContext('2d');
    const original = Math.max(img.naturalWidth, img.naturalHeight);
    const limiteData = 4 * Math.ceil(MAX_FOTO / 3) + 'data:image/jpeg;base64,'.length;
    for (let lado = Math.min(800, original); lado >= 1; lado = Math.floor(lado * .8)) {
      canvas.width = Math.max(1, Math.round(img.naturalWidth * lado / original));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * lado / original));
      contexto.fillStyle = '#fff';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      contexto.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', .8);
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= limiteData) return data;
    }
    throw new Error('A foto não pôde ser reduzida.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

['foto-arquivo', 'foto-camera'].forEach(id => $(id).addEventListener('change', async evento => {
  const arquivo = evento.target.files[0];
  if (!arquivo) return;
  const preparo = comprimirFoto(arquivo);
  preparoFoto = preparo;
  aviso('produto-retorno', 'Preparando foto…');
  try {
    const data = await preparo;
    if (preparoFoto !== preparo) return;
    novaFoto = data;
    previaFoto(data);
    aviso('produto-retorno', 'Foto pronta para salvar.');
  } catch {
    if (preparoFoto === preparo) aviso('produto-retorno', 'Não foi possível abrir a foto. Escolha um arquivo JPG ou PNG.', true);
  } finally {
    if (preparoFoto === preparo) preparoFoto = null;
  }
}));

$('remover-foto').addEventListener('click', () => {
  preparoFoto = null;
  novaFoto = null;
  $('form-produto').elements.foto_url.value = '';
  $('foto-arquivo').value = $('foto-camera').value = '';
  previaFoto('');
  aviso('produto-retorno', 'A foto será removida ao salvar.');
});
$('novo-produto').addEventListener('click', () => abrirEditor());
$('fechar-editor').addEventListener('click', () => { if (!ocupado) $('editor-produto').close(); });
$('editor-produto').addEventListener('cancel', evento => { if (ocupado) evento.preventDefault(); });
$('editor-produto').addEventListener('close', () => {
  editor = null;
  preparoFoto = null;
  novaFoto = undefined;
  previaFoto('');
});

$('form-produto').addEventListener('submit', async evento => {
  evento.preventDefault();
  if (ocupado || !evento.submitter || !editor) return;
  const form = evento.currentTarget;
  if (preparoFoto) {
    aviso('produto-retorno', 'Aguarde a preparação da foto e toque em Salvar produto.', true);
    return;
  }
  const campos = Object.fromEntries(new FormData(form));
  campos.nome = campos.nome.trim();
  campos.categoria = campos.categoria.trim();
  if (!campos.nome || !campos.categoria) return aviso('produto-retorno', 'Preencha o nome e a categoria.', true);
  if (campos.foto_url.trim() && !urlWeb(campos.foto_url.trim(), true)) return aviso('produto-retorno', 'Informe um link de foto válido.', true);
  const anterior = editor;
  const id = anterior.id || 'produto-' + crypto.randomUUID().replaceAll('-', '');
  const codigos = campos.itens_kit.split(',').map(item => item.trim()).filter(Boolean);
  if (codigos.some(codigo => codigo === id || !produtosVisiveis().some(produto => produto.id === codigo))) {
    return aviso('produto-retorno', 'Confira os códigos dos produtos que fazem parte do kit.', true);
  }
  if (campos.preco_antigo && Number(campos.preco_antigo) <= Number(campos.preco)) return aviso('produto-retorno', 'O preço antigo precisa ser maior que o preço atual.', true);
  const dados = { ...campos, marca: campos.marca.trim(), preco: Number(campos.preco),
    preco_antigo: campos.preco_antigo ? Number(campos.preco_antigo) : '', estoque: Number(campos.estoque),
    itens_kit: [...new Set(codigos)], foto_url: campos.foto_url.trim(), ordem_destaque: Number(campos.ordem_destaque) || null,
    ativo: form.elements.ativo.checked, destaque: form.elements.destaque.checked ? 'sim' : 'nao' };
  if (Number.isInteger(anterior.ordem_catalogo)) dados.ordem_catalogo = anterior.ordem_catalogo;
  await salvarNoPainel(evento.submitter, async () => {
    await banco.salvarProduto(id, dados, novaFoto, anterior.id ? anterior.estoque : null);
    fotosEmMemoria.delete(id);
  }, 'produto-retorno', () => {
    $('editor-produto').close();
    aviso('painel-retorno', 'Salvo!');
  });
});

const GRUPOS_LOJA = [
  ['Funcionamento', [['ABERTA', 'Loja aberta'], ['FERIAS', 'Modo férias'], ['FERIAS_VOLTA', 'Data de volta', 'date'],
    ['AVISO_ATIVO', 'Mostrar aviso no topo'], ['AVISO_TEXTO', 'Texto do aviso', 'textarea', '180']]],
  ['Retirada e entrega', [['RETIRADA_ATIVA', 'Retirada no salão'], ['ENTREGA_ATIVA', 'Entrega combinada'],
    ['FRETE_GRATIS', 'Oferecer frete grátis'], ['FRETE_MINIMO', 'Frete grátis acima de (R$)', 'number', 'min="0.01" max="100000" step="0.01"']]],
  ...CAMPANHAS.map(([chave, nome]) => [nome, [[chave, 'Mostrar faixa da campanha'],
    [chave + '_DATA_LIMITE', 'Data limite', 'date'], [chave + '_CUPOM', 'Código do cupom', 'text', '40'],
    [chave + '_DESCONTO', 'Desconto (%)', 'number', 'min="0" max="100" step="0.01"'],
    ...(chave === 'NATAL' ? [['KITS_NATAL', 'Exibir Kits de Natal'], ['FOTOS_NATAL', 'Fotos natalinas nos destaques']] : [])]]),
  ['Destaques', [['PRESENTE', 'Mostrar o selo “Presente perfeito”']]],
  ['Pagamentos', [['PIX_ATIVO', 'Pix pelo site'], ['PIX_CHAVE', 'Chave Pix', 'text', '80'], ['PIX_NOME', 'Nome no Pix', 'text', '60'],
    ['PIX_CIDADE', 'Cidade no Pix', 'text', '40'], ['CARTAO_ATIVO', 'Cartão por link'], ['PAGAR_RETIRADA', 'Pagar na retirada']]],
  ['Contato', [['WHATSAPP', 'WhatsApp da loja com DDD', 'tel', '22'], ['INSTAGRAM', 'Link do Instagram', 'url', '180'],
    ['EMAIL', 'E-mail', 'email', '180'], ['ENDERECO', 'Endereço do salão', 'text', '220'], ['HORARIO_RETIRADA', 'Horário de retirada', 'text', '160']]]
];

function campoConfiguracao([chave, nome, tipo = 'checkbox', limite], valor) {
  if (tipo === 'checkbox') return `<label class="painel-check"><input name="${chave}" type="checkbox"${valor ? ' checked' : ''}> ${nome}</label>`;
  if (tipo === 'textarea') return `<label>${nome}<textarea name="${chave}" maxlength="${limite}" rows="2">${escapar(valor)}</textarea></label>`;
  const atributos = tipo === 'number' ? `${limite} inputmode="decimal"` : limite ? `maxlength="${limite}"` : '';
  return `<label>${nome}<input name="${chave}" type="${tipo}" value="${escapar(valor === 0 ? '' : valor)}" ${atributos}></label>`;
}

function montarLoja(config) {
  $('campos-loja').innerHTML = GRUPOS_LOJA.map(([nome, campos]) => `<section class="painel-cartao loja-grupo"><h2>${nome}</h2>
    ${campos.map(campo => campoConfiguracao(campo, config[campo[0]])).join('')}</section>`).join('');
  $('lista-cupons').replaceChildren();
  config.CUPONS.forEach(adicionarCupom);
}

function adicionarCupom(cupom = { codigo: '', porcentagem: '', ativo: true, validade: '' }) {
  const linha = document.createElement('div');
  linha.className = 'cupom-painel';
  linha.innerHTML = `<label>Código <input data-cupom="codigo" maxlength="40" value="${escapar(cupom.codigo)}" required></label>
    <label>Desconto (%) <input data-cupom="porcentagem" type="number" inputmode="decimal" min="0.01" max="100" step="0.01" value="${escapar(cupom.porcentagem)}" required></label>
    <label>Validade <input data-cupom="validade" type="date" value="${escapar(cupom.validade)}"></label>
    <label class="painel-check"><input data-cupom="ativo" type="checkbox"${cupom.ativo ? ' checked' : ''}> Ativo</label>
    <button type="button" class="acao-apagar" data-apagar-cupom>Apagar cupom</button>`;
  $('lista-cupons').append(linha);
  return linha;
}

$('novo-cupom').addEventListener('click', () => {
  alterarRascunhoLoja();
  adicionarCupom().querySelector('input').focus();
});
$('lista-cupons').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-apagar-cupom]');
  if (!botao) return;
  const linha = botao.closest('.cupom-painel');
  const codigo = linha.querySelector('[data-cupom=codigo]').value;
  if (codigo && !confirm(`Remover o cupom “${codigo}”?`)) return;
  linha.remove();
  alterarRascunhoLoja();
});
function alterarRascunhoLoja() {
  lojaAlterada = true;
  revisaoLoja++;
  aviso('loja-retorno');
}
$('form-loja').addEventListener('input', alterarRascunhoLoja);

function lerAjustesFormulario(form) {
  const dados = {};
  for (const [, campos] of GRUPOS_LOJA) {
    for (const [chave, , tipo = 'checkbox'] of campos) {
      const campo = form.elements[chave];
      dados[chave] = tipo === 'checkbox' ? campo.checked : tipo === 'number' ? Number(campo.value) : campo.value.trim();
    }
  }
  const cupons = new Set();
  const validarCupom = (codigo, porcentagem, validade) => {
    if (!/^[A-Z0-9_-]{1,40}$/.test(codigo) || porcentagem <= 0 || porcentagem > 100) throw new Error('Use letras, números, hífen ou sublinhado nos cupons e preencha o desconto.');
    if (validade && !dataValida(validade)) throw new Error('Confira a validade dos cupons.');
    if (cupons.has(codigo)) throw new Error(`O código ${codigo} está repetido.`);
    cupons.add(codigo);
  };
  for (const [chave, nome] of CAMPANHAS) {
    const data = dados[chave + '_DATA_LIMITE'];
    if (dados[chave] && !dataValida(data)) throw new Error(`Preencha a data limite da campanha ${nome}.`);
    const codigo = dados[chave + '_CUPOM'] = codigoCupom(dados[chave + '_CUPOM']);
    const porcentagem = dados[chave + '_DESCONTO'];
    if (codigo || porcentagem) validarCupom(codigo, porcentagem, data);
  }
  dados.CUPONS = [...$('lista-cupons').children].map(linha => {
    const campo = nome => linha.querySelector(`[data-cupom=${nome}]`);
    const cupom = { codigo: codigoCupom(campo('codigo').value), porcentagem: Number(campo('porcentagem').value),
      ativo: campo('ativo').checked, validade: campo('validade').value };
    validarCupom(cupom.codigo, cupom.porcentagem, cupom.validade);
    return cupom;
  });
  if (dados.FERIAS && !dataValida(dados.FERIAS_VOLTA)) throw new Error('Informe a data de volta das férias.');
  if (dados.AVISO_ATIVO && !dados.AVISO_TEXTO) throw new Error('Escreva o aviso que vai aparecer na loja.');
  if (dados.FRETE_GRATIS && dados.FRETE_MINIMO <= 0) throw new Error('Informe o valor mínimo para frete grátis.');
  if (dados.PIX_ATIVO && !(dados.PIX_CHAVE && dados.PIX_NOME && dados.PIX_CIDADE)) throw new Error('Preencha a chave, o nome e a cidade do Pix.');
  if (dados.INSTAGRAM && !urlWeb(dados.INSTAGRAM)) throw new Error('O link do Instagram precisa começar com https://.');
  if (dados.WHATSAPP) {
    dados.WHATSAPP = telefoneCliente(dados.WHATSAPP);
    if (!dados.WHATSAPP) throw new Error('Informe um WhatsApp válido com DDD.');
  }
  return dados;
}

$('form-loja').addEventListener('submit', evento => {
  evento.preventDefault();
  try {
    const dados = lerAjustesFormulario(evento.currentTarget);
    const revisao = revisaoLoja;
    salvarNoPainel(evento.submitter, () => banco.salvarConfig(dados), 'loja-retorno', () => { lojaAlterada = revisaoLoja !== revisao; });
  } catch (erro) {
    aviso('loja-retorno', erro.message, true);
  }
});

iniciarPainel();
