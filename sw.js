/* COAP — cache do aplicativo para abrir rápido no celular.
   Dados das notas NUNCA ficam aqui: vêm sempre da nuvem (Supabase). */
const CACHE = "coap-recebimentos-v17";
const SHELL = ["./", "index.html", "styles.css", "app.js", "carregamentos.js", "pedidos.js", "historico.js", "navegacao.js", "panfletos.js", "assets/panfletos/soja.jpg", "assets/panfletos/soja-pb.png", "assets/panfletos/soja-mini.jpg", "assets/panfletos/pragas.jpg", "assets/panfletos/pragas-pb.png", "assets/panfletos/pragas-mini.jpg", "assets/panfletos/milho.jpg", "assets/panfletos/milho-pb.png", "assets/panfletos/milho-mini.jpg", "assets/panfletos/algodao.jpg", "assets/panfletos/algodao-pb.png", "assets/panfletos/algodao-mini.jpg", "assets/panfletos/feijao.jpg", "assets/panfletos/feijao-pb.png", "assets/panfletos/feijao-mini.jpg", "assets/panfletos/aviao.jpg", "assets/panfletos/aviao-pb.png", "assets/panfletos/aviao-mini.jpg",
  "assets/panfletos/trator.jpg", "assets/panfletos/silos.jpg", "assets/panfletos/caminhao.jpg", "config.js",
  "manifest.webmanifest", "assets/logo-coap.png", "assets/simbolo-96.png", "assets/icone-192.png",
  "fonts/barlow-500.woff2", "fonts/barlow-600.woff2", "fonts/barlow-700.woff2", "fonts/barlow-semi-600.woff2", "jspdf.umd.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => /^coap-recebimentos-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // nuvem e bibliotecas externas: sempre rede, sem cache
  if (e.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  // página e código: rede primeiro (pega a versão nova), cache como reserva
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (!res.ok || res.status === 206) return res;
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.open(CACHE).then(c => c.match(e.request, {ignoreSearch: true})))
  );
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({type: "window", includeUncontrolled: true})
    .then(list => {
      for (const c of list) if (c.url.startsWith(self.registration.scope) && "focus" in c) return c.focus();
      return clients.openWindow("./");
    }));
});
