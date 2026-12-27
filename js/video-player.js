/* ============================================================
   LUMINA EDU LK v2 — PREMIUM RECORDING VIDEO PLAYER
   Supports MP4, HLS (.m3u8), YouTube Privacy-Enhanced Embed,
   Speed 0.75x-2.0x, ±10s Skip, Resume Position & PiP
   ============================================================ */

window.LuminaVideoPlayer = (() => {
  let activeVideoEl = null;
  let hlsInstance = null;
  let currentId = "";

  const modal = () => document.getElementById("video-player-modal");
  const stage = () => document.getElementById("video-stage");
  const controlsBar = () => document.getElementById("video-custom-controls");

  function init() {
    document.getElementById("video-close-btn")?.addEventListener("click", close);
    document.getElementById("video-speed-select")?.addEventListener("change", (e) => {
      if (activeVideoEl) activeVideoEl.playbackRate = parseFloat(e.target.value);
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

  function extractYouTubeId(url) {
    const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function open(url, title = "Class Recording", subtitle = "") {
    cleanup();
    currentId = `lumina_vid_${btoa(unescape(encodeURIComponent(url))).slice(0, 24)}`;
    document.getElementById("video-title").textContent = title;
    document.getElementById("video-subtitle").textContent = subtitle;
    modal().classList.remove("hidden");

    const ytId = extractYouTubeId(url);
    if (ytId) {
      controlsBar().classList.add("hidden");
      stage().innerHTML = `
        <iframe
          src="https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowfullscreen>
        </iframe>`;
      return;
    }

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

    // Resume last watched timestamp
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
    if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
    if (activeVideoEl) { activeVideoEl.pause(); activeVideoEl.src = ""; activeVideoEl = null; }
    stage().innerHTML = "";
  }

  function close() {
    cleanup();
    modal().classList.add("hidden");
  }

  return { init, open, close };
})();
