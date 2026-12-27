/* ============================================================
   LUMINA EDU LK v2.3 — SERVICE WORKER (PWA + FCM PUSH)
   ============================================================ */

importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

const CACHE_NAME = "lumina-edu-lk-v2.6-shell";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./css/style.css",
  "./manifest.json",
  "./assets/lumina-logo.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

const SW_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAyZiC0KtZHpSd6vxqP7KiOM--ByD-uhqo",
  authDomain: "mindspark-chat.firebaseapp.com",
  databaseURL: "https://mindspark-chat-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "mindspark-chat",
  storageBucket: "mindspark-chat.firebasestorage.app",
  messagingSenderId: "933215576537",
  appId: "1:933215576537:web:21a75e305a0031583df9c8"
};

try {
  if (!firebase.apps.length) firebase.initializeApp(SW_FIREBASE_CONFIG);
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const data = payload.data || {};
    const notif = payload.notification || {};
    const title = notif.title || data.title || "Lumina Edu LK";
    const body = notif.body || data.body || "New update available";
    const icon = data.senderDp || notif.icon || "./assets/icon-192.png";
    self.registration.showNotification(title, {
      body,
      icon,
      badge: "./assets/icon-192.png",
      tag: data.roomId || "lumina_alert",
      renotify: true,
      data: { url: data.clickUrl || "./" }
    });
  });
} catch {}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "./";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
