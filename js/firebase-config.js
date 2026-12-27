/* ============================================================
   LUMINA EDU LK v2.2 — FIREBASE CONFIG, REAL-TIME PRESENCE & ONBOARDING
   - Real-time Online / Last Seen via .info/connected + onDisconnect()
   - New Account Onboarding (Name, @username, Phone, A/L Batch Year)
   - Existing Account fast login (skips onboarding automatically)
   ============================================================ */

const LUMINA_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAyZiC0KtZHpSd6vxqP7KiOM--ByD-uhqo",
  authDomain: "mindspark-chat.firebaseapp.com",
  databaseURL: "https://mindspark-chat-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "mindspark-chat",
  storageBucket: "mindspark-chat.firebasestorage.app",
  messagingSenderId: "933215576537",
  appId: "1:933215576537:web:21a75e305a0031583df9c8",
  measurementId: "G-8XEVR9GQ3E"
};

const LUMINA_VAPID_KEY = "YOUR_FIREBASE_WEB_PUSH_VAPID_KEY";
const LUMINA_ADMIN_EMAILS = [
  "rajithathejan21@gmail.com",
  "admin@luminaedulk.com"
];

window.LuminaFirebase = (() => {
  let app = null;
  let auth = null;
  let db = null;
  let messaging = null;
  let isLive = false;
  let currentUser = null;
  let currentProfile = null;
  let pendingSignupData = null;
  const authReadyListeners = [];

  function init() {
    const configured =
      LUMINA_FIREBASE_CONFIG.apiKey &&
      LUMINA_FIREBASE_CONFIG.apiKey !== "YOUR_FIREBASE_API_KEY" &&
      typeof firebase !== "undefined";

    if (!configured) {
      isLive = false;
      currentUser = { uid: "local_01", email: "rajithathejan21@gmail.com", displayName: "Lumina Admin", photoURL: "./assets/lumina-logo.png" };
      currentProfile = { uid: "local_01", name: "Lumina Admin", username: "januzz", phone: "", batchYear: "2027", email: "rajithathejan21@gmail.com", dp: "./assets/lumina-logo.png", cover: "", bio: "Lumina Edu LK", isAdmin: true };
      notifyReady(currentUser, currentProfile);
      return;
    }

    app = firebase.apps.length ? firebase.app() : firebase.initializeApp(LUMINA_FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.database();
    isLive = true;

    try { messaging = firebase.messaging(); } catch {}

    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && auth && auth.currentUser) {
        auth.currentUser.getIdToken(true).catch(() => {});
        setPresence(auth.currentUser.uid, true);
      }
    });

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        currentUser = null;
        currentProfile = null;
        document.getElementById("lumina-splash")?.classList.add("fade-out");
        document.getElementById("auth-overlay")?.classList.remove("hidden");
        return;
      }

      document.getElementById("auth-overlay")?.classList.add("hidden");
      currentUser = user;
      const { profile, needsOnboarding } = await syncOrMigrateUserProfile(user);
      currentProfile = profile;
      saveAccountToSwitcher(currentProfile);
      setupRealtimePresence(user.uid);
      await ensureDefaultChannelMembership(user.uid);
      notifyReady(currentUser, currentProfile);

      if (needsOnboarding && !user.isAnonymous) {
        window.LuminaApp?.openOnboardingModal?.(currentProfile);
      }
    });
  }

  function setupRealtimePresence(uid) {
    if (!db || !uid) return;
    const connectedRef = db.ref(".info/connected");
    const presRef = db.ref(`presence/${uid}`);
    const userRef = db.ref(`users/${uid}`);
    connectedRef.on("value", (snap) => {
      if (snap.val() === true) {
        const offlineState = { online: false, lastSeen: firebase.database.ServerValue.TIMESTAMP };
        const onlineState = { online: true, lastSeen: firebase.database.ServerValue.TIMESTAMP };
        presRef.onDisconnect().update(offlineState).catch(() => {});
        userRef.onDisconnect().update(offlineState).catch(() => {});
        presRef.update(onlineState).catch(() => {});
        userRef.update(onlineState).catch(() => {});
      }
    });
  }

  function setPresence(uid, online) {
    if (!db || !uid) return;
    const state = { online: !!online, lastSeen: firebase.database.ServerValue.TIMESTAMP };
    db.ref(`presence/${uid}`).update(state).catch(() => {});
    db.ref(`users/${uid}`).update(state).catch(() => {});
  }

  function setPendingSignupData(data) {
    pendingSignupData = data;
  }

  async function syncOrMigrateUserProfile(user) {
    const userRef = db.ref(`users/${user.uid}`);
    const snap = await userRef.once("value");
    const existing = snap.val();

    if (existing) {
      const updates = { lastSeen: Date.now(), online: true };
      if (!existing.username) {
        updates.username = (existing.name || user.displayName || "student")
          .toLowerCase().replace(/[^a-z0-9_]/g, "_") + "_" + user.uid.slice(0, 4);
      }
      if (pendingSignupData) {
        if (pendingSignupData.name) updates.name = pendingSignupData.name;
        if (pendingSignupData.username) updates.username = pendingSignupData.username;
        if (pendingSignupData.phone) updates.phone = pendingSignupData.phone;
        if (pendingSignupData.batchYear) updates.batchYear = pendingSignupData.batchYear;
        pendingSignupData = null;
      }
      await userRef.update(updates).catch(() => {});
      return {
        profile: { ...existing, ...updates, uid: user.uid, isAdmin: checkIsAdmin(user.email, existing) },
        needsOnboarding: false
      };
    }

    const p = pendingSignupData || {};
    pendingSignupData = null;
    const fallbackName = p.name || user.displayName || (user.email ? user.email.split("@")[0] : "Lumina Student");
    const cleanUsername = (p.username || fallbackName)
      .toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "_") + (p.username ? "" : "_" + user.uid.slice(0, 4));

    const newProfile = {
      uid: user.uid,
      name: fallbackName,
      username: cleanUsername,
      phone: p.phone || "",
      batchYear: p.batchYear || "",
      email: user.email || "",
      dp: user.photoURL || "./assets/lumina-logo.png",
      cover: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80",
      bio: p.batchYear ? `A/L ${p.batchYear} Student` : "Lumina Edu LK Student",
      createdAt: Date.now(),
      lastSeen: Date.now(),
      online: true,
      isAdmin: checkIsAdmin(user.email, null)
    };
    await userRef.set(newProfile).catch(() => {});
    const needsOnboarding = !p.phone && !p.batchYear;
    return { profile: newProfile, needsOnboarding };
  }

  function saveAccountToSwitcher(profile) {
    if (!profile || !profile.email) return;
    let saved = JSON.parse(localStorage.getItem("lumina_saved_accounts") || "[]");
    saved = saved.filter((a) => a.email !== profile.email);
    saved.unshift({ uid: profile.uid, name: profile.name, email: profile.email, dp: profile.dp });
    localStorage.setItem("lumina_saved_accounts", JSON.stringify(saved.slice(0, 3)));
  }

  async function ensureDefaultChannelMembership(uid) {
    if (!db || !uid) return;
    const updates = {};
    for (const chId of ["lumina_edu_lk", "lumina_note_sharing"]) {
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
    if (currentUser && currentProfile) cb(currentUser, currentProfile);
    else authReadyListeners.push(cb);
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
          await db.ref(`users/${currentUser.uid}/fcmTokens/${token.slice(-16)}`).set({ token, updatedAt: Date.now() });
        }
        return token;
      } catch (err) {
        console.warn("[FCM] Token error:", err);
      }
    }
    return "browser_notifications_enabled";
  }

  return {
    init,
    onReady,
    requestPushToken,
    setPendingSignupData,
    setPresence,
    get isLive() { return isLive; },
    get auth() { return auth; },
    get db() { return db; },
    get user() { return currentUser; },
    get profile() { return currentProfile; },
    setProfile(p) { currentProfile = p; }
  };
})();
