/* ============================================================
   LUMINA EDU LK v2.1 — WHATSAPP-PARITY MESSAGING & STATUS ENGINE
   - Hides Liquid Glass bottom nav when inside an open chat/group
   - + New Chat modal listing ALL registered Firebase users
   - Stickers picker, Photo/Video/PDF R2 uploads with progress ring
   - Rich Status Composer (Photo/Video + Caption + Privacy)
   - Status Viewer with Status Views list & Reply to Status
   - Clickable Profile Popup (Cover + DP + Bio + Tap-to-Zoom Lightbox)
   - Instant Notifications with Sender DP & @Mention Mute-Bypass
   ============================================================ */

window.LuminaChat = (() => {
  const DEFAULT_COVER = "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80";
  const STICKERS = ["🔥", "🎉", "❤️", "😂", "👏", "📚", "🏆", "💯", "🧠", "✨", "🚀", "🙌", "😍", "🤯", "💪", "🎓"];

  let rooms = {};
  let messagesByRoom = {};
  let usersDirectory = {};
  let statusesList = [];
  let activeRoomId = null;
  let activeStatusId = null;
  let replyingTo = null;
  let currentFilter = "all";
  let mutedRooms = JSON.parse(localStorage.getItem("lumina_muted_rooms") || "{}");
  let lastReadByRoom = JSON.parse(localStorage.getItem("lumina_last_read") || "{}");
  let mediaRecorder = null;
  let audioChunks = [];
  let mentionQueryStart = -1;
  let initializedAt = Date.now();
  let notifiedMsgIds = new Set();

  function init(profile) {
    initializedAt = Date.now();
    seedDefaultData(profile);
    bindUI();
    renderStickerGrid();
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
        dp: "./assets/lumina-logo.png",
        cover: DEFAULT_COVER,
        bio: "Official Lumina Edu LK Administration"
      }
    };

    rooms = {
      lumina_edu_lk: {
        id: "lumina_edu_lk",
        name: "Lumina Edu LK",
        type: "channel",
        verified: true,
        readOnly: false,
        autoJoin: true,
        dp: "./assets/lumina-logo.png",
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
        dp: "./assets/lumina-logo.png",
        pinnedText: "Share short notes, past paper tips, and study resources here. Use @username to mention members.",
        members: Object.keys(usersDirectory)
      }
    };

    messagesByRoom = {
      lumina_edu_lk: [],
      lumina_note_sharing: []
    };
  }

  function attachFirebaseListeners() {
    const db = window.LuminaFirebase.db;

    db.ref("users").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([uid, u]) => {
        usersDirectory[uid] = { ...u, uid, dp: u.dp || "./assets/lumina-logo.png", cover: u.cover || DEFAULT_COVER };
      });
      renderNewChatUsersList();
    });

    db.ref("rooms").on("value", (snap) => {
      const val = snap.val() || {};
      const myUid = window.LuminaFirebase.profile?.uid;
      Object.entries(val).forEach(([id, r]) => {
        const membersArr = r.members ? Object.keys(r.members) : Object.keys(usersDirectory);
        // Only show DMs where I am a member; show all public channels/groups
        if (r.type === "dm" && myUid && !membersArr.includes(myUid)) return;
        let displayName = r.name;
        let displayDp = r.dp || "./assets/lumina-logo.png";
        if (r.type === "dm" && myUid) {
          const otherUid = membersArr.find((u) => u !== myUid);
          if (otherUid && usersDirectory[otherUid]) {
            displayName = usersDirectory[otherUid].name || displayName;
            displayDp = usersDirectory[otherUid].dp || displayDp;
          }
        }
        rooms[id] = {
          ...rooms[id],
          ...r,
          id,
          name: displayName || "Chat",
          dp: displayDp,
          members: membersArr
        };
      });
      renderChatList();
    });

    db.ref("messages").on("value", (snap) => {
      const val = snap.val() || {};
      const myUid = window.LuminaFirebase.profile?.uid;
      const myHandle = (window.LuminaFirebase.profile?.username || "").toLowerCase();

      Object.entries(val).forEach(([roomId, msgsObj]) => {
        const list = Object.entries(msgsObj || {})
          .map(([id, m]) => ({ ...m, id }))
          .sort((a, b) => (a.ts || 0) - (b.ts || 0));
        messagesByRoom[roomId] = list;

        // Trigger live notification with Sender DP for brand-new incoming messages
        const latest = list[list.length - 1];
        if (
          latest &&
          latest.ts > initializedAt &&
          latest.senderId !== myUid &&
          !notifiedMsgIds.has(latest.id)
        ) {
          notifiedMsgIds.add(latest.id);
          const isMentioned = (latest.mentions || []).some((h) => h.toLowerCase() === myHandle);
          const isMuted = !!mutedRooms[roomId];
          if ((!isMuted || isMentioned) && (document.hidden || activeRoomId !== roomId)) {
            showIncomingNotification(roomId, latest, isMentioned);
          }
        }
      });

      renderChatList();
      if (activeRoomId) renderMessages(activeRoomId, false);
    });

    db.ref("statuses").on("value", (snap) => {
      const val = snap.val() || {};
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      statusesList = Object.entries(val)
        .map(([id, s]) => ({ ...s, id }))
        .filter((s) => (s.ts || 0) > cutoff)
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));
      renderStatusFeed();
      if (activeStatusId) updateOpenStatusViewer();
    });
  }

  function showIncomingNotification(roomId, msg, isMentioned) {
    const room = rooms[roomId];
    const title = isMentioned
      ? `${msg.senderName} mentioned you in ${room?.name || "Lumina Chat"}`
      : `${msg.senderName} • ${room?.name || "Lumina Chat"}`;
    const body = msg.isSticker ? `Sent a sticker ${msg.text}` : (msg.text || msg.attachmentName || "New message");

    window.LuminaToast?.(`${msg.senderName}: ${body.slice(0, 60)}`);

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification(title, {
          body,
          icon: msg.senderDp || "./assets/lumina-logo.png",
          badge: "./assets/icon-192.png"
        });
      } catch {}
    }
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

    document.getElementById("chat-back-btn")?.addEventListener("click", closeRoom);
    document.getElementById("chat-send-btn")?.addEventListener("click", () => sendMessage());

    const input = document.getElementById("chat-message-input");
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
    input?.addEventListener("input", handleMentionInput);

    // Stickers Popover
    document.getElementById("chat-sticker-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.getElementById("sticker-popover")?.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      const pop = document.getElementById("sticker-popover");
      if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target) && e.target.id !== "chat-sticker-btn") {
        pop.classList.add("hidden");
      }
    });

    // Clickable Active Room Header -> Full Profile Modal
    const openActiveRoomProfile = () => {
      if (!activeRoomId) return;
      const room = rooms[activeRoomId];
      if (!room) return;
      const myUid = window.LuminaFirebase.profile?.uid;
      if (room.type === "dm") {
        const otherUid = (room.members || []).find((u) => u !== myUid);
        if (otherUid && usersDirectory[otherUid]) {
          showProfileModal(usersDirectory[otherUid]);
          return;
        }
      }
      showProfileModal({
        uid: room.id,
        name: room.name,
        username: room.type === "channel" ? "official_channel" : "study_group",
        dp: room.dp || "./assets/lumina-logo.png",
        cover: DEFAULT_COVER,
        bio: room.pinnedText || `${(room.members || []).length} members in ${room.name}`,
        isRoom: true
      });
    };
    document.getElementById("active-room-meta-trigger")?.addEventListener("click", openActiveRoomProfile);
    document.getElementById("active-room-dp")?.addEventListener("click", openActiveRoomProfile);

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

    // + New Chat All-Users Modal
    document.getElementById("new-dm-btn")?.addEventListener("click", () => {
      renderNewChatUsersList();
      document.getElementById("new-chat-modal").classList.remove("hidden");
      document.getElementById("new-chat-user-search")?.focus();
    });
    document.getElementById("close-new-chat-modal")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
    });
    document.getElementById("new-chat-user-search")?.addEventListener("input", renderNewChatUsersList);
    document.getElementById("new-group-btn")?.addEventListener("click", createNewGroup);

    // Rich Status Composer & Viewer
    document.getElementById("add-status-btn")?.addEventListener("click", () => {
      document.getElementById("status-composer-modal").classList.remove("hidden");
    });
    document.getElementById("close-status-composer")?.addEventListener("click", () => {
      document.getElementById("status-composer-modal").classList.add("hidden");
    });
    document.getElementById("publish-status-btn")?.addEventListener("click", publishRichStatus);

    document.getElementById("close-status-viewer")?.addEventListener("click", () => {
      activeStatusId = null;
      document.getElementById("status-viewer-modal").classList.add("hidden");
    });
    document.getElementById("sv-reply-send")?.addEventListener("click", sendStatusReply);
  }

  function renderStickerGrid() {
    const grid = document.getElementById("sticker-grid");
    if (!grid) return;
    grid.innerHTML = STICKERS.map((s) => `<button type="button" class="sticker-btn" data-sticker="${s}">${s}</button>`).join("");
    grid.querySelectorAll("[data-sticker]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("sticker-popover")?.classList.add("hidden");
        sendMessage({ text: btn.dataset.sticker, isSticker: true });
      });
    });
  }

  function renderNewChatUsersList() {
    const listEl = document.getElementById("new-chat-users-list");
    if (!listEl) return;
    const q = (document.getElementById("new-chat-user-search")?.value || "").toLowerCase();
    const myUid = window.LuminaFirebase.profile?.uid;
    const allUsers = Object.values(usersDirectory)
      .filter((u) => u && u.uid !== myUid && u.uid !== "u_admin")
      .filter((u) =>
        !q ||
        (u.name || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q)
      );

    if (!allUsers.length) {
      listEl.innerHTML = `<div class="muted" style="text-align:center;padding:20px;">No other registered accounts found yet.</div>`;
      return;
    }

    listEl.innerHTML = allUsers.map((u) => `
      <div class="new-chat-user-row" data-start-dm="${u.uid}">
        <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(u.name || "Lumina Student")}</div>
          <div class="muted" style="font-size:0.76rem;">@${escapeHtml(u.username || "student")}</div>
        </div>
        <i class="fa-solid fa-message" style="color:var(--accent);"></i>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-start-dm]").forEach((row) => {
      row.addEventListener("click", () => {
        const target = usersDirectory[row.dataset.startDm];
        document.getElementById("new-chat-modal").classList.add("hidden");
        if (target) openOrCreateDM(target);
      });
    });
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
      if (q && !(r.name || "").toLowerCase().includes(q)) return false;
      return true;
    });

    container.innerHTML = items.map((r) => {
      const msgs = messagesByRoom[r.id] || [];
      const last = msgs[msgs.length - 1];
      const unread = getUnreadCount(r.id);
      const timeStr = last ? new Date(last.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      const preview = last ? (last.text || (last.attachmentName ? `Attachment: ${last.attachmentName}` : "Voice Note")) : "Tap to start chatting";
      return `
        <div class="chat-item ${activeRoomId === r.id ? "active" : ""}" data-room-id="${r.id}">
          <img src="${r.dp || "./assets/lumina-logo.png"}" alt="${escapeHtml(r.name)}" />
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
    document.body.classList.add("in-chat-room"); // Hides Liquid Glass bottom nav inside open chat!
    document.getElementById("chat-empty-state").classList.add("hidden");
    document.getElementById("chat-active-shell").classList.remove("hidden");

    document.getElementById("active-room-dp").src = room.dp || "./assets/lumina-logo.png";
    document.getElementById("active-room-name").textContent = room.name;
    document.getElementById("active-room-verified").classList.toggle("hidden", !room.verified);
    document.getElementById("active-room-sub").textContent =
      room.type === "channel"
        ? `Official Channel • ${(room.members || []).length} members`
        : room.type === "dm"
          ? "Tap name to view profile"
          : `${(room.members || []).length} participants • Tap to view info`;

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
    window.LuminaApp?.updateBackButton?.();
  }

  function closeRoom() {
    document.querySelector(".chat-layout")?.classList.remove("room-open");
    document.body.classList.remove("in-chat-room");
    activeRoomId = null;
    window.LuminaApp?.updateBackButton?.();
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
      const formattedText = m.isSticker
        ? `<div class="sticker-msg">${escapeHtml(m.text)}</div>`
        : formatMessageWithMentions(m.text || "");
      const reactionsHtml = m.reactions
        ? `<div class="msg-reactions">${Object.entries(m.reactions).map(([em, c]) => `<span class="reaction-chip" data-react="${m.id}" data-emoji="${em}">${em} ${c}</span>`).join("")}</div>`
        : "";

      let mediaHtml = "";
      if (m.audioUrl) {
        mediaHtml = `<audio controls src="${m.audioUrl}" style="max-width:220px;margin-top:6px;"></audio>`;
      } else if (m.attachmentUrl) {
        if (m.attachmentType?.startsWith("image/")) {
          mediaHtml = `<img src="${m.attachmentUrl}" class="clickable-zoom" data-zoom-src="${m.attachmentUrl}" style="max-width:240px;border-radius:12px;margin-top:6px;display:block;cursor:zoom-in;" />`;
        } else if (m.attachmentType?.startsWith("video/")) {
          mediaHtml = `<video controls playsinline src="${m.attachmentUrl}" style="max-width:250px;border-radius:12px;margin-top:6px;display:block;"></video>`;
        } else {
          mediaHtml = `<button class="resource-btn" style="margin-top:6px;" onclick="window.LuminaPDFViewer.open('${m.attachmentUrl}','${escapeHtml(m.attachmentName || "File.pdf")}')"><i class="fa-solid fa-file-pdf"></i> ${escapeHtml(m.attachmentName || "Open File")}</button>`;
        }
      }

      htmlParts.push(`
        <div class="msg-row ${mine ? "mine" : ""}">
          ${!mine ? `<img class="msg-avatar" src="${m.senderDp || "./assets/lumina-logo.png"}" data-profile-uid="${m.senderId}" alt="" />` : ""}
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

    listEl.querySelectorAll("[data-mention-handle]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openProfileByHandle(el.dataset.mentionHandle);
      });
    });
    listEl.querySelectorAll("[data-profile-uid]").forEach((el) => {
      el.addEventListener("click", () => openProfileByUid(el.dataset.profileUid));
    });
    listEl.querySelectorAll("[data-zoom-src]").forEach((el) => {
      el.addEventListener("click", () => window.LuminaLightbox?.open(el.dataset.zoomSrc));
    });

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
      if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "center" });
      else scrollToBottom(false);
      setTimeout(() => markRoomAsRead(roomId), 1200);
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
    const candidates = Object.values(usersDirectory)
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
        <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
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
    const text = extraPayload.text !== undefined ? extraPayload.text : (input?.value || "").trim();
    if (!text && !extraPayload.attachmentUrl && !extraPayload.audioUrl) return;

    const me = window.LuminaFirebase.profile;
    const mentions = [...String(text).matchAll(/@([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
    const msg = {
      id: "msg_" + Date.now(),
      senderId: me.uid,
      senderName: me.name,
      senderDp: me.dp || "./assets/lumina-logo.png",
      text,
      mentions,
      replyTo: replyingTo || null,
      ts: Date.now(),
      ...extraPayload
    };

    if (extraPayload.text === undefined && input) input.value = "";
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

    triggerChatPushNotification(activeRoomId, msg);
  }

  async function triggerChatPushNotification(roomId, msg) {
    const cfg = window.LuminaApp.getIntegrations();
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

  async function uploadFileToR2(file, folder = "chat_media") {
    const cfg = window.LuminaApp.getIntegrations();
    if (cfg.backendUrl) {
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("folder", folder);
        const res = await fetch(`${cfg.backendUrl.replace(/\/$/, "")}/api/v1/upload/media`, {
          method: "POST",
          body: fd
        });
        const data = await res.json();
        if (res.ok && data.url) return data.url;
      } catch {}
    }
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  async function handleFileAttachment(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const progressEl = document.getElementById("chat-upload-progress");
    const labelEl = document.getElementById("chat-upload-label");
    if (labelEl) labelEl.textContent = `Uploading ${file.name}...`;
    progressEl?.classList.remove("hidden");
    try {
      const url = await uploadFileToR2(file, "chat_media");
      await sendMessage({
        attachmentUrl: url,
        attachmentName: file.name,
        attachmentType: file.type
      });
    } catch {
      window.LuminaToast?.("Upload failed. Please try again.");
    } finally {
      progressEl?.classList.add("hidden");
      e.target.value = "";
    }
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
    const coverEl = document.getElementById("popup-user-cover");
    const dpEl = document.getElementById("popup-user-dp");
    coverEl.src = user.cover || DEFAULT_COVER;
    dpEl.src = user.dp || "./assets/lumina-logo.png";
    document.getElementById("popup-user-name").textContent = user.name || "Lumina Student";
    document.getElementById("popup-user-handle").textContent = `@${user.username || "student"}`;
    document.getElementById("popup-user-bio").textContent = user.bio || "Lumina Edu LK Member";

    coverEl.onclick = () => window.LuminaLightbox?.open(coverEl.src);
    dpEl.onclick = () => window.LuminaLightbox?.open(dpEl.src);

    const dmBtn = document.getElementById("popup-dm-user-btn");
    dmBtn.classList.toggle("hidden", !!user.isRoom || user.uid === window.LuminaFirebase.profile?.uid);
    dmBtn.onclick = () => {
      document.getElementById("user-profile-modal").classList.add("hidden");
      openOrCreateDM(user);
    };
    document.getElementById("user-profile-modal").classList.remove("hidden");
  }

  async function openOrCreateDM(otherUser) {
    const me = window.LuminaFirebase.profile;
    const dmId = ["dm", ...[me.uid, otherUser.uid].sort()].join("_");
    if (!rooms[dmId]) {
      rooms[dmId] = {
        id: dmId,
        name: otherUser.name,
        type: "dm",
        dp: otherUser.dp || "./assets/lumina-logo.png",
        members: [me.uid, otherUser.uid]
      };
      messagesByRoom[dmId] = [];
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`rooms/${dmId}`).set({
          name: otherUser.name,
          type: "dm",
          dp: otherUser.dp || "./assets/lumina-logo.png",
          members: { [me.uid]: true, [otherUser.uid]: true },
          createdAt: Date.now()
        }).catch(() => {});
      }
    }
    window.LuminaApp?.switchView("messages");
    openRoom(dmId);
  }

  async function createNewGroup() {
    const name = prompt("Enter new group name:");
    if (!name) return;
    const id = "grp_" + Date.now();
    const myUid = window.LuminaFirebase.profile?.uid;
    const roomObj = {
      id,
      name: name.trim(),
      type: "group",
      dp: "./assets/lumina-logo.png",
      members: Object.keys(usersDirectory)
    };
    rooms[id] = roomObj;
    messagesByRoom[id] = [];
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const membersMap = {};
      Object.keys(usersDirectory).forEach((u) => { membersMap[u] = true; });
      if (myUid) membersMap[myUid] = true;
      await window.LuminaFirebase.db.ref(`rooms/${id}`).set({
        name: roomObj.name,
        type: "group",
        dp: roomObj.dp,
        members: membersMap,
        createdAt: Date.now()
      }).catch(() => {});
    }
    renderChatList();
    openRoom(id);
  }

  // ---- RICH STATUS SYSTEM ----
  async function publishRichStatus() {
    const fileInput = document.getElementById("status-media-file");
    const caption = (document.getElementById("status-caption-input")?.value || "").trim();
    const privacy = document.getElementById("status-privacy-select")?.value || "everyone";
    const file = fileInput?.files?.[0];

    if (!caption && !file) {
      window.LuminaToast?.("Add a photo, video, or caption for your status.");
      return;
    }

    const btn = document.getElementById("publish-status-btn");
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Posting...`;

    try {
      let mediaUrl = "";
      let mediaType = "";
      if (file) {
        mediaUrl = await uploadFileToR2(file, "statuses");
        mediaType = file.type;
      }

      const me = window.LuminaFirebase.profile;
      const statusObj = {
        uid: me.uid,
        name: me.name,
        dp: me.dp || "./assets/lumina-logo.png",
        caption,
        mediaUrl,
        mediaType,
        privacy,
        ts: Date.now(),
        views: {}
      };

      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref("statuses").push(statusObj);
      } else {
        statusObj.id = "st_" + Date.now();
        statusesList.unshift(statusObj);
        renderStatusFeed();
      }

      document.getElementById("status-caption-input").value = "";
      if (fileInput) fileInput.value = "";
      document.getElementById("status-composer-modal").classList.add("hidden");
      window.LuminaToast?.("Status posted!");
    } catch {
      window.LuminaToast?.("Could not post status.");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Post Status`;
    }
  }

  function renderStatusFeed() {
    const box = document.getElementById("status-list-container");
    if (!box) return;
    if (!statusesList.length) {
      box.innerHTML = `
        <div class="glass-card" style="text-align:center;padding:30px;grid-column:1/-1;">
          <i class="fa-solid fa-circle-notch" style="font-size:2rem;color:var(--accent);margin-bottom:8px;"></i>
          <h3>No Status Updates Yet</h3>
          <p class="muted">Tap <strong>+ New Status</strong> to share a photo, video, or note with Everyone, Contacts, or Selected Friends.</p>
        </div>
      `;
      return;
    }

    box.innerHTML = statusesList.map((s) => {
      const viewCount = Object.keys(s.views || {}).length;
      const timeStr = new Date(s.ts || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const thumb = s.mediaUrl
        ? (s.mediaType?.startsWith("video/")
            ? `<video src="${s.mediaUrl}" muted playsinline style="width:100%;max-height:150px;object-fit:cover;border-radius:10px;"></video>`
            : `<img src="${s.mediaUrl}" style="width:100%;max-height:150px;object-fit:cover;border-radius:10px;" />`)
        : "";
      return `
        <div class="status-card" data-open-status="${s.id}" style="cursor:pointer;">
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${s.dp || "./assets/lumina-logo.png"}" style="width:42px;height:42px;border-radius:50%;object-fit:cover;border:2px solid var(--accent);" />
            <div style="flex:1;min-width:0;">
              <strong>${escapeHtml(s.name)}</strong>
              <div class="muted" style="font-size:0.74rem;">${timeStr} • ${escapeHtml(s.privacy || "everyone")}</div>
            </div>
            <span class="muted" style="font-size:0.76rem;"><i class="fa-solid fa-eye"></i> ${viewCount}</span>
          </div>
          ${thumb}
          ${s.caption ? `<p style="font-size:0.9rem;">${escapeHtml(s.caption)}</p>` : ""}
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-open-status]").forEach((card) => {
      card.addEventListener("click", () => openStatusViewer(card.dataset.openStatus));
    });
  }

  function openStatusViewer(statusId) {
    activeStatusId = statusId;
    const s = statusesList.find((x) => x.id === statusId);
    if (!s) return;

    const me = window.LuminaFirebase.profile;
    if (me && s.uid !== me.uid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      window.LuminaFirebase.db.ref(`statuses/${statusId}/views/${me.uid}`).set({
        name: me.name,
        dp: me.dp || "./assets/lumina-logo.png",
        ts: Date.now()
      }).catch(() => {});
    }

    updateOpenStatusViewer();
    document.getElementById("status-viewer-modal").classList.remove("hidden");
  }

  function updateOpenStatusViewer() {
    const s = statusesList.find((x) => x.id === activeStatusId);
    if (!s) return;
    document.getElementById("sv-dp").src = s.dp || "./assets/lumina-logo.png";
    document.getElementById("sv-name").textContent = s.name;
    document.getElementById("sv-time").textContent = `${new Date(s.ts || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} • ${s.privacy || "everyone"}`;
    document.getElementById("sv-caption").textContent = s.caption || "";

    const mediaBox = document.getElementById("sv-media-box");
    if (s.mediaUrl) {
      mediaBox.innerHTML = s.mediaType?.startsWith("video/")
        ? `<video controls autoplay playsinline src="${s.mediaUrl}" style="width:100%;max-height:320px;border-radius:12px;"></video>`
        : `<img src="${s.mediaUrl}" onclick="window.LuminaLightbox?.open('${s.mediaUrl}')" style="width:100%;max-height:320px;object-fit:contain;border-radius:12px;cursor:zoom-in;" />`;
    } else {
      mediaBox.innerHTML = "";
    }

    const viewers = Object.values(s.views || {});
    document.getElementById("sv-views-count").textContent = String(viewers.length);
    document.getElementById("sv-views-list").innerHTML = viewers.length
      ? viewers.map((v) => `<span class="sv-viewer-chip"><img src="${v.dp || "./assets/lumina-logo.png"}" /> ${escapeHtml(v.name)}</span>`).join("")
      : `<span class="muted" style="font-size:0.78rem;">No views yet</span>`;
  }

  async function sendStatusReply() {
    const input = document.getElementById("sv-reply-input");
    const replyText = (input?.value || "").trim();
    const s = statusesList.find((x) => x.id === activeStatusId);
    if (!replyText || !s) return;

    const target = usersDirectory[s.uid] || { uid: s.uid, name: s.name, dp: s.dp };
    input.value = "";
    document.getElementById("status-viewer-modal").classList.add("hidden");
    activeStatusId = null;

    await openOrCreateDM(target);
    await sendMessage({
      text: replyText,
      replyTo: { id: s.id, senderName: `${s.name} (Status)`, text: (s.caption || "Media Status").slice(0, 80) }
    });
    window.LuminaToast?.("Replied to status!");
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

  return {
    init,
    openRoom,
    closeRoom,
    isRoomOpen: () => !!activeRoomId,
    renderChatList,
    uploadFileToR2,
    getUsersDirectory: () => usersDirectory
  };
})();
