// Solo guarda la página «sin conexión»: nada de la API ni del código de la app.
// Cambiar offline.html exige subir el número de la caché.
const CACHE = "zx-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))));
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((names) =>
                Promise.all(
                    names.filter((name) => name.startsWith("zx-") && name !== CACHE).map((name) => caches.delete(name)),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.mode !== "navigate" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
        return;
    }
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
});
