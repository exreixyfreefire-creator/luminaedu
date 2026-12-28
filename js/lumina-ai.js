/* ============================================================
   LUMINA AI v5.6 — EXCLUSIVE FULL-SCREEN LIQUID GLASS ASSISTANT
   Built exclusively for Lumina Edu LK (Zero changes to existing logic)
   - Floating Prism Button (strictly hidden inside Messages/Chat views)
   - Full-Screen Lumina AI with Top-Left "← Back to Lumina Edu" button
   - Swipe-Right & Click Left Drawer: Library, Images & Videos, Scheduled,
     Students, More, Notebooks (+), All Chat History & Per-Chat Drafts
   - Dual Mode: Chat (All-Rounder) & Task (External Websites/Apps + In-App
     Lesson Jump & Voice-to-Message Sender)
   - KaTeX Math Rendering, Sinhala/EN/TA Voice Typing + iOS Fallback
   - Unlimited Photo (Nano Banana 3) & Video (Gemini Omni 1.2 Flash)
   ============================================================ */

(() => {
  if (window.LuminaAI) return;

  const API_BASE = "https://lumina-edu-lk-core.onrender.com";
  const STORE_CHATS = "lumina_ai_sessions_v56";
  const STORE_NOTEBOOKS = "lumina_ai_notebooks_v56";
  const STORE_LIBRARY = "lumina_ai_library_v56";
  const STORE_SCHEDULED = "lumina_ai_scheduled_v56";
  const STORE_PREFS = "lumina_ai_prefs_v56";

  const KATEX_CSS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
  const KATEX_JS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
  const KATEX_AUTO = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js";

  const STYLES = `
    @keyframes laiFloat {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
      50% { transform: translate3d(0, -4px, 0) scale(1.03); }
    }
    @keyframes laiPrismSpin {
      0% { transform: rotate(0deg) scale(1); }
      50% { transform: rotate(180deg) scale(1.06); }
      100% { transform: rotate(360deg) scale(1); }
    }
    @keyframes laiPulse {
      0% { transform: scale(0.95); opacity: 0.75; }
      75% { transform: scale(1.26); opacity: 0; }
      100% { transform: scale(1.26); opacity: 0; }
    }
    @keyframes laiFadeUp {
      from { opacity: 0; transform: translate3d(0, 10px, 0); }
      to { opacity: 1; transform: translate3d(0, 0, 0); }
    }

    /* Exclusive Lumina AI Floating Prism Button (Hidden in Chat) */
    .lai-fab {
      position: fixed;
      right: 18px;
      bottom: calc(88px + env(safe-area-inset-bottom, 0px));
      z-index: 9990;
      width: 58px;
      height: 58px;
      border-radius: 50%;
      border: 1.5px solid rgba(186, 230, 253, 0.6);
      background: radial-gradient(circle at 26% 20%, rgba(56,189,248,0.95), rgba(99,102,241,0.9) 52%, rgba(217,70,239,0.88));
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      box-shadow: 0 10px 30px rgba(56, 189, 248, 0.4), inset 0 1px 1px rgba(255,255,255,0.68);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      will-change: transform, opacity;
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease, visibility 0.2s ease;
      animation: laiFloat 3.8s ease-in-out infinite;
    }
    .lai-fab:hover { transform: scale(1.08); }
    .lai-fab:active { transform: scale(0.94); }
    .lai-fab.lai-hidden {
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
      transform: translate3d(0, 18px, 0) scale(0.75) !important;
      animation: none !important;
    }

    /* Full-Screen Lumina AI Shell (100% covers Lumina Edu LK) */
    .lai-shell {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translate3d(0, 18px, 0) scale(0.985);
      transition: opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1), transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.24s ease;
      will-change: transform, opacity;
      contain: layout style;
      background:
        radial-gradient(ellipse 85% 42% at 50% 100%, rgba(79, 70, 229, 0.32), transparent 68%),
        radial-gradient(circle at 14% 8%, rgba(56, 189, 248, 0.16), transparent 38%),
        radial-gradient(circle at 86% 12%, rgba(192, 38, 211, 0.14), transparent 40%),
        #05070d;
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Noto Sans Sinhala', 'Segoe UI', sans-serif;
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
      overflow: hidden;
    }
    .lai-shell.open {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translate3d(0, 0, 0) scale(1);
    }

    /* Top Bar */
    .lai-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      background: rgba(10, 14, 24, 0.52);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      flex-shrink: 0;
    }
    .lai-top-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
    .lai-back-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid rgba(125, 211, 252, 0.32);
      background: rgba(56, 189, 248, 0.14);
      color: #e0f2fe;
      font-size: 12px;
      font-weight: 700;
      padding: 7px 11px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.16s ease, transform 0.14s ease;
    }
    .lai-back-btn:hover { background: rgba(56, 189, 248, 0.26); }
    .lai-back-btn:active { transform: scale(0.95); }

    .lai-circle-btn {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.07);
      color: #f8fafc;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.15s ease, transform 0.14s ease;
    }
    .lai-circle-btn:hover { background: rgba(255, 255, 255, 0.15); }
    .lai-circle-btn:active { transform: scale(0.93); }

    .lai-model-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.06);
      color: #f1f5f9;
      font-size: 13.5px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 999px;
      cursor: pointer;
      white-space: nowrap;
    }
    .lai-model-pill span.lai-tier { color: #7dd3fc; font-weight: 500; font-size: 12.5px; }

    .lai-top-right { display: flex; align-items: center; gap: 7px; }
    .lai-avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1.5px solid rgba(168, 85, 247, 0.65);
      background: linear-gradient(135deg, #38bdf8, #8b5cf6);
      color: #fff;
      font-size: 13px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }
    .lai-avatar img { width: 100%; height: 100%; object-fit: cover; }

    /* Main Stage */
    .lai-messages {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 18px 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-width: 820px;
      width: 100%;
      margin: 0 auto;
    }

    /* Welcome Hero (Video-Inspired Exclusive Lumina Prism Design) */
    .lai-welcome {
      margin: auto;
      width: 100%;
      max-width: 500px;
      text-align: center;
      padding: 20px 6px 8px;
      animation: laiFadeUp 0.3s ease both;
    }
    .lai-prism-star {
      width: 60px;
      height: 60px;
      margin: 0 auto 18px;
      border-radius: 50%;
      background: conic-gradient(from 0deg, #38bdf8, #818cf8, #e879f9, #22d3ee, #38bdf8);
      padding: 2.5px;
      box-shadow: 0 0 38px rgba(56, 189, 248, 0.42);
      animation: laiPrismSpin 9s linear infinite;
    }
    .lai-prism-star-inner {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background: rgba(6, 10, 20, 0.88);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #7dd3fc;
    }
    .lai-welcome-title {
      font-size: 27px;
      font-weight: 800;
      line-height: 1.24;
      letter-spacing: -0.025em;
      margin: 0 0 6px;
      background: linear-gradient(95deg, #ffffff 10%, #bae6fd 52%, #d8b4fe 92%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .lai-welcome-name {
      font-size: 16px;
      font-weight: 600;
      color: #7dd3fc;
      margin: 0 0 24px;
    }
    .lai-suggest-list {
      display: flex;
      flex-direction: column;
      gap: 9px;
      text-align: left;
    }
    .lai-suggest-btn {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 13px 15px;
      border-radius: 18px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background: rgba(255, 255, 255, 0.055);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      color: #e2e8f0;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.16s ease, border-color 0.16s ease, transform 0.15s ease;
    }
    .lai-suggest-btn:hover {
      background: rgba(56, 189, 248, 0.14);
      border-color: rgba(125, 211, 252, 0.36);
      transform: translate3d(0, -1px, 0);
    }

    /* Message Bubbles */
    .lai-msg {
      max-width: 90%;
      padding: 12px 15px;
      border-radius: 20px;
      line-height: 1.6;
      font-size: 14.5px;
      word-break: break-word;
      animation: laiFadeUp 0.2s ease both;
    }
    .lai-msg.user {
      align-self: flex-end;
      background: linear-gradient(135deg, rgba(14,165,233,0.9), rgba(99,102,241,0.92));
      color: #fff;
      border-bottom-right-radius: 6px;
      box-shadow: 0 6px 20px rgba(14, 165, 233, 0.24);
    }
    .lai-msg.model {
      align-self: flex-start;
      background: rgba(255, 255, 255, 0.065);
      border: 1px solid rgba(255, 255, 255, 0.11);
      color: #f1f5f9;
      border-bottom-left-radius: 6px;
    }
    .lai-msg pre {
      background: rgba(0, 0, 0, 0.55);
      padding: 11px;
      border-radius: 12px;
      overflow-x: auto;
      font-size: 12.5px;
      margin: 8px 0;
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .lai-msg .katex-display { overflow-x: auto; padding: 4px 0; }
    .lai-msg-tools {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 9px;
      padding-top: 7px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .lai-mini-btn {
      font-size: 11.5px;
      font-weight: 600;
      color: #bae6fd;
      background: rgba(56, 189, 248, 0.14);
      border: 1px solid rgba(125, 211, 252, 0.3);
      border-radius: 999px;
      padding: 4px 10px;
      cursor: pointer;
      text-decoration: none;
    }
    .lai-mini-btn:hover { background: rgba(56, 189, 248, 0.26); }

    /* Action Cards (Lesson Jump / Message Send / Website Preview) */
    .lai-action-card {
      margin-top: 10px;
      padding: 12px 14px;
      border-radius: 16px;
      background: linear-gradient(135deg, rgba(56,189,248,0.16), rgba(168,85,247,0.16));
      border: 1px solid rgba(125, 211, 252, 0.42);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .lai-action-title { font-weight: 700; font-size: 13.5px; color: #e0f2fe; }
    .lai-action-sub { font-size: 12.5px; color: #cbd5e1; }
    .lai-action-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .lai-action-cta {
      border: none;
      border-radius: 11px;
      padding: 7px 14px;
      font-size: 12.5px;
      font-weight: 700;
      color: #fff;
      background: linear-gradient(135deg, #0ea5e9, #8b5cf6);
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(14, 165, 233, 0.35);
    }
    .lai-action-cta:disabled { opacity: 0.65; cursor: default; }

    .lai-gen-img, .lai-gen-video {
      max-width: 100%;
      border-radius: 14px;
      margin-top: 8px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #000;
    }

    /* Bottom Dock: Chat | Task Pill + Liquid Glass Composer */
    .lai-dock {
      flex-shrink: 0;
      max-width: 820px;
      width: 100%;
      margin: 0 auto;
      padding: 6px 14px 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .lai-mode-row {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .lai-seg {
      display: inline-flex;
      padding: 3px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.14);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
    }
    .lai-seg-btn {
      border: none;
      background: transparent;
      color: #cbd5e1;
      font-size: 13px;
      font-weight: 600;
      padding: 6px 18px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.18s ease, color 0.18s ease;
    }
    .lai-seg-btn.active {
      background: rgba(255, 255, 255, 0.18);
      color: #fff;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
    }
    .lai-active-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(192, 38, 211, 0.24);
      border: 1px solid rgba(232, 121, 249, 0.55);
      color: #f5d0fe;
    }
    .lai-active-chip button {
      background: none; border: none; color: #f5d0fe; cursor: pointer; font-size: 12px;
    }

    .lai-attachments {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .lai-file-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      background: rgba(255, 255, 255, 0.12);
      padding: 4px 10px;
      border-radius: 999px;
    }

    .lai-composer {
      width: 100%;
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 28px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(20, 25, 40, 0.78);
      backdrop-filter: blur(22px);
      -webkit-backdrop-filter: blur(22px);
      box-shadow: 0 10px 32px rgba(0, 0, 0, 0.45);
    }
    .lai-input {
      flex: 1;
      resize: none;
      max-height: 120px;
      min-height: 36px;
      border: none;
      background: transparent;
      color: #fff;
      padding: 8px 4px;
      font-size: 15px;
      line-height: 1.4;
      outline: none;
    }
    .lai-input::placeholder { color: #94a3b8; }

    .lai-mic-btn {
      position: relative;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      font-size: 16px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .lai-mic-btn.recording {
      background: rgba(239, 68, 68, 0.35);
      color: #fecaca;
    }
    .lai-mic-btn.recording::after {
      content: "";
      position: absolute;
      inset: -3px;
      border-radius: 50%;
      border: 2px solid rgba(248, 113, 113, 0.8);
      animation: laiPulse 1.1s ease-out infinite;
    }
    .lai-send-btn {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: linear-gradient(135deg, #38bdf8, #8b5cf6);
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: 0 4px 14px rgba(56, 189, 248, 0.35);
    }
    .lai-send-btn:disabled { opacity: 0.45; cursor: not-allowed; }

    /* Plus Action Sheet */
    .lai-plus-sheet {
      position: absolute;
      left: 16px;
      bottom: calc(82px + env(safe-area-inset-bottom, 0px));
      z-index: 30;
      min-width: 235px;
      padding: 8px;
      border-radius: 20px;
      background: rgba(15, 20, 34, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.6);
      display: none;
      flex-direction: column;
      gap: 4px;
    }
    .lai-plus-sheet.open { display: flex; animation: laiFadeUp 0.16s ease both; }
    .lai-sheet-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      border: none;
      background: transparent;
      color: #f1f5f9;
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }
    .lai-sheet-item:hover { background: rgba(255, 255, 255, 0.09); }

    /* Left Slide-Out Drawer (Screenshot Parity + Exclusive Lumina Glass) */
    .lai-drawer-backdrop {
      position: absolute;
      inset: 0;
      z-index: 40;
      background: rgba(0, 0, 0, 0.58);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.22s ease, visibility 0.22s ease;
    }
    .lai-drawer-backdrop.open { opacity: 1; visibility: visible; pointer-events: auto; }

    .lai-drawer {
      position: absolute;
      top: 0;
      left: 0;
      bottom: 0;
      width: min(86vw, 345px);
      z-index: 50;
      display: flex;
      flex-direction: column;
      background: rgba(5, 7, 13, 0.96);
      backdrop-filter: blur(28px);
      -webkit-backdrop-filter: blur(28px);
      border-right: 1px solid rgba(255, 255, 255, 0.1);
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
      transform: translate3d(-102%, 0, 0);
      will-change: transform;
      transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lai-drawer.open { transform: translate3d(0, 0, 0); }

    .lai-drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 16px 10px;
    }
    .lai-drawer-brand {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      background: linear-gradient(90deg, #fff, #7dd3fc);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .lai-drawer-pill-btns {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.09);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .lai-drawer-pill-btns button {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: #f8fafc;
      font-size: 14px;
      cursor: pointer;
    }
    .lai-drawer-search {
      margin: 0 14px 8px;
      padding: 9px 13px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.07);
      color: #fff;
      font-size: 13.5px;
      outline: none;
      display: none;
    }
    .lai-drawer-search.open { display: block; }

    .lai-drawer-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 4px 12px 14px;
    }
    .lai-menu-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 11px 12px;
      border-radius: 14px;
      border: none;
      background: transparent;
      color: #f1f5f9;
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s ease;
    }
    .lai-menu-item:hover { background: rgba(255, 255, 255, 0.08); }
    .lai-menu-icon { width: 22px; text-align: center; opacity: 0.88; font-size: 16px; }

    .lai-sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 12px 6px;
      color: #94a3b8;
      font-size: 13.5px;
      font-weight: 600;
    }
    .lai-sec-head button {
      border: none;
      background: transparent;
      color: #cbd5e1;
      font-size: 18px;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 8px;
    }
    .lai-sec-head button:hover { background: rgba(255, 255, 255, 0.09); }

    .lai-history-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 11px 14px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: #e2e8f0;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      transition: background 0.15s ease;
    }
    .lai-history-item:hover { background: rgba(255, 255, 255, 0.07); }
    .lai-history-item.active {
      background: rgba(255, 255, 255, 0.12);
      color: #fff;
      font-weight: 600;
    }
    .lai-history-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .lai-draft-tag {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(250, 204, 21, 0.2);
      color: #fde047;
      border: 1px solid rgba(250, 204, 21, 0.4);
      flex-shrink: 0;
    }
    .lai-del-chat {
      background: none;
      border: none;
      color: #64748b;
      font-size: 13px;
      cursor: pointer;
      padding: 2px 4px;
    }
    .lai-del-chat:hover { color: #f87171; }

    .lai-drawer-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .lai-new-chat-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      border: none;
      border-radius: 999px;
      padding: 10px 20px;
      font-size: 14.5px;
      font-weight: 700;
      color: #fff;
      background: linear-gradient(135deg, #2563eb, #3b82f6, #7c3aed);
      box-shadow: 0 6px 20px rgba(59, 130, 246, 0.4);
      cursor: pointer;
    }

    /* Sub-Modal (Library / Notebooks / Students / Scheduled / Settings / Website Preview) */
    .lai-submodal {
      position: absolute;
      inset: 0;
      z-index: 70;
      background: rgba(5, 8, 16, 0.96);
      backdrop-filter: blur(26px);
      -webkit-backdrop-filter: blur(26px);
      display: none;
      flex-direction: column;
      padding-top: env(safe-area-inset-top, 0px);
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .lai-submodal.open { display: flex; animation: laiFadeUp 0.18s ease both; }
    .lai-submodal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 13px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .lai-submodal-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
    }
    .lai-card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(155px, 1fr));
      gap: 12px;
    }
    .lai-lib-card {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lai-lib-card img, .lai-lib-card video {
      width: 100%;
      height: 120px;
      object-fit: cover;
      border-radius: 10px;
      background: #000;
    }
    .lai-preview-iframe {
      width: 100%;
      height: 100%;
      border: none;
      background: #fff;
      border-radius: 12px;
    }

    @media (prefers-reduced-motion: reduce) {
      .lai-fab, .lai-prism-star, .lai-msg { animation: none !important; }
    }
  `;

  function loadKaTeX() {
    if (window.__laiKaTeXLoaded || window.renderMathInElement) return;
    window.__laiKaTeXLoaded = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = KATEX_CSS;
    document.head.appendChild(link);
    const s1 = document.createElement("script");
    s1.src = KATEX_JS;
    s1.defer = true;
    s1.onload = () => {
      const s2 = document.createElement("script");
      s2.src = KATEX_AUTO;
      s2.defer = true;
      document.head.appendChild(s2);
    };
    document.head.appendChild(s1);
  }

  function renderMath(el) {
    if (typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true },
        ],
        throwOnError: false,
      });
    } catch {}
  }

  function esc(str) {
    return String(str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function readJson(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val ? JSON.parse(val) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function getUserProfile() {
    const p = window.LuminaFirebase?.profile;
    const fbUser = window.firebase?.auth?.()?.currentUser;
    return {
      name: p?.name || fbUser?.displayName || "Student",
      dp: p?.dp || fbUser?.photoURL || "",
    };
  }

  async function getAuthToken() {
    try {
      const u = window.firebase?.auth?.()?.currentUser;
      return u ? await u.getIdToken() : null;
    } catch {
      return null;
    }
  }

  function extractHtmlBlock(markdownText) {
    const m = String(markdownText || "").match(/```html\s*([\s\S]*?)```/i);
    return m ? m[1].trim() : null;
  }

  function renderMarkdown(raw) {
    let html = esc(raw || "");
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, "<pre><code>$2</code></pre>");
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\n/g, "<br>");
    return html;
  }

  function bootLuminaAI() {
    if (document.getElementById("lumina-ai-shell-root")) return;
    loadKaTeX();

    const styleEl = document.createElement("style");
    styleEl.textContent = STYLES;
    document.head.appendChild(styleEl);

    // State
    let sessions = readJson(STORE_CHATS, []);
    let notebooks = readJson(STORE_NOTEBOOKS, []);
    let libraryItems = readJson(STORE_LIBRARY, []);
    let scheduledItems = readJson(STORE_SCHEDULED, []);
    let prefs = readJson(STORE_PREFS, {
      speedMode: "balanced",
      useSearch: true,
      useCodeExec: true,
      voiceLang: "si-LK",
    });

    let activeChatId = sessions[0]?.id || null;
    let workspaceMode = "chat"; // chat | task
    let mediaMode = null; // null | image | video
    let activeNotebookId = null;
    let pendingFiles = [];
    let isStreaming = false;
    let historyFilter = "all"; // all | drafts | task
    let manualChatHide = false;

    function createEmptySession() {
      const id = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const s = {
        id,
        title: "New Chat",
        workspaceMode,
        messages: [],
        draft: "",
        updatedAt: Date.now(),
      };
      sessions.unshift(s);
      activeChatId = id;
      saveJson(STORE_CHATS, sessions.slice(0, 60));
      return s;
    }

    function getActiveSession() {
      let s = sessions.find((x) => x.id === activeChatId);
      if (!s) s = createEmptySession();
      return s;
    }

    const root = document.createElement("div");
    root.id = "lumina-ai-shell-root";
    root.innerHTML = `
      <button class="lai-fab" id="lai-fab-btn" title="Open Lumina AI" aria-label="Open Lumina AI">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z" fill="currentColor"/>
        </svg>
      </button>

      <div class="lai-shell" id="lai-shell" role="dialog" aria-label="Lumina AI">
        <header class="lai-topbar">
          <div class="lai-top-left">
            <button class="lai-back-btn" id="lai-back-lumina" title="Back to Lumina Edu LK">← Back to Lumina Edu</button>
            <button class="lai-circle-btn" id="lai-drawer-open" title="Menu & History">☰</button>
          </div>

          <button class="lai-model-pill" id="lai-model-cycle" title="Switch speed & accuracy">
            Lumina <span class="lai-tier" id="lai-model-label">Pro ⌄</span>
          </button>

          <div class="lai-top-right">
            <button class="lai-circle-btn" id="lai-new-chat-top" title="New Chat">✎</button>
            <div class="lai-avatar" id="lai-user-avatar">L</div>
          </div>
        </header>

        <main class="lai-messages" id="lai-messages"></main>

        <div class="lai-dock">
          <div class="lai-mode-row">
            <div class="lai-seg">
              <button class="lai-seg-btn active" data-ws="chat">Chat</button>
              <button class="lai-seg-btn" data-ws="task">Task</button>
            </div>
            <div id="lai-active-chips" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
          </div>

          <div class="lai-attachments" id="lai-attachments"></div>

          <div class="lai-composer">
            <input type="file" id="lai-file-input" multiple accept="image/*,.pdf,audio/*,video/*" hidden />
            <button class="lai-circle-btn" id="lai-plus-btn" title="Tools, Photo, Video, Files">＋</button>
            <textarea class="lai-input" id="lai-input" rows="1" placeholder="Ask Lumina AI..."></textarea>
            <button class="lai-mic-btn" id="lai-mic-btn" title="Voice Typing (Sinhala / English / Tamil)">🎙️</button>
            <button class="lai-send-btn" id="lai-send-btn" title="Send">➤</button>
          </div>
        </div>

        <!-- Plus Action Sheet -->
        <div class="lai-plus-sheet" id="lai-plus-sheet">
          <button class="lai-sheet-item" id="lai-act-attach">📎 Attach Photo / PDF / Audio / Video</button>
          <button class="lai-sheet-item" id="lai-act-photo">🎨 Generate Photo (Unlimited)</button>
          <button class="lai-sheet-item" id="lai-act-video">🎬 Generate Video (Unlimited)</button>
          <button class="lai-sheet-item" id="lai-act-notebook">📓 Attach Notebook Context</button>
          <button class="lai-sheet-item" id="lai-act-voice-lang">🗣️ Voice Lang: <strong id="lai-vl-text">සිංහල</strong></button>
        </div>

        <!-- Swipe-Right Left Drawer -->
        <div class="lai-drawer-backdrop" id="lai-drawer-backdrop"></div>
        <aside class="lai-drawer" id="lai-drawer">
          <div class="lai-drawer-head">
            <span class="lai-drawer-brand">Lumina AI</span>
            <div class="lai-drawer-pill-btns">
              <button id="lai-search-toggle" title="Search history">🔍</button>
              <button id="lai-drawer-close" title="Close drawer">✕</button>
            </div>
          </div>
          <input type="search" class="lai-drawer-search" id="lai-search-input" placeholder="Search chats & notebooks..." />

          <div class="lai-drawer-scroll">
            <button class="lai-menu-item" id="lai-menu-library"><span class="lai-menu-icon">⊞</span> Library</button>
            <button class="lai-menu-item" id="lai-menu-images"><span class="lai-menu-icon">🖼️</span> Images & Videos</button>
            <button class="lai-menu-item" id="lai-menu-scheduled"><span class="lai-menu-icon">🕒</span> Scheduled</button>
            <button class="lai-menu-item" id="lai-menu-students"><span class="lai-menu-icon">🎓</span> Students</button>
            <button class="lai-menu-item" id="lai-menu-more"><span class="lai-menu-icon">⋯</span> More</button>

            <div class="lai-sec-head">
              <span>Notebooks</span>
              <button id="lai-add-notebook-btn" title="Create Notebook">＋</button>
            </div>
            <div id="lai-notebooks-list"></div>

            <div class="lai-sec-head">
              <span id="lai-history-heading">All</span>
              <button id="lai-filter-btn" title="Filter: All / Drafts / Task">⧩</button>
            </div>
            <div id="lai-history-list"></div>
          </div>

          <div class="lai-drawer-foot">
            <button class="lai-circle-btn" id="lai-settings-btn" title="Lumina AI Settings">⚙️</button>
            <button class="lai-new-chat-pill" id="lai-new-chat-drawer">✎ Chat</button>
          </div>
        </aside>

        <!-- Sub-Modal (Library, Notebooks, Students, Scheduled, Settings, Live Website Preview) -->
        <div class="lai-submodal" id="lai-submodal">
          <div class="lai-submodal-head">
            <strong id="lai-submodal-title" style="font-size:16px;">Lumina AI</strong>
            <button class="lai-circle-btn" id="lai-submodal-close">✕</button>
          </div>
          <div class="lai-submodal-body" id="lai-submodal-body"></div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    // Elements
    const fab = document.getElementById("lai-fab-btn");
    const shell = document.getElementById("lai-shell");
    const messagesEl = document.getElementById("lai-messages");
    const inputEl = document.getElementById("lai-input");
    const sendBtn = document.getElementById("lai-send-btn");
    const micBtn = document.getElementById("lai-mic-btn");
    const plusBtn = document.getElementById("lai-plus-btn");
    const plusSheet = document.getElementById("lai-plus-sheet");
    const fileInput = document.getElementById("lai-file-input");
    const attachEl = document.getElementById("lai-attachments");
    const activeChipsEl = document.getElementById("lai-active-chips");
    const drawer = document.getElementById("lai-drawer");
    const drawerBackdrop = document.getElementById("lai-drawer-backdrop");
    const searchInput = document.getElementById("lai-search-input");
    const historyListEl = document.getElementById("lai-history-list");
    const notebooksListEl = document.getElementById("lai-notebooks-list");
    const modelLabelEl = document.getElementById("lai-model-label");
    const avatarEl = document.getElementById("lai-user-avatar");
    const submodal = document.getElementById("lai-submodal");
    const submodalTitle = document.getElementById("lai-submodal-title");
    const submodalBody = document.getElementById("lai-submodal-body");

    // ------------------------------------------------------------------
    // Floating Button Visibility (STRICTLY HIDDEN in Messages / Chat!)
    // ------------------------------------------------------------------
    function isInsideChat() {
      if (manualChatHide) return true;
      if (document.body.classList.contains("in-chat-room")) return true;
      if (window.LuminaChat?.isRoomOpen?.()) return true;
      const msgView = document.getElementById("view-messages");
      if (msgView && msgView.classList.contains("active")) return true;
      return false;
    }

    function syncFabVisibility() {
      const shouldHide = shell.classList.contains("open") || isInsideChat();
      fab.classList.toggle("lai-hidden", shouldHide);
    }

    const observer = new MutationObserver(syncFabVisibility);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class"] });
    syncFabVisibility();

    // Sync User Avatar
    function refreshUserAvatar() {
      const { name, dp } = getUserProfile();
      if (dp) {
        avatarEl.innerHTML = `<img src="${esc(dp)}" alt="${esc(name)}" />`;
      } else {
        avatarEl.textContent = (name || "L").charAt(0).toUpperCase();
      }
    }

    // ------------------------------------------------------------------
    // Active Mode / Media / Notebook Chips
    // ------------------------------------------------------------------
    function renderActiveChips() {
      activeChipsEl.innerHTML = "";
      if (mediaMode === "image") {
        activeChipsEl.innerHTML += `<span class="lai-active-chip">🎨 Photo Mode <button data-clear="media">✕</button></span>`;
      } else if (mediaMode === "video") {
        activeChipsEl.innerHTML += `<span class="lai-active-chip">🎬 Video Mode <button data-clear="media">✕</button></span>`;
      }
      if (activeNotebookId) {
        const nb = notebooks.find((n) => n.id === activeNotebookId);
        if (nb) {
          activeChipsEl.innerHTML += `<span class="lai-active-chip">📓 ${esc(nb.title)} <button data-clear="nb">✕</button></span>`;
        }
      }
      activeChipsEl.querySelectorAll("[data-clear]").forEach((btn) => {
        btn.onclick = () => {
          if (btn.dataset.clear === "media") mediaMode = null;
          if (btn.dataset.clear === "nb") activeNotebookId = null;
          renderActiveChips();
          updatePlaceholder();
        };
      });
    }

    function updatePlaceholder() {
      if (mediaMode === "image") inputEl.placeholder = "හදන්න ඕනෙ photo එක විස්තර කරන්න...";
      else if (mediaMode === "video") inputEl.placeholder = "හදන්න ඕනෙ video එක විස්තර කරන්න...";
      else if (workspaceMode === "task") inputEl.placeholder = "Website එකක් හදන්න, පාඩමක් හොයන්න හෝ මැසේජ් යවන්න...";
      else inputEl.placeholder = "Ask Lumina AI...";
    }

    function updateModelPill() {
      const map = { fast: "Fast ⌄", balanced: "Pro ⌄", deep: "Deep Think ⌄" };
      modelLabelEl.textContent = map[prefs.speedMode] || "Pro ⌄";
    }
    updateModelPill();

    // ------------------------------------------------------------------
    // Drawer & Swipe-Right Gesture
    // ------------------------------------------------------------------
    function openDrawer() {
      renderDrawerLists();
      drawer.classList.add("open");
      drawerBackdrop.classList.add("open");
    }
    function closeDrawer() {
      drawer.classList.remove("open");
      drawerBackdrop.classList.remove("open");
    }

    let touchStartX = 0;
    let touchStartY = 0;
    shell.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    shell.addEventListener("touchend", (e) => {
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
      if (dy > 60) return;
      if (!drawer.classList.contains("open") && touchStartX < 55 && dx > 55) {
        openDrawer();
      } else if (drawer.classList.contains("open") && dx < -55) {
        closeDrawer();
      }
    }, { passive: true });

    // ------------------------------------------------------------------
    // Per-Chat Draft Auto-Save & Session Switching
    // ------------------------------------------------------------------
    function persistCurrentDraft() {
      const s = getActiveSession();
      s.draft = inputEl.value;
      saveJson(STORE_CHATS, sessions.slice(0, 60));
    }

    inputEl.addEventListener("input", () => {
      inputEl.style.height = "auto";
      inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + "px";
      persistCurrentDraft();
    });

    function switchToSession(chatId) {
      persistCurrentDraft();
      activeChatId = chatId;
      const s = getActiveSession();
      workspaceMode = s.workspaceMode || "chat";
      root.querySelectorAll("[data-ws]").forEach((b) =>
        b.classList.toggle("active", b.dataset.ws === workspaceMode)
      );
      inputEl.value = s.draft || "";
      inputEl.style.height = "auto";
      updatePlaceholder();
      renderChatMessages();
      closeDrawer();
    }

    function startNewChat() {
      persistCurrentDraft();
      // If current session is already empty and has no draft, stay on it
      const cur = sessions.find((x) => x.id === activeChatId);
      if (cur && cur.messages.length === 0 && !cur.draft.trim()) {
        closeDrawer();
        renderChatMessages();
        return;
      }
      const fresh = createEmptySession();
      inputEl.value = "";
      inputEl.style.height = "auto";
      mediaMode = null;
      renderActiveChips();
      updatePlaceholder();
      renderChatMessages();
      renderDrawerLists();
      closeDrawer();
    }

    function renderDrawerLists() {
      const q = (searchInput.value || "").trim().toLowerCase();

      // Notebooks list
      const filteredNb = notebooks.filter((n) => !q || n.title.toLowerCase().includes(q));
      notebooksListEl.innerHTML = filteredNb.length
        ? filteredNb.map((n) => `
            <button class="lai-history-item ${activeNotebookId === n.id ? "active" : ""}" data-open-nb="${n.id}">
              <span class="lai-history-title">📓 ${esc(n.title)}</span>
              <span class="lai-draft-tag" style="background:rgba(56,189,248,0.18);color:#7dd3fc;border-color:rgba(56,189,248,0.4);">Open</span>
            </button>`).join("")
        : `<div style="padding:4px 14px 8px;font-size:12.5px;color:#64748b;">No notebooks yet — tap + to create one</div>`;

      notebooksListEl.querySelectorAll("[data-open-nb]").forEach((btn) => {
        btn.onclick = () => openNotebookEditor(btn.dataset.openNb);
      });

      // Chat History list
      let list = sessions.filter((s) => s.messages.length > 0 || (s.draft && s.draft.trim()));
      if (historyFilter === "drafts") list = list.filter((s) => s.draft && s.draft.trim());
      if (historyFilter === "task") list = list.filter((s) => s.workspaceMode === "task");
      if (q) list = list.filter((s) => (s.title || "").toLowerCase().includes(q) || (s.draft || "").toLowerCase().includes(q));

      document.getElementById("lai-history-heading").textContent =
        historyFilter === "drafts" ? "Drafts" : historyFilter === "task" ? "Tasks" : "All";

      historyListEl.innerHTML = list.length
        ? list.map((s) => {
            const hasDraft = !!(s.draft && s.draft.trim());
            const label = s.title !== "New Chat" ? s.title : (s.draft || "Untitled Draft").slice(0, 38);
            return `
              <div class="lai-history-item ${s.id === activeChatId ? "active" : ""}" data-chat-id="${s.id}">
                <span class="lai-history-title">${esc(label)}</span>
                ${hasDraft ? `<span class="lai-draft-tag">Draft</span>` : ""}
                <button class="lai-del-chat" data-del-chat="${s.id}" title="Delete chat">✕</button>
              </div>`;
          }).join("")
        : `<div style="padding:6px 14px;font-size:13px;color:#64748b;">No chats yet</div>`;

      historyListEl.querySelectorAll("[data-chat-id]").forEach((row) => {
        row.onclick = (e) => {
          if (e.target.closest("[data-del-chat]")) return;
          switchToSession(row.dataset.chatId);
        };
      });
      historyListEl.querySelectorAll("[data-del-chat]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const delId = btn.dataset.delChat;
          sessions = sessions.filter((x) => x.id !== delId);
          saveJson(STORE_CHATS, sessions);
          if (activeChatId === delId) {
            activeChatId = sessions[0]?.id || null;
            renderChatMessages();
          }
          renderDrawerLists();
        };
      });
    }

    // ------------------------------------------------------------------
    // Welcome Screen & Message Rendering
    // ------------------------------------------------------------------
    function renderWelcome() {
      const { name } = getUserProfile();
      messagesEl.innerHTML = `
        <div class="lai-welcome">
          <div class="lai-prism-star">
            <div class="lai-prism-star-inner">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/>
              </svg>
            </div>
          </div>
          <h1 class="lai-welcome-title">Welcome To Lumina AI</h1>
          <div class="lai-welcome-name">What can I help with, ${esc(name)}?</div>
          <div class="lai-suggest-list">
            <button class="lai-suggest-btn" data-q="Physics Optics පාඩම කොහෙද තියෙන්නේ? මාව ඒ පාඩමට ගෙනියන්න">
              <span>🧭</span><span>Physics Optics පාඩම හොයලා එතනට යන්න</span>
            </button>
            <button class="lai-suggest-btn" data-task="Build a sleek modern liquid glass portfolio website with dark mode and smooth animations">
              <span>🌐</span><span>Task: Modern Portfolio Website එකක් හදන්න</span>
            </button>
            <button class="lai-suggest-btn" data-q="Organic Chemistry Unit 07 ප්‍රධාන සමීකරණ කෙටියෙන් කියලා දෙන්න">
              <span>🧪</span><span>Organic Chemistry Unit 07 ප්‍රධාන සමීකරණ</span>
            </button>
            <button class="lai-suggest-btn" data-video="A cinematic 3D animation of light dispersing through a crystal prism into glowing neon beams">
              <span>🎬</span><span>3D Prism Video එකක් Generate කරන්න</span>
            </button>
          </div>
        </div>
      `;
      messagesEl.querySelectorAll(".lai-suggest-btn").forEach((btn) => {
        btn.onclick = () => {
          if (btn.dataset.video) {
            mediaMode = "video";
            renderActiveChips();
            inputEl.value = btn.dataset.video;
          } else if (btn.dataset.task) {
            workspaceMode = "task";
            root.querySelectorAll("[data-ws]").forEach((b) =>
              b.classList.toggle("active", b.dataset.ws === "task")
            );
            inputEl.value = btn.dataset.task;
          } else {
            inputEl.value = btn.dataset.q || "";
          }
          handleSend();
        };
      });
    }

    function appendBubble(role, text, extra = {}) {
      const welcome = messagesEl.querySelector(".lai-welcome");
      if (welcome) welcome.remove();

      const bubble = document.createElement("div");
      bubble.className = `lai-msg ${role}`;
      bubble.innerHTML = renderMarkdown(text || "");
      renderMath(bubble);

      if (extra.imageUrl) {
        bubble.innerHTML += `
          <div><img src="${extra.imageUrl}" class="lai-gen-img" alt="Lumina AI Photo" /></div>
          <div class="lai-msg-tools">
            <a class="lai-mini-btn" href="${extra.imageUrl}" download="lumina-ai-photo.png">⬇ Save Photo</a>
          </div>`;
      }
      if (extra.videoUrl) {
        bubble.innerHTML += `
          <div><video src="${extra.videoUrl}" class="lai-gen-video" controls playsinline></video></div>
          <div class="lai-msg-tools">
            <a class="lai-mini-btn" href="${extra.videoUrl}" download="lumina-ai-video.mp4">⬇ Save Video</a>
          </div>`;
      }

      if (role === "model" && text && !extra.isTemp) {
        attachModelPostTools(bubble, text);
      }

      messagesEl.appendChild(bubble);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return bubble;
    }

    function attachModelPostTools(bubble, rawText) {
      const toolsRow = document.createElement("div");
      toolsRow.className = "lai-msg-tools";

      // Live Website Preview + Download if model generated HTML
      const htmlCode = extractHtmlBlock(rawText);
      if (htmlCode) {
        const prevBtn = document.createElement("button");
        prevBtn.className = "lai-mini-btn";
        prevBtn.textContent = "👁️ Live Website Preview";
        prevBtn.onclick = () => openWebsitePreview(htmlCode);
        toolsRow.appendChild(prevBtn);

        const dlBtn = document.createElement("button");
        dlBtn.className = "lai-mini-btn";
        dlBtn.textContent = "⬇ Download HTML";
        dlBtn.onclick = () => {
          const blob = new Blob([htmlCode], { type: "text/html" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `lumina-ai-website-${Date.now()}.html`;
          a.click();
        };
        toolsRow.appendChild(dlBtn);
      }

      // Copy button
      const copyBtn = document.createElement("button");
      copyBtn.className = "lai-mini-btn";
      copyBtn.textContent = "📋 Copy";
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(rawText);
        copyBtn.textContent = "✓ Copied";
        setTimeout(() => (copyBtn.textContent = "📋 Copy"), 1400);
      };
      toolsRow.appendChild(copyBtn);

      // Save to Notebook button
      const nbBtn = document.createElement("button");
      nbBtn.className = "lai-mini-btn";
      nbBtn.textContent = "📓 Save to Notebook";
      nbBtn.onclick = () => {
        const title = prompt("Notebook නම දෙන්න:", notebooks[0]?.title || "My Lumina Notes");
        if (!title) return;
        let existing = notebooks.find((n) => n.title.toLowerCase() === title.trim().toLowerCase());
        if (existing) {
          existing.content = `${existing.content}\n\n---\n${rawText}`;
          existing.updatedAt = Date.now();
        } else {
          notebooks.unshift({
            id: `nb_${Date.now()}`,
            title: title.trim(),
            content: rawText,
            updatedAt: Date.now(),
          });
        }
        saveJson(STORE_NOTEBOOKS, notebooks);
        nbBtn.textContent = "✓ Saved!";
        setTimeout(() => (nbBtn.textContent = "📓 Save to Notebook"), 1500);
      };
      toolsRow.appendChild(nbBtn);

      bubble.appendChild(toolsRow);
    }

    function renderActionCard(bubble, payload) {
      const { action, args = {} } = payload;
      const card = document.createElement("div");
      card.className = "lai-action-card";

      if (action === "navigate_to_lesson") {
        card.innerHTML = `
          <div class="lai-action-title">📚 ${esc(args.lesson_name || "Lumina Lesson")}</div>
          <div class="lai-action-sub">${esc(args.summary || `${args.subject || ""} • ${args.year || "2026"} ${args.category || "theory"}`)}</div>
          <div class="lai-action-row"><button class="lai-action-cta">🚀 Open Lesson</button></div>
        `;
        card.querySelector(".lai-action-cta").onclick = () => {
          closeShell();
          window.LuminaApp?.navigateToLesson?.({
            subject: args.subject,
            teacherId: args.teacher_id,
            lessonId: args.lesson_id,
            lessonName: args.lesson_name,
            year: args.year || "2026",
            category: args.category || "theory",
          });
        };
      } else if (action === "send_lumina_message") {
        card.innerHTML = `
          <div class="lai-action-title">📨 Send Message to ${esc(args.recipient_name || "Recipient")}</div>
          <div class="lai-action-sub">"${esc(args.message_text || "")}"</div>
          <div class="lai-action-row"><button class="lai-action-cta">✓ Send Now</button></div>
        `;
        const btn = card.querySelector(".lai-action-cta");
        btn.onclick = () => {
          const ok = window.LuminaChat?.sendMessageByRecipient?.(
            args.recipient_name,
            args.message_text
          );
          if (ok) {
            btn.disabled = true;
            btn.textContent = "✓ Sent to Lumina Chat!";
          } else {
            window.LuminaToast?.(`"${args.recipient_name}" chat එක හොයාගන්න බැරි වුණා — Messages open කරලා පරීක්ෂා කරන්න.`);
          }
        };
      } else if (action === "open_lumina_section") {
        card.innerHTML = `
          <div class="lai-action-title">🧭 ${esc(args.label || args.section || "Open Section")}</div>
          <div class="lai-action-row"><button class="lai-action-cta">Open Now →</button></div>
        `;
        card.querySelector(".lai-action-cta").onclick = () => {
          closeShell();
          window.LuminaApp?.switchView?.(args.section || "home");
        };
      } else {
        return;
      }

      bubble.appendChild(card);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function renderChatMessages() {
      const s = getActiveSession();
      messagesEl.innerHTML = "";
      if (!s.messages.length) {
        renderWelcome();
        return;
      }
      for (const m of s.messages) {
        appendBubble(m.role, m.text, {
          imageUrl: m.imageUrl,
          videoUrl: m.videoUrl,
        });
      }
    }

    // ------------------------------------------------------------------
    // Sub-Modals: Library, Images/Videos, Scheduled, Students, Notebooks, Website Preview, Settings
    // ------------------------------------------------------------------
    function openSubmodal(title, htmlOrFn) {
      submodalTitle.textContent = title;
      submodalBody.innerHTML = "";
      if (typeof htmlOrFn === "function") htmlOrFn(submodalBody);
      else submodalBody.innerHTML = htmlOrFn;
      submodal.classList.add("open");
    }
    document.getElementById("lai-submodal-close").onclick = () => submodal.classList.remove("open");

    function openWebsitePreview(htmlCode) {
      openSubmodal("👁️ Live Website Preview", (body) => {
        const iframe = document.createElement("iframe");
        iframe.className = "lai-preview-iframe";
        iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
        iframe.srcdoc = htmlCode;
        body.style.padding = "10px";
        body.appendChild(iframe);
      });
    }

    function openNotebookEditor(nbId = null) {
      closeDrawer();
      const nb = nbId ? notebooks.find((n) => n.id === nbId) : null;
      openSubmodal(nb ? `📓 ${nb.title}` : "📓 New Notebook", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:12px;max-width:640px;margin:0 auto;">
            <input id="lai-nb-title" value="${esc(nb?.title || "")}" placeholder="Notebook Title (e.g. Physics Optics Notes)"
              style="padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;font-size:15px;" />
            <textarea id="lai-nb-content" rows="12" placeholder="Paste your notes, syllabus points, or project details here..."
              style="padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;font-size:14px;line-height:1.5;">${esc(nb?.content || "")}</textarea>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button class="lai-action-cta" id="lai-nb-save">💾 Save Notebook</button>
              <button class="lai-mini-btn" id="lai-nb-attach" style="padding:8px 14px;font-size:13px;">✦ Use in Current Chat</button>
              ${nb ? `<button class="lai-mini-btn" id="lai-nb-del" style="padding:8px 14px;color:#fca5a5;border-color:rgba(248,113,113,0.4);">🗑 Delete</button>` : ""}
            </div>
          </div>
        `;
        body.querySelector("#lai-nb-save").onclick = () => {
          const title = body.querySelector("#lai-nb-title").value.trim() || "Untitled Notebook";
          const content = body.querySelector("#lai-nb-content").value.trim();
          if (nb) {
            nb.title = title;
            nb.content = content;
            nb.updatedAt = Date.now();
          } else {
            notebooks.unshift({ id: `nb_${Date.now()}`, title, content, updatedAt: Date.now() });
          }
          saveJson(STORE_NOTEBOOKS, notebooks);
          submodal.classList.remove("open");
          window.LuminaToast?.("Notebook saved!");
        };
        body.querySelector("#lai-nb-attach").onclick = () => {
          const title = body.querySelector("#lai-nb-title").value.trim() || "Untitled Notebook";
          const content = body.querySelector("#lai-nb-content").value.trim();
          let targetId = nb?.id;
          if (nb) {
            nb.title = title;
            nb.content = content;
          } else {
            targetId = `nb_${Date.now()}`;
            notebooks.unshift({ id: targetId, title, content, updatedAt: Date.now() });
          }
          saveJson(STORE_NOTEBOOKS, notebooks);
          activeNotebookId = targetId;
          renderActiveChips();
          submodal.classList.remove("open");
        };
        const delBtn = body.querySelector("#lai-nb-del");
        if (delBtn && nb) {
          delBtn.onclick = () => {
            notebooks = notebooks.filter((x) => x.id !== nb.id);
            if (activeNotebookId === nb.id) activeNotebookId = null;
            saveJson(STORE_NOTEBOOKS, notebooks);
            renderActiveChips();
            submodal.classList.remove("open");
          };
        }
      });
    }

    function openLibraryModal(onlyMedia = false) {
      closeDrawer();
      const items = onlyMedia
        ? libraryItems.filter((i) => i.type === "image" || i.type === "video")
        : libraryItems;
      openSubmodal(onlyMedia ? "🖼️ Images & Videos" : "⊞ Library", (body) => {
        let html = "";
        if (onlyMedia) {
          html += `
            <div style="display:flex;gap:10px;margin-bottom:16px;">
              <button class="lai-action-cta" id="lai-quick-img">🎨 Create Photo</button>
              <button class="lai-action-cta" id="lai-quick-vid" style="background:linear-gradient(135deg,#c026d3,#7c3aed);">🎬 Create Video</button>
            </div>`;
        }
        if (!items.length) {
          html += `<p style="color:#94a3b8;font-size:14px;">No saved creations yet. Generate a photo, video, or website in Lumina AI and it will appear here automatically!</p>`;
        } else {
          html += `<div class="lai-card-grid">` + items.map((it, idx) => {
            if (it.type === "image") {
              return `<div class="lai-lib-card"><img src="${it.url}" alt="Photo"/><div style="font-size:12px;color:#cbd5e1;">${esc(it.prompt).slice(0, 48)}</div><a class="lai-mini-btn" href="${it.url}" download="lumina-photo-${idx}.png">⬇ Save</a></div>`;
            }
            if (it.type === "video") {
              return `<div class="lai-lib-card"><video src="${it.url}" controls playsinline></video><div style="font-size:12px;color:#cbd5e1;">${esc(it.prompt).slice(0, 48)}</div><a class="lai-mini-btn" href="${it.url}" download="lumina-video-${idx}.mp4">⬇ Save</a></div>`;
            }
            return `<div class="lai-lib-card"><div style="font-size:28px;">🌐</div><div style="font-size:12.5px;font-weight:600;">${esc(it.prompt).slice(0, 50)}</div><button class="lai-mini-btn" data-prev-idx="${idx}">👁️ Preview</button></div>`;
          }).join("") + `</div>`;
        }
        body.innerHTML = html;
        body.querySelector("#lai-quick-img")?.addEventListener("click", () => {
          submodal.classList.remove("open");
          mediaMode = "image";
          renderActiveChips();
          updatePlaceholder();
          inputEl.focus();
        });
        body.querySelector("#lai-quick-vid")?.addEventListener("click", () => {
          submodal.classList.remove("open");
          mediaMode = "video";
          renderActiveChips();
          updatePlaceholder();
          inputEl.focus();
        });
        body.querySelectorAll("[data-prev-idx]").forEach((b) => {
          b.onclick = () => openWebsitePreview(items[Number(b.dataset.prevIdx)].html);
        });
      });
    }

    function openStudentsModal() {
      closeDrawer();
      const syl = window.LuminaSyllabus?.defaultSyllabus || {};
      openSubmodal("🎓 A/L Students Hub (2019 Syllabus)", (body) => {
        const subjects = [
          { id: "physics", label: "⚛️ Physics" },
          { id: "chemistry", label: "🧪 Chemistry" },
          { id: "biology", label: "🧬 Biology" },
          { id: "combined_maths", label: "📐 Combined Maths" },
        ];
        body.innerHTML = subjects.map((sub) => {
          const lessons = syl[sub.id] || [];
          return `
            <h3 style="margin:14px 0 8px;font-size:15px;color:#7dd3fc;">${sub.label}</h3>
            <div style="display:flex;flex-wrap:wrap;gap:7px;">
              ${lessons.map((l) => `
                <button class="lai-mini-btn" data-stu-sub="${sub.id}" data-stu-id="${l.id}" data-stu-title="${esc(l.title)}">
                  ${esc(l.title.split("—")[0].trim())}
                </button>`).join("")}
            </div>`;
        }).join("");

        body.querySelectorAll("[data-stu-id]").forEach((btn) => {
          btn.onclick = () => {
            submodal.classList.remove("open");
            inputEl.value = `${btn.dataset.stuTitle} පාඩම සරලව පැහැදිලි කරලා ප්‍රධාන කරුණු කියලා දෙන්න.`;
            handleSend();
          };
        });
      });
    }

    function openScheduledModal() {
      closeDrawer();
      openSubmodal("🕒 Scheduled Study Tasks", (body) => {
        const render = () => {
          body.innerHTML = `
            <div style="display:flex;gap:8px;margin-bottom:14px;">
              <input id="lai-sched-in" placeholder="Add study reminder or task..." style="flex:1;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.07);color:#fff;" />
              <button class="lai-action-cta" id="lai-sched-add">Add</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${scheduledItems.length
                ? scheduledItems.map((it, i) => `
                  <div style="display:flex;align-items:center;justify-content:space-between;padding:11px 13px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);">
                    <span>${esc(it.text)}</span>
                    <button class="lai-del-chat" data-sdel="${i}">✕</button>
                  </div>`).join("")
                : `<p style="color:#94a3b8;font-size:13.5px;">No scheduled tasks yet.</p>`}
            </div>`;
          body.querySelector("#lai-sched-add").onclick = () => {
            const val = body.querySelector("#lai-sched-in").value.trim();
            if (!val) return;
            scheduledItems.unshift({ text: val, createdAt: Date.now() });
            saveJson(STORE_SCHEDULED, scheduledItems);
            render();
          };
          body.querySelectorAll("[data-sdel]").forEach((b) => {
            b.onclick = () => {
              scheduledItems.splice(Number(b.dataset.sdel), 1);
              saveJson(STORE_SCHEDULED, scheduledItems);
              render();
            };
          });
        };
        render();
      });
    }

    function openSettingsModal() {
      closeDrawer();
      openSubmodal("⚙️ Lumina AI Settings", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:14px;max-width:520px;">
            <label style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:14px;background:rgba(255,255,255,0.06);">
              <span>🌐 Real-time Google Web Search</span>
              <input type="checkbox" id="lai-set-search" ${prefs.useSearch ? "checked" : ""} />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:14px;background:rgba(255,255,255,0.06);">
              <span>🧮 Python Math & Code Solver</span>
              <input type="checkbox" id="lai-set-code" ${prefs.useCodeExec ? "checked" : ""} />
            </label>
            <div style="padding:12px;border-radius:14px;background:rgba(255,255,255,0.06);">
              <div style="margin-bottom:8px;">🗣️ Default Voice Typing Language</div>
              <select id="lai-set-vlang" style="width:100%;padding:9px;border-radius:10px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);">
                <option value="si-LK" ${prefs.voiceLang === "si-LK" ? "selected" : ""}>සිංහල (Sinhala)</option>
                <option value="en-US" ${prefs.voiceLang === "en-US" ? "selected" : ""}>English</option>
                <option value="ta-LK" ${prefs.voiceLang === "ta-LK" ? "selected" : ""}>தமிழ் (Tamil)</option>
              </select>
            </div>
            <button class="lai-action-cta" id="lai-set-save">Save Preferences</button>
          </div>
        `;
        body.querySelector("#lai-set-save").onclick = () => {
          prefs.useSearch = body.querySelector("#lai-set-search").checked;
          prefs.useCodeExec = body.querySelector("#lai-set-code").checked;
          prefs.voiceLang = body.querySelector("#lai-set-vlang").value;
          saveJson(STORE_PREFS, prefs);
          updateVoiceLangLabel();
          submodal.classList.remove("open");
          window.LuminaToast?.("Lumina AI settings saved!");
        };
      });
    }

    // ------------------------------------------------------------------
    // Voice Typing (Sinhala si-LK / English / Tamil + iOS Fallback)
    // ------------------------------------------------------------------
    let recognition = null;
    let mediaRecorder = null;
    let audioChunks = [];
    let isRecording = false;

    function updateVoiceLangLabel() {
      const m = { "si-LK": "සිංහල", "en-US": "English", "ta-LK": "தமிழ்" };
      document.getElementById("lai-vl-text").textContent = m[prefs.voiceLang] || "සිංහල";
    }
    updateVoiceLangLabel();

    async function toggleVoice() {
      if (isRecording) {
        isRecording = false;
        micBtn.classList.remove("recording");
        if (recognition) { try { recognition.stop(); } catch {} }
        if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
        return;
      }

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          recognition = new SpeechRec();
          recognition.lang = prefs.voiceLang || "si-LK";
          recognition.interimResults = true;
          recognition.continuous = false;
          const base = inputEl.value ? `${inputEl.value} ` : "";
          recognition.onstart = () => { isRecording = true; micBtn.classList.add("recording"); };
          recognition.onresult = (ev) => {
            let t = "";
            for (let i = ev.resultIndex; i < ev.results.length; i++) t += ev.results[i][0].transcript;
            inputEl.value = base + t;
            persistCurrentDraft();
          };
          recognition.onerror = () => { isRecording = false; micBtn.classList.remove("recording"); };
          recognition.onend = () => { isRecording = false; micBtn.classList.remove("recording"); };
          recognition.start();
          return;
        } catch {}
      }

      // Fallback for iOS Safari / Firefox
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
          const fd = new FormData();
          fd.append("audio", blob, "voice.webm");
          fd.append("lang", prefs.voiceLang || "si-LK");
          const headers = {};
          const token = await getAuthToken();
          if (token) headers["Authorization"] = `Bearer ${token}`;
          inputEl.placeholder = "Transcribing voice...";
          try {
            const res = await fetch(`${API_BASE}/api/ai/transcribe`, { method: "POST", headers, body: fd });
            if (res.ok) {
              const data = await res.json();
              if (data.text) {
                inputEl.value = inputEl.value ? `${inputEl.value} ${data.text}` : data.text;
                persistCurrentDraft();
              }
            }
          } finally {
            updatePlaceholder();
          }
        };
        mediaRecorder.start();
        isRecording = true;
        micBtn.classList.add("recording");
      } catch {
        window.LuminaToast?.("Voice typing සඳහා Microphone permission අවශ්‍යයි.");
      }
    }

    // ------------------------------------------------------------------
    // Send Handler (Chat, Task, Unlimited Photo, Unlimited Video)
    // ------------------------------------------------------------------
    function buildLiveSiteContext() {
      const rooms = window.LuminaChat?.getRoomsSummary?.() || [];
      const teachers = (window.LuminaSyllabus?.teachers || []).map((t) => ({
        id: t.id, name: t.name, subjectId: t.subjectId,
      }));
      return JSON.stringify({ rooms: rooms.slice(0, 40), teachers });
    }

    async function handleSend() {
      if (isStreaming) return;
      const text = inputEl.value.trim();
      if (!text && !pendingFiles.length) return;

      plusSheet.classList.remove("open");
      isStreaming = true;
      sendBtn.disabled = true;

      const session = getActiveSession();
      session.draft = "";
      session.workspaceMode = workspaceMode;
      session.updatedAt = Date.now();
      if (session.title === "New Chat" && text) {
        session.title = text.slice(0, 46);
      }

      inputEl.value = "";
      inputEl.style.height = "auto";

      const userLabel = pendingFiles.length
        ? `${text}\n[${pendingFiles.map((f) => f.name).join(", ")}]`
        : text;
      appendBubble("user", userLabel);

      const headers = {};
      const token = await getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      // 1. Unlimited Photo Generation
      if (mediaMode === "image") {
        const temp = appendBubble("model", "✨ Lumina AI ඔයාගේ photo එක හදමින් ඉන්නවා...", { isTemp: true });
        try {
          const res = await fetch(`${API_BASE}/api/ai/image`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: text, aspect_ratio: "1:1" }),
          });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          temp.remove();
          appendBubble("model", "ඔන්න ඔයාගේ photo එක හැදුනා!", { imageUrl: data.data_url });
          session.messages.push({ role: "user", text }, { role: "model", text: "Photo generated", imageUrl: data.data_url });
          libraryItems.unshift({ type: "image", prompt: text, url: data.data_url, ts: Date.now() });
          saveJson(STORE_LIBRARY, libraryItems.slice(0, 40));
          saveJson(STORE_CHATS, sessions.slice(0, 60));
        } catch (err) {
          temp.textContent = `Photo Error: ${err.message}`;
        } finally {
          isStreaming = false;
          sendBtn.disabled = false;
        }
        return;
      }

      // 2. Unlimited Video Generation
      if (mediaMode === "video") {
        const temp = appendBubble("model", "🎬 Lumina AI ඔයාගේ video එක render කරමින් ඉන්නවා (තත්පර කිහිපයක් ඉන්න)...", { isTemp: true });
        try {
          const res = await fetch(`${API_BASE}/api/ai/video`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: text }),
          });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          const videoSrc = data.data_url || data.video_url;
          temp.remove();
          appendBubble("model", "ඔන්න ඔයාගේ video එක හැදුනා!", { videoUrl: videoSrc });
          session.messages.push({ role: "user", text }, { role: "model", text: "Video generated", videoUrl: videoSrc });
          libraryItems.unshift({ type: "video", prompt: text, url: videoSrc, ts: Date.now() });
          saveJson(STORE_LIBRARY, libraryItems.slice(0, 40));
          saveJson(STORE_CHATS, sessions.slice(0, 60));
        } catch (err) {
          temp.textContent = `Video Error: ${err.message}`;
        } finally {
          isStreaming = false;
          sendBtn.disabled = false;
        }
        return;
      }

      // 3. Streaming Chat / Task
      const fd = new FormData();
      fd.append("message", text);
      fd.append("mode", prefs.speedMode || "balanced");
      fd.append("workspace_mode", workspaceMode);
      fd.append("use_search", String(prefs.useSearch));
      fd.append("use_code_exec", String(prefs.useCodeExec));
      fd.append("user_name", getUserProfile().name);
      fd.append("site_context", buildLiveSiteContext());
      if (activeNotebookId) {
        const nb = notebooks.find((n) => n.id === activeNotebookId);
        if (nb) fd.append("notebook_context", `# ${nb.title}\n${nb.content}`);
      }
      fd.append("history", JSON.stringify(session.messages.map(({ role, text: t }) => ({ role, text: t }))));
      pendingFiles.forEach((f) => fd.append("files", f));
      pendingFiles = [];
      attachEl.innerHTML = "";

      const botBubble = appendBubble("model", "✦ Thinking...", { isTemp: true });
      let accumulated = "";

      try {
        const res = await fetch(`${API_BASE}/api/ai/chat`, { method: "POST", headers, body: fd });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            const evM = frame.match(/^event:\s*(.+)$/m);
            const dtM = frame.match(/^data:\s*(.+)$/m);
            if (!evM || !dtM) continue;
            const evType = evM[1].trim();
            const payload = JSON.parse(dtM[1]);

            if (evType === "delta" && payload.text) {
              accumulated += payload.text;
              botBubble.innerHTML = renderMarkdown(accumulated);
              messagesEl.scrollTop = messagesEl.scrollHeight;
            } else if (evType === "action") {
              renderActionCard(botBubble, payload);
            } else if (evType === "sources" && Array.isArray(payload.sources)) {
              const row = document.createElement("div");
              row.className = "lai-msg-tools";
              payload.sources.forEach((s) => {
                const a = document.createElement("a");
                a.className = "lai-mini-btn";
                a.href = s.url;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                a.textContent = `🔗 ${s.title}`;
                row.appendChild(a);
              });
              botBubble.appendChild(row);
            } else if (evType === "error") {
              throw new Error(payload.message || "Stream error");
            }
          }
        }

        renderMath(botBubble);
        attachModelPostTools(botBubble, accumulated);

        // Auto-save built HTML website to Library
        const builtHtml = extractHtmlBlock(accumulated);
        if (builtHtml) {
          libraryItems.unshift({ type: "website", prompt: text, html: builtHtml, ts: Date.now() });
          saveJson(STORE_LIBRARY, libraryItems.slice(0, 40));
        }

        session.messages.push({ role: "user", text: userLabel }, { role: "model", text: accumulated });
        saveJson(STORE_CHATS, sessions.slice(0, 60));
      } catch (err) {
        botBubble.textContent = `Lumina AI Error: ${err.message}`;
      } finally {
        isStreaming = false;
        sendBtn.disabled = false;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
    }

    // ------------------------------------------------------------------
    // Open / Close Shell & Event Wiring
    // ------------------------------------------------------------------
    function openShell() {
      refreshUserAvatar();
      shell.classList.add("open");
      syncFabVisibility();
      const s = getActiveSession();
      inputEl.value = s.draft || "";
      renderChatMessages();
    }

    function closeShell(goHome = false) {
      persistCurrentDraft();
      plusSheet.classList.remove("open");
      closeDrawer();
      submodal.classList.remove("open");
      shell.classList.remove("open");
      if (goHome) window.LuminaApp?.switchView?.("home");
      syncFabVisibility();
    }

    fab.onclick = openShell;
    document.getElementById("lai-back-lumina").onclick = () => closeShell(true);
    document.getElementById("lai-drawer-open").onclick = openDrawer;
    document.getElementById("lai-drawer-close").onclick = closeDrawer;
    drawerBackdrop.onclick = closeDrawer;
    document.getElementById("lai-new-chat-top").onclick = startNewChat;
    document.getElementById("lai-new-chat-drawer").onclick = startNewChat;

    document.getElementById("lai-model-cycle").onclick = () => {
      const order = ["balanced", "fast", "deep"];
      prefs.speedMode = order[(order.indexOf(prefs.speedMode) + 1) % order.length];
      saveJson(STORE_PREFS, prefs);
      updateModelPill();
    };

    root.querySelectorAll("[data-ws]").forEach((btn) => {
      btn.onclick = () => {
        workspaceMode = btn.dataset.ws;
        root.querySelectorAll("[data-ws]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        mediaMode = null;
        renderActiveChips();
        updatePlaceholder();
      };
    });

    plusBtn.onclick = (e) => {
      e.stopPropagation();
      plusSheet.classList.toggle("open");
    };
    shell.addEventListener("click", (e) => {
      if (!e.target.closest("#lai-plus-sheet") && !e.target.closest("#lai-plus-btn")) {
        plusSheet.classList.remove("open");
      }
    });

    document.getElementById("lai-act-attach").onclick = () => {
      plusSheet.classList.remove("open");
      fileInput.click();
    };
    fileInput.onchange = () => {
      pendingFiles.push(...Array.from(fileInput.files || []));
      fileInput.value = "";
      attachEl.innerHTML = pendingFiles
        .map((f, i) => `<span class="lai-file-chip">📄 ${esc(f.name)} <button data-rf="${i}" style="background:none;border:none;color:#fca5a5;cursor:pointer;">✕</button></span>`)
        .join("");
      attachEl.querySelectorAll("[data-rf]").forEach((b) => {
        b.onclick = () => {
          pendingFiles.splice(Number(b.dataset.rf), 1);
          b.parentElement.remove();
        };
      });
    };

    document.getElementById("lai-act-photo").onclick = () => {
      plusSheet.classList.remove("open");
      mediaMode = "image";
      renderActiveChips();
      updatePlaceholder();
      inputEl.focus();
    };
    document.getElementById("lai-act-video").onclick = () => {
      plusSheet.classList.remove("open");
      mediaMode = "video";
      renderActiveChips();
      updatePlaceholder();
      inputEl.focus();
    };
    document.getElementById("lai-act-notebook").onclick = () => {
      plusSheet.classList.remove("open");
      if (!notebooks.length) openNotebookEditor(null);
      else openDrawer();
    };
    document.getElementById("lai-act-voice-lang").onclick = () => {
      const langs = ["si-LK", "en-US", "ta-LK"];
      prefs.voiceLang = langs[(langs.indexOf(prefs.voiceLang) + 1) % langs.length];
      saveJson(STORE_PREFS, prefs);
      updateVoiceLangLabel();
    };

    document.getElementById("lai-search-toggle").onclick = () => {
      searchInput.classList.toggle("open");
      if (searchInput.classList.contains("open")) searchInput.focus();
    };
    searchInput.addEventListener("input", renderDrawerLists);

    document.getElementById("lai-filter-btn").onclick = () => {
      const order = ["all", "drafts", "task"];
      historyFilter = order[(order.indexOf(historyFilter) + 1) % order.length];
      renderDrawerLists();
    };

    document.getElementById("lai-add-notebook-btn").onclick = () => openNotebookEditor(null);
    document.getElementById("lai-menu-library").onclick = () => openLibraryModal(false);
    document.getElementById("lai-menu-images").onclick = () => openLibraryModal(true);
    document.getElementById("lai-menu-scheduled").onclick = openScheduledModal;
    document.getElementById("lai-menu-students").onclick = openStudentsModal;
    document.getElementById("lai-settings-btn").onclick = openSettingsModal;
    document.getElementById("lai-menu-more").onclick = () => {
      closeDrawer();
      openSubmodal("⋯ More Options", (body) => {
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:10px;max-width:460px;">
            <button class="lai-action-cta" id="lai-export-all">⬇ Export All Chats & Notebooks (JSON)</button>
            <button class="lai-mini-btn" id="lai-clear-drafts" style="padding:10px 14px;font-size:13px;">🧹 Clear All Unsent Drafts</button>
          </div>`;
        body.querySelector("#lai-export-all").onclick = () => {
          const blob = new Blob([JSON.stringify({ sessions, notebooks, scheduledItems }, null, 2)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `lumina-ai-backup-${Date.now()}.json`;
          a.click();
        };
        body.querySelector("#lai-clear-drafts").onclick = () => {
          sessions.forEach((s) => (s.draft = ""));
          saveJson(STORE_CHATS, sessions);
          window.LuminaToast?.("All drafts cleared!");
          submodal.classList.remove("open");
        };
      });
    };

    micBtn.onclick = toggleVoice;
    sendBtn.onclick = handleSend;
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });

    // Expose clean global controller
    window.LuminaAI = {
      open: openShell,
      close: () => closeShell(false),
      setChatViewActive: (active) => {
        manualChatHide = !!active;
        syncFabVisibility();
      },
      refreshWelcome: () => {
        refreshUserAvatar();
        if (!getActiveSession().messages.length) renderWelcome();
      },
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootLuminaAI);
  } else {
    bootLuminaAI();
  }
})();
