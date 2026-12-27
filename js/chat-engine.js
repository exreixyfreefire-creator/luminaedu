/* ============================================================
   LUMINA EDU LK v2.2 — FULL WHATSAPP iOS PARITY MESSAGING ENGINE
   - Permanent iOS-compatible Voice Notes (audio/mp4 / audio/webm -> R2 CDN)
   - Long-Press Message Toolbox (Reactions + Reply, Forward, Copy, Info, Delete)
   - Swipe-Left on Message -> Message Info (Sent / Delivered / Read timestamps)
   - Real 3-State Ticks (1 grey Sent, 2 grey Delivered, 2 blue Seen)
   - Real-Time Online / Last Seen Presence in DM Header & Contact List
   - Long-Press Chat List Item -> Live Preview + Unread/Archive/Mute/Disappearing/Clear/Delete/Block
   - Clean WhatsApp-style + New Chat sheet with 42px circular DPs & My Notes (You)
   - Instant real-time sync without manual refresh
   ============================================================ */

window.LuminaChat = (() => {
  const DEFAULT_COVER = "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&q=80";
  const STICKERS = ["🔥", "🎉", "❤️", "😂", "👏", "📚", "🏆", "💯", "🧠", "✨", "🚀", "🙌", "😍", "🤯", "💪", "🎓"];
  const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "👏"];

  let rooms = {};
  let messagesByRoom = {};
  let usersDirectory = {};
  let presenceMap = {};
  let blockedUsers = {};
  let statusesList = [];

  let activeRoomId = null;
  let activeStatusId = null;
  let contextMsg = null;
  let contextRoomId = null;
  let forwardMsg = null;
  let replyingTo = null;
  let currentFilter = "all";

  let mutedRooms = JSON.parse(localStorage.getItem("lumina_muted_rooms") || "{}");
  let archivedRooms = JSON.parse(localStorage.getItem("lumina_archived_rooms") || "{}");
  let deletedRooms = JSON.parse(localStorage.getItem("lumina_deleted_rooms") || "{}");
  let clearedAtByRoom = JSON.parse(localStorage.getItem("lumina_cleared_at") || "{}");
  let hiddenMsgIds = JSON.parse(localStorage.getItem("lumina_hidden_msgs") || "{}");
  let manualUnreadRooms = JSON.parse(localStorage.getItem("lumina_manual_unread") || "{}");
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
    renderQuickReactionBar();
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

    messagesByRoom = { lumina_edu_lk: [], lumina_note_sharing: [] };
  }

  function attachFirebaseListeners() {
    const db = window.LuminaFirebase.db;
    const myUid = window.LuminaFirebase.profile?.uid;

    db.ref("users").on("value", (snap) => {
      const val = snap.val() || {};
      Object.entries(val).forEach(([uid, u]) => {
        usersDirectory[uid] = { ...u, uid, dp: u.dp || "./assets/lumina-logo.png", cover: u.cover || DEFAULT_COVER };
      });
      renderNewChatUsersList();
      refreshActiveRoomHeader();
      renderChatList();
    });

    db.ref("presence").on("value", (snap) => {
      presenceMap = snap.val() || {};
      refreshActiveRoomHeader();
      renderNewChatUsersList();
    });

    if (myUid) {
      db.ref(`blocks/${myUid}`).on("value", (snap) => {
        blockedUsers = snap.val() || {};
        updateBlockedUI();
      });
    }

    db.ref("rooms").on("value", (snap) => {
      const val = snap.val() || {};
      const uid = window.LuminaFirebase.profile?.uid;
      Object.entries(val).forEach(([id, r]) => {
        const membersArr = r.members ? Object.keys(r.members) : Object.keys(usersDirectory);
        if (r.type === "dm" && uid && !membersArr.includes(uid)) return;
        let displayName = r.name;
        let displayDp = r.dp || "./assets/lumina-logo.png";
        if (r.type === "dm" && uid) {
          if (membersArr.length === 1 && membersArr[0] === uid) {
            displayName = "My Notes (You)";
            displayDp = window.LuminaFirebase.profile?.dp || "./assets/lumina-logo.png";
          } else {
            const otherUid = membersArr.find((u) => u !== uid);
            if (otherUid && usersDirectory[otherUid]) {
              displayName = usersDirectory[otherUid].name || displayName;
              displayDp = usersDirectory[otherUid].dp || displayDp;
            }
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
      refreshActiveRoomHeader();
    });

    db.ref("messages").on("value", (snap) => {
      const val = snap.val() || {};
      const uid = window.LuminaFirebase.profile?.uid;
      const myHandle = (window.LuminaFirebase.profile?.username || "").toLowerCase();

      Object.entries(val).forEach(([roomId, msgsObj]) => {
        const prevLen = (messagesByRoom[roomId] || []).length;
        const list = Object.entries(msgsObj || {})
          .map(([id, m]) => ({ ...m, id }))
          .sort((a, b) => (a.ts || 0) - (b.ts || 0));
        messagesByRoom[roomId] = list;

        // Auto-stamp deliveredAt for incoming messages sent to us while we are online!
        const room = rooms[roomId];
        if (uid && room) {
          list.forEach((m) => {
            if (m.senderId && m.senderId !== uid && !m.deliveredAt) {
              db.ref(`messages/${roomId}/${m.id}/deliveredAt`).set(Date.now()).catch(() => {});
            }
            if (activeRoomId === roomId && m.senderId && m.senderId !== uid && !m.seenAt && shouldSendReadReceipts()) {
              db.ref(`messages/${roomId}/${m.id}/seenAt`).set(Date.now()).catch(() => {});
            }
          });
        }

        const latest = list[list.length - 1];
        if (latest && latest.ts > initializedAt && latest.senderId !== uid && !notifiedMsgIds.has(latest.id)) {
          notifiedMsgIds.add(latest.id);
          if (blockedUsers[latest.senderId]) return;
          delete deletedRooms[roomId];
          localStorage.setItem("lumina_deleted_rooms", JSON.stringify(deletedRooms));
          const isMentioned = (latest.mentions || []).some((h) => h.toLowerCase() === myHandle);
          const isMuted = !!mutedRooms[roomId];
          if ((!isMuted || isMentioned) && (document.hidden || activeRoomId !== roomId)) {
            showIncomingNotification(roomId, latest, isMentioned);
          }
        }

        if (activeRoomId === roomId) {
          renderMessages(roomId, false);
          if (list.length > prevLen) scrollToBottom(true);
        }
      });

      renderChatList();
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

  function shouldSendReadReceipts() {
    return localStorage.getItem("lumina_privacy_read_receipts") !== "false";
  }

  function formatPresence(uid) {
    const u = usersDirectory[uid];
    const p = presenceMap[uid] || u;
    if (!p) return "Offline";
    if (u?.privacy?.lastSeen === "nobody") return "Tap name to view profile";
    if (p.online) return "Online";
    if (!p.lastSeen) return "Offline";
    const d = new Date(p.lastSeen);
    const now = new Date();
    const timeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return `Last seen today at ${timeStr}`;
    return `Last seen ${d.toLocaleDateString([], { day: "numeric", month: "short" })} at ${timeStr}`;
  }

  function getOtherUserIdInDM(room) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!room || room.type !== "dm") return null;
    return (room.members || []).find((u) => u !== myUid) || null;
  }

  function refreshActiveRoomHeader() {
    if (!activeRoomId || !rooms[activeRoomId]) return;
    const room = rooms[activeRoomId];
    const subEl = document.getElementById("active-room-sub");
    if (!subEl) return;

    const disappearTag = room.disappearMs ? ` • ⏱ ${room.disappearMs === 86400000 ? "24h" : "7d"}` : "";
    if (room.type === "channel") {
      subEl.textContent = `Official Channel • ${(room.members || []).length} members${disappearTag}`;
    } else if (room.type === "dm") {
      const otherUid = getOtherUserIdInDM(room);
      if (!otherUid) {
        subEl.textContent = `Message yourself • Personal Notes${disappearTag}`;
      } else {
        const statusStr = formatPresence(otherUid);
        subEl.innerHTML = statusStr === "Online"
          ? `<span style="color:#4ade80;font-weight:700;">● Online</span>${disappearTag}`
          : `${escapeHtml(statusStr)}${disappearTag}`;
      }
    } else {
      subEl.textContent = `${(room.members || []).length} participants${disappearTag}`;
    }
    updateBlockedUI();
  }

  function updateBlockedUI() {
    if (!activeRoomId) return;
    const room = rooms[activeRoomId];
    const otherUid = getOtherUserIdInDM(room);
    const isBlocked = !!(otherUid && blockedUsers[otherUid]);
    const canPost = (!room?.readOnly || window.LuminaFirebase.profile?.isAdmin) && !isBlocked;
    document.getElementById("chat-blocked-banner")?.classList.toggle("hidden", !isBlocked);
    document.getElementById("chat-composer")?.classList.toggle("hidden", !canPost);
    document.getElementById("chat-readonly-banner")?.classList.toggle("hidden", isBlocked || canPost);
  }

  function showIncomingNotification(roomId, msg, isMentioned) {
    const room = rooms[roomId];
    const title = isMentioned
      ? `${msg.senderName} mentioned you in ${room?.name || "Lumina Chat"}`
      : `${msg.senderName} • ${room?.name || "Lumina Chat"}`;
    const body = msg.isSticker ? `Sent a sticker ${msg.text}` : (msg.text || msg.attachmentName || "Voice message");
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

    const openActiveRoomProfile = () => {
      if (!activeRoomId) return;
      const room = rooms[activeRoomId];
      if (!room) return;
      const otherUid = getOtherUserIdInDM(room);
      if (otherUid && usersDirectory[otherUid]) {
        showProfileModal(usersDirectory[otherUid]);
        return;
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

    document.getElementById("chat-unblock-inline-btn")?.addEventListener("click", () => {
      const otherUid = getOtherUserIdInDM(rooms[activeRoomId]);
      if (otherUid) toggleBlockUser(otherUid);
    });

    document.getElementById("cancel-reply-btn")?.addEventListener("click", () => {
      replyingTo = null;
      document.getElementById("reply-preview-bar").classList.add("hidden");
    });

    document.getElementById("chat-mute-btn")?.addEventListener("click", () => {
      if (!activeRoomId) return;
      toggleMuteRoom(activeRoomId);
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

    // + New Chat Sheet
    document.getElementById("new-dm-btn")?.addEventListener("click", () => {
      renderNewChatUsersList();
      document.getElementById("new-chat-modal").classList.remove("hidden");
      document.getElementById("new-chat-user-search")?.focus();
    });
    document.getElementById("close-new-chat-modal")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
    });
    document.getElementById("new-chat-user-search")?.addEventListener("input", renderNewChatUsersList);
    document.getElementById("nc-new-group-btn")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
      createNewGroup();
    });
    document.getElementById("nc-self-chat-btn")?.addEventListener("click", () => {
      document.getElementById("new-chat-modal").classList.add("hidden");
      openSelfNotesChat();
    });
    document.getElementById("new-group-btn")?.addEventListener("click", createNewGroup);

    // Message Long-Press Context Menu Actions
    const msgOverlay = document.getElementById("msg-context-overlay");
    msgOverlay?.addEventListener("click", (e) => {
      if (e.target === msgOverlay) closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-reply")?.addEventListener("click", () => {
      if (contextMsg) startReplyTo(contextMsg);
      closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-copy")?.addEventListener("click", () => {
      if (contextMsg?.text) {
        navigator.clipboard?.writeText(contextMsg.text).catch(() => {});
        window.LuminaToast?.("Message copied!");
      }
      closeMsgContextMenu();
    });
    document.getElementById("msg-ctx-info")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) openMessageInfoModal(m);
    });
    document.getElementById("msg-ctx-forward")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) openForwardModal(m);
    });
    document.getElementById("msg-ctx-delete")?.addEventListener("click", () => {
      const m = contextMsg;
      closeMsgContextMenu();
      if (m) deleteMessage(activeRoomId, m);
    });

    // Chat List Long-Press Preview & Actions
    const cpOverlay = document.getElementById("chat-preview-overlay");
    cpOverlay?.addEventListener("click", (e) => {
      if (e.target === cpOverlay) closeChatPreviewMenu();
    });
    document.getElementById("cp-unread")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (!rId) return;
      manualUnreadRooms[rId] = !manualUnreadRooms[rId];
      localStorage.setItem("lumina_manual_unread", JSON.stringify(manualUnreadRooms));
      renderChatList();
    });
    document.getElementById("cp-archive")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (!rId) return;
      archivedRooms[rId] = !archivedRooms[rId];
      localStorage.setItem("lumina_archived_rooms", JSON.stringify(archivedRooms));
      renderChatList();
      window.LuminaToast?.(archivedRooms[rId] ? "Chat archived" : "Chat unarchived");
    });
    document.getElementById("cp-mute")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) toggleMuteRoom(rId);
    });
    document.getElementById("cp-disappear")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) cycleDisappearingMessages(rId);
    });
    document.getElementById("cp-clear")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) clearChatMessages(rId);
    });
    document.getElementById("cp-block")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      const otherUid = getOtherUserIdInDM(rooms[rId]);
      if (otherUid) toggleBlockUser(otherUid);
    });
    document.getElementById("cp-delete")?.addEventListener("click", () => {
      const rId = contextRoomId;
      closeChatPreviewMenu();
      if (rId) deleteChatRoom(rId);
    });

    // Message Info & Forward Modals
    document.getElementById("close-msg-info")?.addEventListener("click", () => {
      document.getElementById("msg-info-modal").classList.add("hidden");
    });
    document.getElementById("close-forward-modal")?.addEventListener("click", () => {
      document.getElementById("forward-modal").classList.add("hidden");
    });

    // Status Composer & Viewer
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

  function renderQuickReactionBar() {
    const bar = document.getElementById("msg-ctx-reactions");
    if (!bar) return;
    bar.innerHTML = QUICK_REACTIONS.map((em) => `<button type="button" class="ios-reaction-btn" data-quick-react="${em}">${em}</button>`).join("");
    bar.querySelectorAll("[data-quick-react]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = contextMsg;
        closeMsgContextMenu();
        if (m && activeRoomId) toggleReaction(activeRoomId, m, btn.dataset.quickReact);
      });
    });
  }

  async function toggleReaction(roomId, msg, emoji) {
    const current = (msg.reactions && msg.reactions[emoji]) || 0;
    const next = current + 1;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`messages/${roomId}/${msg.id}/reactions/${emoji}`).set(next).catch(() => {});
    } else {
      msg.reactions = msg.reactions || {};
      msg.reactions[emoji] = next;
      renderMessages(roomId, false);
    }
  }

  function openMsgContextMenu(msg) {
    contextMsg = msg;
    const preview = msg.text || (msg.audioUrl ? "🎤 Voice message" : msg.attachmentName || "📎 Media");
    document.getElementById("msg-ctx-preview").textContent = preview;
    document.getElementById("msg-context-overlay").classList.remove("hidden");
  }

  function closeMsgContextMenu() {
    contextMsg = null;
    document.getElementById("msg-context-overlay").classList.add("hidden");
  }

  function openMessageInfoModal(msg) {
    const fmt = (ts) => (ts ? new Date(ts).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Pending");
    document.getElementById("msg-info-preview").textContent = msg.text || (msg.audioUrl ? "🎤 Voice message" : msg.attachmentName || "📎 Media");
    document.getElementById("msg-info-sent").textContent = fmt(msg.ts);
    document.getElementById("msg-info-delivered").textContent = msg.deliveredAt ? fmt(msg.deliveredAt) : "Not delivered yet";
    document.getElementById("msg-info-seen").textContent = msg.seenAt ? fmt(msg.seenAt) : "Not read yet";
    document.getElementById("msg-info-modal").classList.remove("hidden");
  }

  function openForwardModal(msg) {
    forwardMsg = msg;
    const listEl = document.getElementById("forward-rooms-list");
    const targets = Object.values(rooms).filter((r) => !deletedRooms[r.id]);
    listEl.innerHTML = targets.map((r) => `
      <div class="new-chat-user-row" data-fwd-room="${r.id}">
        <img src="${r.dp || "./assets/lumina-logo.png"}" alt="" />
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(r.name)}</div>
          <div class="muted" style="font-size:0.74rem;">${r.type.toUpperCase()}</div>
        </div>
        <i class="fa-solid fa-paper-plane" style="color:var(--accent);"></i>
      </div>
    `).join("");

    listEl.querySelectorAll("[data-fwd-room]").forEach((row) => {
      row.addEventListener("click", async () => {
        const targetRoomId = row.dataset.fwdRoom;
        document.getElementById("forward-modal").classList.add("hidden");
        const prevRoom = activeRoomId;
        activeRoomId = targetRoomId;
        await sendMessage({
          text: forwardMsg.text || "",
          isSticker: !!forwardMsg.isSticker,
          audioUrl: forwardMsg.audioUrl || null,
          audioType: forwardMsg.audioType || null,
          attachmentUrl: forwardMsg.attachmentUrl || null,
          attachmentName: forwardMsg.attachmentName || null,
          attachmentType: forwardMsg.attachmentType || null,
          forwarded: true
        });
        activeRoomId = prevRoom;
        forwardMsg = null;
        window.LuminaToast?.(`Forwarded to ${rooms[targetRoomId]?.name || "chat"}!`);
      });
    });
    document.getElementById("forward-modal").classList.remove("hidden");
  }

  async function deleteMessage(roomId, msg) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (msg.senderId === myUid && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`messages/${roomId}/${msg.id}`).remove().catch(() => {});
      window.LuminaToast?.("Deleted for everyone");
    } else {
      hiddenMsgIds[msg.id] = true;
      localStorage.setItem("lumina_hidden_msgs", JSON.stringify(hiddenMsgIds));
      renderMessages(roomId, false);
      window.LuminaToast?.("Deleted for you");
    }
  }

  function startReplyTo(msg) {
    replyingTo = {
      id: msg.id,
      senderName: msg.senderName,
      text: (msg.text || (msg.audioUrl ? "Voice message" : msg.attachmentName || "Media")).slice(0, 80)
    };
    document.getElementById("reply-preview-sender").textContent = replyingTo.senderName;
    document.getElementById("reply-preview-text").textContent = replyingTo.text;
    document.getElementById("reply-preview-bar").classList.remove("hidden");
    document.getElementById("chat-message-input")?.focus();
  }

  // ---- CHAT LIST LONG-PRESS PREVIEW & ACTIONS ----
  function openChatPreviewMenu(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    contextRoomId = roomId;
    document.getElementById("cp-title").textContent = room.name;

    const myUid = window.LuminaFirebase.profile?.uid;
    const visibleMsgs = getVisibleMessages(roomId).slice(-5);
    const msgsBox = document.getElementById("cp-messages");
    msgsBox.innerHTML = visibleMsgs.length
      ? visibleMsgs.map((m) => `
          <div class="chat-preview-bubble ${m.senderId === myUid ? "mine" : ""}">
            <div style="font-size:0.7rem;opacity:0.75;font-weight:700;">${escapeHtml(m.senderName)}</div>
            <div>${escapeHtml(m.text || (m.audioUrl ? "🎤 Voice message" : m.attachmentName || "📎 Media"))}</div>
          </div>
        `).join("")
      : `<div class="muted" style="text-align:center;padding:18px;">No messages yet</div>`;

    document.querySelector("#cp-unread span").textContent = manualUnreadRooms[roomId] ? "Mark as Read" : "Mark as Unread";
    document.querySelector("#cp-archive span").textContent = archivedRooms[roomId] ? "Unarchive" : "Archive";
    document.querySelector("#cp-mute span").textContent = mutedRooms[roomId] ? "Unmute" : "Mute";
    const dMs = room.disappearMs || 0;
    document.querySelector("#cp-disappear span").textContent =
      dMs === 86400000 ? "Disappearing: 24h" : dMs === 604800000 ? "Disappearing: 7d" : "Disappearing: Off";

    const otherUid = getOtherUserIdInDM(room);
    const blockBtn = document.getElementById("cp-block");
    blockBtn.classList.toggle("hidden", !otherUid);
    if (otherUid) {
      document.querySelector("#cp-block span").textContent = blockedUsers[otherUid] ? "Unblock User" : "Block User";
    }

    document.getElementById("chat-preview-overlay").classList.remove("hidden");
  }

  function closeChatPreviewMenu() {
    contextRoomId = null;
    document.getElementById("chat-preview-overlay").classList.add("hidden");
  }

  function toggleMuteRoom(roomId) {
    mutedRooms[roomId] = !mutedRooms[roomId];
    localStorage.setItem("lumina_muted_rooms", JSON.stringify(mutedRooms));
    updateMuteIcon();
    window.LuminaToast?.(mutedRooms[roomId] ? "Chat muted (still notified on @mentions)" : "Chat unmuted");
  }

  async function cycleDisappearingMessages(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    const current = room.disappearMs || 0;
    const next = current === 0 ? 86400000 : current === 86400000 ? 604800000 : 0;
    room.disappearMs = next;
    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`rooms/${roomId}/disappearMs`).set(next).catch(() => {});
    }
    const label = next === 86400000 ? "24 hours" : next === 604800000 ? "7 days" : "Off";
    window.LuminaToast?.(`Disappearing messages set to: ${label}`);
    refreshActiveRoomHeader();
    if (activeRoomId === roomId) renderMessages(roomId, false);
  }

  function clearChatMessages(roomId) {
    clearedAtByRoom[roomId] = Date.now();
    localStorage.setItem("lumina_cleared_at", JSON.stringify(clearedAtByRoom));
    if (activeRoomId === roomId) renderMessages(roomId, false);
    renderChatList();
    window.LuminaToast?.("Chat cleared!");
  }

  function deleteChatRoom(roomId) {
    if (roomId === "lumina_edu_lk" || roomId === "lumina_note_sharing") {
      window.LuminaToast?.("Official Lumina channels can be archived or muted.");
      return;
    }
    deletedRooms[roomId] = true;
    localStorage.setItem("lumina_deleted_rooms", JSON.stringify(deletedRooms));
    if (activeRoomId === roomId) closeRoom();
    renderChatList();
    window.LuminaToast?.("Chat deleted from your list.");
  }

  async function toggleBlockUser(otherUid) {
    const myUid = window.LuminaFirebase.profile?.uid;
    if (!myUid || !otherUid) return;
    const nextBlocked = !blockedUsers[otherUid];
    if (nextBlocked) blockedUsers[otherUid] = true;
    else delete blockedUsers[otherUid];

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`blocks/${myUid}/${otherUid}`).set(nextBlocked ? true : null).catch(() => {});
    }
    updateBlockedUI();
    window.LuminaToast?.(nextBlocked ? "User blocked." : "User unblocked.");
  }

  // ---- COMPACT WHATSAPP-STYLE + NEW CHAT LIST ----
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
        (u.phone || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q)
      )
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    if (!allUsers.length) {
      listEl.innerHTML = `<div class="muted" style="text-align:center;padding:18px;">No matching users found.</div>`;
      return;
    }

    listEl.innerHTML = allUsers.map((u) => {
      const isOnline = !!(presenceMap[u.uid]?.online || u.online);
      const subParts = [`@${u.username || "student"}`];
      if (u.batchYear) subParts.push(`${u.batchYear} A/L`);
      return `
        <div class="new-chat-user-row" data-start-dm="${u.uid}">
          <div class="new-chat-avatar-wrap">
            <img src="${u.dp || "./assets/lumina-logo.png"}" alt="" />
            ${isOnline ? '<span class="online-dot-badge"></span>' : ""}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(u.name || "Lumina Student")}</div>
            <div class="muted" style="font-size:0.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(subParts.join(" • "))}</div>
          </div>
          <i class="fa-solid fa-chevron-right" style="color:var(--text-secondary);font-size:0.8rem;"></i>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-start-dm]").forEach((row) => {
      row.addEventListener("click", () => {
        const target = usersDirectory[row.dataset.startDm];
        document.getElementById("new-chat-modal").classList.add("hidden");
        if (target) openOrCreateDM(target);
      });
    });
  }

  function getVisibleMessages(roomId) {
    const msgs = messagesByRoom[roomId] || [];
    const clearedAt = clearedAtByRoom[roomId] || 0;
    const disappearMs = rooms[roomId]?.disappearMs || 0;
    const cutoff = disappearMs > 0 ? Date.now() - disappearMs : 0;
    return msgs.filter((m) =>
      !hiddenMsgIds[m.id] &&
      (m.ts || 0) > clearedAt &&
      (m.ts || 0) > cutoff
    );
  }

  function getUnreadCount(roomId) {
    const msgs = getVisibleMessages(roomId);
    const lastRead = lastReadByRoom[roomId] || 0;
    const myUid = window.LuminaFirebase.profile?.uid;
    const realUnread = msgs.filter((m) => (m.ts || 0) > lastRead && m.senderId !== myUid).length;
    return manualUnreadRooms[roomId] ? Math.max(1, realUnread) : realUnread;
  }

  function markRoomAsRead(roomId) {
    const msgs = getVisibleMessages(roomId);
    const latestTs = msgs.length ? msgs[msgs.length - 1].ts : Date.now();
    lastReadByRoom[roomId] = Math.max(latestTs, Date.now());
    delete manualUnreadRooms[roomId];
    localStorage.setItem("lumina_last_read", JSON.stringify(lastReadByRoom));
    localStorage.setItem("lumina_manual_unread", JSON.stringify(manualUnreadRooms));

    // Mark incoming messages in this room as SEEN (Blue Ticks)
    const myUid = window.LuminaFirebase.profile?.uid;
    if (myUid && shouldSendReadReceipts() && window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      const db = window.LuminaFirebase.db;
      msgs.forEach((m) => {
        if (m.senderId && m.senderId !== myUid && !m.seenAt) {
          db.ref(`messages/${roomId}/${m.id}`).update({
            deliveredAt: m.deliveredAt || Date.now(),
            seenAt: Date.now()
          }).catch(() => {});
        }
      });
    }

    renderChatList();
    updateGlobalUnreadBadge();
  }

  function updateGlobalUnreadBadge() {
    const total = Object.keys(rooms)
      .filter((id) => !deletedRooms[id] && !archivedRooms[id])
      .reduce((sum, id) => sum + getUnreadCount(id), 0);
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
      if (deletedRooms[r.id]) return false;
      const isArch = !!archivedRooms[r.id];
      if (currentFilter === "archived") return isArch;
      if (isArch) return false;
      if (currentFilter === "channels" && r.type !== "channel") return false;
      if (currentFilter === "groups" && r.type !== "group") return false;
      if (currentFilter === "unread" && getUnreadCount(r.id) === 0) return false;
      if (q && !(r.name || "").toLowerCase().includes(q)) return false;
      return true;
    });

    items.sort((a, b) => {
      const la = getVisibleMessages(a.id).slice(-1)[0]?.ts || 0;
      const lb = getVisibleMessages(b.id).slice(-1)[0]?.ts || 0;
      return lb - la;
    });

    if (!items.length) {
      container.innerHTML = `<div class="muted" style="text-align:center;padding:28px 14px;font-size:0.85rem;">No chats in this view.</div>`;
      updateGlobalUnreadBadge();
      return;
    }

    container.innerHTML = items.map((r) => {
      const msgs = getVisibleMessages(r.id);
      const last = msgs[msgs.length - 1];
      const unread = getUnreadCount(r.id);
      const timeStr = last ? new Date(last.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      const preview = last ? (last.text || (last.audioUrl ? "🎤 Voice message" : last.attachmentName ? `📎 ${last.attachmentName}` : "Media")) : "Tap to start chatting";
      return `
        <div class="chat-item ${activeRoomId === r.id ? "active" : ""}" data-room-id="${r.id}">
          <img src="${r.dp || "./assets/lumina-logo.png"}" alt="${escapeHtml(r.name)}" />
          <div class="chat-item-body">
            <div class="chat-item-top">
              <span class="chat-item-name">${escapeHtml(r.name)} ${r.verified ? '<i class="fa-solid fa-circle-check" style="color:var(--accent);font-size:0.75rem;"></i>' : ""} ${mutedRooms[r.id] ? '<i class="fa-solid fa-bell-slash muted" style="font-size:0.72rem;"></i>' : ""}</span>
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
      const roomId = el.dataset.roomId;
      let pressTimer = null;
      let didLongPress = false;

      el.addEventListener("touchstart", () => {
        didLongPress = false;
        pressTimer = setTimeout(() => {
          didLongPress = true;
          openChatPreviewMenu(roomId);
        }, 420);
      }, { passive: true });
      el.addEventListener("touchmove", () => clearTimeout(pressTimer), { passive: true });
      el.addEventListener("touchend", () => clearTimeout(pressTimer));
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openChatPreviewMenu(roomId);
      });
      el.addEventListener("click", () => {
        if (didLongPress) { didLongPress = false; return; }
        openRoom(roomId);
      });
    });

    updateGlobalUnreadBadge();
  }

  function openRoom(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    activeRoomId = roomId;
    delete deletedRooms[roomId];
    document.querySelector(".chat-layout")?.classList.add("room-open");
    document.body.classList.add("in-chat-room");
    document.getElementById("chat-empty-state").classList.add("hidden");
    document.getElementById("chat-active-shell").classList.remove("hidden");

    document.getElementById("active-room-dp").src = room.dp || "./assets/lumina-logo.png";
    document.getElementById("active-room-name").textContent = room.name;
    document.getElementById("active-room-verified").classList.toggle("hidden", !room.verified);

    const pinnedBar = document.getElementById("chat-pinned-bar");
    if (room.pinnedText) {
      document.getElementById("chat-pinned-text").textContent = room.pinnedText;
      pinnedBar.classList.remove("hidden");
    } else {
      pinnedBar.classList.add("hidden");
    }

    refreshActiveRoomHeader();
    updateMuteIcon();
    renderMessages(roomId, true);
    markRoomAsRead(roomId);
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

  function renderTickIcon(m) {
    if (m.seenAt) {
      return '<i class="fa-solid fa-check-double" title="Seen" style="color:#38bdf8;"></i>';
    }
    if (m.deliveredAt) {
      return '<i class="fa-solid fa-check-double" title="Delivered" style="color:rgba(255,255,255,0.62);"></i>';
    }
    return '<i class="fa-solid fa-check" title="Sent" style="color:rgba(255,255,255,0.52);"></i>';
  }

  function renderMessages(roomId, scrollInitial) {
    const listEl = document.getElementById("chat-messages-list");
    if (!listEl) return;
    const msgs = getVisibleMessages(roomId);
    const myUid = window.LuminaFirebase.profile?.uid;
    const lastRead = lastReadByRoom[roomId] || 0;
    const unreadCount = getUnreadCount(roomId);

    let unreadBannerInserted = false;
    const htmlParts = [];

    msgs.forEach((m) => {
      if (!unreadBannerInserted && unreadCount > 0 && (m.ts || 0) > lastRead && m.senderId !== myUid) {
        unreadBannerInserted = true;
        htmlParts.push(`<div class="unread-divider" id="unread-banner-anchor">You have Unread Messages (${unreadCount})</div>`);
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
        const mime = m.audioType || (m.audioUrl.endsWith(".m4a") || m.audioUrl.endsWith(".mp4") ? "audio/mp4" : "audio/webm");
        mediaHtml = `
          <div class="voice-note-player">
            <audio controls playsinline preload="metadata">
              <source src="${m.audioUrl}" type="${mime}" />
              <source src="${m.audioUrl}" />
            </audio>
          </div>`;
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
            ${m.forwarded ? '<div class="forwarded-tag"><i class="fa-solid fa-share"></i> Forwarded</div>' : ""}
            <div class="msg-sender" data-profile-uid="${m.senderId}">${escapeHtml(m.senderName || "Student")}</div>
            ${m.replyTo ? `<div class="msg-reply-quote"><strong>${escapeHtml(m.replyTo.senderName)}</strong><div>${escapeHtml(m.replyTo.text)}</div></div>` : ""}
            ${formattedText ? `<div class="msg-text">${formattedText}</div>` : ""}
            ${mediaHtml}
            ${reactionsHtml}
            <div class="msg-meta">
              <span>${timeStr}</span>
              ${mine ? renderTickIcon(m) : ""}
            </div>
          </div>
        </div>
      `);
    });

    listEl.innerHTML = htmlParts.join("");

    listEl.querySelectorAll("[data-mention-handle]").forEach((el) => {
      el.addEventListener("click", (e) => { e.preventDefault(); openProfileByHandle(el.dataset.mentionHandle); });
    });
    listEl.querySelectorAll("[data-profile-uid]").forEach((el) => {
      el.addEventListener("click", () => openProfileByUid(el.dataset.profileUid));
    });
    listEl.querySelectorAll("[data-zoom-src]").forEach((el) => {
      el.addEventListener("click", () => window.LuminaLightbox?.open(el.dataset.zoomSrc));
    });

    // Long-Press (iOS WhatsApp Toolbox) + Swipe-Left (Message Info) on every bubble
    listEl.querySelectorAll(".msg-bubble").forEach((el) => {
      const msgObj = msgs.find((x) => x.id === el.dataset.msgId);
      if (!msgObj) return;

      let holdTimer = null;
      let startX = 0;
      let startY = 0;

      el.addEventListener("touchstart", (e) => {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        holdTimer = setTimeout(() => {
          openMsgContextMenu(msgObj);
        }, 420);
      }, { passive: true });

      el.addEventListener("touchmove", (e) => {
        const dx = e.touches[0].clientX - startX;
        const dy = Math.abs(e.touches[0].clientY - startY);
        if (Math.abs(dx) > 10 || dy > 10) clearTimeout(holdTimer);
        if (dx < -12 && dy < 30) {
          el.style.transform = `translateX(${Math.max(dx, -64)}px)`;
        }
      }, { passive: true });

      el.addEventListener("touchend", (e) => {
        clearTimeout(holdTimer);
        const dx = e.changedTouches[0].clientX - startX;
        const dy = Math.abs(e.changedTouches[0].clientY - startY);
        el.style.transform = "";
        if (dx < -55 && dy < 40) {
          openMessageInfoModal(msgObj);
        }
      });

      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openMsgContextMenu(msgObj);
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
    }
  }

  function formatMessageWithMentions(text) {
    if (!text) return "";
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
    const room = rooms[activeRoomId];
    const otherUid = getOtherUserIdInDM(room);
    if (otherUid && blockedUsers[otherUid]) {
      window.LuminaToast?.("Unblock this user to send a message.");
      return;
    }

    const input = document.getElementById("chat-message-input");
    const text = extraPayload.text !== undefined ? extraPayload.text : (input?.value || "").trim();
    if (!text && !extraPayload.attachmentUrl && !extraPayload.audioUrl) return;

    const me = window.LuminaFirebase.profile;
    const mentions = [...String(text).matchAll(/@([a-zA-Z0-9_]+)/g)].map((m) => m[1]);

    // Check if recipient is currently online to set immediate deliveredAt (2 grey ticks vs 1 grey tick)
    const recipientOnline = otherUid ? !!(presenceMap[otherUid]?.online || usersDirectory[otherUid]?.online) : false;
    const isSelfChat = room?.type === "dm" && !otherUid;

    const msg = {
      senderId: me.uid,
      senderName: me.name,
      senderDp: me.dp || "./assets/lumina-logo.png",
      text,
      mentions,
      replyTo: replyingTo || null,
      ts: Date.now(),
      deliveredAt: (recipientOnline || isSelfChat) ? Date.now() : null,
      seenAt: isSelfChat ? Date.now() : null,
      ...extraPayload
    };

    if (extraPayload.text === undefined && input) input.value = "";
    replyingTo = null;
    document.getElementById("reply-preview-bar").classList.add("hidden");
    document.getElementById("mention-popover").classList.add("hidden");

    if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
      await window.LuminaFirebase.db.ref(`messages/${activeRoomId}`).push(msg);
    } else {
      msg.id = "msg_" + Date.now();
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
          text: msg.text || (msg.audioUrl ? "Voice message" : "Sent an attachment"),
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

  // ---- FIXED iOS + ANDROID + DESKTOP VOICE NOTE RECORDER ----
  function getBestAudioMimeType() {
    const candidates = [
      "audio/mp4;codecs=mp4a.40.2",
      "audio/mp4",
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus"
    ];
    if (typeof MediaRecorder === "undefined") return "";
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime)) return mime;
    }
    return "";
  }

  async function toggleVoiceRecording() {
    const btn = document.getElementById("chat-voice-btn");
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
      btn.classList.remove("recording-pulse");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = getBestAudioMimeType();
      audioChunks = [];
      mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const actualMime = mediaRecorder.mimeType || mimeType || "audio/mp4";
        const ext = actualMime.includes("mp4") || actualMime.includes("aac") ? "m4a" : "webm";
        const blob = new Blob(audioChunks, { type: actualMime });
        if (blob.size < 200) {
          window.LuminaToast?.("Voice note too short.");
          return;
        }

        const progressEl = document.getElementById("chat-upload-progress");
        const labelEl = document.getElementById("chat-upload-label");
        if (labelEl) labelEl.textContent = "Uploading voice note...";
        progressEl?.classList.remove("hidden");

        try {
          const voiceFile = new File([blob], `voice_${Date.now()}.${ext}`, { type: actualMime });
          const permanentUrl = await uploadFileToR2(voiceFile, "voice_notes");
          await sendMessage({
            audioUrl: permanentUrl,
            audioType: actualMime.split(";")[0],
            text: ""
          });
        } catch {
          window.LuminaToast?.("Voice note upload failed.");
        } finally {
          progressEl?.classList.add("hidden");
        }
      };

      mediaRecorder.start();
      btn.classList.add("recording-pulse");
      window.LuminaToast?.("Recording voice note... Tap mic again to send.");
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
    const metaParts = [`@${user.username || "student"}`];
    if (user.batchYear) metaParts.push(`${user.batchYear} A/L`);
    document.getElementById("popup-user-handle").textContent = metaParts.join(" • ");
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

  async function openSelfNotesChat() {
    const me = window.LuminaFirebase.profile;
    const selfId = `dm_${me.uid}_self`;
    if (!rooms[selfId]) {
      rooms[selfId] = {
        id: selfId,
        name: "My Notes (You)",
        type: "dm",
        dp: me.dp || "./assets/lumina-logo.png",
        members: [me.uid]
      };
      messagesByRoom[selfId] = [];
      if (window.LuminaFirebase.isLive && window.LuminaFirebase.db) {
        await window.LuminaFirebase.db.ref(`rooms/${selfId}`).set({
          name: "My Notes (You)",
          type: "dm",
          dp: me.dp || "./assets/lumina-logo.png",
          members: { [me.uid]: true },
          createdAt: Date.now()
        }).catch(() => {});
      }
    }
    window.LuminaApp?.switchView("messages");
    openRoom(selfId);
  }

  async function openOrCreateDM(otherUser) {
    const me = window.LuminaFirebase.profile;
    const dmId = ["dm", ...[me.uid, otherUser.uid].sort()].join("_");
    delete deletedRooms[dmId];
    localStorage.setItem("lumina_deleted_rooms", JSON.stringify(deletedRooms));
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
          <p class="muted">Tap <strong>+ New Status</strong> to share a photo, video, or note.</p>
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
        <div class="status-card" data-open-status="${s.id}">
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
