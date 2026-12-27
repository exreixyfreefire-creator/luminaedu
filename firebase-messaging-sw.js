/* Lumina Edu LK v2 - Service Worker (FCM Push with Sender DP + Offline Cache) */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

const CACHE_NAME = 'lumina-edu-lk-v2-shell';
const SHELL_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/firebase-config.js',
  './js/syllabus-data.js',
  './js/app.js',
  './js/pdf-viewer.js',
  './js/video-player.js',
  './js/chat-engine.js',
  './js/admin-panel.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

// Replace with your existing Firebase project config before deploying
const firebaseConfig = {
  apiKey: "AIzaSyAyZiC0KtZHpSd6vxqP7KiOM--ByD-uhqo",
  authDomain: "mindspark-chat.firebaseapp.com",
  databaseURL: "https://mindspark-chat-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "mindspark-chat",
  storageBucket: "mindspark-chat.firebasestorage.app",
  messagingSenderId: "933215576537",
  appId: "1:933215576537:web:21a75e305a0031583df9c8",
  measurementId: "G-8XEVR9GQ3E"
};

try {
  if (firebaseConfig.apiKey !== "YOUR_FIREBASE_API_KEY") {
    firebase.initializeApp(firebaseConfig);
    const messaging = firebase.messaging();

    messaging.onBackgroundMessage((payload) => {
      const data = payload.data || {};
      const notif = payload.notification || {};
      const title = data.title || notif.title || 'Lumina Edu LK';
      const body = data.body || notif.body || 'New update available';
      // Sender DP or Lumina brand icon
      const icon = data.senderDp || notif.icon || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';
      const badge = 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png';

      const options = {
        body,
        icon,
        badge,
        image: data.previewImage || undefined,
        tag: data.tag || data.roomId || 'lumina-general',
        renotify: true,
        requireInteraction: data.isMention === 'true',
        vibrate: data.isMention === 'true' ? [120, 60, 120, 60, 200] : [100, 50, 100],
        data: {
          url: data.clickUrl || './index.html',
          roomId: data.roomId || '',
          type: data.type || 'general'
        }
      };

      self.registration.showNotification(title, options);
    });
  }
} catch (err) {
  console.warn('[SW] FCM init skipped until config is populated:', err);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetData = event.notification.data || {};
  const targetUrl = targetData.roomId
    ? `./index.html#chat/${encodeURIComponent(targetData.roomId)}`
    : (targetData.url || './index.html');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({ type: 'LUMINA_NOTIF_CLICK', data: targetData });
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});
