// =============================
// WINDOW SYSTEM
// =============================

// =============================
// TOAST NOTIFICATIONS (replaces alert())
// =============================

function showToast(message, duration = 3000) {

  const container = document.getElementById("toast-container");
  if (!container) {
    // Fallback, should not normally happen
    console.log(message);
    return;
  }

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;

  container.appendChild(toast);

  // Force a frame so the transition actually plays
  requestAnimationFrame(() => {
    toast.classList.add("toast-show");
  });

  setTimeout(() => {

    toast.classList.remove("toast-show");
    toast.classList.add("toast-hide");

    setTimeout(() => {
      toast.remove();
    }, 300);

  }, duration);

}

let zIndex = 60;
let activeWindowId = null;

// =============================
// CENTRAL APP LAUNCHER, START MENU, SEARCH, PINNED & RECENT
// =============================

const PINNED_STORAGE_KEY = "mrFernandoOS.pinnedApps";
const RECENT_STORAGE_KEY = "mrFernandoOS.recentApps";
const MAX_RECENT_APPS = 4;

const startMenu = document.getElementById("start-menu");
const startCategoryTitle = document.getElementById("start-category-title");
const startListLabel = document.getElementById("start-list-label");
const startRailTabs = Array.from(document.querySelectorAll(".start-rail .rail-icon[data-category]"));
const startPinnedSection = document.getElementById("start-pinned-section");
const startPinnedGrid = document.getElementById("start-pinned-grid");
const startRecentSection = document.getElementById("start-recent-section");
const startRecentList = document.getElementById("start-recent-list");
const startGrid = document.getElementById("start-grid");

const startSearchInput = document.getElementById("start-search-input");
const startSearchEmpty = document.getElementById("start-search-empty");

let activeStartCategory = "all";
let currentSearchQuery = "";

const APP_LIFECYCLE = typeof AFOS_APP_LIFECYCLE !== "undefined"
  ? AFOS_APP_LIFECYCLE
  : Object.freeze({
      AVAILABLE: "AVAILABLE",
      LAUNCHED: "LAUNCHED",
      OPEN: "OPEN",
      FOCUSED: "FOCUSED",
      MINIMIZED: "MINIMIZED",
      RESTORED: "RESTORED",
      CLOSED: "CLOSED"
    });

// Explicit window/app state tracking (shared single source of truth)
// Window states: "normal" | "maximized" | "minimized" | "closing"
const windowState = {};
const windowNormalBounds = {};
const windowSnap = {};
const userRestoredInSession = {};
const appLifecycleState = {};

function getRegistryList() {
  return typeof appRegistry !== "undefined" && Array.isArray(appRegistry) ? appRegistry : [];
}

function getLaunchableApps(includeShortcuts = false) {
  return getRegistryList().filter(app => app.launchable !== false && (includeShortcuts || !app.isShortcut));
}

function getAppEntry(idOrWindowId) {
  if (!idOrWindowId) return null;
  const list = getRegistryList();
  return (
    list.find(a => a.id === idOrWindowId) ||
    list.find(a => !a.isShortcut && a.windowId === idOrWindowId) ||
    list.find(a => a.windowId === idOrWindowId) ||
    null
  );
}

function getPrimaryAppForWindow(windowId) {
  if (!windowId) return null;
  const list = getRegistryList();
  return (
    list.find(a => !a.isShortcut && a.windowId === windowId) ||
    list.find(a => a.windowId === windowId) ||
    null
  );
}

function normalizeAppId(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  return entry ? entry.id : idOrWindowId;
}

function getAppWindow(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  const windowId = entry ? entry.windowId : idOrWindowId;
  return windowId ? document.getElementById(windowId) : null;
}

function isAppAvailable(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  if (!entry || entry.launchable === false) return false;
  return Boolean(document.getElementById(entry.windowId));
}

function hasOpenWindow(idOrWindowId) {
  const win = getAppWindow(idOrWindowId);
  return Boolean(win && isWindowOpen(win));
}

function isAppRunning(idOrWindowId) {
  return hasOpenWindow(idOrWindowId);
}

function isAppMinimized(idOrWindowId) {
  const win = getAppWindow(idOrWindowId);
  if (!win || !isWindowOpen(win)) return false;
  return windowState[win.id] === "minimized" || win.classList.contains("hidden");
}

function isAppMaximized(idOrWindowId) {
  const win = getAppWindow(idOrWindowId);
  if (!win || !isWindowOpen(win)) return false;
  return windowState[win.id] === "maximized" || win.classList.contains("maximized");
}

function isAppFocused(idOrWindowId) {
  const win = getAppWindow(idOrWindowId);
  if (!win || !isWindowOpen(win) || isAppMinimized(idOrWindowId)) return false;
  return activeWindowId === win.id;
}

function getAppLifecycle(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  if (!entry) return APP_LIFECYCLE.CLOSED;
  const primary = entry.isShortcut ? getPrimaryAppForWindow(entry.windowId) : entry;
  const appId = primary ? primary.id : entry.id;
  const win = document.getElementById(entry.windowId);
  if (!win) return APP_LIFECYCLE.CLOSED;

  const st = windowState[win.id];
  if (st === "minimized") return APP_LIFECYCLE.MINIMIZED;
  if (isWindowOpen(win)) {
    if (activeWindowId === win.id && !win.classList.contains("hidden")) {
      return APP_LIFECYCLE.FOCUSED;
    }
    const recorded = appLifecycleState[appId];
    if (recorded === APP_LIFECYCLE.LAUNCHED || recorded === APP_LIFECYCLE.RESTORED || recorded === APP_LIFECYCLE.OPEN) {
      return recorded;
    }
    return APP_LIFECYCLE.OPEN;
  }

  const recorded = appLifecycleState[appId];
  if (recorded === APP_LIFECYCLE.LAUNCHED) {
    return APP_LIFECYCLE.LAUNCHED;
  }
  return recorded === APP_LIFECYCLE.CLOSED
    ? APP_LIFECYCLE.CLOSED
    : APP_LIFECYCLE.AVAILABLE;
}

function getAppState(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  const primary = entry && entry.isShortcut ? getPrimaryAppForWindow(entry.windowId) : entry;
  const appId = primary ? primary.id : normalizeAppId(idOrWindowId);
  const windowId = primary ? primary.windowId : (entry ? entry.windowId : idOrWindowId);
  const win = windowId ? document.getElementById(windowId) : null;
  const open = Boolean(win && isWindowOpen(win));
  const minimized = Boolean(open && (windowState[win.id] === "minimized" || win.classList.contains("hidden")));
  const maximized = Boolean(open && (windowState[win.id] === "maximized" || win.classList.contains("maximized")));
  const focused = Boolean(open && !minimized && activeWindowId === win.id);
  const restored = Boolean(open && !minimized && !maximized);

  return {
    id: appId,
    name: primary ? (primary.name || primary.title) : appId,
    windowId,
    available: Boolean(primary && primary.launchable !== false && win),
    launchable: Boolean(primary && primary.launchable !== false),
    lifecycle: getAppLifecycle(appId),
    running: open,
    open,
    focused,
    minimized,
    maximized,
    restored,
    closed: !open
  };
}

function syncAppDOMIndicators(appId) {
  const state = getAppState(appId);
  document.querySelectorAll(`[data-app-id="${appId}"]`).forEach(el => {
    el.dataset.appState = state.lifecycle;
    el.dataset.running = state.running ? "true" : "false";
    el.dataset.focused = state.focused ? "true" : "false";
    el.classList.toggle("is-running", state.running);
    el.classList.toggle("is-focused", state.focused);
  });
}

function setAppLifecyclePhase(winOrId, phase) {
  const windowId = typeof winOrId === "string" ? winOrId : winOrId?.id;
  const app = getPrimaryAppForWindow(windowId) || getAppEntry(winOrId);
  if (!app) return;

  const changed = appLifecycleState[app.id] !== phase;
  appLifecycleState[app.id] = phase;
  syncAppDOMIndicators(app.id);

  if (changed && typeof document !== "undefined" && typeof CustomEvent === "function") {
    document.dispatchEvent(new CustomEvent("afos:app-state-change", { detail: getAppState(app.id) }));
  }
}

function loadPinnedApps() {
  const list = getRegistryList();
  const validIds = new Set(list.filter(a => !a.isShortcut).map(a => a.id));
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const normalized = Array.from(new Set(parsed.map(normalizeAppId))).filter(id => validIds.has(id));
        if (normalized.length > 0 || parsed.length === 0) {
          return normalized;
        }
      }
    }
  } catch (_) { }
  return list.filter(a => a.defaultPinned).map(a => a.id);
}

function savePinnedApps(ids) {
  try {
    localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(ids));
  } catch (_) { }
}

let pinnedAppIds = loadPinnedApps();

function loadRecentApps() {
  const validIds = new Set(getRegistryList().map(a => a.id));
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map(normalizeAppId)))
          .filter(id => validIds.has(id))
          .slice(0, MAX_RECENT_APPS);
      }
    }
  } catch (_) { }
  return [];
}

function saveRecentApps(ids) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(ids));
  } catch (_) { }
}

let recentAppIds = loadRecentApps();

function recordRecentApp(appId) {
  const entry = getAppEntry(appId);
  if (!entry || entry.launchable === false) return;
  const canonicalEntry = entry.isShortcut && entry.parentAppId ? getAppEntry(entry.parentAppId) : entry;
  const canonicalId = canonicalEntry ? canonicalEntry.id : entry.id;

  if (recentAppIds[0] === canonicalId) return;

  recentAppIds = [canonicalId, ...recentAppIds.filter(id => id !== canonicalId)].slice(0, MAX_RECENT_APPS);
  saveRecentApps(recentAppIds);
  renderRecentSection();
}

function togglePinApp(appId) {
  const entry = getAppEntry(appId);
  if (!entry || entry.launchable === false) return;
  const targetEntry = entry.isShortcut && entry.parentAppId ? getAppEntry(entry.parentAppId) : entry;
  if (!targetEntry) return;

  const targetId = targetEntry.id;
  if (pinnedAppIds.includes(targetId)) {
    pinnedAppIds = pinnedAppIds.filter(id => id !== targetId);
  } else {
    pinnedAppIds = [...pinnedAppIds, targetId];
  }
  savePinnedApps(pinnedAppIds);
  renderPinnedSection();

  if (startGrid) {
    const isNowPinned = pinnedAppIds.includes(targetId);
    startGrid.querySelectorAll(`.start-app-row`).forEach(row => {
      const btn = row.querySelector(".icon");
      const pinBtn = row.querySelector(".start-pin-toggle");
      if (btn && pinBtn && btn.dataset.appId === targetId) {
        pinBtn.classList.toggle("pinned", isNowPinned);
        pinBtn.title = isNowPinned ? "Unpin from Start" : "Pin to Start";
        pinBtn.setAttribute("aria-label", isNowPinned ? `Unpin ${targetEntry.name || targetEntry.title}` : `Pin ${targetEntry.name || targetEntry.title}`);
        pinBtn.innerHTML = isNowPinned ? "★" : "☆";
      }
    });
  }
}

function movePinnedApp(appId, delta) {
  const idx = pinnedAppIds.indexOf(appId);
  if (idx === -1) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= pinnedAppIds.length) return;
  const next = [...pinnedAppIds];
  [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
  pinnedAppIds = next;
  savePinnedApps(pinnedAppIds);
  renderPinnedSection();
}

function focusPortfolioProjectCard(projectTitle) {
  if (!projectTitle) return;
  const allTab = document.querySelector('#portfolio-tabs .tab-btn[data-filter="all"]');
  if (allTab) allTab.click();

  const cards = document.querySelectorAll("#portfolio-grid .project-card");
  cards.forEach(card => {
    const titleEl = card.querySelector(".project-title");
    const expandedView = card.querySelector(".project-expanded");
    const briefView = card.querySelector(".project-brief");
    if (titleEl && titleEl.textContent.trim() === projectTitle && expandedView && briefView) {
      briefView.style.display = "none";
      expandedView.style.display = "flex";
      card.scrollIntoView({ block: "nearest" });
    }
  });
}

function launchApp(idOrWindowId) {
  const entry = getAppEntry(idOrWindowId);
  if (entry && entry.launchable === false) return null;

  const windowId = entry ? entry.windowId : idOrWindowId;
  const win = windowId ? document.getElementById(windowId) : null;
  if (!win) return null;

  const alreadyOpen = isWindowOpen(win);

  if (alreadyOpen) {
    if (win.classList.contains("hidden") || windowState[win.id] === "minimized") {
      restoreMinimizedWindow(win);
    } else {
      focusWindow(win);
    }
  } else {
    setAppLifecyclePhase(win, APP_LIFECYCLE.LAUNCHED);

    win.classList.remove("hidden", "minimizing");
    win.style.transform = "";
    win.style.opacity = "";

    const type = entry ? entry.type : "app";
    applyWindowType(win, type);

    ensureInitialNormalBounds(win);
    setWindowState(win, "normal");
    updateMaxButtonLabel(win);

    const shouldMaximize =
      Boolean(entry && entry.defaultState === "maximized") &&
      canMaximizeWindow(win) &&
      !userRestoredInSession[win.id];

    if (shouldMaximize) {
      maximizeWindow(win, false);
    } else if (userRestoredInSession[win.id] && windowNormalBounds[win.id]) {
      restoreWindow(win, false);
    } else if (windowNormalBounds[win.id]) {
      const bounds = windowNormalBounds[win.id];
      win.style.left = bounds.left + "px";
      win.style.top = bounds.top + "px";
    }

    setAppLifecyclePhase(win, APP_LIFECYCLE.OPEN);
    focusWindow(win);
  }

  if (windowId === "settings-window") {
    buildWallpaperPicker();
  }

  if (entry && entry.projectTitle) {
    focusPortfolioProjectCard(entry.projectTitle);
  }

  if (entry) {
    recordRecentApp(entry.id);
  }

  closeStartMenu();
  return win;
}

let selectedSearchIndex = -1;
let currentFilteredApps = [];

function openStartMenu() {
  if (!startMenu) return;
  if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
    window.afosSystemBar.closeAllPopups(true);
  }
  selectedSearchIndex = currentSearchQuery.trim() !== "" ? 0 : -1;
  startMenu.classList.add("open");
  startMenu.setAttribute("aria-hidden", "false");
  const startTrigger = document.getElementById("afos-start-trigger");
  if (startTrigger) startTrigger.setAttribute("aria-expanded", "true");
  renderStartMenu();
  if (startSearchInput && typeof startSearchInput.focus === "function") {
    startSearchInput.focus({ preventScroll: true });
  }
}

function closeStartMenu({ returnFocus = false } = {}) {
  if (!startMenu) return;
  const wasOpen = startMenu.classList.contains("open");
  startMenu.classList.remove("open");
  startMenu.setAttribute("aria-hidden", "true");
  const startTrigger = document.getElementById("afos-start-trigger");
  if (startTrigger) startTrigger.setAttribute("aria-expanded", "false");
  if (typeof closePowerMenu === "function") {
    closePowerMenu();
  }
  if (wasOpen) {
    const hadQuery = currentSearchQuery !== "" || (startSearchInput && startSearchInput.value !== "");
    if (startSearchInput) {
      startSearchInput.value = "";
      startSearchInput.removeAttribute("aria-activedescendant");
    }
    selectedSearchIndex = -1;
    if (hadQuery) {
      currentSearchQuery = "";
      renderStartMenu();
    }
  }
  if (returnFocus && startTrigger && typeof startTrigger.focus === "function") {
    startTrigger.focus({ preventScroll: true });
  }
}

function toggleStartMenu() {
  if (!startMenu) return;
  if (startMenu.classList.contains("open")) {
    closeStartMenu();
  } else {
    openStartMenu();
  }
}

function renderPinnedSection() {
  if (!startPinnedSection || !startPinnedGrid) return;

  const isSearching = currentSearchQuery.trim() !== "";
  const showPinned = !isSearching && activeStartCategory === "all" && pinnedAppIds.length > 0;

  startPinnedSection.classList.toggle("hidden", !showPinned);
  if (!showPinned) return;

  startPinnedGrid.innerHTML = "";
  pinnedAppIds.forEach((appId, idx) => {
    const app = getAppEntry(appId);
    if (!app) return;

    const card = document.createElement("div");
    card.className = "start-pinned-card";

    const launchBtn = document.createElement("button");
    launchBtn.type = "button";
    launchBtn.className = "start-pinned-launch";
    launchBtn.setAttribute("aria-label", `Open ${app.title}`);

    const img = document.createElement("img");
    img.src = app.icon;
    img.alt = "";

    const label = document.createElement("span");
    label.textContent = app.title;

    launchBtn.appendChild(img);
    launchBtn.appendChild(label);
    launchBtn.addEventListener("click", () => launchApp(app.id));

    const actions = document.createElement("div");
    actions.className = "start-pinned-actions";

    if (idx > 0) {
      const leftBtn = document.createElement("button");
      leftBtn.type = "button";
      leftBtn.className = "start-mini-btn";
      leftBtn.textContent = "‹";
      leftBtn.title = "Move left";
      leftBtn.setAttribute("aria-label", `Move ${app.title} left`);
      leftBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        movePinnedApp(app.id, -1);
      });
      actions.appendChild(leftBtn);
    }

    if (idx < pinnedAppIds.length - 1) {
      const rightBtn = document.createElement("button");
      rightBtn.type = "button";
      rightBtn.className = "start-mini-btn";
      rightBtn.textContent = "›";
      rightBtn.title = "Move right";
      rightBtn.setAttribute("aria-label", `Move ${app.title} right`);
      rightBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        movePinnedApp(app.id, 1);
      });
      actions.appendChild(rightBtn);
    }

    const unpinBtn = document.createElement("button");
    unpinBtn.type = "button";
    unpinBtn.className = "start-mini-btn";
    unpinBtn.textContent = "×";
    unpinBtn.title = "Unpin";
    unpinBtn.setAttribute("aria-label", `Unpin ${app.title}`);
    unpinBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      togglePinApp(app.id);
    });
    actions.appendChild(unpinBtn);

    card.appendChild(launchBtn);
    card.appendChild(actions);
    startPinnedGrid.appendChild(card);
  });
}

function renderRecentSection() {
  if (!startRecentSection || !startRecentList) return;

  const isSearching = currentSearchQuery.trim() !== "";
  const validRecent = recentAppIds
    .map(id => getAppEntry(id))
    .filter(app => app && document.getElementById(app.windowId));

  const showRecent = !isSearching && activeStartCategory === "all" && validRecent.length > 0;
  startRecentSection.classList.toggle("hidden", !showRecent);
  if (!showRecent) return;

  startRecentList.innerHTML = "";
  validRecent.forEach(app => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "start-recent-chip";
    chip.setAttribute("aria-label", `Open recent app ${app.title}`);

    const img = document.createElement("img");
    img.src = app.icon;
    img.alt = "";

    const label = document.createElement("span");
    label.textContent = app.title;

    chip.appendChild(img);
    chip.appendChild(label);
    chip.addEventListener("click", () => launchApp(app.id));
    startRecentList.appendChild(chip);
  });
}

function formatStartCategoryLabel(app) {
  if (app.isShortcut) return "Project";
  switch (app.category) {
    case "applications": return "Application";
    case "projects": return "Project";
    case "system": return "System";
    case "social": return "Social";
    default: return app.category || "App";
  }
}

function syncStartCategoryTabs() {
  const populated = new Set(
    getLaunchableApps(false)
      .filter(app => document.getElementById(app.windowId))
      .map(app => app.category)
  );
  let activeAvailable = activeStartCategory === "all" || populated.has(activeStartCategory);

  startRailTabs.forEach(tab => {
    const cat = tab.dataset.category;
    const hasEntries = cat === "all" || populated.has(cat);
    tab.classList.toggle("hidden", !hasEntries);
    tab.hidden = !hasEntries;
  });

  if (!activeAvailable) {
    activeStartCategory = "all";
    startRailTabs.forEach(tab => {
      const isActive = tab.dataset.category === "all";
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  }
}

function getFilteredRegistryApps(query = currentSearchQuery, category = activeStartCategory) {
  const q = query.trim().toLowerCase();
  const list = getRegistryList().filter(app => app.launchable !== false && document.getElementById(app.windowId));

  if (q === "") {
    return list.filter(app => {
      if (category !== "all" && app.category !== category) return false;
      if (category === "all" && (app.isShortcut || app.projectTitle)) return false;
      return true;
    });
  }

  const scored = [];
  list.forEach(app => {
    const label = (app.name || app.title || "").toLowerCase();
    const catLabel = formatStartCategoryLabel(app).toLowerCase();
    const haystack = [label, app.category || "", catLabel, app.type || "", ...(app.keywords || [])]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return;

    const score = label.startsWith(q) ? 0 : (label.includes(q) ? 1 : 2);
    scored.push({ app, score });
  });

  scored.sort((a, b) => a.score - b.score);
  return scored.map(item => item.app);
}

function updateStartSearchSelection({ scroll = true } = {}) {
  if (!startGrid) return;
  const rows = Array.from(startGrid.querySelectorAll(".start-app-row"));
  const isSearching = currentSearchQuery.trim() !== "";

  if (rows.length === 0 || (!isSearching && selectedSearchIndex < 0)) {
    rows.forEach(row => {
      row.classList.remove("selected");
      row.setAttribute("aria-selected", "false");
    });
    if (startSearchInput) startSearchInput.removeAttribute("aria-activedescendant");
    return;
  }

  if (selectedSearchIndex < 0) selectedSearchIndex = 0;
  if (selectedSearchIndex >= rows.length) selectedSearchIndex = rows.length - 1;

  let activeBtnId = "";
  rows.forEach((row, idx) => {
    const selected = idx === selectedSearchIndex;
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-selected", selected ? "true" : "false");
    const btn = row.querySelector(".icon");
    if (selected && btn) {
      activeBtnId = btn.id || "";
      if (scroll && typeof row.scrollIntoView === "function") {
        row.scrollIntoView({ block: "nearest" });
      }
    }
  });

  if (startSearchInput) {
    if (activeBtnId) {
      startSearchInput.setAttribute("aria-activedescendant", activeBtnId);
    } else {
      startSearchInput.removeAttribute("aria-activedescendant");
    }
  }
}

function renderAppsList() {
  if (!startGrid) return;

  syncStartCategoryTabs();

  const q = currentSearchQuery.trim();
  const apps = getFilteredRegistryApps(q, activeStartCategory);
  currentFilteredApps = apps;

  if (startCategoryTitle) {
    if (q !== "") {
      startCategoryTitle.textContent = "Search Results";
    } else {
      const catMeta = (typeof appCategories !== "undefined" ? appCategories : []).find(c => c.id === activeStartCategory);
      startCategoryTitle.textContent = catMeta ? catMeta.label : "All Applications";
    }
  }

  if (startListLabel) {
    startListLabel.textContent = q !== "" ? `Matches (${apps.length})` : (activeStartCategory === "all" ? "All Apps" : activeStartCategory);
  }

  startGrid.innerHTML = "";
  startGrid.setAttribute("role", "listbox");
  startGrid.setAttribute("aria-label", q !== "" ? "Search results" : "Applications");

  apps.forEach(app => {
    const appTitle = app.name || app.title;
    const row = document.createElement("div");
    row.className = "start-app-row";
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = `start-result-${app.id}`;
    btn.className = "icon";
    btn.dataset.appId = app.id;
    btn.dataset.window = app.windowId;
    btn.dataset.type = app.type;
    const appState = getAppState(app.id);
    btn.dataset.appState = appState.lifecycle;
    btn.dataset.running = appState.running ? "true" : "false";
    btn.dataset.focused = appState.focused ? "true" : "false";
    btn.classList.toggle("is-running", appState.running);
    btn.classList.toggle("is-focused", appState.focused);
    btn.setAttribute("aria-label", `Launch ${appTitle}`);

    const img = document.createElement("img");
    img.src = app.icon;
    img.alt = "";

    const titleSpan = document.createElement("span");
    titleSpan.textContent = appTitle;

    const catTag = document.createElement("em");
    catTag.className = "start-app-cat";
    catTag.textContent = formatStartCategoryLabel(app);

    btn.appendChild(img);
    btn.appendChild(titleSpan);
    btn.appendChild(catTag);
    btn.addEventListener("click", () => launchApp(app.id));

    row.appendChild(btn);

    if (!app.isShortcut) {
      const isPinned = pinnedAppIds.includes(app.id);
      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "start-pin-toggle" + (isPinned ? " pinned" : "");
      pinBtn.title = isPinned ? "Unpin from Start" : "Pin to Start";
      pinBtn.setAttribute("aria-label", isPinned ? `Unpin ${appTitle}` : `Pin ${appTitle}`);
      pinBtn.innerHTML = isPinned ? "★" : "☆";
      pinBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePinApp(app.id);
      });
      row.appendChild(pinBtn);
    }

    startGrid.appendChild(row);
  });

  if (startSearchEmpty) {
    startSearchEmpty.classList.toggle("hidden", apps.length > 0);
  }

  updateStartSearchSelection({ scroll: false });
}

function renderStartMenu() {
  renderPinnedSection();
  renderRecentSection();
  renderAppsList();
}

function setStartCategory(categoryId) {
  activeStartCategory = categoryId || "all";
  startRailTabs.forEach(tab => {
    const isActive = tab.dataset.category === activeStartCategory;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
  });
  renderStartMenu();
}

startRailTabs.forEach(tab => {
  tab.addEventListener("click", () => {
    currentSearchQuery = "";
    if (startSearchInput) startSearchInput.value = "";
    setStartCategory(tab.dataset.category);
  });
});

// Desktop icon launch -> unified launchApp
document.querySelectorAll(".icon-column .icon").forEach(icon => {
  const appOrWindowId = icon.dataset.app || icon.dataset.window;
  icon.addEventListener("click", () => {
    launchApp(appOrWindowId);
  });
});

if (startMenu) {
  startMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    if (
      typeof closePowerMenu === "function" &&
      !e.target.closest("#start-power-btn") &&
      !e.target.closest("#power-menu")
    ) {
      closePowerMenu();
    }
  });
}

document.addEventListener("click", () => {
  closeStartMenu();
  if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
    window.afosSystemBar.closeAllPopups(true);
  }
});


// =============================
// CLOCK (single 1s interval feeding AF-OS System Bar)
// =============================

function updateClock() {
  if (window.afosSystemBar && typeof window.afosSystemBar.updateClockDisplay === "function") {
    window.afosSystemBar.updateClockDisplay(new Date());
  }
}

setInterval(updateClock, 1000);
updateClock();


// =============================
// START MENU SEARCH BAR (filters central registry, ArrowUp/Down + Enter + Escape)
// =============================

function syncStartBrowseSectionVisibility() {
  const isSearching = currentSearchQuery.trim() !== "";
  if (startPinnedSection) {
    startPinnedSection.classList.toggle("hidden", isSearching || activeStartCategory !== "all" || pinnedAppIds.length === 0);
  }
  if (startRecentSection) {
    const hasRecent = recentAppIds.some(id => {
      const app = getAppEntry(id);
      return app && document.getElementById(app.windowId);
    });
    startRecentSection.classList.toggle("hidden", isSearching || activeStartCategory !== "all" || !hasRecent);
  }
}

function setStartSearchFilter(query) {
  currentSearchQuery = query || "";
  selectedSearchIndex = currentSearchQuery.trim() !== "" ? 0 : -1;
  syncStartBrowseSectionVisibility();
  renderAppsList();
}

function filterApps(query) {
  setStartSearchFilter(query);
}

function resetAppFilter() {
  setStartSearchFilter("");
}

function moveStartSelection(delta) {
  if (currentFilteredApps.length === 0) return;
  if (selectedSearchIndex < 0) {
    selectedSearchIndex = delta > 0 ? 0 : currentFilteredApps.length - 1;
  } else {
    selectedSearchIndex = (selectedSearchIndex + delta + currentFilteredApps.length) % currentFilteredApps.length;
  }
  updateStartSearchSelection();
}

function openFirstMatch(query) {
  const q = (query || "").trim();
  if (q === "") return;
  const matches = currentFilteredApps.length > 0 ? currentFilteredApps : getFilteredRegistryApps(q, "all");
  if (matches.length > 0) {
    const idx = selectedSearchIndex >= 0 && selectedSearchIndex < matches.length ? selectedSearchIndex : 0;
    launchApp(matches[idx].id);
  }
}

if (startSearchInput) {

  startSearchInput.addEventListener("input", () => {
    filterApps(startSearchInput.value);
  });

  startSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (currentFilteredApps.length > 0) {
        e.preventDefault();
        moveStartSelection(e.key === "ArrowDown" ? 1 : -1);
      }
    } else if (e.key === "Enter") {
      if (startSearchInput.value.trim() !== "") {
        e.preventDefault();
        openFirstMatch(startSearchInput.value);
      } else if (currentFilteredApps.length > 0 && selectedSearchIndex >= 0 && selectedSearchIndex < currentFilteredApps.length) {
        e.preventDefault();
        launchApp(currentFilteredApps[selectedSearchIndex].id);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (startSearchInput.value.trim() !== "" || currentSearchQuery.trim() !== "") {
        startSearchInput.value = "";
        resetAppFilter();
        startSearchInput.focus({ preventScroll: true });
      } else {
        closeStartMenu({ returnFocus: true });
      }
    }
  });

  startSearchInput.addEventListener("click", (e) => {
    e.stopPropagation();
    startSearchInput.focus({ preventScroll: true });
  });

}

// Initial Start Menu population
renderStartMenu();
const windows = document.querySelectorAll(".window");
const snapPreviewEl = document.getElementById("snap-preview");

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

function getUsableDesktopRect() {
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
  const barEl = document.getElementById("afos-system-bar");
  const topOffset = barEl ? (barEl.offsetHeight || 36) : 36;
  return {
    left: 0,
    top: topOffset,
    width: viewportWidth,
    height: Math.max(200, viewportHeight - topOffset),
    barHeight: topOffset
  };
}

function canMaximizeWindow(win) {
  if (!win) return false;
  if (win.id === "about-window") return false;
  const maxBtn = win.querySelector(".max-btn");
  return !(maxBtn && maxBtn.style.display === "none");
}

function setWindowState(win, state) {
  if (!win) return;
  if (state === "closed") {
    delete windowState[win.id];
    win.removeAttribute("data-state");
  } else {
    windowState[win.id] = state;
    win.setAttribute("data-state", state);
  }
}

function saveNormalBounds(win) {
  if (!win || win.classList.contains("hidden") || win.classList.contains("maximized")) return;
  const usable = getUsableDesktopRect();
  const width = win.offsetWidth || 500;
  const height = win.offsetHeight || 400;
  const left = clamp(win.offsetLeft, 0, Math.max(0, usable.width - Math.min(width, usable.width)));
  const top = clamp(win.offsetTop, usable.top, Math.max(usable.top, usable.top + usable.height - Math.min(height, usable.height)));
  windowNormalBounds[win.id] = { left, top, width, height };
}

function ensureInitialNormalBounds(win) {
  if (windowNormalBounds[win.id]) return;
  const usable = getUsableDesktopRect();
  const width = Math.min(win.offsetWidth || 550, Math.max(260, usable.width - 40));
  const height = Math.min(win.offsetHeight || 420, Math.max(160, usable.height - 40));
  const left = Math.max(16, Math.round((usable.width - width) / 2));
  const top = Math.max(usable.top + 16, Math.round(usable.top + (usable.height - height) / 2));
  windowNormalBounds[win.id] = { left, top, width, height };
}

function updateMaxButtonLabel(win) {
  const maxBtn = win?.querySelector(".max-btn");
  if (!maxBtn) return;
  const isMax = win.classList.contains("maximized");
  maxBtn.setAttribute("aria-label", isMax ? "Restore window" : "Maximize window");
  maxBtn.setAttribute("title", isMax ? "Restore" : "Maximize");
}

function focusTopVisibleWindow() {
  const top = typeof getFocusedWindow === "function" ? getFocusedWindow() : null;
  if (top) {
    focusWindow(top, { recordRecent: false });
  } else {
    const prevId = activeWindowId;
    activeWindowId = null;
    windows.forEach(w => w.classList.remove("window-active"));
    if (prevId) {
      const prevWin = document.getElementById(prevId);
      if (prevWin) syncAppDOMIndicators(normalizeAppId(prevId));
    }
  }
}

function getWindowLifecycleState(win) {
  if (!win) return { state: "closed", open: false, focused: false, minimized: false, maximized: false, restored: false, closed: true };
  const state = windowState[win.id] || (win.classList.contains("hidden") ? "closed" : "normal");
  const open = state !== "closed" && state !== "closing";
  const minimized = state === "minimized";
  const maximized = state === "maximized";
  const restored = state === "normal";
  const focused = open && !minimized && activeWindowId === win.id;
  return { state, open, focused, minimized, maximized, restored, closed: !open };
}

function normalizeWindowZIndices() {
  const ordered = Array.from(windows)
    .filter(w => isWindowOpen(w))
    .sort((a, b) => parseInt(a.style.zIndex || "0", 10) - parseInt(b.style.zIndex || "0", 10));
  zIndex = 60;
  ordered.forEach(w => {
    zIndex++;
    w.style.zIndex = zIndex;
  });
}

function focusWindow(win, { recordRecent = true } = {}) {

  if (!win || win.classList.contains("hidden") || windowState[win.id] === "closing") return;

  const previousFocusedId = activeWindowId;
  activeWindowId = win.id;

  if (parseInt(win.style.zIndex || "0", 10) !== zIndex) {
    if (zIndex >= 8500) {
      normalizeWindowZIndices();
    }
    zIndex++;
    win.style.zIndex = zIndex;
  }

  windows.forEach(w => w.classList.toggle("window-active", w === win));

  const activeEl = document.activeElement;
  if (!activeEl || !win.contains(activeEl)) {
    win.focus({ preventScroll: true });
  }

  if (previousFocusedId && previousFocusedId !== win.id) {
    const prevWin = document.getElementById(previousFocusedId);
    if (prevWin && isWindowOpen(prevWin) && windowState[previousFocusedId] !== "minimized") {
      setAppLifecyclePhase(prevWin, APP_LIFECYCLE.OPEN);
    }
  }
  setAppLifecyclePhase(win, APP_LIFECYCLE.FOCUSED);

  if (recordRecent) {
    const focusedApp = getPrimaryAppForWindow(win.id);
    if (focusedApp) {
      recordRecentApp(focusedApp.id);
    }
  }

}

windows.forEach(win => {

  if (!win.hasAttribute("tabindex")) {
    win.setAttribute("tabindex", "-1");
  }

  const closeBtn = win.querySelector(".close-btn");
  const minBtn = win.querySelector(".min-btn");
  const maxBtn = win.querySelector(".max-btn");
  if (closeBtn && !closeBtn.getAttribute("aria-label")) closeBtn.setAttribute("aria-label", "Close window");
  if (minBtn && !minBtn.getAttribute("aria-label")) minBtn.setAttribute("aria-label", "Minimize window");
  if (maxBtn && !maxBtn.getAttribute("aria-label")) maxBtn.setAttribute("aria-label", "Maximize window");

  win.addEventListener("pointerdown", () => {
    focusWindow(win);
  });

});

function minimizeWindow(win) {
  if (!win || windowState[win.id] === "minimized") return;

  const id = win.id;
  setWindowState(win, "minimized");
  if (activeWindowId === id) {
    activeWindowId = null;
    win.classList.remove("window-active");
  }
  setAppLifecyclePhase(win, APP_LIFECYCLE.MINIMIZED);

  win.classList.add("minimizing");
  win.style.transform = "translate3d(0, -18px, 0) scale(0.88)";
  win.style.opacity = "0";

  setTimeout(() => {
    if (windowState[id] !== "minimized") return;
    win.classList.add("hidden");
    win.classList.remove("minimizing");
    win.style.transform = "";
    win.style.opacity = "";
    focusTopVisibleWindow();
  }, 200);
}

function restoreMinimizedWindow(win) {
  if (!win) return;
  win.classList.remove("minimizing", "hidden");
  win.style.transform = "";
  win.style.opacity = "";

  if (win.classList.contains("maximized")) {
    setWindowState(win, "maximized");
  } else {
    setWindowState(win, "normal");
  }

  setAppLifecyclePhase(win, APP_LIFECYCLE.RESTORED);
  focusWindow(win);
}

function maximizeWindow(win, animate = true) {
  if (!win || !canMaximizeWindow(win)) return;

  if (!win.classList.contains("maximized") && !windowSnap[win.id]) {
    saveNormalBounds(win);
  }

  windowSnap[win.id] = null;
  win.classList.remove("snapped");

  if (animate) {
    win.classList.add("size-transition");
  }

  const usable = getUsableDesktopRect();
  win.style.left = "0px";
  win.style.top = usable.top + "px";
  win.style.width = usable.width + "px";
  win.style.height = usable.height + "px";
  win.classList.add("maximized");

  setWindowState(win, "maximized");
  updateMaxButtonLabel(win);
  syncAppDOMIndicators(normalizeAppId(win.id));

  if (animate) {
    setTimeout(() => {
      win.classList.remove("size-transition");
    }, 220);
  }
}

function restoreWindow(win, animate = true) {
  if (!win) return;

  const usable = getUsableDesktopRect();
  const saved = windowNormalBounds[win.id];

  if (animate) {
    win.classList.add("size-transition");
  }

  win.classList.remove("maximized", "snapped");
  windowSnap[win.id] = null;

  if (saved) {
    const width = clamp(saved.width, 260, usable.width);
    const height = clamp(saved.height, 160, usable.height);
    const left = clamp(saved.left, 0, Math.max(0, usable.width - width));
    const top = clamp(saved.top, usable.top, Math.max(usable.top, usable.top + usable.height - height));

    win.style.width = width + "px";
    win.style.height = height + "px";
    win.style.left = left + "px";
    win.style.top = top + "px";
  } else {
    win.style.width = "";
    win.style.height = "";
    win.style.left = "";
    win.style.top = "";
  }

  setWindowState(win, "normal");
  userRestoredInSession[win.id] = true;
  updateMaxButtonLabel(win);
  setAppLifecyclePhase(win, activeWindowId === win.id ? APP_LIFECYCLE.FOCUSED : APP_LIFECYCLE.RESTORED);

  if (animate) {
    setTimeout(() => {
      win.classList.remove("size-transition");
    }, 220);
  }
}

function toggleMaximizeWindow(win) {
  if (!win || !canMaximizeWindow(win)) return;
  if (win.classList.contains("maximized")) {
    restoreWindow(win, true);
  } else {
    maximizeWindow(win, true);
  }
}

function closeWindow(win) {
  if (!win) return;
  const id = win.id;
  const wasMaxOrSnapped = win.classList.contains("maximized") || Boolean(windowSnap[id]);

  setWindowState(win, "closing");
  win.classList.add("hidden");
  win.classList.remove("minimizing", "maximized", "snapped", "window-active");
  win.style.transform = "";
  win.style.opacity = "";

  if (wasMaxOrSnapped) {
    const saved = windowNormalBounds[id];
    if (saved) {
      win.style.left = saved.left + "px";
      win.style.top = saved.top + "px";
      win.style.width = saved.width + "px";
      win.style.height = saved.height + "px";
    } else {
      win.style.left = "";
      win.style.top = "";
      win.style.width = "";
      win.style.height = "";
    }
  }

  delete windowSnap[id];
  updateMaxButtonLabel(win);
  setWindowState(win, "closed");
  if (activeWindowId === id) {
    activeWindowId = null;
  }
  setAppLifecyclePhase(win, APP_LIFECYCLE.CLOSED);
  focusTopVisibleWindow();
}

const afosAppManager = Object.freeze({
  LIFECYCLE: APP_LIFECYCLE,
  getAllApps: (includeShortcuts = false) => getLaunchableApps(includeShortcuts).map(a => ({ ...a })),
  getLaunchableApps: () => getLaunchableApps(false).map(a => ({ ...a })),
  getApp: (idOrWindowId) => {
    const entry = getAppEntry(idOrWindowId);
    return entry ? { ...entry } : null;
  },
  normalizeId: normalizeAppId,
  getAppWindow,
  isAppAvailable,
  isAppRunning,
  hasOpenWindow,
  isAppFocused,
  isAppMinimized,
  isAppMaximized,
  getAppLifecycle,
  getAppState,
  getRunningApps: () => getLaunchableApps(false)
    .filter(app => isAppRunning(app.id))
    .map(app => getAppState(app.id)),
  launchApp: (idOrWindowId) => launchApp(idOrWindowId),
  focusApp: (idOrWindowId) => {
    const win = getAppWindow(idOrWindowId);
    if (win && isWindowOpen(win)) activateWindow(win);
  },
  minimizeApp: (idOrWindowId) => {
    const win = getAppWindow(idOrWindowId);
    if (win && isWindowOpen(win)) minimizeWindow(win);
  },
  closeApp: (idOrWindowId) => {
    const win = getAppWindow(idOrWindowId);
    if (win) closeWindow(win);
  }
});
window.afosAppManager = afosAppManager;


// =============================
// WINDOW CONTROLS
// =============================

/* MINIMIZE */

document.querySelectorAll(".min-btn").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const win = btn.closest(".window");
    minimizeWindow(win);
  });
});

/* MAXIMIZE */

document.querySelectorAll(".max-btn").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const win = btn.closest(".window");
    toggleMaximizeWindow(win);
  });
});

/* CLOSE */

document.querySelectorAll(".close-btn").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const win = btn.closest(".window");
    closeWindow(win);
  });
});


// =============================
// DRAG WINDOWS & SNAPPING (Pointer Events + setPointerCapture + translate3d + RAF)
// =============================

function getSnapRect(zone, usable) {
  const halfW = Math.floor(usable.width / 2);
  const halfH = Math.floor(usable.height / 2);
  const top = usable.top;

  switch (zone) {
    case "maximize":
      return { left: 0, top, width: usable.width, height: usable.height };
    case "left":
      return { left: 0, top, width: halfW, height: usable.height };
    case "right":
      return { left: halfW, top, width: usable.width - halfW, height: usable.height };
    case "top-left":
      return { left: 0, top, width: halfW, height: halfH };
    case "top-right":
      return { left: halfW, top, width: usable.width - halfW, height: halfH };
    case "bottom-left":
      return { left: 0, top: top + halfH, width: halfW, height: usable.height - halfH };
    case "bottom-right":
      return { left: halfW, top: top + halfH, width: usable.width - halfW, height: usable.height - halfH };
    default:
      return null;
  }
}

function detectSnapZone(clientX, clientY, usable) {
  const EDGE = 16;
  const CORNER = 68;
  const topY = usable.top;
  const bottomY = usable.top + usable.height;

  const nearLeft = clientX <= EDGE;
  const nearRight = clientX >= usable.width - EDGE;
  const nearTop = clientY <= topY + EDGE;
  const nearBottom = clientY >= bottomY - EDGE;

  if ((nearLeft && clientY <= topY + CORNER) || (nearTop && clientX <= CORNER)) return "top-left";
  if ((nearRight && clientY <= topY + CORNER) || (nearTop && clientX >= usable.width - CORNER)) return "top-right";
  if ((nearLeft && clientY >= bottomY - CORNER) || (nearBottom && clientX <= CORNER)) return "bottom-left";
  if ((nearRight && clientY >= bottomY - CORNER) || (nearBottom && clientX >= usable.width - CORNER)) return "bottom-right";

  if (nearTop) return "maximize";
  if (nearLeft) return "left";
  if (nearRight) return "right";
  return null;
}

function showSnapPreview(zone, usable) {
  if (!snapPreviewEl) return;
  if (!zone) {
    snapPreviewEl.classList.add("hidden");
    return;
  }
  const rect = getSnapRect(zone, usable);
  if (!rect) {
    snapPreviewEl.classList.add("hidden");
    return;
  }
  snapPreviewEl.style.left = rect.left + "px";
  snapPreviewEl.style.top = rect.top + "px";
  snapPreviewEl.style.width = rect.width + "px";
  snapPreviewEl.style.height = rect.height + "px";
  snapPreviewEl.classList.remove("hidden");
}

function hideSnapPreview() {
  if (snapPreviewEl) {
    snapPreviewEl.classList.add("hidden");
  }
}

function applyWindowSnap(win, zone) {
  if (!win || !zone || !canMaximizeWindow(win)) return;
  if (zone === "maximize") {
    maximizeWindow(win, true);
    return;
  }

  if (!win.classList.contains("maximized") && !windowSnap[win.id]) {
    saveNormalBounds(win);
  }

  const usable = getUsableDesktopRect();
  const rect = getSnapRect(zone, usable);
  if (!rect) return;

  win.classList.add("size-transition", "snapped");
  win.classList.remove("maximized");
  win.style.left = rect.left + "px";
  win.style.top = rect.top + "px";
  win.style.width = rect.width + "px";
  win.style.height = rect.height + "px";

  windowSnap[win.id] = zone;
  setWindowState(win, "normal");
  userRestoredInSession[win.id] = true;
  updateMaxButtonLabel(win);

  setTimeout(() => {
    win.classList.remove("size-transition");
  }, 220);
}

function makeWindowDraggable(win) {

  const header = win.querySelector(".window-header");
  if (!header) return;

  let activePointerId = null;
  let pendingDrag = false;
  let dragging = false;
  let isMaximizedOrSnappedDrag = false;

  let startX = 0;
  let startY = 0;
  let baseLeft = 0;
  let baseTop = 0;

  let minLeft = 0;
  let maxLeft = 0;
  let minTop = 0;
  let maxTop = 0;
  let cachedUsable = null;
  let activeSnapZone = null;

  let pendingDx = 0;
  let pendingDy = 0;
  let lastAppliedDx = NaN;
  let lastAppliedDy = NaN;
  let rafId = null;

  function applyTransformRAF() {

    rafId = null;

    if (!dragging) return;
    if (pendingDx === lastAppliedDx && pendingDy === lastAppliedDy) return;

    lastAppliedDx = pendingDx;
    lastAppliedDy = pendingDy;
    win.style.transform = `translate3d(${pendingDx}px, ${pendingDy}px, 0)`;

  }

  function cacheBounds() {

    cachedUsable = getUsableDesktopRect();
    const winWidth = win.offsetWidth;
    const headerHeight = header.offsetHeight || 36;

    baseLeft = win.offsetLeft;
    baseTop = win.offsetTop;

    minLeft = -(winWidth - 80);
    maxLeft = Math.max(minLeft, cachedUsable.width - 80);
    minTop = cachedUsable.top;
    maxTop = Math.max(minTop, cachedUsable.top + cachedUsable.height - headerHeight);

  }

  function beginDrag(e) {

    if (isMaximizedOrSnappedDrag) {
      const usable = getUsableDesktopRect();
      const prevLeft = win.offsetLeft;
      const prevWidth = win.offsetWidth || usable.width;
      const ratio = prevWidth > 0 ? clamp((startX - prevLeft) / prevWidth, 0, 1) : 0.5;
      const headerHeight = header.offsetHeight || 36;
      const grabOffsetY = clamp(startY - win.offsetTop, 0, headerHeight);

      win.classList.remove("maximized", "snapped", "size-transition");
      windowSnap[win.id] = null;

      const saved = windowNormalBounds[win.id];
      const restoredWidth = saved ? clamp(saved.width, 260, usable.width) : (win.offsetWidth || 500);
      const restoredHeight = saved ? clamp(saved.height, 160, usable.height) : (win.offsetHeight || 400);

      win.style.width = restoredWidth + "px";
      win.style.height = restoredHeight + "px";
      win.style.left = clamp(Math.round(e.clientX - restoredWidth * ratio), -(restoredWidth - 80), usable.width - 80) + "px";
      win.style.top = Math.max(usable.top, Math.round(e.clientY - grabOffsetY)) + "px";

      setWindowState(win, "normal");
      userRestoredInSession[win.id] = true;
      updateMaxButtonLabel(win);

      startX = e.clientX;
      startY = e.clientY;
    }

    cacheBounds();

    dragging = true;
    activeSnapZone = null;
    lastAppliedDx = NaN;
    lastAppliedDy = NaN;

    win.classList.add("dragging");
    document.body.classList.add("window-dragging");

  }

  function dragEnd(e) {

    if (activePointerId === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

    const capturedId = activePointerId;
    activePointerId = null;
    pendingDrag = false;
    isMaximizedOrSnappedDrag = false;

    if (header.hasPointerCapture && header.hasPointerCapture(capturedId)) {
      try {
        header.releasePointerCapture(capturedId);
      } catch (_) { }
    }

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    hideSnapPreview();

    if (!dragging) {
      activeSnapZone = null;
      return;
    }

    dragging = false;

    const finalLeft = baseLeft + pendingDx;
    const finalTop = baseTop + pendingDy;

    // Commit final coordinates before clearing transform so position is exact
    win.style.left = finalLeft + "px";
    win.style.top = finalTop + "px";
    win.style.transform = "";

    pendingDx = 0;
    pendingDy = 0;
    lastAppliedDx = NaN;
    lastAppliedDy = NaN;

    win.classList.remove("dragging");
    document.body.classList.remove("window-dragging");

    const snapTarget = activeSnapZone;
    activeSnapZone = null;

    if (snapTarget && e && e.type === "pointerup") {
      applyWindowSnap(win, snapTarget);
    } else if (!win.classList.contains("maximized") && !windowSnap[win.id]) {
      saveNormalBounds(win);
      userRestoredInSession[win.id] = true;
    }

  }

  header.addEventListener("dblclick", (e) => {
    if (e.target.closest("button, .window-controls")) return;
    toggleMaximizeWindow(win);
  });

  header.addEventListener("pointerdown", (e) => {

    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest("button, .window-controls")) return;
    if (activePointerId !== null) return;

    e.preventDefault();

    focusWindow(win);

    activePointerId = e.pointerId;
    pendingDrag = true;
    dragging = false;
    isMaximizedOrSnappedDrag = win.classList.contains("maximized") || Boolean(windowSnap[win.id]);

    startX = e.clientX;
    startY = e.clientY;
    pendingDx = 0;
    pendingDy = 0;

    try {
      header.setPointerCapture(e.pointerId);
    } catch (_) { }

  });

  header.addEventListener("pointermove", (e) => {

    if (!pendingDrag || e.pointerId !== activePointerId) return;

    const rawDx = e.clientX - startX;
    const rawDy = e.clientY - startY;

    if (!dragging) {
      if (isMaximizedOrSnappedDrag && Math.hypot(rawDx, rawDy) < 5) return;
      if (!isMaximizedOrSnappedDrag && rawDx === 0 && rawDy === 0) return;
      beginDrag(e);
    }

    const clampedX = clamp(baseLeft + (e.clientX - startX), minLeft, maxLeft);
    const clampedY = clamp(baseTop + (e.clientY - startY), minTop, maxTop);

    pendingDx = clampedX - baseLeft;
    pendingDy = clampedY - baseTop;

    if (canMaximizeWindow(win) && cachedUsable) {
      const nextZone = detectSnapZone(e.clientX, e.clientY, cachedUsable);
      if (nextZone !== activeSnapZone) {
        activeSnapZone = nextZone;
        showSnapPreview(activeSnapZone, cachedUsable);
      }
    }

    if (rafId === null) {
      rafId = requestAnimationFrame(applyTransformRAF);
    }

  });

  header.addEventListener("pointerup", dragEnd);
  header.addEventListener("pointercancel", dragEnd);
  header.addEventListener("lostpointercapture", dragEnd);

}

windows.forEach(makeWindowDraggable);
// =============================
// WINDOW RESIZING (Pointer Events + setPointerCapture + RAF + Desktop Boundaries)
// =============================

function makeWindowResizable(win) {

  const directions = ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"];
  const minWidth = 260;
  const minHeight = 160;

  directions.forEach(dir => {

    const handle = document.createElement("div");
    handle.className = `resize-handle ${dir}`;
    win.appendChild(handle);

    let activePointerId = null;
    let resizing = false;
    let startX = 0, startY = 0;
    let startWidth = 0, startHeight = 0;
    let startLeft = 0, startTop = 0;
    let usableTop = 0, usableWidth = 0, usableBottom = 0;
    let pendingRect = null;
    let rafId = null;

    function applyResizeRAF() {
      rafId = null;
      if (!resizing || !pendingRect) return;
      win.style.left = pendingRect.left + "px";
      win.style.top = pendingRect.top + "px";
      win.style.width = pendingRect.width + "px";
      win.style.height = pendingRect.height + "px";
    }

    function stopResize(e) {
      if (activePointerId === null) return;
      if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

      const capturedId = activePointerId;
      activePointerId = null;

      if (handle.hasPointerCapture && handle.hasPointerCapture(capturedId)) {
        try {
          handle.releasePointerCapture(capturedId);
        } catch (_) { }
      }

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      if (!resizing) return;

      if (pendingRect) {
        win.style.left = pendingRect.left + "px";
        win.style.top = pendingRect.top + "px";
        win.style.width = pendingRect.width + "px";
        win.style.height = pendingRect.height + "px";
      }

      resizing = false;
      pendingRect = null;
      win.classList.remove("resizing");
      document.body.classList.remove("window-dragging");

      windowSnap[win.id] = null;
      win.classList.remove("snapped");
      saveNormalBounds(win);
      userRestoredInSession[win.id] = true;
    }

    handle.addEventListener("pointerdown", (e) => {

      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (win.classList.contains("maximized")) return;
      if (activePointerId !== null) return;

      e.stopPropagation();
      e.preventDefault();

      focusWindow(win);

      const usable = getUsableDesktopRect();
      usableTop = usable.top;
      usableWidth = usable.width;
      usableBottom = usable.top + usable.height;

      activePointerId = e.pointerId;
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startWidth = win.offsetWidth;
      startHeight = win.offsetHeight;
      startLeft = win.offsetLeft;
      startTop = win.offsetTop;
      pendingRect = { left: startLeft, top: startTop, width: startWidth, height: startHeight };

      win.classList.add("resizing");
      document.body.classList.add("window-dragging");

      try {
        handle.setPointerCapture(e.pointerId);
      } catch (_) { }

    });

    handle.addEventListener("pointermove", (e) => {

      if (!resizing || e.pointerId !== activePointerId) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      let left = startLeft;
      let top = startTop;
      let width = startWidth;
      let height = startHeight;

      if (dir.includes("right")) {
        const maxRightWidth = Math.max(minWidth, usableWidth - startLeft);
        width = clamp(startWidth + dx, minWidth, maxRightWidth);
      }

      if (dir.includes("left")) {
        const maxLeftWidth = Math.max(minWidth, startLeft + startWidth);
        width = clamp(startWidth - dx, minWidth, maxLeftWidth);
        left = startLeft + (startWidth - width);
      }

      if (dir.includes("bottom")) {
        const maxBottomHeight = Math.max(minHeight, usableBottom - startTop);
        height = clamp(startHeight + dy, minHeight, maxBottomHeight);
      }

      if (dir.includes("top")) {
        const maxTopHeight = (startTop - usableTop) + startHeight;
        height = clamp(startHeight - dy, minHeight, maxTopHeight);
        top = startTop + (startHeight - height);
      }

      pendingRect = { left, top, width, height };

      if (rafId === null) {
        rafId = requestAnimationFrame(applyResizeRAF);
      }

    });

    handle.addEventListener("pointerup", stopResize);
    handle.addEventListener("pointercancel", stopResize);
    handle.addEventListener("lostpointercapture", stopResize);

  });

}

windows.forEach(makeWindowResizable);


// =============================
// TERMINAL
// =============================

const cmdInput = document.getElementById("cmd-input");
const cmdOutput = document.getElementById("cmd-output");

function print(text) {
  if (!cmdOutput) return;

  const line = document.createElement("div");
  line.textContent = text;

  cmdOutput.appendChild(line);

  cmdOutput.scrollTop = cmdOutput.scrollHeight;

}

function handleCommand(cmd) {

  const c = cmd.toLowerCase().trim();

  switch (c) {

    case "help":

      print("Available commands:");
      print("  help                    - Show this help message");
      print("  about creator           - About the developer");
      print("  about this project      - About Samurai OS");
      print("  date                    - Show current date");
      print("  time                    - Show current time");
      print("  open github             - Open GitHub in new tab");
      print("  open portfolio          - Open portfolio in new tab");
      print("  clear                   - Clear the terminal");

      break;

    case "about this project":

      print("Samurai OS Terminal");
      print("Built by Andrew");
      print("A fun project to learn JavaScript and create a cool terminal experience!");
      print("Inspired by classic OS and Windows terminals.");

      break;

    case "about creator":

      print("Andrew is a passionate developer and designer.");
      print("Loves creating fun projects and learning new technologies.");
      print("Check out my portfolio for more cool stuff!");

      break;

    case "date":

      print(new Date().toLocaleDateString());

      break;

    case "time":

      print(new Date().toLocaleTimeString());

      break;

    case "open github":

      window.open("https://github.com/andrew-fernando-15", "_blank");
      print("Opening GitHub...");

      break;

    case "open portfolio":

      launchApp("projects");
      print("Opening portfolio...");

      break;

    case "clear":

      cmdOutput.innerHTML = "";

      break;

    case "help me":

      break;

    default:

      print("Command not found. Type 'help' for available commands.");

  }

}

if (cmdInput) {

  cmdInput.addEventListener("keydown", function (e) {

    if (e.key === "Enter") {

      const command = this.value.trim();

      if (command === "") return;

      const space = document.createElement("div");
      space.innerHTML = "&nbsp;";
      cmdOutput.appendChild(space);

      const cmdLine = document.createElement("div");
      cmdLine.innerHTML = "<span style='color:#0f0'>C:\\></span> " + command;
      cmdOutput.appendChild(cmdLine);

      handleCommand(command);

      this.value = "";

    }

  });

}

if (cmdOutput) {

  print("Samurai OS Terminal");
  print("Type 'help'");

}

// =============================
// WALLPAPER (static, chosen from Settings)
// =============================

// wallpapers array now lives in js/config.js
const WALLPAPER_STORAGE_KEY = "mrFernandoOS.wallpaper";

// The wallpaper actually shown on the desktop right now.
let currentWallpaper = localStorage.getItem(WALLPAPER_STORAGE_KEY) || wallpapers[0];

// The wallpaper the user picked in Settings but hasn't applied yet
// (applied = swapped onto the desktop when the Settings window is minimized).
let pendingWallpaper = null;

function setDesktopWallpaper(url) {

  const desktop = document.querySelector(".desktop");
  if (!desktop) return;

  desktop.style.backgroundImage = `url('${url}')`;
  currentWallpaper = url;

  localStorage.setItem(WALLPAPER_STORAGE_KEY, url);

}

// Apply the saved/default wallpaper on load.
setDesktopWallpaper(currentWallpaper);

// Build the wallpaper thumbnail grid inside Settings > Appearance.
function buildWallpaperPicker() {

  const grid = document.getElementById("wallpaper-options");
  const applyBtn = document.getElementById("wallpaper-apply-btn");

  if (!grid || !applyBtn) return;

  grid.innerHTML = "";

  wallpapers.forEach(url => {

    const thumb = document.createElement("div");
    thumb.className = "wallpaper-thumb";
    thumb.style.backgroundImage = `url('${url}')`;
    thumb.dataset.wallpaper = url;

    if (url === currentWallpaper) {
      thumb.classList.add("selected");
    }

    thumb.addEventListener("click", () => {

      grid.querySelectorAll(".wallpaper-thumb").forEach(t => t.classList.remove("selected"));
      thumb.classList.add("selected");

      pendingWallpaper = url;
      applyBtn.disabled = (pendingWallpaper === currentWallpaper);

    });

    grid.appendChild(thumb);

  });

  applyBtn.disabled = true;

}

document.getElementById("wallpaper-apply-btn")?.addEventListener("click", () => {

  if (!pendingWallpaper || pendingWallpaper === currentWallpaper) return;

  setDesktopWallpaper(pendingWallpaper);
  pendingWallpaper = null;

  showToast("Wallpaper applied successfully");

  document.getElementById("wallpaper-apply-btn").disabled = true;

});

// =============================
// DESKTOP CONTEXT MENU
// =============================

const desktop = document.querySelector(".desktop");
const menu = document.getElementById("desktop-menu");

if (desktop && menu) {

  desktop.addEventListener("contextmenu", (e) => {

    e.preventDefault();

    menu.style.display = "block";
    menu.style.left = e.pageX + "px";
    menu.style.top = e.pageY + "px";

  });

  document.addEventListener("click", () => {

    menu.style.display = "none";

  });

}

// =============================
// ABOUT SAMURAI OS
// =============================

function openAbout() {
  launchApp("about");
}

// =============================
// WINDOW SIZE TYPES
// =============================

function applyWindowType(win, type) {
  if (type === "social") {
    win.classList.add("window-social");
    win.classList.remove("window-app");
  } else if (type === "app") {
    win.classList.add("window-app");
    win.classList.remove("window-social");
  }
}

// =============================
// FILE EXPLORER
// =============================

// fileSystemData now lives in js/config.js
let currentFolder = null;
let currentLocation = "ThisPC";
let navigationHistory = [];

function updateBackButton() {
  const backBtn = document.getElementById("explorer-back");
  if (backBtn) {
    backBtn.disabled = navigationHistory.length === 0;
    backBtn.style.opacity = navigationHistory.length === 0 ? "0.5" : "1";
    backBtn.style.cursor = navigationHistory.length === 0 ? "not-allowed" : "pointer";
  }
}

function updateExplorerPath() {
  const breadcrumb = document.getElementById("explorer-breadcrumb");
  if (breadcrumb) {
    if (currentFolder) {
      breadcrumb.textContent = `This PC > ${currentLocation} > ${currentFolder}`;
    } else {
      breadcrumb.textContent = `This PC > ${currentLocation}`;
    }
  }
}

function openFolder(folderName) {
  const container = document.getElementById("file-system");

  if (!container) return;

  if (!fileSystemData[folderName]) return;

  // Save current state to history before navigating
  navigationHistory.push({
    location: currentLocation,
    folder: currentFolder
  });
  updateBackButton();

  const folder = fileSystemData[folderName];

  container.innerHTML = "";
  currentFolder = folderName;
  updateExplorerPath();

  folder.items.forEach(item => {
    const div = document.createElement("div");
    const isFolder = !item.includes(".") || item === "Playlist" || item === "Project Folder";

    div.className = isFolder ? "explorer-folder" : "explorer-file";
    div.innerHTML = `
      <div class="explorer-icon">${isFolder ? '<div class="folder-icon"></div>' : '<div class="file-icon"></div>'}</div>
      <div class="explorer-name">${item}</div>
    `;
    div.style.cursor = "pointer";
    div.addEventListener("click", () => {
      if (isFolder) {
        openFolder(item);
      } else {
        showToast(`Opening: ${item}`);
      }
    });
    container.appendChild(div);
  });
}

function navigateToLocation(location) {
  const container = document.getElementById("file-system");
  const sidebar = document.querySelectorAll(".sidebar-item");

  if (!container) return;

  // Only save to history if we're actually changing location/folder
  if (currentLocation !== location || currentFolder !== null) {
    navigationHistory.push({
      location: currentLocation,
      folder: currentFolder
    });
  }
  updateBackButton();

  // Update active sidebar item
  sidebar.forEach(item => {
    item.classList.remove("active");
    if (item.dataset.nav === location) {
      item.classList.add("active");
    }
  });

  currentLocation = location;
  currentFolder = null;

  container.innerHTML = "";
  updateExplorerPath();

  if (!fileSystemData[location]) return;

  const locationData = fileSystemData[location];

  locationData.items.forEach(itemName => {
    const div = document.createElement("div");
    div.className = "explorer-folder";
    div.innerHTML = `
      <div class="explorer-icon"><div class="folder-icon"></div></div>
      <div class="explorer-name">${itemName}</div>
    `;
    div.style.cursor = "pointer";
    div.addEventListener("click", () => {
      openFolder(itemName);
    });
    container.appendChild(div);
  });
}

function goBack() {
  if (navigationHistory.length === 0) return;

  const previous = navigationHistory.pop();
  updateBackButton();

  // Restore previous state without adding to history again
  currentLocation = previous.location;
  currentFolder = previous.folder;

  const container = document.getElementById("file-system");
  const sidebar = document.querySelectorAll(".sidebar-item");

  if (!container) return;

  // Update active sidebar item
  sidebar.forEach(item => {
    item.classList.remove("active");
    if (item.dataset.nav === currentLocation) {
      item.classList.add("active");
    }
  });

  container.innerHTML = "";
  updateExplorerPath();

  // If we were in a folder, show its contents
  if (currentFolder) {
    const folder = fileSystemData[currentFolder];
    if (folder) {
      folder.items.forEach(item => {
        const div = document.createElement("div");
        const isFolder = !item.includes(".") || item === "Playlist" || item === "Project Folder";

        div.className = isFolder ? "explorer-folder" : "explorer-file";
        div.innerHTML = `
          <div class="explorer-icon">${isFolder ? '<div class="folder-icon"></div>' : '<div class="file-icon"></div>'}</div>
          <div class="explorer-name">${item}</div>
        `;
        div.style.cursor = "pointer";
        div.addEventListener("click", () => {
          if (isFolder) {
            openFolder(item);
          } else {
            showToast(`Opening: ${item}`);
          }
        });
        container.appendChild(div);
      });
    }
  } else {
    // Show the location's folders
    const locationData = fileSystemData[currentLocation];
    if (locationData) {
      locationData.items.forEach(itemName => {
        const div = document.createElement("div");
        div.className = "explorer-folder";
        div.innerHTML = `
          <div class="explorer-icon"><div class="folder-icon"></div></div>
          <div class="explorer-name">${itemName}</div>
        `;
        div.style.cursor = "pointer";
        div.addEventListener("click", () => {
          openFolder(itemName);
        });
        container.appendChild(div);
      });
    }
  }
}

// Back button handler
const backBtn = document.getElementById("explorer-back");
if (backBtn) {
  backBtn.addEventListener("click", goBack);
}

// Sidebar navigation
const sidebarItems = document.querySelectorAll(".sidebar-item");
sidebarItems.forEach(item => {
  item.addEventListener("click", () => {
    const location = item.dataset.nav;
    navigateToLocation(location);
  });
});

// Toolbar buttons (placeholder functionality)
const newBtn = document.getElementById("explorer-new");
const sortBtn = document.getElementById("explorer-sort");
const viewBtn = document.getElementById("explorer-view");

if (newBtn) {
  newBtn.addEventListener("click", () => {
    showToast("New Folder/File functionality coming soon");
  });
}

if (sortBtn) {
  sortBtn.addEventListener("click", () => {
    showToast("Sort options coming soon");
  });
}

if (viewBtn) {
  viewBtn.addEventListener("click", () => {
    showToast("View options coming soon");
  });
}

// Initialize file explorer with This PC
const explorerWindow = document.getElementById("explorer-window");
if (explorerWindow) {
  const fileSystemContainer = document.getElementById("file-system");
  if (fileSystemContainer && fileSystemContainer.children.length === 0) {
    navigateToLocation("ThisPC");
    updateBackButton();
  }
}


// =============================
// CLICK TO GROW FLOWER
// =============================

let flowerClicks = 0;
const flowerStages = ["🌱", "🌿", "🌱", "🌾", "🌻"];

const flowerBtn = document.getElementById("flower-btn");
const flowerDisplay = document.getElementById("flower-display");
const flowerCount = document.getElementById("flower-count");

if (flowerBtn) {
  flowerBtn.addEventListener("click", () => {
    flowerClicks++;

    if (flowerDisplay) {
      const stageIndex = Math.min(flowerClicks, flowerStages.length - 1);
      flowerDisplay.textContent = flowerStages[stageIndex];
      flowerDisplay.style.transform = `scale(${1 + (flowerClicks * 0.05)})`;
      flowerDisplay.style.transition = "transform .3s ease";
    }

    if (flowerCount) {
      flowerCount.textContent = `Clicks: ${flowerClicks}`;
    }
  });
}

// =============================
// LINKEDIN PROFILE INTERACTIONS
// =============================

const linkedInConnectBtn = document.getElementById("linkedin-connect");
const linkedInMessageBtn = document.getElementById("linkedin-message");
const linkedInPortfolioBtn = document.getElementById("linkedin-portfolio");

if (linkedInConnectBtn) {
  linkedInConnectBtn.addEventListener("click", () => {
    showToast("Connection request sent! Andrew will review your request soon.");
  });
}

if (linkedInMessageBtn) {
  linkedInMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com")
  });
}

if (linkedInPortfolioBtn) {
  linkedInPortfolioBtn.addEventListener("click", () => {
    launchApp("projects");
  });
}


// =============================
// INSTAGRAM PROFILE BUTTONS
// =============================

const instagramViewWorkBtn = document.getElementById("instagram-view-work");
const instagramMessageBtn = document.getElementById("instagram-message");
const instagramOpenBtn = document.getElementById("instagram-open");

if (instagramViewWorkBtn) {
  instagramViewWorkBtn.addEventListener("click", () => {
    launchApp("projects");
  });
}

if (instagramMessageBtn) {
  instagramMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com");
  });
}

if (instagramOpenBtn) {
  instagramOpenBtn.addEventListener("click", () => {
    window.open("https://instagram.com/andrew__263739", "_blank");
  });
}


// =============================
// GITHUB PROFILE BUTTONS
// =============================

const githubViewProjectsBtn = document.getElementById("github-view-projects");
const githubMessageBtn = document.getElementById("github-message");
const githubOpenBtn = document.getElementById("github-open");

if (githubViewProjectsBtn) {
  githubViewProjectsBtn.addEventListener("click", () => {
    launchApp("projects");
  });
}

if (githubMessageBtn) {
  githubMessageBtn.addEventListener("click", () => {
    showToast("📧 Send a message to andrewafdo@gmail.com");
  });
}

if (githubOpenBtn) {
  githubOpenBtn.addEventListener("click", () => {
    window.open("https://github.com/andrew-fernando-15", "_blank");
  });
}


// =============================
// PORTFOLIO PROJECT CARDS
// =============================

const projectCards = document.querySelectorAll(".project-card");

// Category tab filtering
const tabButtons = document.querySelectorAll(".tab-btn");

tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    tabButtons.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    const filter = btn.dataset.filter;

    projectCards.forEach(card => {
      const category = card.dataset.category;
      if (filter === "all" || category === filter) {
        card.classList.remove("hidden");
      } else {
        card.classList.add("hidden");
      }
    });
  });
});

projectCards.forEach(card => {
  const expandedView = card.querySelector(".project-expanded");
  const briefView = card.querySelector(".project-brief");

  card.addEventListener("click", () => {
    const isExpanded = expandedView.style.display !== "none";

    if (isExpanded) {
      // Collapse
      expandedView.style.display = "none";
      briefView.style.display = "flex";
    } else {
      // Expand
      briefView.style.display = "none";
      expandedView.style.display = "flex";
    }
  });
});

// =============================
// FLIP CARD ANIMATION
// =============================
function flipCard() {
  const card = document.getElementById("aboutCard");
  if (card) {
    card.classList.toggle("flipped");
  }
}
const aboutWindow = document.getElementById("about-window");
if (aboutWindow) {
  // Disable maximize button
  const maxBtn = aboutWindow.querySelector(".max-btn");
  if (maxBtn) maxBtn.style.display = "none";
}

// =============================
// GAMES
// =============================

// gameIcons now lives in js/config.js
function openGameWindow(windowId) {
  launchApp(windowId);
}

// =============================
// KEYBOARD SHORTCUTS & AF-OS QUICK SWITCHER
// =============================

const switcherOverlay = document.getElementById("window-switcher");
const switcherCards = document.getElementById("window-switcher-cards");
const switcherSelectedLabel = document.getElementById("window-switcher-selected");

let switcherActive = false;
let switcherOrder = [];
let switcherIndex = 0;

function getWindowTitle(win) {
  const span = win.querySelector(".window-header span");
  return span ? span.textContent.trim() : win.id;
}

function getWindowIconSrc(win) {
  const entry = getAppEntry(win.id);
  if (entry && entry.icon) return entry.icon;

  const iconBtn = document.querySelector(`[data-window="${win.id}"] img`);
  if (iconBtn && iconBtn.src) return iconBtn.src;

  if (typeof gameIcons !== "undefined" && gameIcons[win.id]) {
    return gameIcons[win.id];
  }

  return "assets/images/logo.png";
}

function isWindowOpen(win) {
  const st = windowState[win.id];
  if (st && st !== "closing" && st !== "closed") return true;
  return !win.classList.contains("hidden");
}

function getOpenWindowsInOrder() {
  return Array.from(windows)
    .filter(isWindowOpen)
    .sort((a, b) => {
      const aHidden = a.classList.contains("hidden") ? 1 : 0;
      const bHidden = b.classList.contains("hidden") ? 1 : 0;
      if (aHidden !== bHidden) return aHidden - bHidden;
      return parseInt(b.style.zIndex || "0", 10) - parseInt(a.style.zIndex || "0", 10);
    });
}

function activateWindow(win) {
  if (!win) return;

  if (win.classList.contains("hidden") || windowState[win.id] === "minimized") {
    restoreMinimizedWindow(win);
  } else {
    focusWindow(win);
  }
}

function updateSwitcherSelectionUI() {
  if (!switcherCards) return;

  const cards = switcherCards.querySelectorAll(".switcher-card");
  cards.forEach((card, i) => {
    const isSelected = i === switcherIndex;
    card.classList.toggle("selected", isSelected);
    card.setAttribute("aria-selected", isSelected ? "true" : "false");
    if (isSelected) {
      card.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });

  if (switcherSelectedLabel && switcherOrder[switcherIndex]) {
    const selectedWin = switcherOrder[switcherIndex];
    const title = getWindowTitle(selectedWin);
    const isMinimized = selectedWin.classList.contains("hidden");
    switcherSelectedLabel.textContent = isMinimized ? `${title} (Minimized)` : title;
  }
}

function renderSwitcher() {
  if (!switcherCards) return;

  switcherCards.innerHTML = "";

  switcherOrder.forEach((win, i) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "switcher-card" + (i === switcherIndex ? " selected" : "");
    card.setAttribute("role", "option");
    card.setAttribute("aria-selected", i === switcherIndex ? "true" : "false");

    const icon = document.createElement("img");
    icon.src = getWindowIconSrc(win);
    icon.alt = "";

    const label = document.createElement("span");
    label.className = "switcher-card-title";
    label.textContent = getWindowTitle(win);

    card.appendChild(icon);
    card.appendChild(label);

    if (win.classList.contains("hidden")) {
      const badge = document.createElement("span");
      badge.className = "switcher-card-badge";
      badge.textContent = "Minimized";
      card.appendChild(badge);
    }

    card.addEventListener("click", (e) => {
      e.stopPropagation();
      switcherIndex = i;
      closeSwitcher(true);
    });

    switcherCards.appendChild(card);
  });

  updateSwitcherSelectionUI();
}

function openSwitcher() {
  if (!switcherOverlay || !switcherCards) return false;

  switcherOrder = getOpenWindowsInOrder();
  if (switcherOrder.length === 0) return false;

  if (typeof closePowerMenu === "function") closePowerMenu();
  if (startMenu) closeStartMenu();

  const activeWin = getFocusedWindow();
  const activeIdx = activeWin ? switcherOrder.indexOf(activeWin) : -1;

  switcherActive = true;
  switcherIndex = activeIdx >= 0 ? activeIdx : 0;

  renderSwitcher();

  switcherOverlay.classList.remove("hidden");
  switcherOverlay.setAttribute("aria-hidden", "false");
  return true;
}

function stepSwitcher(direction = 1) {
  if (!switcherActive || switcherOrder.length === 0) return;

  const len = switcherOrder.length;
  switcherIndex = (switcherIndex + direction + len) % len;
  updateSwitcherSelectionUI();
}

function triggerApplicationSwitcher(direction = 1) {
  if (typeof isPowerTransitionActive === "function" && isPowerTransitionActive()) {
    return;
  }

  if (!switcherActive) {
    openSwitcher();
  } else {
    stepSwitcher(direction);
  }
}

function closeSwitcher(commit) {
  const targetWin = commit ? switcherOrder[switcherIndex] : null;

  switcherActive = false;
  switcherOrder = [];

  if (switcherOverlay) {
    switcherOverlay.classList.add("hidden");
    switcherOverlay.setAttribute("aria-hidden", "true");
  }
  if (switcherCards) {
    switcherCards.innerHTML = "";
  }
  if (switcherSelectedLabel) {
    switcherSelectedLabel.textContent = "";
  }

  if (targetWin) {
    activateWindow(targetWin);
  }
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest && el.closest("[contenteditable='true'], [contenteditable='']"));
}

if (switcherOverlay) {
  switcherOverlay.addEventListener("click", (e) => {
    if (e.target === switcherOverlay) {
      closeSwitcher(false);
    }
  });
}

window.addEventListener("blur", () => {
  if (switcherActive) {
    closeSwitcher(false);
  }
});

document.addEventListener("keyup", (e) => {
  if (e.key === "Alt" && switcherActive) {
    closeSwitcher(true);
  }
});

// Returns the currently-focused (highest z-index, visible) window, if any.
function getFocusedWindow() {

  let top = null;
  let topZ = -Infinity;

  windows.forEach(win => {

    if (win.classList.contains("hidden")) return;

    const z = parseInt(win.style.zIndex || "0", 10);

    if (z > topZ) {
      topZ = z;
      top = win;
    }

  });

  return top;

}

document.addEventListener("keydown", (e) => {

  if (typeof isPowerTransitionActive === "function" && isPowerTransitionActive()) {
    return;
  }

  if (e.key === "Escape") {
    if (typeof powerMenu !== "undefined" && powerMenu && powerMenu.classList.contains("open")) {
      closePowerMenu();
      startPowerBtn?.focus();
      return;
    }

    if (window.afosSystemBar && typeof window.afosSystemBar.hasOpenPopup === "function" && window.afosSystemBar.hasOpenPopup()) {
      window.afosSystemBar.closeAllPopups(true);
      return;
    }

    if (switcherActive) {
      e.preventDefault();
      closeSwitcher(false);
      return;
    }

    if (startMenu.classList.contains("open")) {
      if (startSearchInput && (startSearchInput.value.trim() !== "" || currentSearchQuery.trim() !== "")) {
        startSearchInput.value = "";
        resetAppFilter();
        startSearchInput.focus({ preventScroll: true });
      } else {
        closeStartMenu({ returnFocus: true });
      }
      return;
    }

    const focused = getFocusedWindow();
    if (focused) {
      minimizeWindow(focused);
    }

    return;
  }

  if (switcherActive && e.key === "Enter") {
    e.preventDefault();
    closeSwitcher(true);
    return;
  }

  if (isEditableTarget(document.activeElement) || isEditableTarget(e.target)) {
    return;
  }

  const keyLower = e.key.toLowerCase();
  const isAltQ = e.altKey && !e.ctrlKey && !e.metaKey && keyLower === "q";
  const isCtrlAltTab = e.ctrlKey && e.altKey && !e.metaKey && e.key === "Tab";
  const isAltTab = e.altKey && !e.ctrlKey && !e.metaKey && e.key === "Tab";

  if (isAltQ || isCtrlAltTab || isAltTab) {
    e.preventDefault();
    if (e.repeat) return;

    const direction = e.shiftKey ? -1 : 1;
    triggerApplicationSwitcher(direction);
  }

});

document.getElementById("launch-tetris")?.addEventListener("click", () => openGameWindow("tetris"));
document.getElementById("launch-snake")?.addEventListener("click", () => openGameWindow("snake"));
document.getElementById("launch-connect4")?.addEventListener("click", () => openGameWindow("connect4"));
document.getElementById("launch-wordattack")?.addEventListener("click", () => openGameWindow("wordattack"));

// =============================
// SETTINGS WINDOW
// =============================

function openSettingsWindow() {
  launchApp("settings");
}

document.getElementById("start-settings-btn")?.addEventListener("click", openSettingsWindow);
document.getElementById("desktop-settings-btn")?.addEventListener("click", openSettingsWindow);

// Sidebar category switching (only "Appearance" has real content in this
// demo; other categories just show a friendly toast).
document.querySelectorAll(".settings-nav-item").forEach(item => {

  item.addEventListener("click", () => {

    document.querySelectorAll(".settings-nav-item").forEach(i => i.classList.remove("active"));
    item.classList.add("active");

    if (item.dataset.pane !== "appearance") {
      showToast(`${item.textContent.trim()} settings coming soon`);
    }

  });

});

// Appearance (Auto / Light / Dark) selection — propagates to global AF-OS chrome
const APPEARANCE_STORAGE_KEY = "mrFernandoOS.appearance";
const appearanceMediaQuery = typeof window.matchMedia === "function"
  ? window.matchMedia("(prefers-color-scheme: dark)")
  : null;
let currentAppearanceMode = "dark";

function resolveAppearanceTheme(mode) {
  if (mode === "auto") {
    return appearanceMediaQuery && !appearanceMediaQuery.matches ? "light" : "dark";
  }
  return mode === "light" ? "light" : "dark";
}

function applyAppearanceMode(mode, persist = true) {
  const validMode = (mode === "light" || mode === "dark" || mode === "auto") ? mode : "dark";
  currentAppearanceMode = validMode;

  const resolvedTheme = resolveAppearanceTheme(validMode);
  document.body.dataset.theme = resolvedTheme;
  document.body.dataset.appearanceMode = validMode;

  document.querySelectorAll(".appearance-option").forEach(option => {
    option.classList.toggle("active", option.dataset.theme === validMode);
  });

  if (persist) {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, validMode);
    } catch (_) { }
  }
}

document.querySelectorAll(".appearance-option").forEach(option => {

  option.addEventListener("click", () => {

    const theme = option.dataset.theme;
    applyAppearanceMode(theme, true);
    showToast(`Appearance set to ${theme.charAt(0).toUpperCase() + theme.slice(1)}`);

  });

});

if (appearanceMediaQuery) {
  const onSystemSchemeChange = () => {
    if (currentAppearanceMode === "auto") {
      applyAppearanceMode("auto", false);
    }
  };
  if (typeof appearanceMediaQuery.addEventListener === "function") {
    appearanceMediaQuery.addEventListener("change", onSystemSchemeChange);
  } else if (typeof appearanceMediaQuery.addListener === "function") {
    appearanceMediaQuery.addListener(onSystemSchemeChange);
  }
}

(function initAppearanceMode() {
  let saved = null;
  try {
    saved = localStorage.getItem(APPEARANCE_STORAGE_KEY);
  } catch (_) { }
  const initialMode = (saved === "light" || saved === "dark" || saved === "auto") ? saved : "dark";
  applyAppearanceMode(initialMode, false);
})();

// Accent color swatches — updates the OS accent color live via CSS variables
function hexToRgbString(hex) {

  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);

  return `${r}, ${g}, ${b}`;

}

document.querySelectorAll(".accent-swatch").forEach(swatch => {

  swatch.addEventListener("click", () => {

    document.querySelectorAll(".accent-swatch").forEach(s => s.classList.remove("active"));
    swatch.classList.add("active");

    const color = swatch.dataset.color;

    if (color && color !== "multicolor") {
      document.documentElement.style.setProperty("--accent", color);
      document.documentElement.style.setProperty("--accent-rgb", hexToRgbString(color));
    }

  });

});

// Toggle switches just give feedback in this demo
document.querySelectorAll(".settings-toggle-row .switch input").forEach(toggle => {

  toggle.addEventListener("change", () => {
    showToast(toggle.checked ? "Enabled" : "Disabled");
  });

});

// =============================
// START MENU POWER ACTIONS (Shut Down / Restart)
// =============================

const startPowerBtn = document.getElementById("start-power-btn");
const powerMenu = document.getElementById("power-menu");
const powerScreen = document.getElementById("power-screen");
const powerMenuItems = powerMenu ? Array.from(powerMenu.querySelectorAll(".power-menu-item")) : [];

const POWER_ROUTES = {
  shutdown: "../../boot-menu.html",
  restart: "boot.html"
};

const SHUTDOWN_DELAY_MS = 2400;
const RESTART_BLACK_DELAY_MS = 3800;

let powerTransitionActive = false;
let powerRedirectTimer = null;

function isPowerTransitionActive() {
  return powerTransitionActive;
}

function positionPowerMenu() {
  if (!startPowerBtn || !powerMenu) return;

  const btnRect = startPowerBtn.getBoundingClientRect();
  const menuWidth = powerMenu.offsetWidth || 152;
  const menuHeight = powerMenu.offsetHeight || 88;
  const padding = 8;

  let left = btnRect.right - menuWidth;
  left = Math.max(padding, Math.min(left, window.innerWidth - menuWidth - padding));

  let top = btnRect.top - menuHeight - 8;
  if (top < padding) {
    top = Math.min(window.innerHeight - menuHeight - padding, btnRect.bottom + 8);
  }

  powerMenu.style.left = Math.round(left) + "px";
  powerMenu.style.top = Math.round(top) + "px";
}

function openPowerMenu() {
  if (!powerMenu || !startPowerBtn || powerTransitionActive) return;

  positionPowerMenu();
  powerMenu.classList.add("open");
  powerMenu.setAttribute("aria-hidden", "false");
  startPowerBtn.setAttribute("aria-expanded", "true");
}

function closePowerMenu() {
  if (!powerMenu || !startPowerBtn) return;

  powerMenu.classList.remove("open");
  powerMenu.setAttribute("aria-hidden", "true");
  startPowerBtn.setAttribute("aria-expanded", "false");
}

function triggerPowerAction(action) {
  if (powerTransitionActive) return;

  const destination = POWER_ROUTES[action];
  if (!destination || !powerScreen) return;

  powerTransitionActive = true;

  if (startPowerBtn) startPowerBtn.disabled = true;
  powerMenuItems.forEach(item => {
    item.disabled = true;
  });

  closePowerMenu();
  startMenu.classList.remove("open");

  if (powerRedirectTimer !== null) {
    clearTimeout(powerRedirectTimer);
    powerRedirectTimer = null;
  }

  powerScreen.classList.remove("hidden", "visible", "is-black");
  powerScreen.setAttribute("aria-hidden", "false");

  if (action === "restart") {
    powerScreen.classList.add("is-black");
    powerRedirectTimer = setTimeout(() => {
      window.location.href = destination;
    }, RESTART_BLACK_DELAY_MS);
  } else {
    requestAnimationFrame(() => {
      powerScreen.classList.add("visible");
    });
    powerRedirectTimer = setTimeout(() => {
      window.location.href = destination;
    }, SHUTDOWN_DELAY_MS);
  }
}

if (startPowerBtn && powerMenu) {
  startPowerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (powerTransitionActive) return;

    if (powerMenu.classList.contains("open")) {
      closePowerMenu();
    } else {
      openPowerMenu();
    }
  });

  powerMenu.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  powerMenuItems.forEach(item => {
    item.addEventListener("click", () => {
      const action = item.dataset.powerAction;
      if (action) triggerPowerAction(action);
    });
  });

  window.addEventListener("resize", () => {
    if (powerMenu.classList.contains("open")) {
      positionPowerMenu();
    }
  });
}

window.addEventListener("pageshow", (e) => {
  if (!e.persisted) return;

  if (powerRedirectTimer !== null) {
    clearTimeout(powerRedirectTimer);
    powerRedirectTimer = null;
  }

  powerTransitionActive = false;
  if (startPowerBtn) startPowerBtn.disabled = false;
  powerMenuItems.forEach(item => {
    item.disabled = false;
  });

  if (powerScreen) {
    powerScreen.classList.add("hidden");
    powerScreen.classList.remove("visible", "is-black");
    powerScreen.setAttribute("aria-hidden", "true");
  }
});