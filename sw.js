/* COAP — cache do aplicativo para abrir rápido no celular.
   Dados das notas NUNCA ficam aqui: vêm sempre da nuvem (Supabase). */
const CACHE = "coap-recebimentos-v7";
const SHELL = ["./", "index.html", "styles.css", "app.js", "carregamentos.js", "pedidos.js", "config.js",
  "manifest.webmanifest", "assets/logo-coap.png", "jspdf.umd.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // nuvem e bibliotecas externas: sempre rede, sem cache
  if (url.origin !== self.location.origin) return;
  // página e código: rede primeiro (pega a versão nova), cache como reserva
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, {ignoreSearch: true}))
  );
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({type: "window", includeUncontrolled: true})
    .then(list => {
      for (const c of list) if ("focus" in c) return c.focus();
      return clients.openWindow("./");
    }));
});
