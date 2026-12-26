// The pond's notifications (the home page, /demo and /pondtest). It only shows them and opens the pond: it doesn't touch the network or keep any files.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let note = {};
  try { note = event.data.json().notification || {}; } catch { /* shown with the words below */ }
  event.waitUntil(self.registration.showNotification(note.title || 'Serenity Pond', {
    body: note.body || 'A lotus can grow today.',
    icon: '/flow/icon-192.png',
    tag: 'pond', // a newer one takes the place of one still waiting
    lang: 'en',
    data: { url: note.navigate || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const at = (path) => path.replace(/^\/demo\/?$/, '/'); // the same pond at two addresses
    const pond = open.find((c) => at(new URL(c.url).pathname) === at(url.pathname));
    if (pond) return pond.focus();
    return self.clients.openWindow(url.href);
  })());
});
