/* ============================================================
   LUMINA EDU LK v2 — ADMIN PANEL CONTROLLER
   - Smart Telegram Link Ingestion -> Python/C++ Backend
   - Dynamic Syllabus Editor (Insert anywhere, Rename, Reorder, Hide)
   - Class Button Visibility Matrix (Hide/Show any Year/Theory/Revision/Paper)
   - Google Sheets API Config & Live Sync Test
   - Social & App Download Links Manager
   - Trilingual Info Box Editor (Sinhala / Tamil / English)
   - Instant Push Notification Broadcaster
   ============================================================ */

window.LuminaAdmin = (() => {
  function init() {
    bindTabs();
    populateIngestDropdowns();
    loadIntegrationsIntoForm();
    renderVisibilityMatrix();
    renderLessonEditor();
    bindActions();
  }

  function bindTabs() {
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".admin-panel-tab").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(`admin-tab-${btn.dataset.adminTab}`)?.classList.add("active");
      });
    });
  }

  function populateIngestDropdowns() {
    const teacherSel = document.getElementById("ingest-teacher");
    if (!teacherSel) return;
    teacherSel.innerHTML = window.LuminaSyllabus.teachers
      .map((t) => `<option value="${t.id}">${t.subjectName} — ${t.name}</option>`)
      .join("");

    const updateLessonOptions = () => {
      const cat = document.getElementById("ingest-category").value;
      const isPaper = cat === "papers";
      document.getElementById("ingest-lesson-wrap").classList.toggle("hidden", isPaper);
      document.getElementById("ingest-papertype-wrap").classList.toggle("hidden", !isPaper);

      const teacher = window.LuminaSyllabus.teachers.find((t) => t.id === teacherSel.value);
      const lessons = window.LuminaApp.getSyllabusForSubject(teacher?.subjectId || "physics");
      document.getElementById("ingest-lesson").innerHTML = lessons
        .map((l) => `<option value="${l.id}">${l.title}</option>`)
        .join("");
    };

    teacherSel.addEventListener("change", updateLessonOptions);
    document.getElementById("ingest-category")?.addEventListener("change", updateLessonOptions);
    updateLessonOptions();
  }

  function bindActions() {
    document.getElementById("run-ingest-btn")?.addEventListener("click", runSmartIngest);
    document.getElementById("admin-syl-subject")?.addEventListener("change", renderLessonEditor);
    document.getElementById("admin-add-lesson-btn")?.addEventListener("click", addNewLesson);
    document.getElementById("send-push-broadcast-btn")?.addEventListener("click", sendCustomBroadcast);
    document.getElementById("save-integrations-btn")?.addEventListener("click", saveIntegrations);
    document.getElementById("test-sheets-btn")?.addEventListener("click", testGoogleSheetsSync);
    document.getElementById("save-links-btn")?.addEventListener("click", saveLinks);
    document.getElementById("save-info-box-btn")?.addEventListener("click", saveInfoBox);
  }

  async function runSmartIngest() {
    const logEl = document.getElementById("ingest-status-log");
    const link = document.getElementById("ingest-link").value.trim();
    if (!link) {
      window.LuminaToast?.("Please paste a valid message link.");
      return;
    }

    const year = document.getElementById("ingest-year").value;
    const category = document.getElementById("ingest-category").value;
    const teacherId = document.getElementById("ingest-teacher").value;
    const lessonId = document.getElementById("ingest-lesson").value;
    const paperType = document.getElementById("ingest-papertype").value;
    const smOnlyTutes = document.getElementById("ingest-sm-only").checked;
    const sendPush = document.getElementById("ingest-send-push").checked;
    const cfg = window.LuminaApp.getIntegrations();

    logEl.classList.remove("hidden");
    logEl.textContent = "Connecting to Lumina Python + C++ Ingestion Engine...\n";

    const payload = {
      message_link: link,
      year,
      category,
      teacher_id: teacherId,
      lesson_id: category === "papers" ? null : lessonId,
      paper_type: category === "papers" ? paperType : null,
      filter_sinhala_tutes: smOnlyTutes,
      send_push_notification: sendPush
    };

    if (!cfg.backendUrl) {
      logEl.textContent +=
        "[Local Preview] No Backend URL configured yet under 'Sheets, Links & Info'.\n" +
        "Payload ready for POST /api/v1/ingest/telegram:\n" +
        JSON.stringify(payload, null, 2);
      return;
    }

    try {
      const res = await fetch(`${cfg.backendUrl.replace(/\/$/, "")}/api/v1/ingest/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Ingestion failed");
      logEl.textContent += `Success!\nTitle: ${data.title}\nUploaded Clean Files: ${(data.uploaded_files || []).length}\nPush Sent: ${data.push_sent ? "Yes" : "No"}`;
      window.LuminaToast?.("Content processed and published cleanly to Lumina!");
    } catch (err) {
      logEl.textContent += `Error: ${err.message}`;
    }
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
      populateIngestDropdowns();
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
    populateIngestDropdowns();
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
    if (cfg.backendUrl) {
      try {
        await fetch(`${cfg.backendUrl.replace(/\/$/, "")}/api/v1/notify/broadcast`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, body, topic, image })
        });
        window.LuminaToast?.("Push notification broadcast sent to all subscribers!");
        return;
      } catch (err) {
        window.LuminaToast?.(`Broadcast failed: ${err.message}`);
        return;
      }
    }

    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, icon: image || "https://cdn-icons-png.flaticon.com/512/3135/3135715.png" });
    }
    window.LuminaToast?.("Broadcast queued (Connect Backend URL for global FCM delivery).");
  }

  function loadIntegrationsIntoForm() {
    const cfg = window.LuminaApp.getIntegrations();
    document.getElementById("cfg-sheets-url").value = cfg.sheetsUrl || "";
    document.getElementById("cfg-sheets-id").value = cfg.sheetsId || "";
    document.getElementById("cfg-backend-url").value = cfg.backendUrl || "";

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
      backendUrl: document.getElementById("cfg-backend-url").value.trim()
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

  return { init };
})();
