import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { collection, doc, getDocFromServer, getDocsFromServer, getFirestore, runTransaction,
  serverTimestamp, setDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export const app = initializeApp(FIREBASE_CONFIG);
const db = getFirestore(app);
const configRef = doc(db, 'config', 'loja');
const produtosRef = collection(db, 'produtos');
const pedidosRef = collection(db, 'pedidos');
const fotoRef = id => doc(db, 'fotos', id);
const produtoRef = id => doc(produtosRef, id);

export async function lerConfig() {
  return (await getDocFromServer(configRef)).data();
}

export async function lerProdutos() {
  const consulta = await getDocsFromServer(produtosRef);
  return consulta.docs.map(item => ({ ...item.data(), id: item.id }));
}

export async function lerPedidos() {
  const consulta = await getDocsFromServer(pedidosRef);
  return consulta.docs.map(item => ({ ...item.data(), id: item.id }))
    .sort((a, b) => dataPedido(b) - dataPedido(a));
}

export async function lerFoto(id) {
  const data = (await getDocFromServer(fotoRef(id))).data()?.data;
  const prefixo = 'data:image/jpeg;base64,';
  return typeof data === 'string' && data.length <= 4 * Math.ceil(MAX_FOTO / 3) + prefixo.length &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data) ? data : '';
}

export const salvarConfig = dados => setDoc(configRef, dados, { mergeFields: Object.keys(dados) });

export function registrarPedido(dados, tentativa) {
  tentativa.ref ??= doc(pedidosRef);
  return setDoc(tentativa.ref, { ...dados, status: 'novo', criado_em: serverTimestamp() });
}

export async function importarCatalogo(dados) {
  if (!dados.length || dados.length > 490) throw new Error('O catálogo precisa ter entre 1 e 490 produtos.');
  const versao = (await getDocFromServer(configRef)).data()?.catalogo_revisao;
  if (!(await getDocsFromServer(produtosRef)).empty) throw new Error('O catálogo já possui produtos.');
  await runTransaction(db, async transacao => {
    const config = await transacao.get(configRef);
    if (config.data()?.catalogo_revisao !== versao) throw new Error('O catálogo mudou durante a importação. Atualize a tela.');
    for (const produto of dados) {
      transacao.set(produtoRef(produto.id), { ...produto, ativo: true, atualizado_em: serverTimestamp() });
    }
    transacao.set(configRef, { catalogo_revisao: crypto.randomUUID() }, { merge: true });
  });
}

export function salvarProduto(id, campos, foto, estoqueOriginal) {
  const ref = produtoRef(id);
  return runTransaction(db, async transacao => {
    const existente = await transacao.get(ref);
    const atual = existente.data();
    if (estoqueOriginal === null ? existente.exists() : !atual || atual.excluido) {
      throw new Error('Este produto mudou. Atualize a lista e tente novamente.');
    }
    if (atual && campos.estoque !== estoqueOriginal && atual.estoque !== estoqueOriginal) {
      throw new Error('O estoque mudou enquanto você editava. Reabra o produto e confira a quantidade.');
    }
    const estoque = atual && campos.estoque === estoqueOriginal ? atual.estoque : campos.estoque;
    const fotoFirestore = foto === null ? false : foto ? true : Boolean(atual?.foto_firestore);
    transacao.set(ref, { ...campos, id, estoque, foto_firestore: fotoFirestore, atualizado_em: serverTimestamp() });
    if (foto) transacao.set(fotoRef(id), { data: foto });
    if (foto === null && atual?.foto_firestore) transacao.delete(fotoRef(id));
    if (!atual) transacao.set(configRef, { catalogo_revisao: crypto.randomUUID() }, { merge: true });
  });
}

export function alterarProduto(id, alterar) {
  const ref = produtoRef(id);
  return runTransaction(db, async transacao => {
    const atual = (await transacao.get(ref)).data();
    if (!atual || atual.excluido) throw new Error('O produto não está mais disponível no painel.');
    transacao.update(ref, { ...alterar(atual), atualizado_em: serverTimestamp() });
  });
}

export function apagarProduto(id) {
  const ref = produtoRef(id);
  return runTransaction(db, async transacao => {
    const atual = (await transacao.get(ref)).data();
    if (!atual || atual.excluido) return;
    // Uma marca de exclusão impede a reaparição do catálogo estático ao apagar o último item.
    transacao.set(ref, { id, ativo: false, excluido: true, estoque: atual.estoque, atualizado_em: serverTimestamp() });
    if (atual.foto_firestore) transacao.delete(fotoRef(id));
  });
}

export function mudarStatus(id, status, statusOriginal) {
  const ref = doc(pedidosRef, id);
  return runTransaction(db, async transacao => {
    const pedido = (await transacao.get(ref)).data();
    if (!pedido) throw new Error('Este pedido foi excluído.');
    if (pedido.status === status) return;
    if (pedido.status !== statusOriginal) throw new Error('A situação deste pedido mudou. Atualize a lista.');
    const delta = mudancaEstoque(pedido, status);
    const quantidades = delta ? itensDePedido(pedido.itens) : new Map();
    const produtos = await Promise.all([...quantidades].map(async ([produtoId, quantidade]) => {
      const snapshot = await transacao.get(produtoRef(produtoId));
      const produto = snapshot.data();
      if (!produto && delta > 0) return null;
      if (!produto) throw new Error('Produto indisponível no painel. Confira o catálogo do pedido.');
      const estoque = produto.estoque + delta * quantidade;
      if (!Number.isSafeInteger(estoque) || estoque < 0) throw new Error('Estoque insuficiente para ' + (produto.nome || produtoId) + '.');
      return { ref: snapshot.ref, estoque };
    }));
    for (const produto of produtos.filter(Boolean)) {
      transacao.update(produto.ref, { estoque: produto.estoque, atualizado_em: serverTimestamp() });
    }
    transacao.update(ref, { status, estoque_baixado: delta ? delta < 0 : Boolean(pedido.estoque_baixado),
      atualizado_em: serverTimestamp() });
  });
}

export const apagarPedido = id => deleteDoc(doc(pedidosRef, id));
