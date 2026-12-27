/* ============================================================
   LUMINA EDU LK v2 — WHATSAPP-PARITY MESSAGING ENGINE
   - Auto-joined channels: "Lumina Edu LK" & "Lumina Note Sharing"
   - "You have Unread Messages (N)" banner + Scroll-to-Bottom button
   - @Mention member picker -> clickable link -> User Profile Modal
   - Mention Push Notification bypasses group/channel Mute
   - Sender DP displayed in notifications
   - Replies, Reactions, Voice Notes, Attachments, Mute, Search, Status
   ============================================================ */

window.LuminaChat = (() => {
  let rooms = {};
  let messagesByRoom = {};
  let usersDirectory = {};
  let activeRoomId = null;
  let replyingTo = null;
  let currentFilter = "all";
  let mutedRooms = JSON.parse(localStorage.getItem("lumina_muted_rooms") || "{}");
  let lastReadByRoom = JSON.parse(localStorage.getItem("lumina_last_read") || "{}");
  let mediaRecorder = null;
  let audioChunks = [];
  let mentionQueryStart = -1;

  function init(profile) {
    seedDefaultData(profile);
    bindUI();
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      attachFirebaseListeners();
    } else {
      renderChatList();
      renderStatusFeed();
    }
  }

  function seedDefaultData(profile) {
    usersDirectory = {
      [profile.uid]: profile,
      "u_admin": {
        uid: "u_admin",
        name: "Lumina Official",
        username: "lumina_admin",
        dp: "https://api.dicebear.com/9.x/initials/svg?seed=LO",
        bio: "Official Lumina Edu LK Administration"
      },
      "u_nimal": {
        uid: "u_nimal",
        name: "Nimal Perera",
        username: "nimal_27",
        dp: "https://api.dicebear.com/9.x/avataaars/svg?seed=Nimal",
        bio: "2027 Physical Science Student"
      },
      "u_kavindi": {
        uid: "u_kavindi",
        name: "Kavindi Silva",
        username: "kavindi_bio",
        dp: "https://api.dicebear.com/9.x/avataaars/svg?seed=Kavindi",
        bio: "2027 Bio Science Student"
      }
    };

    const now = Date.now();
    rooms = {
      lumina_edu_lk: {
        id: "lumina_edu_lk",
        name: "Lumina Edu LK",
        type: "channel",
        verified: true,
        readOnly: false,
        autoJoin: true,
        dp: "https://api.dicebear.com/9.x/initials/svg?seed=LE",
        pinnedText: "Welcome to Lumina Edu LK Official Channel! Turn on notifications for instant paper alerts.",
        members: Object.keys(usersDirectory)
      },
      lumina_note_sharing: {
        id: "lumina_note_sharing",
        name: "Lumina Note Sharing",
        type: "channel",
        verified: true,
        readOnly: false,
        autoJoin: true,
        dp: "https://api.dicebear.com/9.x/initials/svg?seed=LN",
        pinnedText: "Share short notes, past paper tips, and study resources here. Use @username to mention members.",
        members: Object.keys(usersDirectory)
      }
    };

    messagesByRoom = {
      lumina_edu_lk: [
        {
          id: "m1",
          senderId: "u_admin",
          senderName: "Lumina Official",
          senderDp: usersDirectory.u_admin.dp,
          text: "Welcome to Lumina Edu LK v2! New 2027 Main Paper 06 and Physics Optics recordings are live.",
          ts: now - 3600000,
          reactions: { "🔥": 14, "👍": 9 }
        },
        {
          id: "m2",
          senderId: "u_admin",
          senderName: "Lumina Official",
          senderDp: usersDirectory.u_admin.dp,
          text: "All existing and new students have been automatically added to Lumina Note Sharing.",
          ts: now - 1200000,
          reactions: { "❤️": 21 }
        }
      ],
      lumina_note_sharing: [
        {
          id: "n1",
          senderId: "u_kavindi",
          senderName: "Kavindi Silva",
          senderDp: usersDirectory.u_kavindi.dp,
          text: "Does anyone have the 07. Organic Chemistry reaction summary sheet? Tagging @nimal_27",
          mentions: ["nimal_27"],
          ts: now - 1800000,
          reactions: { "👍": 3 }
        },
        {
          id: "n2",
          senderId: "u_nimal",
          senderName: "Nimal Perera",
          senderDp: usersDirectory.u_nimal.dp,
          text: "Uploading my short notes PDF right now @kavindi_bio!",
          mentions: ["kavindi_bio"],
          ts: now - 600000,
          reactions: { "🔥": 5 }
        }
      ]
    };
  }

  function attachFirebaseListeners() {
    const db = window.LuminaFirebase.db;
    db.ref("users").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([uid, u]) => {
        usersDirectory[uid] = { ...u, uid };
      });
    });

    db.ref("rooms").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([id, r]) => {
        rooms[id] = {
          ...rooms[id],
          ...r,
          id,
          members: r.members ? Object.keys(r.members) : Object.keys(usersDirectory)
        };
      });
      renderChatList();
    });

    db.ref("messages").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([roomId, msgsObj]) => {
        const list = Object.entries(msgsObj || {})
          .map(([id, m]) => ({ ...m, id }))
          .sort((a, b) => (a.ts || 0) - (b.ts || 0));
        messagesByRoom[roomId] = list;
      });
      renderChatList();
      if (activeRoomId) renderMessages(activeRoomId, false);
    });
  }

  function bindUI() {
    document.getElementById("chat-search-input")?.addEventListener("input", renderChatList);
    document.querySelectorAll("[data-chat-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-chat-filter]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilter = btn.dataset.chatFilter;
        renderChatList();
      });
    });

    document.getElementById("chat-back-btn")?.addEventListener("click", () => {
      document.querySelector(".chat-layout")?.classList.remove("room-open");
      activeRoomId = null;
    });

    document.getElementById("chat-send-btn")?.addEventListener("click", sendMessage);
    const input = document.getElementById("chat-message-input");
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    input?.addEventListener("input", handleMentionInput);

    document.getElementById("cancel-reply-btn")?.addEventListener("click", () => {
      replyingTo = null;
      document.getElementById("reply-preview-bar").classList.add("hidden");
    });

    document.getElementById("chat-mute-btn")?.addEventListener("click", () => {
      if (!activeRoomId) return;
      mutedRooms[activeRoomId] = !mutedRooms[activeRoomId];
      localStorage.setItem("lumina_muted_rooms", JSON.stringify(mutedRooms));
      updateMuteIcon();
      window.LuminaToast?.(
        mutedRooms[activeRoomId]
          ? "Muted (You will still get notified if @mentioned)"
          : "Notifications unmuted for this chat"
      );
    });

    document.getElementById("chat-attach-btn")?.addEventListener("click", () => {
      document.getElementById("chat-file-input")?.click();
    });
    document.getElementById("chat-file-input")?.addEventListener("change", handleFileAttachment);
    document.getElementById("chat-voice-btn")?.addEventListener("click", toggleVoiceRecording);

    const scroller = document.getElementById("chat-messages-scroll");
    const scrollBtn = document.getElementById("scroll-bottom-btn");
    scroller?.addEventListener("scroll", () => {
      const distFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      scrollBtn.classList.toggle("hidden", distFromBottom < 140);
    });
    scrollBtn?.addEventListener("click", () => {
      scrollToBottom(true);
      if (activeRoomId) markRoomAsRead(activeRoomId);
    });

    document.getElementById("close-user-profile-modal")?.addEventListener("click", () => {
      document.getElementById("user-profile-modal").classList.add("hidden");
    });

    document.getElementById("add-status-btn")?.addEventListener("click", addNewStatus);
    document.getElementById("new-group-btn")?.addEventListener("click", createNewGroup);
    document.getElementById("new-dm-btn")?.addEventListener("click", startQuickDM);
  }

  function getUnreadCount(roomId) {
    const msgs = messagesByRoom[roomId] || [];
    const lastRead = lastReadByRoom[roomId] || 0;
    const myUid = window.LuminaFirebase.profile?.uid;
    return msgs.filter((m) => (m.ts || 0) > lastRead && m.senderId !== myUid).length;
  }

  function markRoomAsRead(roomId) {
    const msgs = messagesByRoom[roomId] || [];
    const latestTs = msgs.length ? msgs[msgs.length - 1].ts : Date.now();
    lastReadByRoom[roomId] = Math.max(latestTs, Date.now());
    localStorage.setItem("lumina_last_read", JSON.stringify(lastReadByRoom));
    renderChatList();
    updateGlobalUnreadBadge();
  }

  function updateGlobalUnreadBadge() {
    const total = Object.keys(rooms).reduce((sum, id) => sum + getUnreadCount(id), 0);
    const badge = document.getElementById("nav-unread-badge");
    if (!badge) return;
    badge.textContent = String(total);
    badge.classList.toggle("hidden", total === 0);
  }

  function renderChatList() {
    const container = document.getElementById("chat-list-container");
    if (!container) return;
    const q = (document.getElementById("chat-search-input")?.value || "").toLowerCase();

    const items = Object.values(rooms).filter((r) => {
      if (currentFilter === "channels" && r.type !== "channel") return false;
      if (currentFilter === "groups" && r.type !== "group") return false;
      if (currentFilter === "unread" && getUnreadCount(r.id) === 0) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });

    container.innerHTML = items.map((r) => {
      const msgs = messagesByRoom[r.id] || [];
      const last = msgs[msgs.length - 1];
      const unread = getUnreadCount(r.id);
      const timeStr = last ? new Date(last.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      const preview = last ? (last.text || (last.attachmentName ? `Attachment: ${last.attachmentName}` : "Voice Note")) : "No messages yet";
      return `
        <div class="chat-item ${activeRoomId === r.id ? "active" : ""}" data-room-id="${r.id}">
          <img src="${r.dp}" alt="${escapeHtml(r.name)}" />
          <div class="chat-item-body">
            <div class="chat-item-top">
              <span class="chat-item-name">${escapeHtml(r.name)} ${r.verified ? '<i class="fa-solid fa-circle-check" style="color:var(--accent);font-size:0.75rem;"></i>' : ""}</span>
              <span class="chat-item-time">${timeStr}</span>
            </div>
            <div class="chat-item-bottom">
              <span class="chat-item-preview">${escapeHtml(preview)}</span>
              ${unread > 0 ? `<span class="unread-pill">${unread}</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".chat-item").forEach((el) => {
      el.addEventListener("click", () => openRoom(el.dataset.roomId));
    });
    updateGlobalUnreadBadge();
  }

  function openRoom(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    activeRoomId = roomId;
    document.querySelector(".chat-layout")?.classList.add("room-open");
    document.getElementById("chat-empty-state").classList.add("hidden");
    document.getElementById("chat-active-shell").classList.remove("hidden");

    document.getElementById("active-room-dp").src = room.dp;
    document.getElementById("active-room-name").textContent = room.name;
    document.getElementById("active-room-verified").classList.toggle("hidden", !room.verified);
    document.getElementById("active-room-sub").textContent =
      room.type === "channel"
        ? `Official Channel • ${(room.members || []).length} members`
        : `${(room.members || []).length} participants • Online`;

    const pinnedBar = document.getElementById("chat-pinned-bar");
    if (room.pinnedText) {
      document.getElementById("chat-pinned-text").textContent = room.pinnedText;
      pinnedBar.classList.remove("hidden");
    } else {
      pinnedBar.classList.add("hidden");
    }

    const canPost = !room.readOnly || window.LuminaFirebase.profile?.isAdmin;
    document.getElementById("chat-composer").classList.toggle("hidden", !canPost);
    document.getElementById("chat-readonly-banner").classList.toggle("hidden", canPost);

    updateMuteIcon();
    renderMessages(roomId, true);
    renderChatList();
  }

  function updateMuteIcon() {
    const btn = document.getElementById("chat-mute-btn");
    if (!btn || !activeRoomId) return;
    const isMuted = !!mutedRooms[activeRoomId];
    btn.innerHTML = isMuted ? `<i class="fa-solid fa-bell-slash"></i>` : `<i class="fa-solid fa-bell"></i>`;
  }

  function renderMessages(roomId, scrollInitial) {
    const listEl = document.getElementById("chat-messages-list");
    if (!listEl) return;
    const msgs = messagesByRoom[roomId] || [];
    const myUid = window.LuminaFirebase.profile?.uid;
    const lastRead = lastReadByRoom[roomId] || 0;
    const unreadCount = getUnreadCount(roomId);

    let unreadBannerInserted = false;
    const htmlParts = [];

    msgs.forEach((m) => {
      if (!unreadBannerInserted && unreadCount > 0 && (m.ts || 0) > lastRead && m.senderId !== myUid) {
        unreadBannerInserted = true;
        htmlParts.push(`
          <div class="unread-divider" id="unread-banner-anchor">
            You have Unread Messages (${unreadCount})
          </div>
        `);
      }

      const mine = m.senderId === myUid;
      const timeStr = new Date(m.ts || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const formattedText = formatMessageWithMentions(m.text || "");
      const reactionsHtml = m.reactions
        ? `<div class="msg-reactions">${Object.entries(m.reactions).map(([em, c]) => `<span class="reaction-chip" data-react="${m.id}" data-emoji="${em}">${em} ${c}</span>`).join("")}</div>`
        : "";

      const mediaHtml = m.audioUrl
        ? `<audio controls src="${m.audioUrl}" style="max-width:220px;margin-top:6px;"></audio>`
        : m.attachmentUrl
          ? (m.attachmentType?.startsWith("image/")
              ? `<img src="${m.attachmentUrl}" style="max-width:240px;border-radius:12px;margin-top:6px;display:block;" />`
              : `<button class="resource-btn" style="margin-top:6px;" onclick="window.LuminaPDFViewer.open('${m.attachmentUrl}','${escapeHtml(m.attachmentName || "File.pdf")}')"><i class="fa-solid fa-file-pdf"></i> ${escapeHtml(m.attachmentName || "Open File")}</button>`)
          : "";

      htmlParts.push(`
        <div class="msg-row ${mine ? "mine" : ""}">
          ${!mine ? `<img class="msg-avatar" src="${m.senderDp || ""}" data-profile-uid="${m.senderId}" alt="" />` : ""}
          <div class="msg-bubble" data-msg-id="${m.id}">
            <div class="msg-sender" data-profile-uid="${m.senderId}">${escapeHtml(m.senderName || "Student")}</div>
            ${m.replyTo ? `<div class="msg-reply-quote"><strong>${escapeHtml(m.replyTo.senderName)}</strong><div>${escapeHtml(m.replyTo.text)}</div></div>` : ""}
            <div class="msg-text">${formattedText}</div>
            ${mediaHtml}
            ${reactionsHtml}
            <div class="msg-meta">
              <span>${timeStr}</span>
              ${mine ? '<i class="fa-solid fa-check-double" style="color:#7dd3fc;"></i>' : ""}
            </div>
          </div>
        </div>
      `);
    });

    listEl.innerHTML = htmlParts.join("");

    // Bind clickable @mentions & avatars -> open User Profile Modal
    listEl.querySelectorAll("[data-mention-handle]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openProfileByHandle(el.dataset.mentionHandle);
      });
    });
    listEl.querySelectorAll("[data-profile-uid]").forEach((el) => {
      el.addEventListener("click", () => openProfileByUid(el.dataset.profileUid));
    });

    // Double-click bubble to reply
    listEl.querySelectorAll(".msg-bubble").forEach((el) => {
      el.addEventListener("dblclick", () => {
        const found = msgs.find((x) => x.id === el.dataset.msgId);
        if (!found) return;
        replyingTo = { id: found.id, senderName: found.senderName, text: (found.text || "Media").slice(0, 80) };
        document.getElementById("reply-preview-sender").textContent = replyingTo.senderName;
        document.getElementById("reply-preview-text").textContent = replyingTo.text;
        document.getElementById("reply-preview-bar").classList.remove("hidden");
      });
    });

    const scrollUnread = document.getElementById("scroll-unread-count");
    if (scrollUnread) {
      scrollUnread.textContent = String(unreadCount);
      scrollUnread.classList.toggle("hidden", unreadCount === 0);
    }

    if (scrollInitial) {
      const anchor = document.getElementById("unread-banner-anchor");
      if (anchor) {
        anchor.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        scrollToBottom(false);
      }
      setTimeout(() => markRoomAsRead(roomId), 1500);
    }
  }

  function formatMessageWithMentions(text) {
    const safe = escapeHtml(text);
    return safe.replace(/@([a-zA-Z0-9_]+)/g, (_, handle) => {
      return `<a href="#" class="mention-link" data-mention-handle="${handle}">@${handle}</a>`;
    });
  }

  function handleMentionInput(e) {
    const val = e.target.value;
    const caret = e.target.selectionStart || val.length;
    const before = val.slice(0, caret);
    const match = before.match(/@([a-zA-Z0-9_]*)$/);
    const popover = document.getElementById("mention-popover");

    if (!match || !activeRoomId) {
      popover.classList.add("hidden");
      mentionQueryStart = -1;
      return;
    }

    mentionQueryStart = caret - match[0].length;
    const query = match[1].toLowerCase();
    const room = rooms[activeRoomId];
    const memberIds = room?.members || Object.keys(usersDirectory);
    const candidates = memberIds
      .map((uid) => usersDirectory[uid])
      .filter(Boolean)
      .filter((u) =>
        (u.username || "").toLowerCase().includes(query) ||
        (u.name || "").toLowerCase().includes(query)
      );

    if (!candidates.length) {
      popover.classList.add("hidden");
      return;
    }

    const list = document.getElementById("mention-list");
    list.innerHTML = candidates.map((u) => `
      <div class="mention-option" data-pick-handle="${escapeHtml(u.username)}">
        <img src="${u.dp}" alt="" />
        <div>
          <div style="font-weight:700;font-size:0.86rem;">${escapeHtml(u.name)}</div>
          <div class="muted" style="font-size:0.75rem;">@${escapeHtml(u.username)}</div>
        </div>
      </div>
    `).join("");

    list.querySelectorAll(".mention-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const handle = opt.dataset.pickHandle;
        const input = document.getElementById("chat-message-input");
        const after = input.value.slice(caret);
        input.value = input.value.slice(0, mentionQueryStart) + `@${handle} ` + after;
        popover.classList.add("hidden");
        input.focus();
      });
    });

    popover.classList.remove("hidden");
  }

  async function sendMessage(extraPayload = {}) {
    if (!activeRoomId) return;
    const input = document.getElementById("chat-message-input");
    const text = (input?.value || "").trim();
    if (!text && !extraPayload.attachmentUrl && !extraPayload.audioUrl) return;

    const me = window.LuminaFirebase.profile;
    const mentions = [...text.matchAll(/@([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
    const msg = {
      id: "msg_" + Date.now(),
      senderId: me.uid,
      senderName: me.name,
      senderDp: me.dp,
      text,
      mentions,
      replyTo: replyingTo || null,
      ts: Date.now(),
      ...extraPayload
    };

    input.value = "";
    replyingTo = null;
    document.getElementById("reply-preview-bar").classList.add("hidden");
    document.getElementById("mention-popover").classList.add("hidden");

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`messages/${activeRoomId}`).push(msg);
    } else {
      messagesByRoom[activeRoomId] = messagesByRoom[activeRoomId] || [];
      messagesByRoom[activeRoomId].push(msg);
      renderMessages(activeRoomId, false);
      scrollToBottom(true);
      renderChatList();
    }

    // Notify backend FCM engine (includes Sender DP + Mute-Bypass for @mentions)
    triggerChatPushNotification(activeRoomId, msg);
  }

  async function triggerChatPushNotification(roomId, msg) {
    const cfg = JSON.parse(localStorage.getItem("lumina_integrations") || "{}");
    const room = rooms[roomId];
    if (cfg.backendUrl) {
      fetch(`${cfg.backendUrl.replace(/\/$/, "")}/api/v1/notify/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId,
          roomName: room?.name || "Lumina Chat",
          senderId: msg.senderId,
          senderName: msg.senderName,
          senderDp: msg.senderDp,
          text: msg.text || "Sent an attachment",
          mentions: msg.mentions || [],
          bypassMuteForMentions: true
        })
      }).catch(() => {});
    }
  }

  function handleFileAttachment(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      sendMessage({
        attachmentUrl: reader.result,
        attachmentName: file.name,
        attachmentType: file.type
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function toggleVoiceRecording() {
    const btn = document.getElementById("chat-voice-btn");
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
      btn.style.color = "";
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (ev) => audioChunks.push(ev.data);
      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunks, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        sendMessage({ audioUrl: url, text: "Voice message" });
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorder.start();
      btn.style.color = "var(--danger)";
      window.LuminaToast?.("Recording voice note... Click mic again to send.");
    } catch {
      window.LuminaToast?.("Microphone permission denied.");
    }
  }

  function openProfileByHandle(handle) {
    const user = Object.values(usersDirectory).find(
      (u) => (u.username || "").toLowerCase() === handle.toLowerCase()
    );
    if (user) showProfileModal(user);
    else window.LuminaToast?.(`User @${handle} not found`);
  }

  function openProfileByUid(uid) {
    const user = usersDirectory[uid];
    if (user) showProfileModal(user);
  }

  function showProfileModal(user) {
    document.getElementById("popup-user-dp").src = user.dp;
    document.getElementById("popup-user-name").textContent = user.name;
    document.getElementById("popup-user-handle").textContent = `@${user.username}`;
    document.getElementById("popup-user-bio").textContent = user.bio || "Lumina Edu LK Member";
    const dmBtn = document.getElementById("popup-dm-user-btn");
    dmBtn.onclick = () => {
      document.getElementById("user-profile-modal").classList.add("hidden");
      openOrCreateDM(user);
    };
    document.getElementById("user-profile-modal").classList.remove("hidden");
  }

  function openOrCreateDM(otherUser) {
    const me = window.LuminaFirebase.profile;
    const dmId = ["dm", ...[me.uid, otherUser.uid].sort()].join("_");
    if (!rooms[dmId]) {
      rooms[dmId] = {
        id: dmId,
        name: otherUser.name,
        type: "dm",
        dp: otherUser.dp,
        members: [me.uid, otherUser.uid]
      };
      messagesByRoom[dmId] = [];
    }
    openRoom(dmId);
  }

  function createNewGroup() {
    const name = prompt("Enter new group name:");
    if (!name) return;
    const id = "grp_" + Date.now();
    rooms[id] = {
      id,
      name: name.trim(),
      type: "group",
      dp: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`,
      members: Object.keys(usersDirectory)
    };
    messagesByRoom[id] = [];
    renderChatList();
    openRoom(id);
  }

  function startQuickDM() {
    const others = Object.values(usersDirectory).filter((u) => u.uid !== window.LuminaFirebase.profile?.uid);
    if (!others.length) return;
    openOrCreateDM(others[0]);
  }

  function renderStatusFeed() {
    const box = document.getElementById("status-list-container");
    if (!box) return;
    const saved = JSON.parse(localStorage.getItem("lumina_statuses") || "[]");
    const items = saved.length ? saved : [
      {
        name: "Lumina Official",
        dp: usersDirectory.u_admin?.dp || "",
        text: "2027 Main Paper 06 & Physics Optics recordings are now live!",
        time: "1h ago"
      }
    ];
    box.innerHTML = items.map((s) => `
      <div class="status-card">
        <div style="display:flex;align-items:center;gap:10px;">
          <img src="${s.dp}" style="width:42px;height:42px;border-radius:50%;border:2px solid var(--accent);" />
          <div>
            <strong>${escapeHtml(s.name)}</strong>
            <div class="muted" style="font-size:0.75rem;">${escapeHtml(s.time)}</div>
          </div>
        </div>
        <p style="font-size:0.9rem;">${escapeHtml(s.text)}</p>
      </div>
    `).join("");
  }

  function addNewStatus() {
    const text = prompt("Share a 24-hour status update:");
    if (!text) return;
    const me = window.LuminaFirebase.profile;
    const saved = JSON.parse(localStorage.getItem("lumina_statuses") || "[]");
    saved.unshift({ name: me.name, dp: me.dp, text: text.trim(), time: "Just now" });
    localStorage.setItem("lumina_statuses", JSON.stringify(saved));
    renderStatusFeed();
    window.LuminaToast?.("Status posted!");
  }

  function scrollToBottom(smooth) {
    const scroller = document.getElementById("chat-messages-scroll");
    if (!scroller) return;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  return { init, openRoom, renderChatList };
})();
