const categoriaKitNatal = 'Kits de Natal';
const categorias = ['Shampoo', 'Condicionador', 'Máscara', 'Tratamento', 'Finalizador', 'Óleo', 'Perfume capilar', 'Kits', categoriaKitNatal];
const normalizar = valor => String(valor ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const moeda = centavos => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const escapar = valor => String(valor ?? '').replace(/[&<>"']/g, caractere => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[caractere]));
const $ = id => document.getElementById(id);

function urlWeb(valor, permitirLocal = false) {
  if (!valor) return '';
  try {
    const url = permitirLocal ? new URL(valor, document.baseURI) : new URL(valor);
    if (url.protocol === 'https:' || (permitirLocal && url.origin === location.origin)) return url.href;
  } catch {
    return '';
  }
  return '';
}

function lerCSV(csv) {
  csv = csv.replace(/^\uFEFF/, '');
  const linhas = [];
  const separador = csv.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (aspas && csv[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (aspas || !campo.trim()) {
        aspas = !aspas;
      } else {
        campo += c;
      }
    } else if (!aspas && c === separador) {
      linha.push(campo);
      campo = '';
    } else if (!aspas && (c === '\n' || c === '\r')) {
      if (c === '\r' && csv[i + 1] === '\n') i++;
      linhas.push([...linha, campo]);
      linha = [];
      campo = '';
    } else {
      campo += c;
    }
  }
  if (aspas) throw new Error('CSV com aspas abertas.');
  linhas.push([...linha, campo]);
  const cabecalho = linhas.shift().map(normalizar);
  const obrigatorios = ['id', 'nome', 'categoria', 'preco', 'estoque'];
  if (!obrigatorios.every(chave => cabecalho.includes(chave))) throw new Error('Cabeçalho do CSV incompleto.');
  return linhas.filter(l => l.some(c => c.trim())).map(l => {
    if (l.length !== cabecalho.length) throw new Error('Linha do CSV com número incorreto de colunas.');
    return Object.fromEntries(cabecalho.map((chave, i) => [chave, l[i]]));
  });
}

function centavos(valor) {
  let texto = String(valor ?? '').replace(/R\$|\s/g, '');
  if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(texto) ? Math.round(Number(texto) * 100) : NaN;
}

async function lerCatalogoLocal(somenteJson = false) {
  const remoto = !somenteJson && CONFIG.PRODUTOS_CSV_URL.trim();
  const origem = remoto ? urlWeb(remoto) : 'produtos.json';
  if (!origem) throw new Error('Endereço do catálogo inválido.');
  const resposta = await fetch(origem + (origem.indexOf('?') < 0 ? '?v=202612071912' : '&v=202612071912'), { cache: 'no-cache' });
  if (!resposta.ok) throw new Error('Catálogo indisponível.');
  return remoto ? lerCSV(await resposta.text()) : await resposta.json();
}

async function carregarCatalogo() {
  try {
    return normalizarCatalogo(await lerCatalogoLocal());
  } catch (erro) {
    if (!CONFIG.PRODUTOS_CSV_URL.trim()) throw erro;
    return normalizarCatalogo(await lerCatalogoLocal(true));
  }
}

function normalizarCatalogo(dados) {
  const ids = new Set();
  const nomesCategorias = new Map(categorias.map(nome => [normalizar(nome), nome]));
  return dados.filter(linha => !linha.excluido && linha.ativo !== false).map(linha => {
    const id = String(linha.id ?? '').trim();
    const nomeOriginal = String(linha.nome ?? '').trim();
    const sufixoMarca = /\s+—\s+(L[’']Oréal Professionnel|Sebastian Professional|Wella Professionals)$/i;
    const marca = String(linha.marca ?? '').trim() || nomeOriginal.match(sufixoMarca)?.[1] || '';
    const nome = nomeOriginal.replace(sufixoMarca, '');
    const nomeCompleto = marca ? `${nome} — ${marca}` : nome;
    const ordem = Number(linha.ordem_destaque);
    const chaveCategoria = normalizar(linha.categoria);
    const categoria = nomesCategorias.get(chaveCategoria) ?? String(linha.categoria ?? '').trim();
    const preco = centavos(linha.preco);
    const estoque = Number(linha.estoque);
    if (!id || !nome || !categoria || !Number.isSafeInteger(preco) || preco <= 0 ||
        !String(linha.estoque ?? '').trim() || !Number.isSafeInteger(estoque) || estoque < 0 || ids.has(id)) {
      throw new Error('Revise os dados da linha de ' + (nome || id || 'produto sem nome') + '.');
    }
    ids.add(id);
    nomesCategorias.set(chaveCategoria, categoria);
    const itens = Array.isArray(linha.itens_kit) ? linha.itens_kit : String(linha.itens_kit ?? '').split(/[,;|]/);
    return { ...linha, id, nome, nomeCompleto, marca, categoria, preco, estoque, precoAntigo: centavos(linha.preco_antigo),
      itens_kit: itens.map(item => String(item).trim()).filter(Boolean),
      destaque: linha.destaque === true || normalizar(linha.destaque) === 'sim',
      ordem_destaque: Number.isSafeInteger(ordem) && ordem > 0 ? ordem : Infinity };
  });
}

function ilustracao(categoria, fundo = true) {
  const estilo = getComputedStyle(document.documentElement);
  const [papel, escuro, acento, claro, branco] = ['--alternativo', '--tinta', '--acento', '--detalhe', '--papel']
    .map(token => estilo.getPropertyValue(token).trim());
  const pote = categoria === 'Máscara';
  const oleo = categoria === 'Óleo';
  const corpo = pote ? 'x="76" y="135" width="168" height="104" rx="22"' :
    oleo ? 'x="111" y="117" width="98" height="120" rx="23"' : 'x="103" y="78" width="114" height="160" rx="29"';
  const tampa = pote ? '<rect x="73" y="114" width="174" height="30" rx="7"/>' :
    oleo ? '<rect x="136" y="86" width="48" height="39" rx="6"/><rect x="145" y="72" width="30" height="24" rx="12"/>' :
    '<rect x="136" y="50" width="48" height="36" rx="6"/><path d="M147 50V39h59v8h-40v6z"/>';
  const alturaRotulo = pote ? 154 : 143;
  const embalagem = `<rect ${corpo} fill="url(#frasco)" stroke="${escuro}" stroke-width="1"/>
    <g fill="${acento}" stroke="${escuro}" stroke-width="1" stroke-linejoin="round">${tampa}</g><rect x="122" y="${alturaRotulo}" width="76" height="63" rx="2" fill="${branco}" stroke="${acento}" stroke-width=".7"/>
    <text x="160" y="${alturaRotulo + 25}" text-anchor="middle" font-family="Georgia" font-size="10" fill="${escuro}">Paula Lucchi</text>
    <path d="M140 ${alturaRotulo + 33}h40" stroke="${acento}" stroke-width=".8"/>
    <text x="160" y="${alturaRotulo + 48}" text-anchor="middle" font-family="sans-serif" font-size="7" letter-spacing="1" fill="${escuro}">${escapar(categoria.toUpperCase())}</text>`;
  const produto = ['Kits', categoriaKitNatal].includes(categoria) ? `<g transform="translate(-30 0) rotate(-7 160 240)">${embalagem}</g><g transform="translate(105 66) scale(.74)">${embalagem}</g>` : embalagem;
  const cenario = fundo ? `<rect width="320" height="300" fill="${papel}"/>
    <path d="M55 246v-93a105 105 0 0 1 210 0v93M40 246h240" fill="none" stroke="${acento}" stroke-width=".8"/>` : '';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 300">
    <defs><linearGradient id="frasco"><stop stop-color="${claro}"/><stop offset=".48" stop-color="${branco}"/><stop offset="1" stop-color="${claro}"/></linearGradient></defs>
    ${cenario}${produto}</svg>`);
}

function numeroWhatsApp(config = CONFIG) {
  const numero = String(config.WHATSAPP);
  return /^55\d{10,11}$/.test(numero) && numero !== '5500000000000' ? numero : '';
}

function whatsapp(mensagem = '', config = CONFIG) {
  const numero = numeroWhatsApp(config);
  return numero ? 'https://wa.me/' + numero + (mensagem ? '?text=' + encodeURIComponent(mensagem) : '') : '';
}

function configurarContatos(config = CONFIG) {
  document.querySelectorAll('[data-info]').forEach(elemento => {
    elemento.dataset.infoOriginal ??= elemento.textContent;
    elemento.textContent = config[elemento.dataset.info] || elemento.dataset.infoOriginal;
    elemento.hidden = !elemento.textContent;
  });
  const contatos = { whatsapp: whatsapp('', config), instagram: urlWeb(config.INSTAGRAM),
    email: config.EMAIL ? 'mailto:' + config.EMAIL : '' };
  Object.entries(contatos).forEach(([tipo, url]) => {
    document.querySelectorAll('[data-' + tipo + ']').forEach(link => {
      if (url) link.href = url;
      else link.removeAttribute('href');
      link.hidden = !url;
    });
    document.querySelectorAll('[data-' + tipo + '-pendente]').forEach(item => { item.hidden = Boolean(url); });
  });
}

configurarContatos();
