import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { createHash } from "node:crypto";
export default defineConfig({
  plugins: [
    vue(),
    {
      name: "offline-library",
      generateBundle(_, bundle) {
        const files = [
          "/",
          "/index.html",
          "/icon.svg",
          "/icon-192.png",
          "/icon-512.png",
          "/manifest.webmanifest",
          ...Object.keys(bundle).map((path) => "/" + path),
        ];
        const cache =
          "codevault-" +
          createHash("sha256")
            .update(JSON.stringify(files))
            .digest("hex")
            .slice(0, 16);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const cache = ${JSON.stringify(cache)};
self.addEventListener('install', event => event.waitUntil(caches.open(cache).then(store => store.addAll(${JSON.stringify(files)})).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('codevault-') && key !== cache).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && new URL(event.request.url).origin === self.location.origin)
    event.respondWith(caches.open(cache).then(store => store.match(event.request.mode === 'navigate' ? '/index.html' : event.request, {ignoreVary:true})).then(hit => hit || fetch(event.request)));
});`,
        });
      },
    },
  ],
});
