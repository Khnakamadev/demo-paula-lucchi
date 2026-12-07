let moduloFirebase;
let configFirebase;
const fotosEmMemoria = new Map();

function conectarFirebase() {
  moduloFirebase ??= import('./firebase-loja.mjs');
  return moduloFirebase;
}

function configuracaoRemota() {
  configFirebase ??= conectarFirebase().then(banco => banco.lerConfig()).catch(() => undefined);
  return configFirebase;
}

function baixarFoto(id) {
  if (!fotosEmMemoria.has(id)) {
    fotosEmMemoria.set(id, conectarFirebase().then(banco => banco.lerFoto(id)).catch(() => ''));
  }
  return fotosEmMemoria.get(id);
}

function mostrarFotoRemota(img) {
  if (!img.isConnected) return;
  baixarFoto(img.dataset.fotoFirestore).then(data => {
    if (data && img.isConnected) img.src = data;
  });
}

const fotosVisiveis = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entradas => {
  for (const { target, isIntersecting } of entradas) {
    if (!isIntersecting && target.isConnected) continue;
    fotosVisiveis.unobserve(target);
    if (isIntersecting) mostrarFotoRemota(target);
  }
}, { rootMargin: '180px' }) : null;

function observarFotos(raiz) {
  for (const img of raiz.querySelectorAll('[data-foto-firestore]')) {
    if (fotosVisiveis) fotosVisiveis.observe(img);
    else mostrarFotoRemota(img);
  }
}
