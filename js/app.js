/* ============================================================
   LUMINA EDU LK v2 — MAIN APPLICATION CONTROLLER
   - Home Screen: 2026 / 2027 / 2028 / 2029 Theory + Revision & Papers
   - Drill-down: Year -> Theory / Revision / Papers -> Teachers -> Lessons / Papers
   - Medium full names shown ONLY when available (Bio Papers = Sinhala Medium only)
   - Zero Sinhala in main UI; Trilingual Info Box with Close button
   - App Downloads & Contact Us (TikTok, WhatsApp, Telegram, Instagram, Facebook)
   ============================================================ */

window.LuminaToast = (message) => {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
};

window.LuminaApp = (() => {
  let navState = { year: null, category: null, teacherId: null, lessonId: null };
  let liveResources = { ...window.LuminaSyllabus.sampleResources };

  function getVisibilityConfig() {
    return JSON.parse(localStorage.getItem("lumina_visibility") || "{}");
  }
  function saveVisibilityConfig(cfg) {
    localStorage.setItem("lumina_visibility", JSON.stringify(cfg));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/visibility").set(cfg).catch(() => {});
    }
    renderClassesStage();
  }

  function getSyllabusForSubject(subjectId, includeHidden = false) {
    const custom = JSON.parse(localStorage.getItem("lumina_custom_syllabus") || "{}");
    const list = (custom[subjectId] || window.LuminaSyllabus.defaultSyllabus[subjectId] || [])
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    return includeHidden ? list : list.filter((l) => !l.hidden);
  }
  function saveSyllabusForSubject(subjectId, lessons) {
    const custom = JSON.parse(localStorage.getItem("lumina_custom_syllabus") || "{}");
    custom[subjectId] = lessons;
    localStorage.setItem("lumina_custom_syllabus", JSON.stringify(custom));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`config/syllabus/${subjectId}`).set(lessons).catch(() => {});
    }
    renderClassesStage();
  }

  function getIntegrations() {
    return JSON.parse(localStorage.getItem("lumina_integrations") || "{}");
  }
  function saveIntegrations(cfg) {
    localStorage.setItem("lumina_integrations", JSON.stringify(cfg));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/integrations").set(cfg).catch(() => {});
    }
  }

  function getSocialAndDownloadLinks() {
    const defaults = {
      android: "#download-android",
      ios: "#download-ios",
      windows: "https://apps.microsoft.com/detail/9P0393ZLCZ4G",
      tiktok: "https://tiktok.com",
      whatsapp: "https://whatsapp.com",
      telegram: "https://t.me",
      instagram: "https://instagram.com",
      facebook: "https://facebook.com"
    };
    return { ...defaults, ...JSON.parse(localStorage.getItem("lumina_links") || "{}") };
  }
  function saveSocialAndDownloadLinks(links) {
    localStorage.setItem("lumina_links", JSON.stringify(links));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/links").set(links).catch(() => {});
    }
    renderHomeFooterWidgets();
  }

  function getInfoBoxConfig() {
    const defaults = {
      title: "Welcome to Lumina Edu LK v2",
      en: "Welcome to the redesigned Lumina Edu LK! Enjoy our fast built-in PDF viewer, upgraded recording player, and Lumina Note Sharing channel.",
      si: "නවතම Lumina Edu LK වෙත සාදරයෙන් පිළිගනිමු! වේගවත් PDF Viewer පහසුකම, නවීන Recording Player එක සහ Lumina Note Sharing චැනලය දැන් ඔබට භාවිතා කළ හැක.",
      ta: "புதிய Lumina Edu LK தளத்திற்கு வரவேற்கிறோம்! வேகமான PDF பார்வையாளர், மேம்படுத்தப்பட்ட வீடியோ பிளேயர் மற்றும் Lumina Note Sharing சேனலை இப்போது பயன்படுத்தலாம்.",
      enabled: true,
      version: 1
    };
    return { ...defaults, ...JSON.parse(localStorage.getItem("lumina_info_box") || "{}") };
  }
  function saveInfoBoxConfig(info) {
    localStorage.setItem("lumina_info_box", JSON.stringify(info));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/infoBox").set(info).catch(() => {});
    }
  }

  function openTrilingualInfoBox() {
    const info = getInfoBoxConfig();
    document.getElementById("info-box-title").textContent = info.title;
    document.getElementById("info-text-en").textContent = info.en;
    document.getElementById("info-text-si").textContent = info.si;
    document.getElementById("info-text-ta").textContent = info.ta;
    document.getElementById("trilingual-info-modal").classList.remove("hidden");
  }

  function switchView(viewName) {
    document.querySelectorAll(".app-view").forEach((v) => v.classList.remove("active"));
    document.getElementById(`view-${viewName}`)?.classList.add("active");
    document.querySelectorAll(".nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === viewName);
    });
  }

  function renderBreadcrumb() {
    const bar = document.getElementById("class-breadcrumb");
    if (!navState.year) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const crumbs = [{ label: "Home", action: () => { navState = { year: null, category: null, teacherId: null, lessonId: null }; renderClassesStage(); } }];
    if (navState.year) {
      crumbs.push({ label: navState.year, action: () => { navState = { year: navState.year, category: null, teacherId: null, lessonId: null }; renderClassesStage(); } });
    }
    if (navState.category) {
      const cat = window.LuminaSyllabus.categories.find((c) => c.id === navState.category);
      crumbs.push({ label: `${navState.year} ${cat?.label || ""}`, action: () => { navState.teacherId = null; navState.lessonId = null; renderClassesStage(); } });
    }
    if (navState.teacherId) {
      const t = window.LuminaSyllabus.teachers.find((x) => x.id === navState.teacherId);
      crumbs.push({ label: t?.name || "Teacher", action: () => { navState.lessonId = null; renderClassesStage(); } });
    }

    bar.innerHTML = crumbs.map((c, idx) =>
      `<button class="crumb-btn ${idx === crumbs.length - 1 ? "current" : ""}" data-crumb="${idx}">${c.label}</button>`
    ).join("");
    bar.querySelectorAll("[data-crumb]").forEach((btn) => {
      btn.addEventListener("click", () => crumbs[Number(btn.dataset.crumb)].action());
    });
  }

  function renderClassesStage() {
    renderBreadcrumb();
    const stage = document.getElementById("classes-stage");
    const footer = document.getElementById("home-footer-widgets");
    const vis = getVisibilityConfig();

    // LEVEL 1: Home Year Buttons (2026, 2027, 2028, 2029)
    if (!navState.year) {
      footer.classList.remove("hidden");
      const visibleYears = window.LuminaSyllabus.years.filter((y) => vis[y]?.visible !== false);
      stage.innerHTML = `
        <div class="year-grid">
          ${visibleYears.map((y) => `
            <button class="year-card" data-year="${y}">
              <div>
                <div class="year-badge">${y}</div>
                <h3>${y} Theory + Revision & Papers</h3>
                <p>2019 New Syllabus • Recordings & PDFs</p>
              </div>
              <i class="fa-solid fa-chevron-right" style="color:var(--accent);"></i>
            </button>
          `).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-year]").forEach((b) => {
        b.addEventListener("click", () => { navState.year = b.dataset.year; renderClassesStage(); });
      });
      return;
    }

    footer.classList.add("hidden");

    // LEVEL 2: 3 Separate Buttons (e.g., 2026 Theory, 2026 Revision, 2026 Papers)
    if (!navState.category) {
      const yCfg = vis[navState.year] || {};
      const visibleCats = window.LuminaSyllabus.categories.filter((c) => yCfg[c.id] !== false);
      stage.innerHTML = `
        <div class="category-grid">
          ${visibleCats.map((c) => `
            <button class="class-action-card" data-cat="${c.id}">
              <div class="card-icon-circle"><i class="fa-solid ${c.icon}"></i></div>
              <h3>${navState.year} ${c.label}</h3>
              <p class="muted">${c.desc}</p>
            </button>
          `).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-cat]").forEach((b) => {
        b.addEventListener("click", () => { navState.category = b.dataset.cat; renderClassesStage(); });
      });
      return;
    }

    // LEVEL 3: Teachers List
    if (!navState.teacherId) {
      stage.innerHTML = `
        <div class="teacher-grid">
          ${window.LuminaSyllabus.teachers.map((t) => `
            <button class="class-action-card" data-teacher="${t.id}">
              <div class="card-icon-circle" style="color:${t.accent};background:${t.accent}22;">
                <i class="fa-solid ${t.icon}"></i>
              </div>
              <div class="paper-tag" style="align-self:flex-start;">${t.subjectName}</div>
              <h3>${t.name}</h3>
              <p class="muted">${navState.year} ${navState.category.toUpperCase()}${navState.category === "papers" && t.papersSinhalaOnly ? " • Sinhala Medium" : ""}</p>
            </button>
          `).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-teacher]").forEach((b) => {
        b.addEventListener("click", () => { navState.teacherId = b.dataset.teacher; renderClassesStage(); });
      });
      return;
    }

    const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === navState.teacherId);

    // LEVEL 4A: Papers View (Full Papers, Main Papers, Half Papers with Dynamic SM/EM/TM Mediums)
    if (navState.category === "papers") {
      const key = `${navState.year}_papers_${teacher.id}`;
      const papers = liveResources[key] || [];
      if (!papers.length) {
        stage.innerHTML = `
          <div class="glass-card" style="text-align:center;padding:36px 20px;">
            <i class="fa-solid fa-folder-open" style="font-size:2rem;color:var(--accent);margin-bottom:10px;"></i>
            <h3>No Papers Uploaded Yet</h3>
            <p class="muted">Papers for ${navState.year} ${teacher.name} will appear here automatically once published from Admin.</p>
          </div>
        `;
        return;
      }

      stage.innerHTML = papers.map((p) => `
        <div class="paper-card">
          <div class="paper-card-header">
            <div>
              <h3>${p.title}</h3>
              <span class="muted">${p.date || ""}</span>
            </div>
            <span class="paper-tag">${p.paperType || "Paper"}</span>
          </div>
          ${(p.sections || []).map((sec) => {
            // Bio strictly Sinhala Medium only; others show full names ONLY for mediums that exist
            const allowedMediums = teacher.papersSinhalaOnly
              ? Object.entries(sec.mediums || {}).filter(([k]) => k === "sm")
              : Object.entries(sec.mediums || {});

            return `
              <div>
                <div style="font-size:0.84rem;font-weight:700;margin-bottom:8px;color:var(--text-secondary);">${sec.label}</div>
                <div class="medium-btn-group">
                  ${allowedMediums.map(([medKey, url]) => {
                    const medLabel = window.LuminaSyllabus.mediumLabels[medKey] || medKey.toUpperCase();
                    if (sec.kind === "video") {
                      return `<button class="resource-btn video" data-open-video="${url}" data-res-title="${p.title} — ${sec.label} (${medLabel})"><i class="fa-solid fa-play"></i> Watch (${medLabel})</button>`;
                    }
                    return `<button class="resource-btn" data-open-pdf="${url}" data-res-title="${p.title} — ${sec.label} (${medLabel})"><i class="fa-solid fa-file-pdf"></i> ${medLabel}</button>`;
                  }).join("")}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `).join("");

      bindResourceTriggers(stage);
      return;
    }

    // LEVEL 4B: Theory / Revision 2019 New A/L Syllabus Lessons
    if (!navState.lessonId) {
      const lessons = getSyllabusForSubject(teacher.subjectId);
      stage.innerHTML = `
        <div class="lesson-list">
          ${lessons.map((l, idx) => `
            <div class="lesson-row" data-lesson-id="${l.id}">
              <div style="display:flex;align-items:center;gap:12px;">
                <div class="lesson-num">${String(idx + 1).padStart(2, "0")}</div>
                <div>
                  <div style="font-weight:700;">${l.title}</div>
                  <div class="muted" style="font-size:0.78rem;">${navState.year} ${navState.category.toUpperCase()} • ${teacher.name}</div>
                </div>
              </div>
              <i class="fa-solid fa-chevron-right" style="color:var(--text-secondary);"></i>
            </div>
          `).join("")}
        </div>
      `;
      stage.querySelectorAll("[data-lesson-id]").forEach((row) => {
        row.addEventListener("click", () => { navState.lessonId = row.dataset.lessonId; renderClassesStage(); });
      });
      return;
    }

    // LEVEL 5: Recordings & Sinhala Medium Tutes inside a Lesson
    const lessonKey = `${navState.year}_${navState.category}_${teacher.id}_${navState.lessonId}`;
    const items = liveResources[lessonKey] || [];
    stage.innerHTML = items.length
      ? items.map((item) => `
          <div class="paper-card">
            <div class="paper-card-header">
              <h3>${item.title}</h3>
              <span class="muted">${item.date || ""}</span>
            </div>
            <div class="medium-btn-group">
              ${item.videoUrl ? `<button class="resource-btn video" data-open-video="${item.videoUrl}" data-res-title="${item.title}"><i class="fa-solid fa-play"></i> Watch Recording</button>` : ""}
              ${item.pdfUrl ? `<button class="resource-btn" data-open-pdf="${item.pdfUrl}" data-res-title="${item.title} Tute"><i class="fa-solid fa-file-pdf"></i> View / Download Tute</button>` : ""}
            </div>
          </div>
        `).join("")
      : `
        <div class="glass-card" style="text-align:center;padding:36px 20px;">
          <i class="fa-solid fa-video" style="font-size:2rem;color:var(--accent);margin-bottom:10px;"></i>
          <h3>No Recordings Yet</h3>
          <p class="muted">Recordings and Sinhala Medium tutes for this lesson will appear here once uploaded.</p>
        </div>
      `;
    bindResourceTriggers(stage);
  }

  function bindResourceTriggers(root) {
    root.querySelectorAll("[data-open-pdf]").forEach((btn) => {
      btn.addEventListener("click", () => window.LuminaPDFViewer.open(btn.dataset.openPdf, btn.dataset.resTitle));
    });
    root.querySelectorAll("[data-open-video]").forEach((btn) => {
      btn.addEventListener("click", () => window.LuminaVideoPlayer.open(btn.dataset.openVideo, btn.dataset.resTitle));
    });
  }

  function renderHomeFooterWidgets() {
    const links = getSocialAndDownloadLinks();
    const dlBox = document.getElementById("download-buttons-container");
    if (dlBox) {
      dlBox.innerHTML = `
        <a class="download-btn" href="${links.android}" target="_blank" rel="noopener"><i class="fa-brands fa-android"></i> Android APK</a>
        <a class="download-btn" href="${links.ios}" target="_blank" rel="noopener"><i class="fa-brands fa-apple"></i> iOS IPA</a>
        <a class="download-btn" href="${links.windows}" target="_blank" rel="noopener"><i class="fa-brands fa-windows"></i> Windows Store</a>
      `;
    }
    const socBox = document.getElementById("social-buttons-container");
    if (socBox) {
      socBox.innerHTML = `
        <a class="social-pill" href="${links.tiktok}" target="_blank" rel="noopener"><i class="fa-brands fa-tiktok"></i> TikTok</a>
        <a class="social-pill" href="${links.whatsapp}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>
        <a class="social-pill" href="${links.telegram}" target="_blank" rel="noopener"><i class="fa-brands fa-telegram"></i> Telegram</a>
        <a class="social-pill" href="${links.instagram}" target="_blank" rel="noopener"><i class="fa-brands fa-instagram"></i> Instagram</a>
        <a class="social-pill" href="${links.facebook}" target="_blank" rel="noopener"><i class="fa-brands fa-facebook"></i> Facebook</a>
      `;
    }
  }

  function bindGlobalUI() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.nav));
    });
    document.getElementById("brand-home-trigger")?.addEventListener("click", () => {
      navState = { year: null, category: null, teacherId: null, lessonId: null };
      switchView("home");
      renderClassesStage();
    });
    document.getElementById("open-info-btn")?.addEventListener("click", openTrilingualInfoBox);
    document.getElementById("close-info-modal")?.addEventListener("click", () => {
      document.getElementById("trilingual-info-modal").classList.add("hidden");
    });
    document.getElementById("ack-info-modal")?.addEventListener("click", () => {
      document.getElementById("trilingual-info-modal").classList.add("hidden");
    });

    document.querySelectorAll("[data-lang]").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll("[data-lang]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const lang = tab.dataset.lang;
        document.querySelectorAll("[data-lang-block]").forEach((blk) => {
          blk.classList.toggle("hidden", lang !== "all" && blk.dataset.langBlock !== lang);
        });
      });
    });

    document.getElementById("admin-quick-btn")?.addEventListener("click", () => switchView("admin"));
    document.getElementById("open-admin-from-settings")?.addEventListener("click", () => switchView("admin"));
    document.getElementById("exit-admin-btn")?.addEventListener("click", () => switchView("home"));
    document.getElementById("top-profile-btn")?.addEventListener("click", () => switchView("settings"));

    document.getElementById("enable-push-btn")?.addEventListener("click", async () => {
      const tok = await window.LuminaFirebase.requestPushToken();
      window.LuminaToast?.(tok ? "Push notifications enabled!" : "Permission not granted.");
    });

    document.getElementById("toggle-theme-btn")?.addEventListener("click", (e) => {
      const html = document.documentElement;
      const next = html.dataset.theme === "dark" ? "light" : "dark";
      html.dataset.theme = next;
      e.currentTarget.innerHTML = next === "dark"
        ? `<i class="fa-solid fa-moon"></i> Dark`
        : `<i class="fa-solid fa-sun"></i> Light`;
    });

    document.getElementById("save-profile-btn")?.addEventListener("click", async () => {
      const p = window.LuminaFirebase.profile;
      p.name = document.getElementById("settings-display-name").value.trim() || p.name;
      p.username = document.getElementById("settings-username").value.trim().replace(/^@/, "") || p.username;
      p.bio = document.getElementById("settings-bio").value.trim();
      window.LuminaFirebase.setProfile(p);
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`users/${p.uid}`).update({ name: p.name, username: p.username, bio: p.bio, dp: p.dp });
      }
      window.LuminaToast?.("Profile updated!");
    });

    document.getElementById("settings-dp-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        window.LuminaFirebase.profile.dp = reader.result;
        document.getElementById("settings-dp-preview").src = reader.result;
        document.getElementById("top-user-dp").src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    bindAuthModal();
  }

  function bindAuthModal() {
    let mode = "login";
    document.querySelectorAll("[data-auth-mode]").forEach((t) => {
      t.addEventListener("click", () => {
        mode = t.dataset.authMode;
        document.querySelectorAll("[data-auth-mode]").forEach((x) => x.classList.remove("active"));
        t.classList.add("active");
        document.getElementById("signup-fields").classList.toggle("hidden", mode !== "signup");
        document.getElementById("auth-submit-btn").textContent = mode === "signup" ? "Create Account" : "Sign In";
      });
    });

    document.getElementById("auth-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!window.LuminaFirebase.isLive) return;
      const email = document.getElementById("auth-email").value.trim();
      const pass = document.getElementById("auth-password").value;
      const errBox = document.getElementById("auth-error");
      errBox.classList.add("hidden");
      try {
        if (mode === "signup") {
          const cred = await window.LuminaFirebase.auth.createUserWithEmailAndPassword(email, pass);
          const name = document.getElementById("auth-name").value.trim();
          if (name) await cred.user.updateProfile({ displayName: name });
        } else {
          await window.LuminaFirebase.auth.signInWithEmailAndPassword(email, pass);
        }
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
      }
    });

    document.getElementById("google-signin-btn")?.addEventListener("click", () => {
      if (!window.LuminaFirebase.isLive) return;
      const provider = new firebase.auth.GoogleAuthProvider();
      window.LuminaFirebase.auth.signInWithPopup(provider).catch((err) => window.LuminaToast?.(err.message));
    });

    document.getElementById("guest-signin-btn")?.addEventListener("click", () => {
      if (!window.LuminaFirebase.isLive) return;
      window.LuminaFirebase.auth.signInAnonymously().catch((err) => window.LuminaToast?.(err.message));
    });

    document.getElementById("signout-btn")?.addEventListener("click", () => {
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.auth) {
        window.LuminaFirebase.auth.signOut();
      } else {
        window.LuminaToast?.("Signed out (Local Demo Mode).");
      }
    });
  }

  function boot() {
    window.LuminaPDFViewer.init();
    window.LuminaVideoPlayer.init();
    bindGlobalUI();

    window.LuminaFirebase.init();
    window.LuminaFirebase.onReady((user, profile) => {
      document.getElementById("top-user-dp").src = profile.dp;
      document.getElementById("settings-dp-preview").src = profile.dp;
      document.getElementById("settings-display-name").value = profile.name || "";
      document.getElementById("settings-username").value = profile.username || "";
      document.getElementById("settings-bio").value = profile.bio || "";
      if (profile.isAdmin) {
        document.getElementById("admin-quick-btn").classList.remove("hidden");
      }

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        window.LuminaFirebase.db.ref("resources").on("value", (snap) => {
          const val = snap.val();
          if (val) { liveResources = { ...liveResources, ...val }; renderClassesStage(); }
        });
      }

      renderClassesStage();
      renderHomeFooterWidgets();
      window.LuminaChat.init(profile);
      window.LuminaAdmin.init();

      const info = getInfoBoxConfig();
      const seenVersion = localStorage.getItem("lumina_seen_info_v");
      if (info.enabled && String(info.version) !== seenVersion) {
        openTrilingualInfoBox();
        localStorage.setItem("lumina_seen_info_v", String(info.version));
      }
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./firebase-messaging-sw.js").catch(() => {});
    }
  }

  document.addEventListener("DOMContentLoaded", boot);

  return {
    getVisibilityConfig,
    saveVisibilityConfig,
    getSyllabusForSubject,
    saveSyllabusForSubject,
    getIntegrations,
    saveIntegrations,
    getSocialAndDownloadLinks,
    saveSocialAndDownloadLinks,
    getInfoBoxConfig,
    saveInfoBoxConfig,
    switchView
  };
})();
