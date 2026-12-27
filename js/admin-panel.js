/* ============================================================
   LUMINA EDU LK v2.3 — ADMIN PANEL CONTROLLER
   - Admin Lock Gate (default januzz / 0308 + Email Reset to rajithathejan21@gmail.com)
   - Tab 1: Papers Smart Telegram Auto-Upload
   - Tab 2: Paper Discussions YouTube Manager (Select Year -> Teacher -> Paper -> Paste YT URL)
   - Tab 3: Classic MindSpark Recordings & Whole Unit Tute Upload
   - Tab 4: Syllabus & Visibility Matrix
   - Tab 5: Logged-In Users Directory
   - Tab 6: Push Broadcast
   - Tab 7: Sheets, Links, Trilingual Info Box & Admin Lock Settings
   ============================================================ */

window.LuminaAdmin = (() => {
  let isAdminUnlocked = false;
  let adminCreds = { username: "januzz", password: "0308", recoveryEmail: "rajithathejan21@gmail.com" };

  function init() {
    loadAdminCredentials();
    bindLockModal();
    bindTabs();
    populateDropdowns();
    loadIntegrationsIntoForm();
    renderVisibilityMatrix();
    renderLessonEditor();
    bindActions();
  }

  function loadAdminCredentials() {
    const local = JSON.parse(localStorage.getItem("lumina_admin_auth") || "null");
    if (local && local.username && local.password) adminCreds = { ...adminCreds, ...local };

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref("config/adminAuth").on("value", (snap) => {
        const val = snap.val();
        if (val && val.username && val.password) {
          adminCreds = { ...adminCreds, ...val };
          localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds));
        }
      });
    }
  }

  function requestOpenAdmin() {
    if (isAdminUnlocked) {
      window.LuminaApp.switchView("admin");
    try {
      const cfg = window.LuminaApp.getIntegrations();
      const bUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      fetch(`${bUrl}/health`, { mode: "cors" }).catch(() => {});
    } catch {}
      renderLoggedInUsers();
      refreshDiscussionPapersDropdown();
      return;
    }
    document.getElementById("admin-lock-error")?.classList.add("hidden");
    document.getElementById("admin-lock-user").value = "";
    document.getElementById("admin-lock-pass").value = "";
    document.getElementById("admin-lock-modal").classList.remove("hidden");
    document.getElementById("admin-lock-user")?.focus();
  }

  function lockAndExit() {
    isAdminUnlocked = false;
    window.LuminaApp.switchView("home");
    window.LuminaToast?.("Admin Panel locked.");
  }

  function bindLockModal() {
    document.getElementById("close-admin-lock")?.addEventListener("click", () => {
      document.getElementById("admin-lock-modal").classList.add("hidden");
    });

    document.getElementById("admin-lock-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const u = document.getElementById("admin-lock-user").value.trim();
      const p = document.getElementById("admin-lock-pass").value;
      const errBox = document.getElementById("admin-lock-error");

      if (u === adminCreds.username && p === adminCreds.password) {
        isAdminUnlocked = true;
        errBox.classList.add("hidden");
        document.getElementById("admin-lock-modal").classList.add("hidden");
        document.getElementById("cfg-admin-user").value = adminCreds.username;
        window.LuminaApp.switchView("admin");
        renderLoggedInUsers();
        refreshDiscussionPapersDropdown();
        window.LuminaToast?.("Admin Panel unlocked!");
      } else {
        errBox.textContent = "Invalid Admin username or password.";
        errBox.classList.remove("hidden");
      }
    });

    document.getElementById("admin-forgot-btn")?.addEventListener("click", async () => {
      const cfg = window.LuminaApp.getIntegrations();
      const backend = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
      try {
        const res = await fetch(`${backend}/api/v1/admin/reset-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "rajithathejan21@gmail.com", username: adminCreds.username })
        });
        const data = await res.json();
        window.LuminaToast?.(data.message || "Reset email sent to rajithathejan21@gmail.com!");
      } catch {
        window.LuminaToast?.("Reset request logged for rajithathejan21@gmail.com.");
      }
    });
  }

  function bindTabs() {
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".admin-panel-tab").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const tabId = btn.dataset.adminTab;
        document.getElementById(`admin-tab-${tabId}`)?.classList.add("active");
        if (tabId === "users") renderLoggedInUsers();
        if (tabId === "discussions") refreshDiscussionPapersDropdown();
      });
    });
  }

  function populateDropdowns() {
    const teacherOptions = window.LuminaSyllabus.teachers
      .map((t) => `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`)
      .join("");

    ["ingest-teacher", "disc-teacher", "rec-teacher"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = teacherOptions;
    });

    const recTeacher = document.getElementById("rec-teacher");
    if (recTeacher) {
      const updateRecLessons = () => {
        const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === recTeacher.value);
        const lessons = window.LuminaApp.getSyllabusForSubject(teacher?.subjectId || "physics");
        const lessonSel = document.getElementById("rec-lesson");
        if (lessonSel) {
          lessonSel.innerHTML = lessons.map((l) => `<option value="${l.id}">${l.title}</option>`).join("");
        }
      };
      recTeacher.addEventListener("change", updateRecLessons);
      updateRecLessons();
    }

    document.getElementById("disc-year")?.addEventListener("change", refreshDiscussionPapersDropdown);
    document.getElementById("disc-teacher")?.addEventListener("change", refreshDiscussionPapersDropdown);
  }

  async function refreshDiscussionPapersDropdown() {
    const year = document.getElementById("disc-year")?.value;
    const teacherId = document.getElementById("disc-teacher")?.value;
    const paperSel = document.getElementById("disc-paper-select");
    if (!year || !teacherId || !paperSel) return;

    const key = `${year}_papers_${teacherId}`;
    let papers = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const snap = await window.LuminaFirebase.db.ref(`resources/${key}`).once("value").catch(() => null);
      const val = snap?.val();
      papers = Array.isArray(val) ? val : Object.values(val || {});
    }

    if (!papers.length) {
      paperSel.innerHTML = `<option value="">No papers uploaded for this teacher yet</option>`;
      return;
    }

    paperSel.innerHTML = papers
      .map((p, idx) => `<option value="${idx}">${p.title || `Paper #${idx + 1}`}</option>`)
      .join("");
  }

  async function savePaperDiscussionLinks() {
    const year = document.getElementById("disc-year").value;
    const teacherId = document.getElementById("disc-teacher").value;
    const paperIdx = parseInt(document.getElementById("disc-paper-select").value, 10);
    const fullYt = document.getElementById("disc-full-yt").value.trim();
    const mcqYt = document.getElementById("disc-mcq-yt").value.trim();
    const essayYt = document.getElementById("disc-essay-yt").value.trim();

    if (isNaN(paperIdx)) {
      window.LuminaToast?.("Select a paper first.");
      return;
    }
    if (!fullYt && !mcqYt && !essayYt) {
      window.LuminaToast?.("Paste at least one YouTube Discussion URL.");
      return;
    }

    const key = `${year}_papers_${teacherId}`;
    const ref = window.LuminaFirebase.db.ref(`resources/${key}`);
    const snap = await ref.once("value");
    const val = snap.val();
    const papers = Array.isArray(val) ? val : Object.values(val || {});
    const target = papers[paperIdx];
    if (!target) {
      window.LuminaToast?.("Selected paper not found.");
      return;
    }

    target.sections = target.sections || [];
    const upsertVideoSection = (label, url) => {
      if (!url) return;
      const existing = target.sections.find((s) => s.label === label && s.kind === "video");
      if (existing) {
        existing.mediums = { sm: url };
      } else {
        target.sections.push({ label, kind: "video", mediums: { sm: url } });
      }
    };

    upsertVideoSection("PAPER DISCUSSION", fullYt);
    upsertVideoSection("MCQ DISCUSSION", mcqYt);
    upsertVideoSection("ESSAY DISCUSSION", essayYt);

    await ref.set(papers);
    document.getElementById("disc-full-yt").value = "";
    document.getElementById("disc-mcq-yt").value = "";
    document.getElementById("disc-essay-yt").value = "";
    window.LuminaToast?.(`Discussion YouTube link(s) added to ${target.title}!`);
  }

  function bindActions() {
    document.getElementById("exit-admin-btn")?.addEventListener("click", lockAndExit);
    document.getElementById("run-ingest-btn")?.addEventListener("click", runSmartPaperIngest);
    document.getElementById("save-discussion-btn")?.addEventListener("click", savePaperDiscussionLinks);
    document.getElementById("save-recording-btn")?.addEventListener("click", publishClassicRecording);
    document.getElementById("admin-syl-subject")?.addEventListener("change", renderLessonEditor);
    document.getElementById("admin-add-lesson-btn")?.addEventListener("click", addNewLesson);
    document.getElementById("refresh-users-btn")?.addEventListener("click", renderLoggedInUsers);
    document.getElementById("send-push-broadcast-btn")?.addEventListener("click", sendCustomBroadcast);
    document.getElementById("save-admin-creds-btn")?.addEventListener("click", saveAdminCredentials);
    document.getElementById("save-integrations-btn")?.addEventListener("click", saveIntegrations);
    document.getElementById("test-sheets-btn")?.addEventListener("click", testGoogleSheetsSync);
    document.getElementById("save-links-btn")?.addEventListener("click", saveLinks);
    document.getElementById("save-info-box-btn")?.addEventListener("click", saveInfoBox);
  }

  async function saveAdminCredentials() {
    const newUser = document.getElementById("cfg-admin-user").value.trim();
    const newPass = document.getElementById("cfg-admin-pass").value.trim();
    if (!newUser || !newPass) {
      window.LuminaToast?.("Enter both new username and new password.");
      return;
    }
    adminCreds = { username: newUser, password: newPass, recoveryEmail: "rajithathejan21@gmail.com" };
    localStorage.setItem("lumina_admin_auth", JSON.stringify(adminCreds));
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref("config/adminAuth").set(adminCreds).catch(() => {});
    }
    document.getElementById("cfg-admin-pass").value = "";
    window.LuminaToast?.("Admin Panel username & password updated!");
  }

  async function runSmartPaperIngest() {
    const logEl = document.getElementById("ingest-status-log");
    const link = document.getElementById("ingest-link").value.trim();
    if (!link) {
      window.LuminaToast?.("Please paste a valid Telegram Paper link.");
      return;
    }

    const year = document.getElementById("ingest-year").value;
    const teacherId = document.getElementById("ingest-teacher").value;
    const paperType = document.getElementById("ingest-papertype").value;
    const extraYt = document.getElementById("ingest-extra-yt")?.value.trim() || "";
    const sendPush = document.getElementById("ingest-send-push").checked;
    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");

    logEl.classList.remove("hidden");
    const t0 = performance.now();
    logEl.textContent = "⚡ Turbo Parallel Engine running (Telegram + C++ + R2)... 0.0s";
    const timer = setInterval(() => {
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      logEl.textContent = `⚡ Turbo Parallel Engine running (Telegram + C++ + R2)... ${sec}s`;
    }, 100);

    const payload = {
      message_link: link,
      year,
      category: "papers",
      teacher_id: teacherId,
      lesson_id: null,
      paper_type: paperType,
      extra_youtube_url: extraYt || null,
      filter_sinhala_tutes: true,
      send_push_notification: sendPush
    };

    try {
      const res = await fetch(`${backendUrl}/api/v1/ingest/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      clearInterval(timer);
      if (!res.ok) throw new Error(data.detail || "Ingestion failed");
      const totalSec = ((performance.now() - t0) / 1000).toFixed(2);
      const srvSec = data.elapsed_sec ? ` (Engine: ${data.elapsed_sec}s)` : "";
      logEl.textContent = `⚡ Success in ${totalSec}s${srvSec}!\nTitle: ${data.title}\nUploaded Clean Files: ${(data.uploaded_files || []).length}\nPush Sent: ${data.push_sent ? "Yes" : "No"}`;
      document.getElementById("ingest-link").value = "";
      if (document.getElementById("ingest-extra-yt")) document.getElementById("ingest-extra-yt").value = "";
      refreshDiscussionPapersDropdown();
      window.LuminaToast?.(`Published in ${totalSec}s!`);
    } catch (err) {
      clearInterval(timer);
      logEl.textContent = `Error: ${err.message}`;
    }
  }

  async function publishClassicRecording() {
    const year = document.getElementById("rec-year").value;
    const category = document.getElementById("rec-category").value;
    const teacherId = document.getElementById("rec-teacher").value;
    const lessonId = document.getElementById("rec-lesson").value;
    const title = document.getElementById("rec-title").value.trim();
    const videoUrl = document.getElementById("rec-video-url").value.trim();
    let pdfUrl = document.getElementById("rec-pdf-url").value.trim();
    const pdfFile = document.getElementById("rec-pdf-file")?.files?.[0];
    const wholeUnitTute = document.getElementById("rec-whole-tute").checked;
    const crossTheory = document.getElementById("rec-cross-theory").checked;
    const sendPush = document.getElementById("rec-send-push").checked;

    if (!title || (!videoUrl && !pdfUrl && !pdfFile)) {
      window.LuminaToast?.("Enter a title and at least a YouTube URL or PDF Tute.");
      return;
    }

    const btn = document.getElementById("save-recording-btn");
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Publishing...`;

    try {
      if (pdfFile && window.LuminaChat?.uploadFileToR2) {
        pdfUrl = await window.LuminaChat.uploadFileToR2(pdfFile, "tutes");
      }

      const entry = {
        id: "rec_" + Date.now(),
        title,
        date: new Date().toISOString().slice(0, 10),
        videoUrl: videoUrl || "",
        pdfUrl: pdfUrl || "",
        wholeUnitTute: !!wholeUnitTute,
        createdAt: Date.now()
      };

      const keysToPublish = [`${year}_${category}_${teacherId}_${lessonId}`];
      if (crossTheory && category === "revision") {
        keysToPublish.push(`${year}_theory_${teacherId}_${lessonId}`);
      }

      for (const key of keysToPublish) {
        if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
          const ref = window.LuminaFirebase.db.ref(`resources/${key}`);
          const snap = await ref.once("value");
          const arr = Array.isArray(snap.val()) ? snap.val() : Object.values(snap.val() || {});
          arr.unshift(entry);
          await ref.set(arr);
        }
      }

      if (sendPush) {
        const cfg = window.LuminaApp.getIntegrations();
        const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
        const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === teacherId);
        fetch(`${backendUrl}/api/v1/notify/broadcast`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `${year} ${category.toUpperCase()} — ${teacher?.name || "Lumina"}`,
            body: `New ${wholeUnitTute ? "Whole Unit Tute" : "Recording"}: ${title}`,
            topic: "all_users"
          })
        }).catch(() => {});
      }

      document.getElementById("rec-title").value = "";
      document.getElementById("rec-video-url").value = "";
      document.getElementById("rec-pdf-url").value = "";
      if (document.getElementById("rec-pdf-file")) document.getElementById("rec-pdf-file").value = "";
      document.getElementById("rec-whole-tute").checked = false;
      document.getElementById("rec-cross-theory").checked = false;

      window.LuminaToast?.(
        crossTheory && category === "revision"
          ? `Published to both ${year} Revision and ${year} Theory!`
          : "Recording / Tute published cleanly!"
      );
    } catch (err) {
      window.LuminaToast?.(`Failed to publish: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-plus"></i> Publish Recording / Tute`;
    }
  }

  async function renderLoggedInUsers() {
    const listEl = document.getElementById("admin-users-list");
    const countEl = document.getElementById("admin-users-count");
    if (!listEl) return;

    let users = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      try {
        const snap = await window.LuminaFirebase.db.ref("users").once("value");
        const val = snap.val() || {};
        users = Object.entries(val).map(([uid, u]) => ({ ...u, uid }));
      } catch {}
    } else {
      users = Object.values(window.LuminaChat?.getUsersDirectory?.() || {});
    }

    users.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    if (countEl) countEl.textContent = String(users.length);

    if (!users.length) {
      listEl.innerHTML = `<div class="muted" style="padding:12px;">No registered users found yet.</div>`;
      return;
    }

    listEl.innerHTML = users.map((u) => {
      const seenStr = u.lastSeen ? new Date(u.lastSeen).toLocaleString() : "Unknown";
      return `
        <div class="admin-lesson-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <img src="${u.dp || "./assets/lumina-logo.png"}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;" />
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${u.name || "Student"} <span class="muted">(@${u.username || "user"})</span></div>
              <div class="muted" style="font-size:0.75rem;">${u.email || "Guest"}${u.phone ? ` • ${u.phone}` : ""} • Last seen: ${seenStr}</div>
            </div>
          </div>
          <span class="paper-tag">${u.online ? "Online" : "Active"}</span>
        </div>
      `;
    }).join("");
  }

  function renderVisibilityMatrix() {
    const box = document.getElementById("admin-visibility-matrix");
    if (!box) return;
    const vis = window.LuminaApp.getVisibilityConfig();

    box.innerHTML = window.LuminaSyllabus.years.map((y) => {
      const yCfg = vis[y] || { visible: true, theory: true, revision: true, papers: true, fullPaper: true, halfPaper: true };
      return `
        <div class="vis-card">
          <strong>Batch ${y}</strong>
          <label class="vis-row"><span>Show ${y} Home Button</span><input type="checkbox" data-vis="${y}.visible" ${yCfg.visible !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Theory</span><input type="checkbox" data-vis="${y}.theory" ${yCfg.theory !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Revision</span><input type="checkbox" data-vis="${y}.revision" ${yCfg.revision !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>${y} Papers</span><input type="checkbox" data-vis="${y}.papers" ${yCfg.papers !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>Full Papers</span><input type="checkbox" data-vis="${y}.fullPaper" ${yCfg.fullPaper !== false ? "checked" : ""} /></label>
          <label class="vis-row"><span>Half Papers</span><input type="checkbox" data-vis="${y}.halfPaper" ${yCfg.halfPaper !== false ? "checked" : ""} /></label>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-vis]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const [year, key] = cb.dataset.vis.split(".");
        const updated = window.LuminaApp.getVisibilityConfig();
        updated[year] = updated[year] || { visible: true, theory: true, revision: true, papers: true, fullPaper: true, halfPaper: true };
        updated[year][key] = cb.checked;
        window.LuminaApp.saveVisibilityConfig(updated);
        window.LuminaToast?.(`Updated ${year} ${key} visibility`);
      });
    });
  }

  function renderLessonEditor() {
    const subjectId = document.getElementById("admin-syl-subject")?.value || "physics";
    const listEl = document.getElementById("admin-lesson-list");
    if (!listEl) return;
    const lessons = window.LuminaApp.getSyllabusForSubject(subjectId, true);

    listEl.innerHTML = lessons.map((l, idx) => `
      <div class="admin-lesson-item">
        <span><strong>#${idx + 1}</strong> ${l.title} ${l.hidden ? '<span class="muted">(Hidden)</span>' : ""}</span>
        <div style="display:flex;gap:6px;">
          <button class="icon-btn" data-move-up="${idx}" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>
          <button class="icon-btn" data-move-down="${idx}" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>
          <button class="icon-btn" data-rename="${idx}" title="Rename"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn" data-toggle-hide="${idx}" title="Hide/Show"><i class="fa-solid ${l.hidden ? "fa-eye-slash" : "fa-eye"}"></i></button>
        </div>
      </div>
    `).join("");

    const persist = (arr) => {
      arr.forEach((item, i) => { item.order = i + 1; });
      window.LuminaApp.saveSyllabusForSubject(subjectId, arr);
      renderLessonEditor();
      populateDropdowns();
    };

    listEl.querySelectorAll("[data-move-up]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.moveUp);
      if (i > 0) { [lessons[i - 1], lessons[i]] = [lessons[i], lessons[i - 1]]; persist(lessons); }
    }));
    listEl.querySelectorAll("[data-move-down]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.moveDown);
      if (i < lessons.length - 1) { [lessons[i + 1], lessons[i]] = [lessons[i], lessons[i + 1]]; persist(lessons); }
    }));
    listEl.querySelectorAll("[data-rename]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.rename);
      const next = prompt("Rename lesson:", lessons[i].title);
      if (next) { lessons[i].title = next.trim(); persist(lessons); }
    }));
    listEl.querySelectorAll("[data-toggle-hide]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.toggleHide);
      lessons[i].hidden = !lessons[i].hidden;
      persist(lessons);
    }));
  }

  function addNewLesson() {
    const subjectId = document.getElementById("admin-syl-subject").value;
    const title = document.getElementById("admin-new-lesson-title").value.trim();
    const posInput = parseInt(document.getElementById("admin-new-lesson-pos").value, 10);
    if (!title) return;

    const lessons = window.LuminaApp.getSyllabusForSubject(subjectId, true);
    const newLesson = { id: `${subjectId}_${Date.now()}`, order: lessons.length + 1, title, hidden: false };
    if (!isNaN(posInput) && posInput >= 1 && posInput <= lessons.length + 1) {
      lessons.splice(posInput - 1, 0, newLesson);
    } else {
      lessons.push(newLesson);
    }
    lessons.forEach((item, i) => { item.order = i + 1; });
    window.LuminaApp.saveSyllabusForSubject(subjectId, lessons);
    document.getElementById("admin-new-lesson-title").value = "";
    renderLessonEditor();
    populateDropdowns();
    window.LuminaToast?.("Lesson inserted into syllabus!");
  }

  async function sendCustomBroadcast() {
    const title = document.getElementById("push-title").value.trim();
    const body = document.getElementById("push-body").value.trim();
    const topic = document.getElementById("push-topic").value;
    const image = document.getElementById("push-image").value.trim();
    if (!title || !body) {
      window.LuminaToast?.("Enter both title and message body.");
      return;
    }

    const cfg = window.LuminaApp.getIntegrations();
    const backendUrl = (cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com").replace(/\/$/, "");
    try {
      await fetch(`${backendUrl}/api/v1/notify/broadcast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, topic, image })
      });
      window.LuminaToast?.("Push notification broadcast sent to all subscribers!");
    } catch (err) {
      window.LuminaToast?.(`Broadcast failed: ${err.message}`);
    }
  }

  function loadIntegrationsIntoForm() {
    const cfg = window.LuminaApp.getIntegrations();
    document.getElementById("cfg-sheets-url").value = cfg.sheetsUrl || "";
    document.getElementById("cfg-sheets-id").value = cfg.sheetsId || "";
    document.getElementById("cfg-backend-url").value = cfg.backendUrl || "https://lumina-edu-lk-core.onrender.com";

    const links = window.LuminaApp.getSocialAndDownloadLinks();
    document.getElementById("link-tiktok").value = links.tiktok || "";
    document.getElementById("link-whatsapp").value = links.whatsapp || "";
    document.getElementById("link-telegram").value = links.telegram || "";
    document.getElementById("link-instagram").value = links.instagram || "";
    document.getElementById("link-facebook").value = links.facebook || "";
    document.getElementById("link-android").value = links.android || "";
    document.getElementById("link-ios").value = links.ios || "";
    document.getElementById("link-windows").value = links.windows || "";

    const info = window.LuminaApp.getInfoBoxConfig();
    document.getElementById("edit-info-title").value = info.title || "";
    document.getElementById("edit-info-en").value = info.en || "";
    document.getElementById("edit-info-si").value = info.si || "";
    document.getElementById("edit-info-ta").value = info.ta || "";
    document.getElementById("edit-info-enabled").checked = info.enabled !== false;
  }

  function saveIntegrations() {
    const cfg = {
      sheetsUrl: document.getElementById("cfg-sheets-url").value.trim(),
      sheetsId: document.getElementById("cfg-sheets-id").value.trim(),
      backendUrl: document.getElementById("cfg-backend-url").value.trim() || "https://lumina-edu-lk-core.onrender.com"
    };
    window.LuminaApp.saveIntegrations(cfg);
    window.LuminaToast?.("Google Sheets API & Backend config saved!");
  }

  async function testGoogleSheetsSync() {
    const cfg = window.LuminaApp.getIntegrations();
    if (!cfg.sheetsUrl) {
      window.LuminaToast?.("Enter your Google Apps Script Web App URL first.");
      return;
    }
    try {
      const res = await fetch(`${cfg.sheetsUrl}?action=ping`);
      const data = await res.json();
      window.LuminaToast?.(`Google Sheets Connected: ${data.status || "OK"}`);
    } catch {
      window.LuminaToast?.("Could not reach Sheets URL. Check deployment permissions (Anyone).");
    }
  }

  function saveLinks() {
    const links = {
      tiktok: document.getElementById("link-tiktok").value.trim(),
      whatsapp: document.getElementById("link-whatsapp").value.trim(),
      telegram: document.getElementById("link-telegram").value.trim(),
      instagram: document.getElementById("link-instagram").value.trim(),
      facebook: document.getElementById("link-facebook").value.trim(),
      android: document.getElementById("link-android").value.trim(),
      ios: document.getElementById("link-ios").value.trim(),
      windows: document.getElementById("link-windows").value.trim()
    };
    window.LuminaApp.saveSocialAndDownloadLinks(links);
    window.LuminaToast?.("Download & Contact Us links updated!");
  }

  function saveInfoBox() {
    const info = {
      title: document.getElementById("edit-info-title").value.trim(),
      en: document.getElementById("edit-info-en").value.trim(),
      si: document.getElementById("edit-info-si").value.trim(),
      ta: document.getElementById("edit-info-ta").value.trim(),
      enabled: document.getElementById("edit-info-enabled").checked,
      version: Date.now()
    };
    window.LuminaApp.saveInfoBoxConfig(info);
    window.LuminaToast?.("Trilingual Info Box published!");
  }

  return { init, requestOpenAdmin, lockAndExit, renderLoggedInUsers, isUnlocked: () => isAdminUnlocked };
})();
