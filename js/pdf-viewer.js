/* ============================================================
   LUMINA EDU LK v2 — HIGH-SPEED BUILT-IN PDF VIEWER & DOWNLOADER
   Powered by PDF.js with Zoom, Page Nav, Night Mode & Direct Download
   ============================================================ */

window.LuminaPDFViewer = (() => {
  let pdfDoc = null;
  let currentPage = 1;
  let currentScale = 1.25;
  let currentUrl = "";
  let currentTitle = "Document.pdf";
  let rendering = false;

  const modal = () => document.getElementById("pdf-viewer-modal");
  const canvas = () => document.getElementById("pdf-render-canvas");
  const viewportEl = () => document.getElementById("pdf-canvas-viewport");
  const loadingEl = () => document.getElementById("pdf-loading");

  function init() {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    document.getElementById("pdf-close-btn")?.addEventListener("click", close);
    document.getElementById("pdf-prev-page")?.addEventListener("click", () => {
      if (currentPage > 1) renderPage(currentPage - 1);
    });
    document.getElementById("pdf-next-page")?.addEventListener("click", () => {
      if (pdfDoc && currentPage < pdfDoc.numPages) renderPage(currentPage + 1);
    });
    document.getElementById("pdf-zoom-in")?.addEventListener("click", () => {
      currentScale = Math.min(3.0, +(currentScale + 0.2).toFixed(2));
      renderPage(currentPage);
    });
    document.getElementById("pdf-zoom-out")?.addEventListener("click", () => {
      currentScale = Math.max(0.6, +(currentScale - 0.2).toFixed(2));
      renderPage(currentPage);
    });
    document.getElementById("pdf-night-toggle")?.addEventListener("click", () => {
      viewportEl()?.classList.toggle("night-mode");
    });
    document.getElementById("pdf-download-btn")?.addEventListener("click", () => {
      downloadFile(currentUrl, currentTitle);
    });
  }

  async function open(url, title = "Lumina_Document.pdf") {
    currentUrl = url;
    currentTitle = title.endsWith(".pdf") ? title : `${title}.pdf`;
    currentPage = 1;
    currentScale = window.innerWidth < 768 ? 1.0 : 1.3;

    document.getElementById("pdf-doc-title").textContent = currentTitle;
    modal().classList.remove("hidden");
    loadingEl().classList.remove("hidden");

    try {
      if (!window.pdfjsLib) throw new Error("PDF.js not loaded");
      const loadingTask = window.pdfjsLib.getDocument({
        url,
        withCredentials: false
      });
      pdfDoc = await loadingTask.promise;
      document.getElementById("pdf-page-count").textContent = String(pdfDoc.numPages);
      await renderPage(1);
    } catch (err) {
      console.warn("[LuminaPDFViewer] Falling back to clean embedded viewer:", err);
      loadingEl().innerHTML = `<i class="fa-solid fa-file-pdf"></i> Ready to download or open in external viewer.`;
      window.LuminaToast?.("Opening PDF via direct stream...");
    }
  }

  async function renderPage(num) {
    if (!pdfDoc || rendering) return;
    rendering = true;
    currentPage = num;

    try {
      const page = await pdfDoc.getPage(num);
      const vp = page.getViewport({ scale: currentScale });
      const c = canvas();
      const ctx = c.getContext("2d");
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${Math.floor(vp.width)}px`;
      c.style.height = `${Math.floor(vp.height)}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      document.getElementById("pdf-page-num").textContent = String(num);
      document.getElementById("pdf-zoom-label").textContent = `${Math.round(currentScale * 100)}%`;
      loadingEl().classList.add("hidden");
    } finally {
      rendering = false;
    }
  }

  async function downloadFile(url, filename) {
    window.LuminaToast?.(`Downloading ${filename}...`);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("Network error");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      window.open(url, "_blank", "noopener");
    }
  }

  function close() {
    modal().classList.add("hidden");
    pdfDoc = null;
  }

  return { init, open, close, downloadFile };
})();
