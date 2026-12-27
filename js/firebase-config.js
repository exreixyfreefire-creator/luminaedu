/* ============================================================
   LUMINA EDU LK v2 — FIREBASE CONFIG & AUTH PERSISTENCE GATE
   Preserves all existing Lumina users without requiring re-signup.
   ============================================================ */

// Paste your EXISTING Lumina Firebase project credentials here so all
// previous users are automatically recognized and logged in seamlessly.
const LUMINA_FIREBASE_CONFIG = {
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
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
};

const LUMINA_VAPID_KEY = "YOUR_FIREBASE_WEB_PUSH_VAPID_KEY";
const LUMINA_ADMIN_EMAILS = [
  "admin@luminaedulk.com"
  // Add your admin Gmail/email here
];

window.LuminaFirebase = (() => {
  let app = null;
  let auth = null;
  let db = null;
  let messaging = null;
  let isLive = false;
  let currentUser = null;
  let currentProfile = null;
  const authReadyListeners = [];

  function init() {
    const configured =
      LUMINA_FIREBASE_CONFIG.apiKey &&
      LUMINA_FIREBASE_CONFIG.apiKey !== "YOUR_FIREBASE_API_KEY" &&
      typeof firebase !== "undefined";

    if (!configured) {
      console.info("[LuminaFirebase] Running in Local Demo Mode until Firebase credentials are set.");
      isLive = false;
      const savedLocal = JSON.parse(localStorage.getItem("lumina_local_user") || "null");
      currentUser = savedLocal || {
        uid: "local_admin_01",
        email: "admin@luminaedulk.com",
        displayName: "Lumina Admin",
        photoURL: "https://api.dicebear.com/9.x/initials/svg?seed=LA"
      };
      currentProfile = {
        uid: currentUser.uid,
        name: currentUser.displayName,
        username: (currentUser.displayName || "lumina_user").toLowerCase().replace(/[^a-z0-9_]/g, "_"),
        email: currentUser.email,
        dp: currentUser.photoURL,
        bio: "Lumina Edu LK Member",
        isAdmin: true
      };
      notifyReady(currentUser, currentProfile);
      return;
    }

    app = firebase.apps.length ? firebase.app() : firebase.initializeApp(LUMINA_FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.database();
    isLive = true;

    try {
      messaging = firebase.messaging();
    } catch (e) {
      console.warn("[LuminaFirebase] Messaging not supported in this browser:", e);
    }

    // Permanent Persistence.LOCAL fix + onAuthStateChanged gate before RTDB listeners
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

    // Auto-refresh token on resume from background to prevent permission_denied
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && auth && auth.currentUser) {
        auth.currentUser.getIdToken(true).catch(() => {});
      }
    });

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        currentUser = null;
        currentProfile = null;
        document.getElementById("auth-overlay")?.classList.remove("hidden");
        return;
      }

      document.getElementById("auth-overlay")?.classList.add("hidden");
      currentUser = user;
      currentProfile = await syncOrMigrateUserProfile(user);
      await ensureDefaultChannelMembership(user.uid);
      notifyReady(currentUser, currentProfile);
    });
  }

  // Recognizes existing Lumina accounts in RTDB without wiping their data
  async function syncOrMigrateUserProfile(user) {
    const userRef = db.ref(`users/${user.uid}`);
    const snap = await userRef.once("value");
    const existing = snap.val();

    if (existing) {
      const updates = {
        lastSeen: Date.now(),
        online: true
      };
      if (!existing.username) {
        updates.username = (existing.name || user.displayName || "student")
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, "_") + "_" + user.uid.slice(0, 4);
      }
      await userRef.update(updates);
      return { ...existing, ...updates, uid: user.uid, isAdmin: checkIsAdmin(user.email, existing) };
    }

    // Brand-new account creation
    const fallbackName = user.displayName || (user.email ? user.email.split("@")[0] : "Lumina Student");
    const newProfile = {
      uid: user.uid,
      name: fallbackName,
      username: fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, "_") + "_" + user.uid.slice(0, 4),
      email: user.email || "",
      dp: user.photoURL || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(fallbackName)}`,
      bio: "Lumina Edu LK Student",
      createdAt: Date.now(),
      lastSeen: Date.now(),
      online: true,
      isAdmin: checkIsAdmin(user.email, null)
    };
    await userRef.set(newProfile);
    return newProfile;
  }

  // Auto-join BOTH "Lumina Edu LK" and "Lumina Note Sharing" for existing & new accounts
  async function ensureDefaultChannelMembership(uid) {
    if (!db || !uid) return;
    const defaultChannels = ["lumina_edu_lk", "lumina_note_sharing"];
    const updates = {};
    for (const chId of defaultChannels) {
      updates[`rooms/${chId}/members/${uid}`] = true;
      updates[`userRooms/${uid}/${chId}`] = true;
    }
    await db.ref().update(updates).catch(() => {});
  }

  function checkIsAdmin(email, existing) {
    if (existing && existing.isAdmin === true) return true;
    if (!email) return false;
    return LUMINA_ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email.toLowerCase());
  }

  function onReady(cb) {
    if (currentUser && currentProfile) {
      cb(currentUser, currentProfile);
    } else {
      authReadyListeners.push(cb);
    }
  }

  function notifyReady(user, profile) {
    while (authReadyListeners.length) {
      const fn = authReadyListeners.shift();
      try { fn(user, profile); } catch (e) { console.error(e); }
    }
  }

  async function requestPushToken() {
    if (!("Notification" in window)) return null;
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return null;

    if (isLive && messaging && LUMINA_VAPID_KEY !== "YOUR_FIREBASE_WEB_PUSH_VAPID_KEY") {
      try {
        const reg = await navigator.serviceWorker.register("./firebase-messaging-sw.js");
        const token = await messaging.getToken({ vapidKey: LUMINA_VAPID_KEY, serviceWorkerRegistration: reg });
        if (token && currentUser && db) {
          await db.ref(`users/${currentUser.uid}/fcmTokens/${token.slice(-16)}`).set({
            token,
            updatedAt: Date.now()
          });
        }
        return token;
      } catch (err) {
        console.warn("[FCM] Token registration failed:", err);
      }
    }
    return "local_browser_notifications_enabled";
  }

  return {
    init,
    onReady,
    requestPushToken,
    get isLive() { return isLive; },
    get auth() { return auth; },
    get db() { return db; },
    get user() { return currentUser; },
    get profile() { return currentProfile; },
    setProfile(p) { currentProfile = p; }
  };
})();
