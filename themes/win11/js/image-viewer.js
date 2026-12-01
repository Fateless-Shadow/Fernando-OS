// =============================
// AF-OS IMAGE VIEWER (READ-ONLY)
// Opens supported GitHub repository images inside the native
// AF-OS window system with fit-to-window, zoom, reset, dimensions,
// and clean fallback on load failures.
// =============================

(function initAfosImageViewer(globalScope) {
  const winEl = document.getElementById("image-viewer-window");
  const titleEl = document.getElementById("image-viewer-title");
  const stageEl = document.getElementById("imgv-stage");
  const imgEl = document.getElementById("imgv-img");
  const loadingEl = document.getElementById("imgv-loading");
  const errorEl = document.getElementById("imgv-error");
  const errorMsgEl = document.getElementById("imgv-error-msg");
  const retryBtn = document.getElementById("imgv-retry-btn");
  const zoomOutBtn = document.getElementById("imgv-zoom-out");
  const zoomInBtn = document.getElementById("imgv-zoom-in");
  const zoomLabelEl = document.getElementById("imgv-zoom-label");
  const fitBtn = document.getElementById("imgv-fit-btn");
  const resetBtn = document.getElementById("imgv-reset-btn");
  const githubLinkEl = document.getElementById("imgv-github-link");
  const filenameEl = document.getElementById("imgv-filename");
  const dimensionsEl = document.getElementById("imgv-dimensions");
  const sizeEl = document.getElementById("imgv-size");

  if (!winEl || !stageEl || !imgEl) return;

  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 4.0;
  const ZOOM_STEP = 0.25;

  const state = {
    item: null,
    mode: "fit", // "fit" | "custom"
    zoom: 1,
    naturalWidth: 0,
    naturalHeight: 0,
    loading: false,
    error: false,
    loadSeq: 0
  };

  function formatBytes(bytes) {
    if (typeof bytes !== "number" || Number.isNaN(bytes)) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function computeFitScale() {
    if (!state.naturalWidth || !state.naturalHeight) return 1;
    const rect = stageEl.getBoundingClientRect();
    const availW = Math.max(120, rect.width - 28);
    const availH = Math.max(120, rect.height - 28);
    return Math.min(1, availW / state.naturalWidth, availH / state.naturalHeight);
  }

  function applyZoomPresentation() {
    const canInteract = Boolean(state.naturalWidth && state.naturalHeight && !state.error);
    if (zoomInBtn) zoomInBtn.disabled = !canInteract || (state.mode === "custom" && state.zoom >= MAX_ZOOM);
    if (zoomOutBtn) zoomOutBtn.disabled = !canInteract || (state.mode === "custom" && state.zoom <= MIN_ZOOM);
    if (fitBtn) fitBtn.disabled = !canInteract;
    if (resetBtn) resetBtn.disabled = !canInteract;

    if (!canInteract) {
      if (zoomLabelEl) zoomLabelEl.textContent = "Fit";
      return;
    }

    if (state.mode === "fit") {
      imgEl.classList.add("is-fit");
      imgEl.style.width = "";
      imgEl.style.height = "";
      stageEl.classList.remove("is-scrollable");
      if (zoomLabelEl) zoomLabelEl.textContent = "Fit";
    } else {
      imgEl.classList.remove("is-fit");
      const targetW = Math.max(16, Math.round(state.naturalWidth * state.zoom));
      const targetH = Math.max(16, Math.round(state.naturalHeight * state.zoom));
      imgEl.style.width = `${targetW}px`;
      imgEl.style.height = `${targetH}px`;
      stageEl.classList.add("is-scrollable");
      if (zoomLabelEl) zoomLabelEl.textContent = `${Math.round(state.zoom * 100)}%`;
    }
  }

  function resetToFit() {
    state.mode = "fit";
    state.zoom = computeFitScale();
    applyZoomPresentation();
  }

  function stepZoom(delta) {
    if (!state.naturalWidth || state.error) return;
    const base = state.mode === "fit" ? computeFitScale() : state.zoom;
    const snapped = Math.round((base + delta) / ZOOM_STEP) * ZOOM_STEP;
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(snapped.toFixed(2))));
    state.mode = "custom";
    state.zoom = clamped;
    applyZoomPresentation();
  }

  function loadCurrentImage() {
    if (!state.item || !state.item.downloadUrl) {
      state.loading = false;
      state.error = true;
      if (loadingEl) loadingEl.classList.add("hidden");
      imgEl.classList.add("hidden");
      if (errorEl) errorEl.classList.remove("hidden");
      if (errorMsgEl) errorMsgEl.textContent = "Image URL could not be resolved from GitHub.";
      if (dimensionsEl) dimensionsEl.textContent = "Unavailable";
      applyZoomPresentation();
      return;
    }

    const seq = ++state.loadSeq;
    state.loading = true;
    state.error = false;
    state.naturalWidth = 0;
    state.naturalHeight = 0;
    state.mode = "fit";

    if (loadingEl) loadingEl.classList.remove("hidden");
    if (errorEl) errorEl.classList.add("hidden");
    imgEl.classList.add("hidden");
    if (dimensionsEl) dimensionsEl.textContent = "Loading...";
    applyZoomPresentation();

    imgEl.onload = () => {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      state.error = false;
      state.naturalWidth = imgEl.naturalWidth || 0;
      state.naturalHeight = imgEl.naturalHeight || 0;
      if (loadingEl) loadingEl.classList.add("hidden");
      if (errorEl) errorEl.classList.add("hidden");
      imgEl.classList.remove("hidden");
      if (dimensionsEl) {
        dimensionsEl.textContent = (state.naturalWidth && state.naturalHeight)
          ? `${state.naturalWidth} × ${state.naturalHeight}`
          : "Dimensions unavailable";
      }
      resetToFit();
    };

    imgEl.onerror = () => {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      state.error = true;
      if (loadingEl) loadingEl.classList.add("hidden");
      imgEl.classList.add("hidden");
      imgEl.removeAttribute("src");
      if (errorEl) errorEl.classList.remove("hidden");
      if (errorMsgEl) errorMsgEl.textContent = `${state.item.name} could not be loaded from GitHub.`;
      if (dimensionsEl) dimensionsEl.textContent = "Unavailable";
      applyZoomPresentation();
    };

    imgEl.alt = state.item.name || "Repository image";
    imgEl.src = state.item.downloadUrl;
  }

  function openImage(item) {
    if (!item) return;
    state.item = item;

    if (typeof globalScope.launchApp === "function") {
      globalScope.launchApp("image-viewer");
    }

    if (titleEl) titleEl.textContent = `${item.name} — AF-OS Image Viewer`;
    if (filenameEl) filenameEl.textContent = item.name || "Image";
    if (sizeEl) sizeEl.textContent = formatBytes(item.size);
    if (githubLinkEl) {
      githubLinkEl.href = item.githubUrl || "https://github.com/Fateless-Shadow";
    }

    loadCurrentImage();
  }

  zoomInBtn?.addEventListener("click", () => stepZoom(ZOOM_STEP));
  zoomOutBtn?.addEventListener("click", () => stepZoom(-ZOOM_STEP));
  fitBtn?.addEventListener("click", resetToFit);
  resetBtn?.addEventListener("click", resetToFit);
  retryBtn?.addEventListener("click", loadCurrentImage);

  // Mouse wheel zooms when fitting or holding Ctrl; preserves normal scroll when image overflows in zoomed mode
  stageEl.addEventListener("wheel", (ev) => {
    if (!state.naturalWidth || state.error) return;
    const isScrollable = stageEl.scrollHeight > stageEl.clientHeight + 2 || stageEl.scrollWidth > stageEl.clientWidth + 2;
    if (!ev.ctrlKey && state.mode === "custom" && isScrollable) {
      return;
    }
    ev.preventDefault();
    stepZoom(ev.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
  }, { passive: false });

  // Clean up image element when window closes
  document.addEventListener("afos:app-state-change", (ev) => {
    const d = ev.detail;
    if (d && d.id === "image-viewer" && d.closed) {
      state.loadSeq++;
      imgEl.onload = null;
      imgEl.onerror = null;
      imgEl.removeAttribute("src");
      imgEl.classList.add("hidden");
      if (loadingEl) loadingEl.classList.add("hidden");
      if (errorEl) errorEl.classList.add("hidden");
    }
  });

  globalScope.afosImageViewer = Object.freeze({
    openImage,
    zoomIn: () => stepZoom(ZOOM_STEP),
    zoomOut: () => stepZoom(-ZOOM_STEP),
    reset: resetToFit,
    getState: () => ({
      name: state.item ? state.item.name : null,
      mode: state.mode,
      zoom: state.zoom,
      naturalWidth: state.naturalWidth,
      naturalHeight: state.naturalHeight,
      loading: state.loading,
      error: state.error
    })
  });
})(window);
