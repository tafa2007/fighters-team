/* Fighters Team: the page shell is kept on the device so the app opens without
   a network. Team data is not touched here - the app already keeps the last
   good read itself and shows it when it cannot reach the server. */
var CACHE = 'fighters-shell-v1';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE).then(function (cache) {
            return cache.addAll(SHELL);
        }).then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) {
                return caches.delete(key);
            }));
        }).then(function () { return self.clients.claim(); })
    );
});

self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;
    var url = new URL(request.url);
    // The server is never cached here: a stale answer would hide a real change.
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request).then(function (response) {
                var copy = response.clone();
                caches.open(CACHE).then(function (cache) { cache.put('./index.html', copy); });
                return response;
            }).catch(function () {
                return caches.match('./index.html').then(function (hit) {
                    return hit || caches.match('./');
                });
            })
        );
        return;
    }

    event.respondWith(
        caches.match(request).then(function (hit) {
            return hit || fetch(request).then(function (response) {
                if (response && response.ok) {
                    var copy = response.clone();
                    caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
                }
                return response;
            });
        })
    );
});
