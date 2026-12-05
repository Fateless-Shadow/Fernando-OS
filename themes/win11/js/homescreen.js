// =============================
// WINDOW SYSTEM
// =============================

// =============================
// UNIFIED NOTIFICATION & ERROR SYSTEM
// =============================

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const afosNotificationStore = [];
let afosNotifSeq = 0;

function formatNotificationTime(date) {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function emitNotificationsChanged() {
  if (typeof document !== "undefined" && typeof CustomEvent === "function") {
    document.dispatchEvent(new CustomEvent("afos:notifications-change", {
      detail: { items: afosNotificationStore.map(n => ({ ...n })) }
    }));
  }
}

function notifyUser(messageOrOpts, duration = 3000) {
  const opts = typeof messageOrOpts === "string"
    ? { message: messageOrOpts, duration }
    : (messageOrOpts || {});

  const title = opts.title ? String(opts.title) : "";
  const message = opts.message !== undefined ? String(opts.message) : "";
  const type = opts.type === "error" ? "error" : "info";
  const lifeMs = typeof opts.duration === "number" ? opts.duration : duration;
  const shouldLog = Boolean(opts.log || type === "error" || title);

  if (shouldLog) {
    afosNotificationStore.unshift({
      id: ++afosNotifSeq,
      title: title || (type === "error" ? "AF-OS Error" : "AF-OS Notice"),
      message,
      type,
      unread: true,
      timestamp: formatNotificationTime(new Date())
    });
    if (afosNotificationStore.length > 25) afosNotificationStore.length = 25;
    emitNotificationsChanged();
  }

  const container = document.getElementById("toast-container");
  if (!container) return null;

  const toast = document.createElement("div");
  toast.className = "toast" + (type === "error" ? " is-error" : "");
  toast.setAttribute("role", "status");

  const body = document.createElement("div");
  body.className = "toast-body";
  if (title) {
    const titleEl = document.createElement("div");
    titleEl.className = "toast-title";
    titleEl.textContent = title;
    body.appendChild(titleEl);
  }
  const msgEl = document.createElement("div");
  msgEl.className = "toast-message";
  msgEl.textContent = message;
  body.appendChild(msgEl);
  toast.appendChild(body);

  const dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.className = "toast-close";
  dismissBtn.setAttribute("aria-label", "Dismiss notification");
  dismissBtn.textContent = "×";
  toast.appendChild(dismissBtn);

  const closeToast = () => {
    toast.classList.remove("toast-show");
    toast.classList.add("toast-hide");
    setTimeout(() => toast.remove(), 220);
  };
  dismissBtn.addEventListener("click", closeToast);

  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("toast-show"));

  const timer = setTimeout(closeToast, lifeMs);
  dismissBtn.addEventListener("click", () => clearTimeout(timer), { once: true });
  return toast;
}

function showToast(message, duration = 3000) {
  return notifyUser(message, duration);
}

window.afosNotifications = Object.freeze({
  notify: notifyUser,
  toast: showToast,
  error: (title, message) => notifyUser({ title, message, type: "error", duration: 4200, log: true }),
  getAll: () => afosNotificationStore.map(n => ({ ...n })),
  getUnreadCount: () => afosNotificationStore.filter(n => n.unread).length,
  markAllRead: () => {
    let changed = false;
    afosNotificationStore.forEach(n => {
      if (n.unread) { n.unread = false; changed = true; }
    });
    if (changed) emitNotificationsChanged();
  },
  dismiss: (id) => {
    const idx = afosNotificationStore.findIndex(n => n.id === id);
    if (idx !== -1) {
      afosNotificationStore.splice(idx, 1);
      emitNotificationsChanged();
    }
  },
  clearAll: () => {
    afosNotificationStore.length = 0;
    emitNotificationsChanged();
  }
});

window.afosErrorSystem = Object.freeze({
  report: (source, message, recoverableHint = "") => {
    const fullMsg = recoverableHint ? `${message} (${recoverableHint})` : message;
    window.afosNotifications.error(source || "AF-OS Error", fullMsg);
    return { ok: false, source, message: fullMsg };
  }
});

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
let powerTransitionActive = false;
let powerRedirectTimer = null;
let desktopLocked = false;
let sleepActive = false;
let lockedPreFocusWinId = null;
let activeWindowInteractionCancel = null;
let showDesktopActive = false;
let showDesktopSavedIds = [];
let restoringFromShowDesktop = false;

function isPowerTransitionActive() {
  return powerTransitionActive;
}

function isDesktopLocked() {
  return desktopLocked;
}

function isSleepActive() {
  return sleepActive;
}

function isShellBlocked() {
  return powerTransitionActive || desktopLocked || sleepActive;
}

function invalidateShowDesktopSnapshot() {
  showDesktopActive = false;
  showDesktopSavedIds = [];
}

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
  if (isShellBlocked()) return null;
  const entry = getAppEntry(idOrWindowId);
  if (entry && entry.launchable === false) return null;

  const windowId = entry ? entry.windowId : idOrWindowId;
  const win = windowId ? document.getElementById(windowId) : null;
  if (!win) return null;

  invalidateShowDesktopSnapshot();
  if (typeof switcherActive !== "undefined" && switcherActive && typeof closeSwitcher === "function") {
    closeSwitcher(false);
  }
  const explorerCtxMenu = document.getElementById("explorer-context-menu");
  if (explorerCtxMenu) explorerCtxMenu.classList.add("hidden");

  const desktopCtxMenu = document.getElementById("desktop-menu");
  if (desktopCtxMenu) desktopCtxMenu.style.display = "none";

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

  mountManagedIframes(win);

  if (entry && entry.projectTitle) {
    focusPortfolioProjectCard(entry.projectTitle);
  }

  if (entry) {
    recordRecentApp(entry.id);
  }

  document.dispatchEvent(new CustomEvent("afos:window-opened", { detail: { windowId: win.id, appId: entry ? entry.id : win.id } }));

  closeStartMenu();
  return win;
}

let selectedSearchIndex = -1;
let currentFilteredApps = [];

function openStartMenu() {
  if (!startMenu || isShellBlocked()) return;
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
  const projectList = typeof afosProjects !== "undefined" && Array.isArray(afosProjects) ? afosProjects : [];
  list.forEach(app => {
    const label = (app.name || app.title || "").toLowerCase();
    const catLabel = formatStartCategoryLabel(app).toLowerCase();
    const linkedProj = app.projectTitle
      ? projectList.find(p => p.name === app.projectTitle || p.appId === app.id)
      : (app.id === "projects" ? projectList[0] : null);
    const projMeta = linkedProj
      ? `${linkedProj.description || ""} ${(linkedProj.tech || []).join(" ")} ${linkedProj.sourceFileId || ""}`
      : "";
    const haystack = [label, app.category || "", catLabel, app.type || "", ...(app.keywords || []), projMeta]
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

// Desktop icon click, drag-reposition, persistence & arrangement
const DESKTOP_ICONS_STORAGE_KEY = "mrFernandoOS.desktopIcons";
const desktopIconEls = Array.from(document.querySelectorAll(".icon-column .icon"));

function loadSavedDesktopIconPositions() {
  try {
    const raw = localStorage.getItem(DESKTOP_ICONS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveDesktopIconPositions(map) {
  try {
    localStorage.setItem(DESKTOP_ICONS_STORAGE_KEY, JSON.stringify(map));
  } catch (_) { }
}

function clampDesktopIconPos(icon, left, top) {
  const usable = getUsableDesktopRect();
  const iconW = icon.offsetWidth || 84;
  const iconH = icon.offsetHeight || 96;
  const minLeft = 8;
  const maxLeft = Math.max(minLeft, usable.width - iconW - 8);
  const minTop = usable.top + 8;
  const maxTop = Math.max(minTop, usable.top + usable.height - iconH - 78);
  return {
    left: Math.round(clamp(left, minLeft, maxLeft)),
    top: Math.round(clamp(top, minTop, maxTop))
  };
}

function applySavedDesktopIconPositions() {
  const saved = loadSavedDesktopIconPositions();
  desktopIconEls.forEach(icon => {
    const id = icon.dataset.app || icon.dataset.window;
    const pos = id ? saved[id] : null;
    if (pos && typeof pos.left === "number" && typeof pos.top === "number") {
      const clamped = clampDesktopIconPos(icon, pos.left, pos.top);
      icon.classList.add("is-custom-pos");
      icon.style.left = clamped.left + "px";
      icon.style.top = clamped.top + "px";
    } else {
      icon.classList.remove("is-custom-pos");
      icon.style.left = "";
      icon.style.top = "";
    }
  });
}

function arrangeDesktopIcons() {
  try { localStorage.removeItem(DESKTOP_ICONS_STORAGE_KEY); } catch (_) { }
  desktopIconEls.forEach(icon => {
    icon.classList.remove("is-custom-pos", "is-selected");
    icon.style.left = "";
    icon.style.top = "";
  });
  showToast({ title: "Desktop", message: "Desktop icons arranged", log: false });
}

function selectAllDesktopIcons() {
  desktopIconEls.forEach(icon => icon.classList.add("is-selected"));
}

function clearDesktopIconSelection() {
  desktopIconEls.forEach(icon => icon.classList.remove("is-selected"));
}

function refreshDesktop() {
  const d = document.querySelector(".desktop");
  if (d) {
    d.classList.add("is-refreshing");
    setTimeout(() => d.classList.remove("is-refreshing"), 180);
  }
  applySavedDesktopIconPositions();
  updateClock();
}

applySavedDesktopIconPositions();
window.addEventListener("resize", applySavedDesktopIconPositions);

desktopIconEls.forEach(icon => {
  const appOrWindowId = icon.dataset.app || icon.dataset.window;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let moved = false;
  let suppressClick = false;

  icon.addEventListener("pointerdown", (e) => {
    if (isShellBlocked() || (e.pointerType === "mouse" && e.button !== 0)) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    const rect = icon.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    moved = false;
    try { icon.setPointerCapture(e.pointerId); } catch (_) { }
  });

  icon.addEventListener("pointermove", (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    suppressClick = true;
    const clamped = clampDesktopIconPos(icon, startLeft + dx, startTop + dy);
    icon.classList.add("is-custom-pos", "is-selected");
    icon.style.left = clamped.left + "px";
    icon.style.top = clamped.top + "px";
  });

  const endIconDrag = (e) => {
    if (pointerId === null || (e && e.pointerId !== undefined && e.pointerId !== pointerId)) return;
    const cap = pointerId;
    pointerId = null;
    if (icon.hasPointerCapture && icon.hasPointerCapture(cap)) {
      try { icon.releasePointerCapture(cap); } catch (_) { }
    }
    if (moved) {
      const saved = loadSavedDesktopIconPositions();
      saved[appOrWindowId] = {
        left: parseInt(icon.style.left || "0", 10),
        top: parseInt(icon.style.top || "0", 10)
      };
      saveDesktopIconPositions(saved);
    }
  };

  icon.addEventListener("pointerup", endIconDrag);
  icon.addEventListener("pointercancel", endIconDrag);

  icon.addEventListener("click", (e) => {
    e.stopPropagation();
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (!e.ctrlKey) clearDesktopIconSelection();
    icon.classList.add("is-selected");
    launchApp(appOrWindowId);
  });
});

document.querySelector(".desktop")?.addEventListener("click", (e) => {
  if (!e.target.closest(".icon")) {
    clearDesktopIconSelection();
  }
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
    const desktopEl = document.querySelector(".desktop");
    if (desktopEl) {
      if (!desktopEl.hasAttribute("tabindex")) desktopEl.setAttribute("tabindex", "-1");
      if (document.activeElement && document.activeElement.closest(".window")) {
        desktopEl.focus({ preventScroll: true });
      }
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

  if (
    isShellBlocked() ||
    !win ||
    win.classList.contains("hidden") ||
    windowState[win.id] === "closing" ||
    windowState[win.id] === "minimized"
  ) {
    return;
  }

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
  if (!restoringFromShowDesktop) {
    invalidateShowDesktopSnapshot();
  }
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

function mountManagedIframes(win) {
  if (!win) return;
  win.querySelectorAll("iframe.afos-managed-iframe[data-src]").forEach(frame => {
    const targetSrc = frame.dataset.src;
    if (!targetSrc) return;
    if (!frame.getAttribute("src") || frame.getAttribute("src") === "about:blank") {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        showManagedFrameFallback(frame, "Offline: external preview unavailable.");
        return;
      }
      showManagedFrameLoading(frame, true);
      frame.src = targetSrc;
    }
  });
}

function unmountManagedIframes(win) {
  if (!win) return;
  win.querySelectorAll("iframe.afos-managed-iframe[data-src]").forEach(frame => {
    if (frame._loadTimer) {
      clearTimeout(frame._loadTimer);
      frame._loadTimer = null;
    }
    showManagedFrameLoading(frame, false);
    const errEl = frame.parentElement?.querySelector(".afos-frame-fallback");
    if (errEl) errEl.remove();
    frame.src = "about:blank";
  });
}

function showManagedFrameLoading(frame, show) {
  const host = frame?.parentElement;
  if (!host) return;
  let loader = host.querySelector(".afos-frame-loader");
  if (show) {
    if (!loader) {
      loader = document.createElement("div");
      loader.className = "afos-frame-loader";
      loader.setAttribute("role", "status");
      loader.textContent = "Loading live project...";
      host.appendChild(loader);
    }
    if (frame._loadTimer) clearTimeout(frame._loadTimer);
    frame._loadTimer = setTimeout(() => {
      if (host.querySelector(".afos-frame-loader")) {
        showManagedFrameLoading(frame, false);
      }
    }, 10000);
  } else if (loader) {
    loader.remove();
  }
}

function showManagedFrameFallback(frame, reason) {
  const host = frame?.parentElement;
  if (!host) return;
  showManagedFrameLoading(frame, false);
  let fallback = host.querySelector(".afos-frame-fallback");
  if (!fallback) {
    fallback = document.createElement("div");
    fallback.className = "afos-frame-fallback";
    const msg = document.createElement("div");
    msg.textContent = reason || "Unable to load embedded preview.";
    const actions = document.createElement("div");
    actions.className = "afos-frame-fallback-actions";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "afos-inline-btn is-primary";
    retry.textContent = "Retry";
    retry.addEventListener("click", () => {
      fallback.remove();
      showManagedFrameLoading(frame, true);
      frame.src = frame.dataset.src || "about:blank";
    });
    const ext = document.createElement("a");
    ext.className = "afos-inline-btn";
    ext.href = frame.dataset.src || "#";
    ext.target = "_blank";
    ext.rel = "noopener noreferrer";
    ext.textContent = "Open Externally";
    actions.append(retry, ext);
    fallback.append(msg, actions);
    host.appendChild(fallback);
  }
}

document.querySelectorAll("iframe.afos-managed-iframe[data-src]").forEach(frame => {
  frame.addEventListener("load", () => {
    if (frame._loadTimer) {
      clearTimeout(frame._loadTimer);
      frame._loadTimer = null;
    }
    showManagedFrameLoading(frame, false);
  });
  frame.addEventListener("error", () => {
    showManagedFrameFallback(frame, "External preview could not be loaded.");
  });
});

function closeWindow(win) {
  if (!win) return;
  const id = win.id;
  const wasMaxOrSnapped = win.classList.contains("maximized") || Boolean(windowSnap[id]);

  setWindowState(win, "closing");
  win.classList.add("hidden");
  win.classList.remove("minimizing", "maximized", "snapped", "window-active");
  win.style.transform = "";
  win.style.opacity = "";

  unmountManagedIframes(win);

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
// FIXED BOTTOM-CENTER APPLICATION DOCK (5 permanent AF-OS icons)
// =============================

const FIXED_DOCK_APP_IDS = Object.freeze(["click-to-grow", "about", "terminal", "files", "settings"]);
const appDockEl = document.getElementById("afos-app-dock");
const appDockItemsEl = document.getElementById("afos-app-dock-items");
const appDockTooltipEl = document.getElementById("afos-dock-tooltip");
let activeDockTooltipBtn = null;

function showDockTooltip(btn) {
  if (!appDockTooltipEl || !appDockEl || !btn || isShellBlocked()) return;
  const appName = btn.dataset.appName || btn.getAttribute("aria-label") || "";
  if (!appName) return;

  activeDockTooltipBtn = btn;
  appDockTooltipEl.textContent = appName;
  appDockTooltipEl.classList.remove("hidden");
  appDockTooltipEl.classList.add("is-visible");
  appDockTooltipEl.setAttribute("aria-hidden", "false");

  const dockRect = appDockEl.getBoundingClientRect ? appDockEl.getBoundingClientRect() : null;
  const btnRect = btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
  if (dockRect && btnRect && dockRect.width > 0) {
    const centerLeft = (btnRect.left + btnRect.width / 2) - dockRect.left;
    appDockTooltipEl.style.left = Math.round(centerLeft) + "px";
  }
}

function hideDockTooltip(btn = null) {
  if (!appDockTooltipEl) return;
  if (btn && activeDockTooltipBtn && activeDockTooltipBtn !== btn) return;
  activeDockTooltipBtn = null;
  appDockTooltipEl.classList.remove("is-visible");
  appDockTooltipEl.classList.add("hidden");
  appDockTooltipEl.setAttribute("aria-hidden", "true");
}

function updateDockButtonVisuals(btn, appMeta, state) {
  const appName = appMeta.name || appMeta.title || state.name;

  btn.classList.toggle("is-closed", !state.open);
  btn.classList.toggle("is-running", state.open);
  btn.classList.toggle("is-active", state.open && state.focused);
  btn.classList.toggle("is-minimized", state.open && state.minimized);
  btn.classList.toggle("is-inactive", state.open && !state.focused && !state.minimized);
  btn.dataset.appState = state.lifecycle;
  btn.dataset.appName = appName;

  if (state.open && state.focused) {
    btn.setAttribute("aria-current", "true");
  } else {
    btn.removeAttribute("aria-current");
  }

  btn.removeAttribute("title");
  btn.setAttribute("aria-label", appName);

  if (activeDockTooltipBtn === btn) {
    showDockTooltip(btn);
  }
}

function createDockButton(appMeta, state) {
  const appName = appMeta.name || appMeta.title || state.name;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afos-dock-item";
  btn.dataset.appId = state.id;
  btn.dataset.window = state.windowId;
  btn.dataset.appName = appName;
  btn.setAttribute("role", "listitem");

  if (appMeta.icon) {
    const img = document.createElement("img");
    img.src = appMeta.icon;
    img.alt = "";
    img.className = "afos-dock-item__icon";
    btn.appendChild(img);
  }

  const pip = document.createElement("span");
  pip.className = "afos-dock-item__pip";
  pip.setAttribute("aria-hidden", "true");
  btn.appendChild(pip);

  btn.addEventListener("pointerenter", () => showDockTooltip(btn));
  btn.addEventListener("pointerleave", () => hideDockTooltip(btn));
  btn.addEventListener("focus", () => showDockTooltip(btn));
  btn.addEventListener("blur", () => hideDockTooltip(btn));

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (isShellBlocked()) return;
    closeStartMenu();
    if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
      window.afosSystemBar.closeAllPopups(true);
    }

    const liveState = afosAppManager.getAppState(state.id);
    if (!liveState.open) {
      afosAppManager.launchApp(state.id);
      return;
    }

    afosAppManager.focusApp(state.id);
  });

  updateDockButtonVisuals(btn, appMeta, state);
  return btn;
}

function renderAppDock() {
  if (!appDockEl || !appDockItemsEl) return;

  const existingById = new Map();
  Array.from(appDockItemsEl.querySelectorAll(".afos-dock-item")).forEach(btn => {
    existingById.set(btn.dataset.appId, btn);
  });

  const desiredButtons = [];
  FIXED_DOCK_APP_IDS.forEach(appId => {
    const appMeta = afosAppManager.getApp(appId);
    if (!appMeta) return;
    const state = afosAppManager.getAppState(appId);

    let btn = existingById.get(appId);
    if (!btn) {
      btn = createDockButton(appMeta, state);
    } else {
      updateDockButtonVisuals(btn, appMeta, state);
    }
    desiredButtons.push(btn);
  });

  const currentChildren = Array.from(appDockItemsEl.children);
  const changed =
    currentChildren.length !== desiredButtons.length ||
    desiredButtons.some((btn, idx) => currentChildren[idx] !== btn);

  if (changed) {
    appDockItemsEl.innerHTML = "";
    desiredButtons.forEach(btn => appDockItemsEl.appendChild(btn));
  }

  appDockEl.classList.remove("is-empty");
  appDockEl.setAttribute("aria-hidden", "false");
}

document.addEventListener("afos:app-state-change", renderAppDock);
renderAppDock();

window.afosAppDock = Object.freeze({
  FIXED_APP_IDS: FIXED_DOCK_APP_IDS,
  render: renderAppDock
});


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
  let preDragSnapshot = null;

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

  function cancelDrag() {
    if (!dragging && !pendingDrag) return false;
    const snapShot = preDragSnapshot;
    const capturedId = activePointerId;
    activePointerId = null;
    pendingDrag = false;
    isMaximizedOrSnappedDrag = false;
    dragging = false;
    preDragSnapshot = null;
    activeSnapZone = null;
    if (activeWindowInteractionCancel === cancelDrag) {
      activeWindowInteractionCancel = null;
    }

    if (capturedId !== null && header.hasPointerCapture && header.hasPointerCapture(capturedId)) {
      try {
        header.releasePointerCapture(capturedId);
      } catch (_) { }
    }

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    hideSnapPreview();
    win.style.transform = "";
    pendingDx = 0;
    pendingDy = 0;
    lastAppliedDx = NaN;
    lastAppliedDy = NaN;
    win.classList.remove("dragging");
    document.body.classList.remove("window-dragging");

    if (snapShot) {
      win.style.left = snapShot.left;
      win.style.top = snapShot.top;
      win.style.width = snapShot.width;
      win.style.height = snapShot.height;
      win.classList.toggle("maximized", snapShot.maximized);
      win.classList.toggle("snapped", snapShot.snapped);
      if (snapShot.snapZone) {
        windowSnap[win.id] = snapShot.snapZone;
      } else {
        delete windowSnap[win.id];
      }
      setWindowState(win, snapShot.maximized ? "maximized" : "normal");
      if (!snapShot.restoredFlag) {
        delete userRestoredInSession[win.id];
      }
      updateMaxButtonLabel(win);
    }

    return true;
  }

  function beginDrag(e) {

    preDragSnapshot = {
      left: win.style.left,
      top: win.style.top,
      width: win.style.width,
      height: win.style.height,
      maximized: win.classList.contains("maximized"),
      snapped: win.classList.contains("snapped"),
      snapZone: windowSnap[win.id] || null,
      restoredFlag: Boolean(userRestoredInSession[win.id])
    };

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
    activeWindowInteractionCancel = cancelDrag;

  }

  function dragEnd(e) {

    if (activePointerId === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

    const capturedId = activePointerId;
    activePointerId = null;
    pendingDrag = false;
    isMaximizedOrSnappedDrag = false;
    preDragSnapshot = null;
    if (activeWindowInteractionCancel === cancelDrag) {
      activeWindowInteractionCancel = null;
    }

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
      if (activeWindowInteractionCancel === cancelResize) {
        activeWindowInteractionCancel = null;
      }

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

    function cancelResize() {
      if (!resizing) return false;
      const capturedId = activePointerId;
      activePointerId = null;
      resizing = false;
      pendingRect = null;
      if (activeWindowInteractionCancel === cancelResize) {
        activeWindowInteractionCancel = null;
      }

      if (capturedId !== null && handle.hasPointerCapture && handle.hasPointerCapture(capturedId)) {
        try {
          handle.releasePointerCapture(capturedId);
        } catch (_) { }
      }

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      win.style.left = startLeft + "px";
      win.style.top = startTop + "px";
      win.style.width = startWidth + "px";
      win.style.height = startHeight + "px";
      win.classList.remove("resizing");
      document.body.classList.remove("window-dragging");
      return true;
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
      activeWindowInteractionCancel = cancelResize;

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

const cmdHistory = [];
let cmdHistoryIdx = -1;

function print(text) {
  if (!cmdOutput) return;

  const line = document.createElement("div");
  line.textContent = text;

  cmdOutput.appendChild(line);

  cmdOutput.scrollTop = cmdOutput.scrollHeight;

}

function handleCommand(cmd) {

  const raw = cmd.trim();
  const c = raw.toLowerCase();
  const parts = raw.split(/\s+/);
  const verb = (parts[0] || "").toLowerCase();
  const arg = parts.slice(1).join(" ").trim();
  const prof = typeof afosProfile !== "undefined" ? afosProfile : null;
  const projList = typeof afosProjects !== "undefined" ? afosProjects : [];

  if (c === "help") {
    print("AF-OS Portfolio Terminal Commands:");
    print("  help             - Show available commands");
    print("  about            - About developer & AF-OS");
    print("  projects         - List portfolio projects");
    print("  open <target>    - Open app/project (files, settings, calculator, notepad, sysinfo, viewer, github, projects)");
    print("  github           - Show GitHub repositories info");
    print("  contact          - Show contact links & email");
    print("  system           - Show AF-OS runtime & window state");
    print("  date / time      - Show current local date or time");
    print("  clear            - Clear terminal output");
    return;
  }

  if (c === "clear") {
    cmdOutput.innerHTML = "";
    return;
  }

  if (c === "about" || c === "about creator") {
    if (prof) {
      print(`${prof.name} — ${prof.role}`);
      print(`Location: ${prof.location}`);
      print(prof.bio);
      print(`Tech: ${prof.skills.join(", ")}`);
    }
    return;
  }

  if (c === "about this project") {
    print("AF-OS (Mr.Fernando OS) — Web Desktop Environment");
    print(prof ? `Stack: ${prof.stack}` : "Stack: HTML5, CSS3, Vanilla JavaScript");
    return;
  }

  if (c === "projects") {
    if (projList.length === 0) {
      print("No portfolio projects registered.");
      return;
    }
    projList.forEach((p, idx) => {
      print(`${idx + 1}. ${p.name} [${p.categoryLabel}] — ${p.tech.join(", ")}`);
    });
    print("Tip: run 'open viewer' or 'open projects' to explore interactively.");
    return;
  }

  if (c === "github") {
    print(`GitHub: https://github.com/${prof ? prof.githubUser : "andrew-fernando-15"}`);
    projList.forEach(p => print(`  - ${p.repoName}: ${p.repoUrl}`));
    print("Tip: run 'open github' to open the GitHub app.");
    return;
  }

  if (c === "contact") {
    print(`Email:    ${prof ? prof.email : "andrewafdo@gmail.com"}`);
    print(`GitHub:   https://github.com/${prof ? prof.githubUser : "andrew-fernando-15"}`);
    print(`LinkedIn: https://www.${prof ? prof.linkedinHandle : "linkedin.com/in/andrew-fernando"}`);
    return;
  }

  if (c === "system") {
    const openCount = window.afosAppManager ? window.afosAppManager.getRunningApps().length : 0;
    print(`OS: ${prof ? prof.version : "AF-OS 1.0"}`);
    print(`Theme: ${document.body.dataset.appearanceMode || "dark"} (${document.body.dataset.theme || "dark"})`);
    print(`Viewport: ${window.innerWidth}x${window.innerHeight}`);
    print(`Open apps: ${openCount}`);
    return;
  }

  if (c === "date") {
    print(new Date().toLocaleDateString());
    return;
  }

  if (c === "time") {
    print(new Date().toLocaleTimeString());
    return;
  }

  if (c === "open portfolio") {
    launchApp("projects");
    print("Opening Projects...");
    return;
  }

  if (verb === "open" && arg) {
    const q = arg.toLowerCase();
    const aliasMap = {
      calc: "calculator",
      files: "files",
      explorer: "files",
      drive: "files",
      settings: "settings",
      notepad: "notepad",
      notes: "notepad",
      sysinfo: "sysinfo",
      system: "sysinfo",
      info: "sysinfo",
      viewer: "viewer",
      browser: "viewer",
      readme: "readme-viewer",
      about: "about",
      github: "github",
      linkedin: "linkedin",
      instagram: "instagram",
      projects: "projects",
      portfolio: "projects",
      games: "games",
      help: "help"
    };
    const mapped = aliasMap[q] || q;
    const win = launchApp(mapped);
    if (win) {
      print(`Launched: ${mapped}`);
      return;
    }
    const matchedProj = projList.find(p => p.id === q || p.name.toLowerCase().includes(q));
    if (matchedProj && window.afosPortfolioApps) {
      window.afosPortfolioApps.openProjectInViewer(matchedProj.id);
      print(`Opening project preview: ${matchedProj.name}`);
      return;
    }
    print(`Unknown target '${arg}'. Try 'projects' or 'help'.`);
    return;
  }

  print(`Unknown command '${raw}'. Type 'help' for available commands.`);
}

if (cmdInput) {

  cmdInput.addEventListener("keydown", function (e) {

    if (e.key === "ArrowUp") {
      if (cmdHistory.length > 0) {
        e.preventDefault();
        if (cmdHistoryIdx === -1) cmdHistoryIdx = cmdHistory.length - 1;
        else if (cmdHistoryIdx > 0) cmdHistoryIdx--;
        this.value = cmdHistory[cmdHistoryIdx] || "";
      }
      return;
    }

    if (e.key === "ArrowDown") {
      if (cmdHistory.length > 0 && cmdHistoryIdx !== -1) {
        e.preventDefault();
        cmdHistoryIdx++;
        if (cmdHistoryIdx >= cmdHistory.length) {
          cmdHistoryIdx = -1;
          this.value = "";
        } else {
          this.value = cmdHistory[cmdHistoryIdx] || "";
        }
      }
      return;
    }

    if (e.key === "Enter") {

      const command = this.value.trim();

      if (command === "") return;

      cmdHistory.push(command);
      if (cmdHistory.length > 50) cmdHistory.shift();
      cmdHistoryIdx = -1;

      const space = document.createElement("div");
      space.innerHTML = "&nbsp;";
      cmdOutput.appendChild(space);

      const cmdLine = document.createElement("div");
      const promptSpan = document.createElement("span");
      promptSpan.style.color = "#0f0";
      promptSpan.textContent = "C:\\> ";
      const cmdText = document.createTextNode(command);
      cmdLine.append(promptSpan, cmdText);
      cmdOutput.appendChild(cmdLine);

      handleCommand(command);

      this.value = "";

    }

  });

}

if (cmdOutput) {

  print("AF-OS Portfolio Terminal");
  print("Type 'help' for commands.");

}

// =============================
// WALLPAPER (static, chosen from Settings)
// =============================

// wallpapers array now lives in js/config.js
const WALLPAPER_STORAGE_KEY = "mrFernandoOS.wallpaper";

// The wallpaper actually shown on the desktop right now (ignore stale missing paths).
const savedWallpaper = localStorage.getItem(WALLPAPER_STORAGE_KEY);
let currentWallpaper = (savedWallpaper && wallpapers.includes(savedWallpaper)) ? savedWallpaper : wallpapers[0];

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

function hideDesktopContextMenu() {
  if (!menu) return;
  menu.style.display = "none";
  menu.setAttribute("aria-hidden", "true");
}

if (desktop && menu) {

  desktop.addEventListener("contextmenu", (e) => {
    if (isShellBlocked() || e.target.closest(".window, #start-menu, #afos-system-bar, #afos-app-dock, #afos-snow-sweeper")) {
      return;
    }

    e.preventDefault();
    if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
      window.afosSystemBar.closeAllPopups(true);
    }
    if (startMenu) closeStartMenu();

    menu.style.display = "block";
    menu.setAttribute("aria-hidden", "false");

    const usable = getUsableDesktopRect();
    const menuW = menu.offsetWidth || 200;
    const menuH = menu.offsetHeight || 220;
    const left = clamp(e.clientX, 8, Math.max(8, usable.width - menuW - 8));
    const top = clamp(e.clientY, usable.top + 6, Math.max(usable.top + 6, usable.top + usable.height - menuH - 8));
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";
  });

  menu.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  document.addEventListener("click", () => {
    hideDesktopContextMenu();
  });

  document.getElementById("ctx-refresh-desktop")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    refreshDesktop();
  });
  document.getElementById("ctx-arrange-icons")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    arrangeDesktopIcons();
  });
  document.getElementById("ctx-select-icons")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    selectAllDesktopIcons();
  });
  document.getElementById("ctx-terminal-btn")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    launchApp("terminal");
  });
  document.getElementById("ctx-sysinfo-btn")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    launchApp("sysinfo");
  });
  document.getElementById("ctx-about-btn")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    launchApp("about");
  });
  document.getElementById("ctx-lock-btn")?.addEventListener("click", () => {
    hideDesktopContextMenu();
    lockDesktop();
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

// Legacy File Explorer & Portfolio card logic moved cleanly into js/portfolio-apps.js
// to unify Project Drive, Source Viewer, Project Launcher, and Search.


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
    window.open("https://instagram.com/andrew__263739", "_blank", "noopener,noreferrer");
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
    window.open("https://github.com/andrew-fernando-15", "_blank", "noopener,noreferrer");
  });
}

// Portfolio project cards & filtering handled by js/portfolio-apps.js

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
// CENTRALIZED AF-OS SHORTCUT MANAGER & QUICK SWITCHER
// =============================

const switcherOverlay = document.getElementById("window-switcher");
const switcherCards = document.getElementById("window-switcher-cards");
const switcherSelectedLabel = document.getElementById("window-switcher-selected");
const lockOverlay = document.getElementById("afos-lock-overlay");
const lockscreenFrame = document.getElementById("afos-lockscreen-frame");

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

function isWindowVisibleOpen(win) {
  if (!win) return false;
  const st = windowState[win.id];
  return !win.classList.contains("hidden") && st !== "minimized" && st !== "closing";
}

function getOpenWindowsInOrder() {
  return Array.from(windows)
    .filter(isWindowOpen)
    .sort((a, b) => {
      const aHidden = (a.classList.contains("hidden") || windowState[a.id] === "minimized") ? 1 : 0;
      const bHidden = (b.classList.contains("hidden") || windowState[b.id] === "minimized") ? 1 : 0;
      if (aHidden !== bHidden) return aHidden - bHidden;
      return parseInt(b.style.zIndex || "0", 10) - parseInt(a.style.zIndex || "0", 10);
    });
}

function activateWindow(win) {
  if (!win || isShellBlocked()) return;

  if (win.classList.contains("hidden") || windowState[win.id] === "minimized") {
    restoreMinimizedWindow(win);
  } else {
    focusWindow(win);
  }
}

function dismissTransientShellMenus({ returnFocus = false } = {}) {
  const explorerCtxMenu = document.getElementById("explorer-context-menu");
  if (explorerCtxMenu) explorerCtxMenu.classList.add("hidden");

  const desktopCtxMenu = document.getElementById("desktop-menu");
  if (desktopCtxMenu) desktopCtxMenu.style.display = "none";
  if (typeof closePowerMenu === "function") closePowerMenu();
  if (startMenu) closeStartMenu({ returnFocus });
  if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
    window.afosSystemBar.closeAllPopups(true);
  }
  hideDockTooltip();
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
    const isMinimized = selectedWin.classList.contains("hidden") || windowState[selectedWin.id] === "minimized";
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

    if (win.classList.contains("hidden") || windowState[win.id] === "minimized") {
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

function openSwitcher(initialDirection = 1) {
  if (!switcherOverlay || !switcherCards || isShellBlocked()) return false;

  switcherOrder = getOpenWindowsInOrder();
  if (switcherOrder.length === 0) return false;

  dismissTransientShellMenus();

  const activeWin = getFocusedWindow();
  const activeIdx = activeWin ? switcherOrder.indexOf(activeWin) : -1;

  switcherActive = true;
  if (switcherOrder.length > 1 && activeIdx >= 0) {
    switcherIndex = (activeIdx + initialDirection + switcherOrder.length) % switcherOrder.length;
  } else {
    switcherIndex = activeIdx >= 0 ? activeIdx : 0;
  }

  renderSwitcher();

  switcherOverlay.classList.remove("hidden");
  switcherOverlay.setAttribute("aria-hidden", "false");
  switcherOverlay.focus({ preventScroll: true });
  return true;
}

function stepSwitcher(direction = 1) {
  if (!switcherActive || switcherOrder.length === 0) return;

  const len = switcherOrder.length;
  switcherIndex = (switcherIndex + direction + len) % len;
  updateSwitcherSelectionUI();
}

function triggerApplicationSwitcher(direction = 1) {
  if (isShellBlocked()) return false;

  if (!switcherActive) {
    return openSwitcher(direction);
  }
  stepSwitcher(direction);
  return true;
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

  if (targetWin && !isShellBlocked()) {
    activateWindow(targetWin);
  }
}

function closeActiveWindow() {
  if (isShellBlocked()) return false;
  const activeWin = getFocusedWindow();
  if (!activeWin) return false;
  closeWindow(activeWin);
  return true;
}

function toggleShowDesktop() {
  if (isShellBlocked()) return false;
  if (switcherActive) closeSwitcher(false);
  dismissTransientShellMenus();

  const visibleWins = Array.from(windows)
    .filter(isWindowVisibleOpen)
    .sort((a, b) => parseInt(a.style.zIndex || "0", 10) - parseInt(b.style.zIndex || "0", 10));

  if (showDesktopActive && showDesktopSavedIds.length > 0 && visibleWins.length === 0) {
    const idsToRestore = showDesktopSavedIds.slice();
    invalidateShowDesktopSnapshot();
    restoringFromShowDesktop = true;
    try {
      idsToRestore.forEach((winId) => {
        const win = document.getElementById(winId);
        if (win && isWindowOpen(win) && (windowState[win.id] === "minimized" || win.classList.contains("hidden"))) {
          restoreMinimizedWindow(win);
        }
      });
    } finally {
      restoringFromShowDesktop = false;
    }
    return true;
  }

  if (visibleWins.length === 0) {
    invalidateShowDesktopSnapshot();
    return false;
  }

  showDesktopSavedIds = visibleWins.map(w => w.id);
  showDesktopActive = true;
  visibleWins.forEach((win) => {
    minimizeWindow(win);
  });
  return true;
}

function setDesktopInert(inertValue) {
  Array.from(document.body.children).forEach((child) => {
    if (child === lockOverlay) return;
    if ("inert" in child) {
      child.inert = inertValue;
    }
  });
}

function lockDesktop() {
  if (desktopLocked || isPowerTransitionActive() || !lockOverlay || !lockscreenFrame) return false;

  if (typeof activeWindowInteractionCancel === "function") {
    activeWindowInteractionCancel();
  }
  if (switcherActive) closeSwitcher(false);
  dismissTransientShellMenus();

  const currentFocused = getFocusedWindow();
  lockedPreFocusWinId = currentFocused ? currentFocused.id : null;

  desktopLocked = true;
  document.body.classList.add("is-locked");
  setDesktopInert(true);

  lockOverlay.classList.remove("hidden");
  lockOverlay.setAttribute("aria-hidden", "false");
  lockscreenFrame.src = "lockscreen.html";
  requestAnimationFrame(() => {
    if (desktopLocked) lockOverlay.classList.add("visible");
  });
  try {
    lockscreenFrame.focus();
  } catch (_) { }
  return true;
}

function unlockDesktop() {
  if (!desktopLocked) return false;

  desktopLocked = false;
  document.body.classList.remove("is-locked");
  setDesktopInert(false);

  if (lockOverlay) {
    lockOverlay.classList.remove("visible");
    lockOverlay.classList.add("hidden");
    lockOverlay.setAttribute("aria-hidden", "true");
  }
  if (lockscreenFrame) {
    lockscreenFrame.src = "about:blank";
  }

  const restoreTarget = lockedPreFocusWinId ? document.getElementById(lockedPreFocusWinId) : null;
  lockedPreFocusWinId = null;

  if (restoreTarget && isWindowVisibleOpen(restoreTarget)) {
    focusWindow(restoreTarget, { recordRecent: false });
  } else {
    focusTopVisibleWindow();
  }
  return true;
}

function dismissActiveOverlay() {
  if (switcherActive) {
    closeSwitcher(false);
    return true;
  }

  if (typeof powerMenu !== "undefined" && powerMenu && powerMenu.classList.contains("open")) {
    closePowerMenu({ returnFocus: true });
    return true;
  }

  if (startMenu && startMenu.classList.contains("open")) {
    if (startSearchInput && (startSearchInput.value.trim() !== "" || currentSearchQuery.trim() !== "")) {
      startSearchInput.value = "";
      resetAppFilter();
      startSearchInput.focus({ preventScroll: true });
    } else {
      closeStartMenu({ returnFocus: true });
    }
    return true;
  }

  if (window.afosSystemBar && typeof window.afosSystemBar.hasOpenPopup === "function" && window.afosSystemBar.hasOpenPopup()) {
    window.afosSystemBar.closeAllPopups(true);
    return true;
  }

  const explorerCtxMenu = document.getElementById("explorer-context-menu");
  if (explorerCtxMenu && !explorerCtxMenu.classList.contains("hidden")) {
    explorerCtxMenu.classList.add("hidden");
    return true;
  }

  const desktopCtxMenu = document.getElementById("desktop-menu");
  if (desktopCtxMenu && desktopCtxMenu.style.display === "block") {
    desktopCtxMenu.style.display = "none";
    return true;
  }

  if (typeof activeWindowInteractionCancel === "function" && activeWindowInteractionCancel()) {
    return true;
  }

  if (snapPreviewEl && !snapPreviewEl.classList.contains("hidden")) {
    hideSnapPreview();
    return true;
  }

  return false;
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el.type || "text").toLowerCase();
    const nonTextTypes = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"]);
    return !nonTextTypes.has(type);
  }
  if (el.isContentEditable) return true;
  return Boolean(el.closest && el.closest("[contenteditable='true'], [contenteditable='']"));
}

function hasMetaModifier(e) {
  return Boolean(
    e.metaKey ||
    (typeof e.getModifierState === "function" && (e.getModifierState("Meta") || e.getModifierState("OS")))
  );
}

window.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "afos:lockscreen-unlocked") return;
  if (lockscreenFrame && lockscreenFrame.contentWindow && e.source !== lockscreenFrame.contentWindow) return;
  unlockDesktop();
});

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

document.addEventListener("visibilitychange", () => {
  if (document.hidden && switcherActive) {
    closeSwitcher(false);
  }
});

// Returns the currently-focused (highest z-index, visible) window, if any.
function getFocusedWindow() {

  let top = null;
  let topZ = -Infinity;

  windows.forEach(win => {

    if (
      win.classList.contains("hidden") ||
      windowState[win.id] === "minimized" ||
      windowState[win.id] === "closing"
    ) {
      return;
    }

    const z = parseInt(win.style.zIndex || "0", 10);

    if (z > topZ) {
      topZ = z;
      top = win;
    }

  });

  return top;

}

// Single centralized shortcut definitions used by both UI metadata and keyboard dispatch
const AFOS_SHORTCUT_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: "quick-switch",
    combo: "Ctrl+Alt+Q",
    displayCombo: "Ctrl+Alt+Q",
    action: "Quick Switch",
    allowInInput: false,
    allowRepeat: true,
    preventAlways: true,
    listed: true,
    run: () => triggerApplicationSwitcher(1)
  }),
  Object.freeze({
    id: "quick-switch-back",
    combo: "Ctrl+Alt+Shift+Q",
    displayCombo: "Ctrl+Alt+Shift+Q",
    action: "Quick Switch (Previous)",
    allowInInput: false,
    allowRepeat: true,
    preventAlways: true,
    listed: false,
    run: () => triggerApplicationSwitcher(-1)
  }),
  Object.freeze({
    id: "open-files",
    combo: "Ctrl+Alt+E",
    displayCombo: "Ctrl+Alt+E",
    action: "Open Files",
    allowInInput: false,
    allowRepeat: false,
    preventAlways: true,
    listed: true,
    run: () => {
      dismissTransientShellMenus();
      return Boolean(launchApp("files"));
    }
  }),
  Object.freeze({
    id: "open-settings",
    combo: "Ctrl+Alt+I",
    displayCombo: "Ctrl+Alt+I",
    action: "Open Settings",
    allowInInput: false,
    allowRepeat: false,
    preventAlways: true,
    listed: true,
    run: () => {
      dismissTransientShellMenus();
      return Boolean(launchApp("settings"));
    }
  }),
  Object.freeze({
    id: "show-desktop",
    combo: "Ctrl+Alt+D",
    displayCombo: "Ctrl+Alt+D",
    action: "Show Desktop",
    allowInInput: false,
    allowRepeat: false,
    preventAlways: true,
    listed: true,
    run: () => toggleShowDesktop()
  }),
  Object.freeze({
    id: "lock-os",
    combo: "Ctrl+Alt+L",
    displayCombo: "Ctrl+Alt+L",
    action: "Lock AF-OS",
    allowInInput: false,
    allowRepeat: false,
    preventAlways: true,
    listed: true,
    run: () => lockDesktop()
  }),
  Object.freeze({
    id: "close-window",
    combo: "Ctrl+Alt+W",
    displayCombo: "Ctrl+Alt+W",
    action: "Close active window",
    allowInInput: false,
    allowRepeat: false,
    preventAlways: true,
    listed: true,
    run: () => {
      if (switcherActive) closeSwitcher(false);
      return closeActiveWindow();
    }
  }),
  Object.freeze({
    id: "dismiss",
    combo: "Escape",
    displayCombo: "Esc",
    action: "Close active menu/dialog/overlay",
    allowInInput: true,
    allowRepeat: false,
    preventAlways: false,
    listed: true,
    run: () => dismissActiveOverlay()
  })
]);

const AFOS_SHORTCUTS = Object.freeze(
  AFOS_SHORTCUT_DEFINITIONS
    .filter(def => def.listed)
    .map(def => Object.freeze({ id: def.id, combo: def.displayCombo, action: def.action }))
);

function normalizeShortcutKeyName(e) {
  if (!e) return "";
  const key = e.key || "";
  const code = e.code || "";

  if (
    key === "Control" || key === "Alt" || key === "Shift" ||
    key === "Meta" || key === "OS" || key === "AltGraph"
  ) {
    return "";
  }

  if (key === "Escape" || key === "Esc" || code === "Escape") return "Escape";
  if (key === "Tab" || code === "Tab") return "Tab";
  if (key === "Enter" || code === "Enter") return "Enter";

  if (/^Key([A-Z])$/.test(code)) {
    return code.slice(3);
  }

  if (key.length === 1) {
    return key.toUpperCase();
  }
  return key;
}

function getNormalizedShortcutCombo(e) {
  const keyName = normalizeShortcutKeyName(e);
  if (!keyName) return "";

  const parts = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (hasMetaModifier(e)) parts.push("Meta");
  parts.push(keyName);
  return parts.join("+");
}

const AFOS_SHORTCUT_DISPATCH = Object.freeze(
  AFOS_SHORTCUT_DEFINITIONS.reduce((map, def) => {
    map[def.combo] = def;
    return map;
  }, {})
);

function handleShortcutKeyDown(e) {
  if (isShellBlocked()) return;

  const metaPressed = hasMetaModifier(e);
  const keyName = normalizeShortcutKeyName(e);

  // While Quick Switch is open, Arrows / plain Tab / Enter navigate or commit without touching Alt+Tab or Ctrl+Alt+Tab
  if (
    switcherActive &&
    !metaPressed &&
    !e.ctrlKey &&
    !e.altKey &&
    (keyName === "Tab" || keyName === "Enter" || keyName === "ArrowRight" || keyName === "ArrowLeft")
  ) {
    e.preventDefault();
    e.stopPropagation();
    if (keyName === "Enter") {
      closeSwitcher(true);
    } else if (!e.repeat) {
      const dir = (keyName === "ArrowLeft" || e.shiftKey) ? -1 : 1;
      triggerApplicationSwitcher(dir);
    }
    return;
  }

  const combo = getNormalizedShortcutCombo(e);
  const shortcut = AFOS_SHORTCUT_DISPATCH[combo];
  if (!shortcut) return;

  if (!shortcut.allowInInput && (isEditableTarget(e.target) || isEditableTarget(document.activeElement))) {
    return;
  }

  if (e.repeat && !shortcut.allowRepeat) {
    if (shortcut.preventAlways) e.preventDefault();
    return;
  }

  const handled = shortcut.run(e);
  if (handled || shortcut.preventAlways) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function handleShortcutKeyUp(e) {
  if (!switcherActive) return;
  const isCtrlOrAlt =
    e.key === "Control" || e.key === "Alt" || e.key === "AltGraph" ||
    e.code === "ControlLeft" || e.code === "ControlRight" ||
    e.code === "AltLeft" || e.code === "AltRight";
  if (isCtrlOrAlt && (!e.ctrlKey || !e.altKey)) {
    closeSwitcher(true);
  }
}

document.addEventListener("keydown", handleShortcutKeyDown, true);
document.addEventListener("keyup", handleShortcutKeyUp, true);

window.afosShortcutManager = Object.freeze({
  SHORTCUTS: AFOS_SHORTCUTS,
  normalizeCombo: getNormalizedShortcutCombo,
  isLocked: isDesktopLocked,
  lock: lockDesktop,
  showDesktop: toggleShowDesktop,
  dismiss: dismissActiveOverlay,
  closeActiveWindow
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

// Settings pane switching & search handled cleanly by js/portfolio-apps.js

// Appearance (Auto / Light / Dark / Windows XP) selection — propagates to global AF-OS chrome
const APPEARANCE_STORAGE_KEY = "mrFernandoOS.appearance";
const XP_THEME_WALLPAPER = "../winxp/assets/wallpapers/Home_screen.png";
const appearanceMediaQuery = typeof window.matchMedia === "function"
  ? window.matchMedia("(prefers-color-scheme: dark)")
  : null;
let currentAppearanceMode = "dark";

function resolveAppearanceTheme(mode) {
  if (mode === "winxp") return "winxp";
  if (mode === "auto") {
    return appearanceMediaQuery && !appearanceMediaQuery.matches ? "light" : "dark";
  }
  return mode === "light" ? "light" : "dark";
}

function applyAppearanceMode(mode, persist = true) {
  const validMode = (mode === "light" || mode === "dark" || mode === "auto" || mode === "winxp") ? mode : "dark";
  currentAppearanceMode = validMode;

  const resolvedTheme = resolveAppearanceTheme(validMode);
  document.body.dataset.theme = resolvedTheme;
  document.body.dataset.appearanceMode = validMode;

  const desktopEl = document.querySelector(".desktop");
  if (desktopEl && typeof currentWallpaper === "string" && currentWallpaper) {
    desktopEl.style.backgroundImage = resolvedTheme === "winxp"
      ? `url('${XP_THEME_WALLPAPER}')`
      : `url('${currentWallpaper}')`;
  }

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
    const labels = { auto: "Auto", light: "Light", dark: "Dark", winxp: "Windows XP" };
    applyAppearanceMode(theme, true);
    showToast(`Appearance set to ${labels[theme] || theme}`);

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
  const initialMode = (saved === "light" || saved === "dark" || saved === "auto" || saved === "winxp") ? saved : "dark";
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

const ACCENT_STORAGE_KEY = "mrFernandoOS.accent";
const REDUCED_MOTION_STORAGE_KEY = "mrFernandoOS.reducedMotion";

function applyAccentColor(color, persist = true) {
  if (!color || color === "multicolor") {
    document.documentElement.style.setProperty("--accent", "#7e4fd4");
    document.documentElement.style.setProperty("--accent-rgb", "126, 79, 212");
  } else {
    document.documentElement.style.setProperty("--accent", color);
    document.documentElement.style.setProperty("--accent-rgb", hexToRgbString(color));
  }

  document.querySelectorAll(".accent-swatch").forEach(s => {
    s.classList.toggle("active", s.dataset.color === color);
  });

  if (persist) {
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, color);
    } catch (_) { }
  }
}

(function initAccentColor() {
  let saved = null;
  try {
    saved = localStorage.getItem(ACCENT_STORAGE_KEY);
  } catch (_) { }
  if (saved) applyAccentColor(saved, false);
})();

document.querySelectorAll(".accent-swatch").forEach(swatch => {

  swatch.addEventListener("click", () => {

    const color = swatch.dataset.color;
    if (color) applyAccentColor(color, true);

  });

});

function applyReducedMotionPref(enabled, persist = true) {
  const isEnabled = Boolean(enabled);
  document.body.classList.toggle("reduce-motion", isEnabled);
  if (persist) {
    try {
      localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, isEnabled ? "1" : "0");
    } catch (_) { }
  }
}

(function initReducedMotionPref() {
  let saved = null;
  try {
    saved = localStorage.getItem(REDUCED_MOTION_STORAGE_KEY);
  } catch (_) { }
  if (saved === "1") applyReducedMotionPref(true, false);
})();

// Toggle switches just give feedback in this demo
document.querySelectorAll(".settings-toggle-row .switch input").forEach(toggle => {

  toggle.addEventListener("change", () => {
    showToast(toggle.checked ? "Enabled" : "Disabled");
  });

});

// =============================
// START MENU POWER ACTIONS (Lock / Sleep / Sign out / Restart / Shut Down)
// =============================

const startPowerBtn = document.getElementById("start-power-btn");
const powerMenu = document.getElementById("power-menu");
const powerScreen = document.getElementById("power-screen");
const powerScreenStatus = document.getElementById("power-screen-status");
const sleepScreen = document.getElementById("afos-sleep-screen");
const sleepTimeEl = document.getElementById("afos-sleep-time");
const powerMenuItems = powerMenu ? Array.from(powerMenu.querySelectorAll(".power-menu-item")) : [];

const POWER_ROUTES = Object.freeze({
  shutdown: "../../boot-menu.html",
  restart: "boot.html",
  signout: "lockscreen.html"
});

const SHUTDOWN_DELAY_MS = 900;
const SIGNOUT_DELAY_MS = 650;
const RESTART_BLACK_DELAY_MS = 3800;

function updateSleepClock() {
  if (!sleepTimeEl) return;
  const now = new Date();
  const h = String(now.getHours()).padStart(2, "0");
  const m = String(now.getMinutes()).padStart(2, "0");
  sleepTimeEl.textContent = `${h}:${m}`;
}

function enterSleepMode() {
  if (sleepActive || isShellBlocked() || !sleepScreen) return;
  if (switcherActive) closeSwitcher(false);
  dismissTransientShellMenus();
  const focused = getFocusedWindow();
  lockedPreFocusWinId = focused ? focused.id : null;

  sleepActive = true;
  document.body.classList.add("is-sleeping");
  Array.from(document.body.children).forEach(child => {
    if (child !== sleepScreen && "inert" in child) child.inert = true;
  });
  updateSleepClock();
  sleepScreen.classList.remove("hidden");
  sleepScreen.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => sleepScreen.classList.add("visible"));
  try { sleepScreen.focus({ preventScroll: true }); } catch (_) { }
}

function wakeFromSleepMode() {
  if (!sleepActive || !sleepScreen) return;
  sleepActive = false;
  document.body.classList.remove("is-sleeping");
  Array.from(document.body.children).forEach(child => {
    if (child !== sleepScreen && "inert" in child) child.inert = false;
  });
  sleepScreen.classList.remove("visible");
  sleepScreen.classList.add("hidden");
  sleepScreen.setAttribute("aria-hidden", "true");

  const restoreTarget = lockedPreFocusWinId ? document.getElementById(lockedPreFocusWinId) : null;
  lockedPreFocusWinId = null;
  if (restoreTarget && isWindowVisibleOpen(restoreTarget)) {
    focusWindow(restoreTarget, { recordRecent: false });
  } else {
    focusTopVisibleWindow();
  }
}

if (sleepScreen) {
  sleepScreen.addEventListener("click", wakeFromSleepMode);
  sleepScreen.addEventListener("keydown", (e) => {
    if (!sleepActive) return;
    e.preventDefault();
    e.stopPropagation();
    wakeFromSleepMode();
  });
}

function positionPowerMenu() {
  if (!startPowerBtn || !powerMenu) return;

  const btnRect = startPowerBtn.getBoundingClientRect();
  const menuWidth = powerMenu.offsetWidth || 168;
  const menuHeight = powerMenu.offsetHeight || 220;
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
  if (!powerMenu || !startPowerBtn || isShellBlocked()) return;

  powerMenu.classList.add("open");
  powerMenu.setAttribute("aria-hidden", "false");
  startPowerBtn.setAttribute("aria-expanded", "true");
  positionPowerMenu();
  // Flush computed visibility so focus lands synchronously on the first menu item
  void powerMenu.offsetWidth;
  if (powerMenuItems[0] && typeof powerMenuItems[0].focus === "function") {
    powerMenuItems[0].focus({ preventScroll: true });
  }
}

function closePowerMenu({ returnFocus = false } = {}) {
  if (!powerMenu || !startPowerBtn) return;

  powerMenu.classList.remove("open");
  powerMenu.setAttribute("aria-hidden", "true");
  startPowerBtn.setAttribute("aria-expanded", "false");
  if (returnFocus && typeof startPowerBtn.focus === "function") {
    startPowerBtn.focus({ preventScroll: true });
  }
}

function triggerPowerAction(action) {
  if (isShellBlocked()) return;

  if (action === "lock") {
    closePowerMenu();
    lockDesktop();
    return;
  }

  if (action === "sleep") {
    closePowerMenu();
    enterSleepMode();
    return;
  }

  const destination = POWER_ROUTES[action];
  if (!destination || !powerScreen) return;

  powerTransitionActive = true;
  document.body.classList.add("power-transitioning");
  hideDockTooltip();

  if (startPowerBtn) startPowerBtn.disabled = true;
  powerMenuItems.forEach(item => {
    item.disabled = true;
  });

  closePowerMenu();
  if (startMenu) {
    startMenu.classList.remove("open");
    startMenu.setAttribute("aria-hidden", "true");
  }
  if (window.afosSystemBar && typeof window.afosSystemBar.closeAllPopups === "function") {
    window.afosSystemBar.closeAllPopups(true);
  }

  if (powerRedirectTimer !== null) {
    clearTimeout(powerRedirectTimer);
    powerRedirectTimer = null;
  }

  if (powerScreenStatus) {
    powerScreenStatus.textContent = action === "signout" ? "Signing out..." : "Shutting down...";
  }

  powerScreen.classList.remove("hidden", "visible", "is-black");
  powerScreen.setAttribute("aria-hidden", "false");

  if (action === "restart") {
    powerScreen.classList.add("is-black");
    powerRedirectTimer = setTimeout(() => {
      window.location.href = destination;
    }, RESTART_BLACK_DELAY_MS);
  } else {
    const delay = action === "signout" ? SIGNOUT_DELAY_MS : SHUTDOWN_DELAY_MS;
    requestAnimationFrame(() => {
      powerScreen.classList.add("visible");
    });
    powerRedirectTimer = setTimeout(() => {
      window.location.href = destination;
    }, delay);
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

  powerMenu.addEventListener("keydown", (e) => {
    if (!powerMenu.classList.contains("open") || powerMenuItems.length === 0) return;
    const currentIndex = powerMenuItems.indexOf(document.activeElement);

    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = (currentIndex + 1) % powerMenuItems.length;
      powerMenuItems[next].focus({ preventScroll: true });
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = (currentIndex - 1 + powerMenuItems.length) % powerMenuItems.length;
      powerMenuItems[prev].focus({ preventScroll: true });
    } else if (e.key === "Home") {
      e.preventDefault();
      powerMenuItems[0].focus({ preventScroll: true });
    } else if (e.key === "End") {
      e.preventDefault();
      powerMenuItems[powerMenuItems.length - 1].focus({ preventScroll: true });
    } else if (e.key === "Tab") {
      closePowerMenu();
    }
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
  document.body.classList.remove("power-transitioning");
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

// Mount shared seasonal snow engine on Home Screen (Nov 15 - Jan 26)
if (window.afosSeasonalSnow) {
  const broomEl = document.getElementById("afos-broom");
  const dustbinEl = document.getElementById("afos-dustbin");

  const syncCleanToolsVisibility = () => {
    if (!broomEl || !dustbinEl || !window.afosSeasonalSnow) return;
    const st = window.afosSeasonalSnow.getSeasonState();
    const visible = Boolean(window.afosSeasonalSnow.isWinterDate() && st.cleanEnabled);
    broomEl.classList.toggle("hidden", !visible);
    dustbinEl.classList.toggle("hidden", !visible);
    if (!visible) {
      broomEl.classList.remove("is-dragging");
      broomEl.style.left = "";
      broomEl.style.top = "";
      dustbinEl.classList.remove("is-hot", "is-receiving");
    }
  };

  window.afosSeasonalSnow.mount({
    surface: "homescreen",
    zIndex: 2
  });

  if (broomEl && dustbinEl && window.afosSeasonalSnow.isWinterDate()) {
    let sweeping = false;
    let lastClientX = 0;
    let lastClientY = 0;
    let grabOffsetX = 19;
    let grabOffsetY = 19;
    let receiveTimer = null;

    const triggerDustbinReceive = () => {
      dustbinEl.classList.add("is-receiving");
      if (receiveTimer) clearTimeout(receiveTimer);
      receiveTimer = setTimeout(() => {
        dustbinEl.classList.remove("is-receiving");
        receiveTimer = null;
      }, 220);
    };

    const resetBroomPosition = () => {
      broomEl.classList.remove("is-dragging");
      broomEl.style.left = "";
      broomEl.style.top = "";
      dustbinEl.classList.remove("is-hot");
    };

    const handleSweepMove = (clientX, clientY) => {
      if (!sweeping) return;
      const st = window.afosSeasonalSnow.getSeasonState();
      if (!st.cleanEnabled) {
        sweeping = false;
        resetBroomPosition();
        return;
      }

      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      const topBarEl = document.getElementById("afos-system-bar");
      const topLimit = topBarEl ? Math.ceil(topBarEl.getBoundingClientRect().bottom) + 2 : 30;
      const broomW = broomEl.offsetWidth || 38;
      const broomH = broomEl.offsetHeight || 38;

      // Full vertical freedom between top system bar and hard ground floor (no fixed height limit)
      const x = Math.max(0, Math.min(w - broomW, clientX - grabOffsetX));
      const y = Math.max(topLimit, Math.min(h - broomH, clientY - grabOffsetY));
      broomEl.style.left = `${x}px`;
      broomEl.style.top = `${y}px`;

      const dx = clientX - lastClientX;
      const dy = clientY - lastClientY;
      lastClientX = clientX;
      lastClientY = clientY;

      const broomRect = broomEl.getBoundingClientRect();
      const dustbinRect = dustbinEl.getBoundingClientRect();
      const nearDustbin =
        broomRect.right >= dustbinRect.left - 14 &&
        broomRect.left <= dustbinRect.right + 14 &&
        broomRect.bottom >= dustbinRect.top - 18;
      dustbinEl.classList.toggle("is-hot", nearDustbin);

      const result = window.afosSeasonalSnow.pushSnow({
        broomRect,
        dx,
        dy,
        dustbinRect
      });

      if (result && result.disposed > 0) {
        triggerDustbinReceive();
      }
    };

    broomEl.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      const st = window.afosSeasonalSnow.getSeasonState();
      if (!st.cleanEnabled) return;
      ev.preventDefault();
      const rect = broomEl.getBoundingClientRect();
      grabOffsetX = Math.max(4, Math.min(rect.width - 4, ev.clientX - rect.left));
      grabOffsetY = Math.max(4, Math.min(rect.height - 4, ev.clientY - rect.top));
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      sweeping = true;
      broomEl.classList.add("is-dragging");
      broomEl.style.left = `${rect.left}px`;
      broomEl.style.top = `${rect.top}px`;
      if (broomEl.setPointerCapture) {
        try {
          broomEl.setPointerCapture(ev.pointerId);
        } catch (_) {}
      }
    });

    window.addEventListener("pointermove", (ev) => {
      if (sweeping) handleSweepMove(ev.clientX, ev.clientY);
    });

    const stopSweeping = () => {
      if (!sweeping) return;
      sweeping = false;
      resetBroomPosition();
    };

    window.addEventListener("pointerup", stopSweeping);
    window.addEventListener("pointercancel", stopSweeping);

    document.addEventListener("afos:season-state-change", syncCleanToolsVisibility);
    syncCleanToolsVisibility();
  }
}