/* ============================================================
   LUMINA EDU LK v2.3 — PREMIUM RECORDING VIDEO PLAYER
   - YouTube IFrame API with automatic VPN Error Popup:
     "Switch to YouTube App to Continue Watching Discussion"
   - Dismissible VPN Info Banner + "Watch Recording via YouTube" button
   - MP4 / HLS (.m3u8), Speed 0.75x-2.0x, ±10s Skip, Resume & PiP
   ============================================================ */

window.LuminaVideoPlayer = (() => {
  let activeVideoEl = null;
  let hlsInstance = null;
  let ytPlayer = null;
  let ytApiLoaded = false;
  let vpnCheckTimer = null;
  let currentId = "";
  let currentYtUrl = "";

  const modal = () => document.getElementById("video-player-modal");
  const stage = () => document.getElementById("video-stage");
  const controlsBar = () => document.getElementById("video-custom-controls");
  const vpnBanner = () => document.getElementById("vpn-info-banner");
  const vpnPopup = () => document.getElementById("vpn-popup-modal");
  const ytBtn = () => document.getElementById("watch-via-yt-btn");
  const ytPopupBtn = () => document.getElementById("vpn-popup-yt-btn");

  function init() {
    document.getElementById("video-close-btn")?.addEventListener("click", close);
    document.getElementById("close-vpn-banner")?.addEventListener("click", () => {
      vpnBanner()?.classList.add("hidden");
    });
    document.getElementById("close-vpn-popup")?.addEventListener("click", () => {
      vpnPopup()?.classList.add("hidden");
    });
    document.getElementById("video-speed-select")?.addEventListener("change", (e) => {
      const rate = parseFloat(e.target.value);
      if (activeVideoEl) activeVideoEl.playbackRate = rate;
      if (ytPlayer && ytPlayer.setPlaybackRate) {
        try { ytPlayer.setPlaybackRate(rate); } catch {}
      }
    });
    document.getElementById("video-play-toggle")?.addEventListener("click", () => {
      if (!activeVideoEl) return;
      if (activeVideoEl.paused) activeVideoEl.play();
      else activeVideoEl.pause();
    });
    document.getElementById("video-back-10")?.addEventListener("click", () => {
      if (activeVideoEl) activeVideoEl.currentTime = Math.max(0, activeVideoEl.currentTime - 10);
    });
    document.getElementById("video-fwd-10")?.addEventListener("click", () => {
      if (activeVideoEl) activeVideoEl.currentTime = Math.min(activeVideoEl.duration || 0, activeVideoEl.currentTime + 10);
    });
    document.getElementById("video-seek-bar")?.addEventListener("input", (e) => {
      if (activeVideoEl && activeVideoEl.duration) {
        activeVideoEl.currentTime = (parseFloat(e.target.value) / 100) * activeVideoEl.duration;
      }
    });
    document.getElementById("video-pip-btn")?.addEventListener("click", async () => {
      if (activeVideoEl && document.pictureInPictureEnabled) {
        try { await activeVideoEl.requestPictureInPicture(); } catch {}
      }
    });
  }

  function ensureYouTubeAPI(cb) {
    if (window.YT && window.YT.Player) { cb(); return; }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      ytApiLoaded = true;
      if (prev) prev();
      cb();
    };
    if (!ytApiLoaded && !document.getElementById("yt-iframe-api-script")) {
      const s = document.createElement("script");
      s.id = "yt-iframe-api-script";
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
  }

  function showVpnErrorPopup() {
    if (!currentYtUrl) return;
    if (ytPopupBtn()) ytPopupBtn().href = currentYtUrl;
    vpnPopup()?.classList.remove("hidden");
  }

  function extractYouTubeId(url) {
    const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function open(url, title = "Class Recording", subtitle = "") {
    if (!url) return;
    cleanup();
    currentId = `lumina_vid_${btoa(unescape(encodeURIComponent(url))).slice(0, 24)}`;
    document.getElementById("video-title").textContent = title;
    document.getElementById("video-subtitle").textContent = subtitle;
    modal().classList.remove("hidden");
    window.LuminaApp?.pushModalHistory?.("video");

    const ytId = extractYouTubeId(url);
    if (ytId) {
      currentYtUrl = `https://www.youtube.com/watch?v=${ytId}`;
      controlsBar().classList.add("hidden");
      if (ytBtn()) ytBtn().href = currentYtUrl;
      if (ytPopupBtn()) ytPopupBtn().href = currentYtUrl;
      vpnBanner()?.classList.remove("hidden");
      stage().innerHTML = `<div id="yt-player-host" style="width:min(1080px,100%);height:min(600px,100%);border-radius:14px;overflow:hidden;"></div>`;

      let readyFired = false;
      vpnCheckTimer = setTimeout(() => {
        if (!readyFired && !modal().classList.contains("hidden")) {
          showVpnErrorPopup();
        }
      }, 6000);

      ensureYouTubeAPI(() => {
        if (modal().classList.contains("hidden")) return;
        try {
          ytPlayer = new window.YT.Player("yt-player-host", {
            videoId: ytId,
            host: "https://www.youtube-nocookie.com",
            playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1 },
            events: {
              onReady: () => {
                readyFired = true;
                clearTimeout(vpnCheckTimer);
              },
              onError: () => {
                clearTimeout(vpnCheckTimer);
                showVpnErrorPopup();
              }
            }
          });
        } catch {
          stage().innerHTML = `
            <iframe
              src="https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowfullscreen>
            </iframe>`;
        }
      });
      return;
    }

    currentYtUrl = "";
    vpnBanner()?.classList.add("hidden");
    controlsBar().classList.remove("hidden");
    const video = document.createElement("video");
    video.controls = false;
    video.playsInline = true;
    video.preload = "metadata";
    stage().innerHTML = "";
    stage().appendChild(video);
    activeVideoEl = video;

    if (url.includes(".m3u8") && window.Hls && window.Hls.isSupported()) {
      hlsInstance = new window.Hls();
      hlsInstance.loadSource(url);
      hlsInstance.attachMedia(video);
    } else {
      video.src = url;
    }

    const savedSec = parseFloat(localStorage.getItem(currentId) || "0");
    video.addEventListener("loadedmetadata", () => {
      if (savedSec > 5 && savedSec < (video.duration - 10)) {
        video.currentTime = savedSec;
        window.LuminaToast?.(`Resumed from ${formatTime(savedSec)}`);
      }
      video.play().catch(() => {});
    });

    video.addEventListener("timeupdate", () => {
      if (!video.duration) return;
      const pct = (video.currentTime / video.duration) * 100;
      document.getElementById("video-seek-bar").value = String(pct);
      document.getElementById("video-time-display").textContent =
        `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
      localStorage.setItem(currentId, String(Math.floor(video.currentTime)));
    });

    video.addEventListener("play", () => {
      document.getElementById("video-play-toggle").innerHTML = `<i class="fa-solid fa-pause"></i>`;
    });
    video.addEventListener("pause", () => {
      document.getElementById("video-play-toggle").innerHTML = `<i class="fa-solid fa-play"></i>`;
    });
  }

  function formatTime(sec) {
    const s = Math.floor(sec || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function cleanup() {
    clearTimeout(vpnCheckTimer);
    vpnPopup()?.classList.add("hidden");
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch {} ytPlayer = null; }
    if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
    if (activeVideoEl) { activeVideoEl.pause(); activeVideoEl.src = ""; activeVideoEl = null; }
    stage().innerHTML = "";
    vpnBanner()?.classList.add("hidden");
  }

  function close() {
    cleanup();
    modal().classList.add("hidden");
  }

  return { init, open, close };
})();
