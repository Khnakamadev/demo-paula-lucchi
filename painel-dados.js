const CAMPANHAS = [['NATAL', 'Natal'], ['MAES', 'Dia das Mães'], ['BLACK_FRIDAY', 'Black Friday']];
const RETIRADAS = ['Retirar no salão', 'Combinar entrega'];
const PAGAMENTOS = ['Cartão de crédito', 'Pix', 'Pagar na retirada'];
const STATUS_PEDIDO = { novo: 'Novo', pago: 'Pago', separado: 'Separado', entregue: 'Retirado/entregue', cancelado: 'Cancelado' };
const STATUS_PAGOS = ['pago', 'separado', 'entregue'];
const MAX_ITENS = 50;
const MAX_QUANTIDADE = 10000;
const MAX_FOTO = 200 * 1024;
const FORMATO_DIA_LOJA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
});
const CHAVES_CAMPANHAS = CAMPANHAS.flatMap(([chave]) => [chave, chave + '_DATA_LIMITE', chave + '_CUPOM', chave + '_DESCONTO']);
const AJUSTES_LOJA = Object.freeze({
  ABERTA: true, FERIAS: false, FERIAS_VOLTA: '', AVISO_ATIVO: false, AVISO_TEXTO: '',
  KITS_NATAL: true, FOTOS_NATAL: true, PRESENTE: false,
  RETIRADA_ATIVA: true, ENTREGA_ATIVA: true, FRETE_GRATIS: false, FRETE_MINIMO: 0,
  PIX_ATIVO: true, CARTAO_ATIVO: true, PAGAR_RETIRADA: true, HORARIO_RETIRADA: '',
  ...Object.fromEntries(CHAVES_CAMPANHAS.map(chave => [chave, chave.endsWith('_DESCONTO') ? 0 : chave.includes('_DATA_') || chave.endsWith('_CUPOM') ? '' : false])),
  ...Object.fromEntries(['WHATSAPP', 'INSTAGRAM', 'EMAIL', 'ENDERECO', 'PIX_CHAVE', 'PIX_NOME', 'PIX_CIDADE', ...CHAVES_CAMPANHAS]
    .filter(chave => Object.hasOwn(CONFIG, chave)).map(chave => [chave, CONFIG[chave]])),
  CUPONS: Object.entries(CONFIG.CUPONS || {}).map(([codigo, porcentagem]) => ({ codigo, porcentagem, ativo: true, validade: '' }))
});

function ajustesLoja(dados = {}) {
  return Object.fromEntries(Object.entries(AJUSTES_LOJA).map(([chave, padrao]) => {
    const valor = dados[chave];
    const valido = Array.isArray(padrao) ? Array.isArray(valor) : typeof valor === typeof padrao;
    return [chave, valido ? valor : padrao];
  }));
}

function diaLoja(data = new Date()) {
  const partes = FORMATO_DIA_LOJA.formatToParts(data);
  const { year, month, day } = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

function deslocarDia(dia, dias) {
  return new Date(Date.parse(dia + 'T00:00:00Z') + dias * 86_400_000).toISOString().slice(0, 10);
}

function dataValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor || '')) return false;
  const data = new Date(valor + 'T00:00:00Z');
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
}

function dataCurta(valor) {
  return dataValida(valor) ? valor.split('-').reverse().join('/') : '';
}

function campanhasAtivas(loja, hoje = diaLoja()) {
  return CAMPANHAS.map(([chave, nome]) => ({ chave, nome, data: loja[chave + '_DATA_LIMITE'],
    codigo: codigoCupom(loja[chave + '_CUPOM']), porcentagem: loja[chave + '_DESCONTO'] }))
    .filter(campanha => loja[campanha.chave] && dataValida(campanha.data) && campanha.data >= hoje);
}

function codigoCupom(valor) {
  return String(valor ?? '').trim().toUpperCase();
}

function cuponsAtivos(loja, hoje = diaLoja()) {
  const cupons = new Map();
  const campanhaCodigos = new Set(CAMPANHAS.map(([chave]) => codigoCupom(loja[chave + '_CUPOM'])).filter(Boolean));
  for (const cupom of loja.CUPONS) {
    const codigo = codigoCupom(cupom?.codigo);
    if (cupom?.ativo && codigo && !campanhaCodigos.has(codigo) &&
        (!cupom.validade || (dataValida(cupom.validade) && cupom.validade >= hoje)) &&
        cupom.porcentagem > 0 && cupom.porcentagem <= 100) cupons.set(codigo, cupom.porcentagem);
  }
  for (const { codigo, porcentagem } of campanhasAtivas(loja, hoje)) {
    if (codigo && porcentagem > 0 && porcentagem <= 100) cupons.set(codigo, porcentagem);
  }
  return cupons;
}

function telefoneCliente(valor) {
  const digitos = String(valor ?? '').replace(/\D/g, '');
  const local = digitos.length > 11 && digitos.startsWith('55') ? digitos.slice(2) : digitos;
  return /^[1-9]\d(?:9\d{8}|[2-8]\d{7})$/.test(local) ? '55' + local : '';
}

function mascaraWhatsApp(valor) {
  const digitos = String(valor).replace(/\D/g, '').slice(0, 11);
  if (digitos.length <= 2) return digitos ? '(' + digitos : '';
  const parte = digitos.slice(2);
  const corte = parte.length === 9 ? 5 : 4;
  return `(${digitos.slice(0, 2)}) ${parte.slice(0, corte)}${parte.length > corte ? '-' + parte.slice(corte) : ''}`;
}

function itensDePedido(itens) {
  const quantidades = new Map();
  if (!Array.isArray(itens) || !itens.length || itens.length > MAX_ITENS) throw new Error('Os itens deste pedido são inválidos.');
  for (const item of itens) {
    if (typeof item?.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(item.id) ||
        !Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > MAX_QUANTIDADE) {
      throw new Error('Os itens deste pedido são inválidos.');
    }
    quantidades.set(item.id, (quantidades.get(item.id) || 0) + item.quantidade);
  }
  return quantidades;
}

function mudancaEstoque(pedido, status) {
  if (!Object.hasOwn(STATUS_PEDIDO, status)) throw new Error('Escolha uma situação válida.');
  if (status === 'cancelado') return pedido.estoque_baixado ? 1 : 0;
  return STATUS_PAGOS.includes(status) && !pedido.estoque_baixado ? -1 : 0;
}

function dataPedido(pedido) {
  return pedido.criado_em?.toDate?.() ?? new Date(pedido.criado_em ?? 0);
}

function calcularPainel(pedidos, hoje = diaLoja()) {
  const dias = Array.from({ length: 14 }, (_, indice) => ({ dia: deslocarDia(hoje, indice - 13), total: 0 }));
  const porDia = new Map(dias.map(dia => [dia.dia, dia]));
  const clientes = new Map();
  const vendidos = new Map();
  const inicioSemana = deslocarDia(hoje, -6);
  const inicioMes = hoje.slice(0, 7) + '-01';
  let semana = 0, mes = 0, novos = 0;
  for (const pedido of pedidos) {
    const criado = dataPedido(pedido);
    if (Number.isNaN(criado.getTime())) continue;
    const dia = diaLoja(criado);
    const telefone = telefoneCliente(pedido.whatsapp);
    const total = Math.round((Number(pedido.total) || 0) * 100);
    const pago = STATUS_PAGOS.includes(pedido.status);
    if (telefone) {
      const cliente = clientes.get(telefone) || { telefone, nome: '', pedidos: 0, gasto: 0, ultimo: new Date(0) };
      cliente.pedidos++;
      if (pago) cliente.gasto += total;
      if (cliente.ultimo <= criado) Object.assign(cliente, { ultimo: criado, nome: pedido.nome });
      clientes.set(telefone, cliente);
    }
    if (pedido.status === 'novo') novos++;
    if (pedido.status === 'cancelado') continue;
    if (dia <= hoje && dia >= inicioSemana) semana += total;
    if (dia <= hoje && dia >= inicioMes) mes += total;
    if (porDia.has(dia)) porDia.get(dia).total += total;
    if (!pago) continue;
    for (const item of Array.isArray(pedido.itens) ? pedido.itens : []) {
      if (!item?.id || !Number.isInteger(item.quantidade) || item.quantidade < 1) continue;
      const produto = vendidos.get(item.id) || { nome: item.nome, unidades: 0 };
      produto.unidades += item.quantidade;
      vendidos.set(item.id, produto);
    }
  }
  return { dias, hoje: dias.at(-1).total, semana, mes, novos,
    clientes: [...clientes.values()].sort((a, b) => b.ultimo - a.ultimo),
    top: [...vendidos.values()].sort((a, b) => b.unidades - a.unidades).slice(0, 5) };
}

function textoCsv(linhas) {
  return '\uFEFF' + linhas.map(linha => linha.map(valor => {
    let texto = String(valor ?? '');
    // Impede que campos escritos por clientes virem fórmulas ao abrir no Excel.
    if (/^\s*[=+\-@]|^[\t\r\n]/.test(texto)) texto = "'" + texto;
    return '"' + texto.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
}
