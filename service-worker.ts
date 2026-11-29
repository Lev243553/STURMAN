const CACHE_NAME = 'shturman-pwa-v1';

const APP_FILES = [
    '/',
    '/manifest.webmanifest',
    '/favicon.ico'
];

self.addEventListener('install', (event: ExtendableEvent) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(APP_FILES).catch(() => undefined);
        })
    );

    (self as unknown as ServiceWorkerGlobalScope).skipWaiting();
});

self.addEventListener('activate', (event: ExtendableEvent) => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            );
        })
    );

    (self as unknown as ServiceWorkerGlobalScope).clients.claim();
});

self.addEventListener('fetch', (event: FetchEvent) => {
    const request = event.request;
    const url = new URL(request.url);

    // Не кэшируем API, запросы к другим доменам и POST-запросы.
    if (
        request.method !== 'GET' ||
        url.origin !== self.location.origin ||
        url.pathname.startsWith('/api/')
    ) {
        return;
    }

    // HTML: сначала сеть, при отсутствии интернета — кэш.
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then(cache => {
                            cache.put('/', copy);
                        });
                    }

                    return response;
                })
                .catch(async () => {
                    return (
                        await caches.match('/') ||
                        new Response('Штурман временно недоступен. Проверь подключение к интернету.', {
                            headers: {
                                'Content-Type': 'text/plain; charset=utf-8'
                            }
                        })
                    );
                })
        );

        return;
    }

    // Статические файлы: сначала кэш, затем сеть.
    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;

            return fetch(request).then(response => {
                if (response.ok && response.type === 'basic') {
                    const copy = response.clone();

                    caches.open(CACHE_NAME).then(cache => {
                        cache.put(request, copy);
                    });
                }

                return response;
            });
        })
    );
});

export {};