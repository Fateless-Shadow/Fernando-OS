// =============================
// AF-OS TOP SYSTEM BAR MODULE
// Connects cleanly to shared Start Menu, appRegistry, launchApp,
// triggerPowerAction, triggerApplicationSwitcher, and updateClock.
// =============================

(function initAfosSystemBarModule() {
  const afosSystemBar = document.getElementById("afos-system-bar");
  if (!afosSystemBar) return;

  const startTrigger = document.getElementById("afos-start-trigger");

  // Search
  const afosSystemBarSearch = document.getElementById("afos-bar-search");
  const searchTrigger = document.getElementById("afos-search-trigger");
  const searchInput = document.getElementById("afos-bar-search-input");
  const searchResultsEl = document.getElementById("afos-search-results");

  // Quick links
  const githubBtn = document.getElementById("afos-link-github");
  const linkedinBtn = document.getElementById("afos-link-linkedin");
  const helpBtn = document.getElementById("afos-link-help");

  // Clock & Calendar
  const clockZone = document.getElementById("afos-clock-zone");
  const afosSystemBarClock = document.getElementById("afos-system-bar-clock");
  const clockTrigger = document.getElementById("afos-clock-trigger");
  const afosSystemBarCalendar = document.getElementById("afos-calendar-popup");
  const calTitleBtn = document.getElementById("afos-cal-title");
  const calPrevBtn = document.getElementById("afos-cal-prev");
  const calNextBtn = document.getElementById("afos-cal-next");
  const calGridEl = document.getElementById("afos-cal-grid");

  // Right status controls
  const seasonTrayItem = document.getElementById("afos-season-tray-item");
  const seasonBtn = document.getElementById("afos-season-btn");
  const seasonPopup = document.getElementById("afos-season-popup");
  const seasonSnowfallToggle = document.getElementById("afos-season-snowfall-toggle");
  const seasonGroundToggle = document.getElementById("afos-season-ground-toggle");
  const seasonCleanToggle = document.getElementById("afos-season-clean-toggle");
  const afosSystemBarBattery = document.getElementById("afos-battery-btn");
  const batteryPopup = document.getElementById("afos-battery-popup");
  const afosSystemBarWifi = document.getElementById("afos-wifi-btn");
  const wifiPopup = document.getElementById("afos-wifi-popup");
  const wifiStateLabel = document.getElementById("afos-wifi-state-label");
  const wifiSubLabel = document.getElementById("afos-wifi-sub-label");
  const wifiToggleBtn = document.getElementById("afos-wifi-toggle-btn");
  const afosSystemBarBluetooth = document.getElementById("afos-bluetooth-btn");
  const bluetoothPopup = document.getElementById("afos-bluetooth-popup");
  const bluetoothBarState = document.getElementById("afos-bluetooth-bar-state");
  const bluetoothStateLabel = document.getElementById("afos-bluetooth-state-label");
  const bluetoothToggleBtn = document.getElementById("afos-bluetooth-toggle-btn");
  const afosSystemBarVolume = document.getElementById("afos-volume-btn");
  const volumePopup = document.getElementById("afos-volume-popup");
  const volumeSlider = document.getElementById("afos-volume-slider");
  const volumeValueLabel = document.getElementById("afos-volume-value");
  const volumeBarPct = document.getElementById("afos-volume-bar-pct");
  const volumeMuteBtn = document.getElementById("afos-volume-mute-btn");
  const volumeWave1 = document.getElementById("afos-vol-wave-1");
  const volumeWave2 = document.getElementById("afos-vol-wave-2");
  const notifBtn = document.getElementById("afos-notif-btn");
  const notifBadge = document.getElementById("afos-notif-badge");
  const notifPopup = document.getElementById("afos-notif-popup");
  const notifList = document.getElementById("afos-notif-list");
  const notifEmpty = document.getElementById("afos-notif-empty");
  const notifClearBtn = document.getElementById("afos-notif-clear-btn");

  const VOLUME_SESSION_KEY = "afos.volumeLevel";
  const WIFI_SESSION_KEY = "afos.wifiEnabled";
  const BT_SESSION_KEY = "afos.bluetoothEnabled";
  let afosVolumeLevel = 65;
  let afosLastNonZeroVolume = 65;
  let afosWifiEnabled = true;
  let afosBluetoothEnabled = true;

  try {
    const savedVol = sessionStorage.getItem(VOLUME_SESSION_KEY);
    if (savedVol !== null) {
      const parsed = parseInt(savedVol, 10);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        afosVolumeLevel = parsed;
        if (parsed > 0) afosLastNonZeroVolume = parsed;
      }
    }
    const savedWifi = sessionStorage.getItem(WIFI_SESSION_KEY);
    if (savedWifi === "0") afosWifiEnabled = false;
    const savedBt = sessionStorage.getItem(BT_SESSION_KEY);
    if (savedBt === "0") afosBluetoothEnabled = false;
  } catch (_) {}

  const afosCalendarState = {
    open: false,
    pinned: false,
    year: new Date().getFullYear(),
    month: new Date().getMonth(),
    closeTimer: null
  };

  let activeSearchIndex = -1;
  let currentBarSearchItems = [];

  const statusPopupPairs = [
    { btn: seasonBtn, popup: seasonPopup },
    { btn: afosSystemBarBattery, popup: batteryPopup },
    { btn: afosSystemBarWifi, popup: wifiPopup },
    { btn: afosSystemBarBluetooth, popup: bluetoothPopup },
    { btn: afosSystemBarVolume, popup: volumePopup },
    { btn: notifBtn, popup: notifPopup }
  ];

  // =============================
  // POPUP MANAGEMENT
  // =============================

  function closeStatusPopups(exceptPopup = null) {
    statusPopupPairs.forEach(({ btn, popup }) => {
      if (!popup || popup === exceptPopup) return;
      popup.classList.add("hidden");
      popup.setAttribute("aria-hidden", "true");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  function closeSearchResults(collapse = false) {
    if (searchResultsEl) {
      searchResultsEl.classList.add("hidden");
      searchResultsEl.innerHTML = "";
    }
    activeSearchIndex = -1;
    currentBarSearchItems = [];
    if (collapse && afosSystemBarSearch) {
      afosSystemBarSearch.classList.remove("expanded");
      if (searchInput) {
        searchInput.value = "";
        if (document.activeElement === searchInput) {
          searchInput.blur();
        }
      }
    }
  }

  function closeCalendar(immediate = true) {
    if (afosCalendarState.closeTimer !== null) {
      clearTimeout(afosCalendarState.closeTimer);
      afosCalendarState.closeTimer = null;
    }

    const doClose = () => {
      afosCalendarState.open = false;
      afosCalendarState.pinned = false;
      if (afosSystemBarCalendar) {
        afosSystemBarCalendar.classList.add("hidden");
        afosSystemBarCalendar.setAttribute("aria-hidden", "true");
      }
      if (clockTrigger) {
        clockTrigger.setAttribute("aria-expanded", "false");
      }
    };

    if (immediate) {
      doClose();
    } else {
      afosCalendarState.closeTimer = setTimeout(() => {
        afosCalendarState.closeTimer = null;
        if (!afosCalendarState.pinned) {
          doClose();
        }
      }, 200);
    }
  }

  function closeAllPopups(collapseSearch = true) {
    closeStatusPopups();
    closeCalendar(true);
    closeSearchResults(collapseSearch);
  }

  function hasOpenPopup() {
    const statusOpen = statusPopupPairs.some(({ popup }) => popup && !popup.classList.contains("hidden"));
    const searchOpen = Boolean(searchResultsEl && !searchResultsEl.classList.contains("hidden"));
    const searchExpanded = Boolean(afosSystemBarSearch && afosSystemBarSearch.classList.contains("expanded"));
    return statusOpen || afosCalendarState.open || searchOpen || searchExpanded;
  }

  // =============================
  // LEFT: START MENU & QUICK LINKS
  // =============================

  if (startTrigger) {
    startTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      closeAllPopups(true);
      if (typeof toggleStartMenu === "function") {
        toggleStartMenu();
      }
    });
  }

  if (githubBtn) {
    githubBtn.addEventListener("click", () => {
      closeAllPopups(true);
      const url = typeof afosExternalLinks !== "undefined" && afosExternalLinks.github
        ? afosExternalLinks.github
        : "https://github.com/andrew-fernando-15";
      window.open(url, "_blank", "noopener,noreferrer");
    });
  }

  if (linkedinBtn) {
    linkedinBtn.addEventListener("click", () => {
      closeAllPopups(true);
      const url = typeof afosExternalLinks !== "undefined" && afosExternalLinks.linkedin
        ? afosExternalLinks.linkedin
        : "https://www.linkedin.com/in/andrew-fernando";
      window.open(url, "_blank", "noopener,noreferrer");
    });
  }

  if (helpBtn) {
    helpBtn.addEventListener("click", () => {
      closeAllPopups(true);
      if (typeof launchApp === "function") {
        launchApp("help");
      }
    });
  }

  // =============================
  // LEFT: EXPANDABLE SEARCH (reuses central registry search)
  // =============================

  function getSearchActionMatches(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const actions = [
      {
        kind: "action",
        id: "action-quick-switch",
        title: "Quick Switch (Ctrl + Alt + Q)",
        subtitle: "System Action",
        keywords: ["switch", "ctrl+alt+q", "quick switch", "windows"],
        run: () => typeof triggerApplicationSwitcher === "function" && triggerApplicationSwitcher(1)
      },
      {
        kind: "action",
        id: "action-lock",
        title: "Lock AF-OS (Ctrl + Alt + L)",
        subtitle: "Power Action",
        keywords: ["lock", "security", "lockscreen"],
        run: () => typeof triggerPowerAction === "function" && triggerPowerAction("lock")
      },
      {
        kind: "action",
        id: "action-sleep",
        title: "Sleep AF-OS",
        subtitle: "Power Action",
        keywords: ["sleep", "suspend", "standby"],
        run: () => typeof triggerPowerAction === "function" && triggerPowerAction("sleep")
      },
      {
        kind: "action",
        id: "action-signout",
        title: "Sign Out AF-OS",
        subtitle: "Power Action",
        keywords: ["sign out", "logout", "lockscreen"],
        run: () => typeof triggerPowerAction === "function" && triggerPowerAction("signout")
      },
      {
        kind: "action",
        id: "action-shutdown",
        title: "Shut Down AF-OS",
        subtitle: "Power Action",
        keywords: ["shutdown", "shut down", "power off", "boot menu"],
        run: () => typeof triggerPowerAction === "function" && triggerPowerAction("shutdown")
      },
      {
        kind: "action",
        id: "action-restart",
        title: "Restart AF-OS",
        subtitle: "Power Action",
        keywords: ["restart", "reboot", "boot"],
        run: () => typeof triggerPowerAction === "function" && triggerPowerAction("restart")
      }
    ];

    return actions.filter(a => [a.title, a.subtitle, ...a.keywords].join(" ").toLowerCase().includes(q));
  }

  function renderSearchDropdown(query) {
    if (!searchResultsEl) return;
    const q = query.trim();

    if (!q) {
      closeSearchResults(false);
      return;
    }

    const appMatches = typeof getFilteredRegistryApps === "function"
      ? getFilteredRegistryApps(q, "all").map(app => {
          const state = window.afosAppManager ? window.afosAppManager.getAppState(app.id) : null;
          return {
            kind: "app",
            id: app.id,
            title: app.name || app.title,
            subtitle: app.category,
            icon: app.icon,
            state,
            run: () => typeof launchApp === "function" && launchApp(app.id)
          };
        })
      : [];

    const actionMatches = getSearchActionMatches(q);
    currentBarSearchItems = [...appMatches, ...actionMatches].slice(0, 8);
    activeSearchIndex = currentBarSearchItems.length > 0 ? 0 : -1;

    searchResultsEl.innerHTML = "";

    if (currentBarSearchItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "afos-search-empty";
      empty.textContent = "No matching apps or actions";
      searchResultsEl.appendChild(empty);
      searchResultsEl.classList.remove("hidden");
      return;
    }

    currentBarSearchItems.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "afos-search-item" + (idx === activeSearchIndex ? " active" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", idx === activeSearchIndex ? "true" : "false");
      if (item.kind === "app") {
        btn.dataset.appId = item.id;
        if (item.state) {
          btn.dataset.appState = item.state.lifecycle;
          btn.dataset.running = item.state.running ? "true" : "false";
        }
      }

      if (item.icon) {
        const img = document.createElement("img");
        img.src = item.icon;
        img.alt = "";
        btn.appendChild(img);
      } else {
        const badge = document.createElement("span");
        badge.className = "afos-search-action-dot";
        badge.textContent = "›";
        btn.appendChild(badge);
      }

      const name = document.createElement("span");
      name.className = "afos-search-item-title";
      name.textContent = item.title;

      const meta = document.createElement("span");
      meta.className = "afos-search-item-meta";
      meta.textContent = item.subtitle;

      btn.appendChild(name);
      btn.appendChild(meta);

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        item.run();
        closeSearchResults(true);
      });

      searchResultsEl.appendChild(btn);
    });

    searchResultsEl.classList.remove("hidden");
  }

  function updateSearchHighlight() {
    if (!searchResultsEl) return;
    const rows = searchResultsEl.querySelectorAll(".afos-search-item");
    rows.forEach((row, idx) => {
      const isActive = idx === activeSearchIndex;
      row.classList.toggle("active", isActive);
      row.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  }

  function expandSearch(focusInput = true) {
    if (!afosSystemBarSearch) return;
    closeStatusPopups();
    closeCalendar(true);
    if (typeof closeStartMenu === "function") closeStartMenu();

    afosSystemBarSearch.classList.add("expanded");
    if (focusInput && searchInput) {
      searchInput.focus();
    }
  }

  if (afosSystemBarSearch && searchTrigger && searchInput) {
    searchTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      expandSearch(true);
    });

    searchInput.addEventListener("focus", () => {
      expandSearch(false);
    });

    searchInput.addEventListener("click", (e) => {
      e.stopPropagation();
    });

    searchInput.addEventListener("input", () => {
      renderSearchDropdown(searchInput.value);
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && currentBarSearchItems.length > 0) {
        e.preventDefault();
        activeSearchIndex = (activeSearchIndex + 1) % currentBarSearchItems.length;
        updateSearchHighlight();
      } else if (e.key === "ArrowUp" && currentBarSearchItems.length > 0) {
        e.preventDefault();
        activeSearchIndex = (activeSearchIndex - 1 + currentBarSearchItems.length) % currentBarSearchItems.length;
        updateSearchHighlight();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (activeSearchIndex >= 0 && currentBarSearchItems[activeSearchIndex]) {
          currentBarSearchItems[activeSearchIndex].run();
          closeSearchResults(true);
          searchInput.blur();
        }
      }
    });

    afosSystemBarSearch.addEventListener("mouseleave", () => {
      if (document.activeElement !== searchInput && searchInput.value.trim() === "") {
        afosSystemBarSearch.classList.remove("expanded");
      }
    });
  }

  // =============================
  // CENTER: 24H CLOCK & CALENDAR POPUP
  // =============================

  const SHORT_DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const SHORT_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const FULL_MONTHS = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"
  ];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function updateClockDisplay(now = new Date()) {
    if (!afosSystemBarClock) return;
    const dayStr = SHORT_DAYS[now.getDay()];
    const dateStr = `${pad2(now.getDate())} ${SHORT_MONTHS[now.getMonth()]}`;
    const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
    afosSystemBarClock.textContent = `${dayStr} · ${dateStr} · ${timeStr}`;
  }

  function renderCalendar(year, month) {
    if (!calGridEl || !calTitleBtn) return;

    calTitleBtn.textContent = `${FULL_MONTHS[month]} ${year}`;
    calGridEl.innerHTML = "";

    const firstDay = new Date(year, month, 1).getDay();
    // Monday-first index (0=Mo .. 6=Su)
    const offset = (firstDay + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const today = new Date();
    const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
    const todayDate = today.getDate();

    const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;

    for (let i = 0; i < totalCells; i++) {
      const cell = document.createElement("span");
      cell.className = "afos-cal-cell";

      if (i < offset) {
        cell.textContent = String(daysInPrevMonth - offset + i + 1);
        cell.classList.add("is-muted");
      } else if (i >= offset + daysInMonth) {
        cell.textContent = String(i - (offset + daysInMonth) + 1);
        cell.classList.add("is-muted");
      } else {
        const dayNum = i - offset + 1;
        cell.textContent = String(dayNum);
        if (isCurrentMonth && dayNum === todayDate) {
          cell.classList.add("is-today");
          cell.setAttribute("aria-current", "date");
        }
      }

      calGridEl.appendChild(cell);
    }
  }

  function positionCalendarPopup() {
    if (!afosSystemBarCalendar || !clockTrigger) return;
    const barRect = afosSystemBar.getBoundingClientRect();
    const popH = afosSystemBarCalendar.offsetHeight || 235;
    const canOpenAbove = barRect.top >= popH + 8;

    afosSystemBarCalendar.classList.toggle("opens-above", canOpenAbove);
    afosSystemBarCalendar.classList.toggle("opens-below", !canOpenAbove);
  }

  function openCalendar(pinned = false) {
    if (!afosSystemBarCalendar || !clockTrigger) return;

    if (afosCalendarState.closeTimer !== null) {
      clearTimeout(afosCalendarState.closeTimer);
      afosCalendarState.closeTimer = null;
    }

    closeStatusPopups();
    closeSearchResults(true);
    if (typeof closeStartMenu === "function") closeStartMenu();

    if (!afosCalendarState.open) {
      const now = new Date();
      afosCalendarState.year = now.getFullYear();
      afosCalendarState.month = now.getMonth();
      renderCalendar(afosCalendarState.year, afosCalendarState.month);
    }

    afosCalendarState.open = true;
    if (pinned) afosCalendarState.pinned = true;

    afosSystemBarCalendar.classList.remove("hidden");
    afosSystemBarCalendar.setAttribute("aria-hidden", "false");
    clockTrigger.setAttribute("aria-expanded", "true");
    positionCalendarPopup();
  }

  if (clockZone && clockTrigger && afosSystemBarCalendar) {
    clockZone.addEventListener("mouseenter", () => {
      openCalendar(false);
    });

    clockZone.addEventListener("mouseleave", () => {
      if (!afosCalendarState.pinned) {
        closeCalendar(false);
      }
    });

    clockTrigger.addEventListener("focus", () => {
      openCalendar(false);
    });

    clockTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (afosCalendarState.open && afosCalendarState.pinned) {
        closeCalendar(true);
      } else {
        openCalendar(true);
      }
    });

    afosSystemBarCalendar.addEventListener("click", (e) => {
      e.stopPropagation();
    });

    calPrevBtn?.addEventListener("click", () => {
      afosCalendarState.month--;
      if (afosCalendarState.month < 0) {
        afosCalendarState.month = 11;
        afosCalendarState.year--;
      }
      renderCalendar(afosCalendarState.year, afosCalendarState.month);
    });

    calNextBtn?.addEventListener("click", () => {
      afosCalendarState.month++;
      if (afosCalendarState.month > 11) {
        afosCalendarState.month = 0;
        afosCalendarState.year++;
      }
      renderCalendar(afosCalendarState.year, afosCalendarState.month);
    });

    calTitleBtn?.addEventListener("click", () => {
      const now = new Date();
      afosCalendarState.year = now.getFullYear();
      afosCalendarState.month = now.getMonth();
      renderCalendar(afosCalendarState.year, afosCalendarState.month);
    });
  }

  // =============================
  // RIGHT: SIMULATED STATUS POPUPS & VOLUME
  // =============================

  function toggleStatusPopup(btn, popup) {
    if (!btn || !popup) return;
    const willOpen = popup.classList.contains("hidden");
    closeCalendar(true);
    closeSearchResults(true);
    if (typeof closeStartMenu === "function") closeStartMenu();
    closeStatusPopups(willOpen ? popup : null);

    popup.classList.toggle("hidden", !willOpen);
    popup.setAttribute("aria-hidden", willOpen ? "false" : "true");
    btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  statusPopupPairs.forEach(({ btn, popup }) => {
    if (!btn || !popup) return;

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleStatusPopup(btn, popup);
    });

    popup.addEventListener("click", (e) => {
      e.stopPropagation();
    });
  });

  function applyVolumeUI(level) {
    const clamped = Math.max(0, Math.min(100, Math.round(level)));
    afosVolumeLevel = clamped;
    if (clamped > 0) afosLastNonZeroVolume = clamped;

    if (volumeSlider) volumeSlider.value = String(clamped);
    if (volumeValueLabel) volumeValueLabel.textContent = `${clamped}%`;
    if (volumeBarPct) volumeBarPct.textContent = `${clamped}%`;
    if (afosSystemBarVolume) {
      afosSystemBarVolume.setAttribute("aria-label", `Volume control: ${clamped}%`);
      afosSystemBarVolume.setAttribute("title", `Volume: ${clamped}%`);
      afosSystemBarVolume.classList.toggle("is-muted", clamped === 0);
    }
    if (volumeMuteBtn) {
      volumeMuteBtn.textContent = clamped === 0 ? "Unmute" : "Mute";
    }
    if (volumeWave1) {
      volumeWave1.style.display = clamped === 0 ? "none" : "";
    }
    if (volumeWave2) {
      volumeWave2.style.display = clamped <= 50 ? "none" : "";
    }

    try {
      sessionStorage.setItem(VOLUME_SESSION_KEY, String(clamped));
    } catch (_) {}
  }

  if (volumeSlider) {
    volumeSlider.addEventListener("input", () => {
      applyVolumeUI(parseInt(volumeSlider.value, 10));
    });
  }

  if (volumeMuteBtn) {
    volumeMuteBtn.addEventListener("click", () => {
      if (afosVolumeLevel === 0) {
        applyVolumeUI(afosLastNonZeroVolume || 65);
      } else {
        applyVolumeUI(0);
      }
    });
  }

  function applyWifiUI(enabled) {
    afosWifiEnabled = Boolean(enabled);
    if (afosSystemBarWifi) {
      afosSystemBarWifi.classList.toggle("is-off", !afosWifiEnabled);
      const label = afosWifiEnabled ? "Wi-Fi status: Connected, Signal Excellent" : "Wi-Fi status: Disconnected";
      afosSystemBarWifi.setAttribute("aria-label", label);
      afosSystemBarWifi.setAttribute("title", afosWifiEnabled ? "Wi-Fi: Connected (Excellent)" : "Wi-Fi: Disconnected");
    }
    if (wifiStateLabel) wifiStateLabel.textContent = afosWifiEnabled ? "Connected" : "Disconnected";
    if (wifiSubLabel) wifiSubLabel.textContent = afosWifiEnabled ? "Signal: Excellent (Simulated)" : "Airplane / offline simulation";
    if (wifiToggleBtn) wifiToggleBtn.textContent = afosWifiEnabled ? "Disconnect" : "Connect";
    try { sessionStorage.setItem(WIFI_SESSION_KEY, afosWifiEnabled ? "1" : "0"); } catch (_) {}
  }

  function applyBluetoothUI(enabled) {
    afosBluetoothEnabled = Boolean(enabled);
    if (afosSystemBarBluetooth) {
      afosSystemBarBluetooth.classList.toggle("is-off", !afosBluetoothEnabled);
      const label = afosBluetoothEnabled ? "Bluetooth status: ON" : "Bluetooth status: OFF";
      afosSystemBarBluetooth.setAttribute("aria-label", label);
      afosSystemBarBluetooth.setAttribute("title", label);
    }
    if (bluetoothBarState) bluetoothBarState.textContent = afosBluetoothEnabled ? "ON" : "OFF";
    if (bluetoothStateLabel) bluetoothStateLabel.textContent = afosBluetoothEnabled ? "Bluetooth: ON" : "Bluetooth: OFF";
    if (bluetoothToggleBtn) bluetoothToggleBtn.textContent = afosBluetoothEnabled ? "Turn Off" : "Turn On";
    try { sessionStorage.setItem(BT_SESSION_KEY, afosBluetoothEnabled ? "1" : "0"); } catch (_) {}
  }

  function renderNotificationsPopup() {
    if (!notifList || !notifEmpty || !notifBadge) return;
    const mgr = window.afosNotifications;
    const items = mgr ? mgr.getAll() : [];
    const unread = mgr ? mgr.getUnreadCount() : 0;

    notifBadge.textContent = String(unread);
    notifBadge.classList.toggle("hidden", unread === 0);
    if (notifBtn) notifBtn.setAttribute("aria-label", `Notifications (${unread})`);
    if (notifClearBtn) notifClearBtn.disabled = items.length === 0;

    notifList.innerHTML = "";
    notifEmpty.classList.toggle("hidden", items.length > 0);
    items.forEach(item => {
      const card = document.createElement("div");
      card.className = "afos-notif-item" + (item.type === "error" ? " is-error" : "");

      const top = document.createElement("div");
      top.className = "afos-notif-item-top";
      const title = document.createElement("span");
      title.className = "afos-notif-item-title";
      title.textContent = item.title;
      const time = document.createElement("span");
      time.className = "afos-notif-item-time";
      time.textContent = item.timestamp;
      top.append(title, time);

      const msg = document.createElement("div");
      msg.className = "afos-notif-item-msg";
      msg.textContent = item.message;

      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "afos-notif-item-dismiss";
      dismiss.textContent = "Dismiss";
      dismiss.addEventListener("click", () => mgr && mgr.dismiss(item.id));

      card.append(top, msg, dismiss);
      notifList.appendChild(card);
    });
  }

  if (wifiToggleBtn) {
    wifiToggleBtn.addEventListener("click", () => {
      applyWifiUI(!afosWifiEnabled);
      document.dispatchEvent(new CustomEvent("afos:tray-change", { detail: { wifi: afosWifiEnabled, bluetooth: afosBluetoothEnabled } }));
    });
  }

  if (bluetoothToggleBtn) {
    bluetoothToggleBtn.addEventListener("click", () => {
      applyBluetoothUI(!afosBluetoothEnabled);
      document.dispatchEvent(new CustomEvent("afos:tray-change", { detail: { wifi: afosWifiEnabled, bluetooth: afosBluetoothEnabled } }));
    });
  }

  if (notifBtn) {
    notifBtn.addEventListener("click", () => {
      if (notifPopup && !notifPopup.classList.contains("hidden") && window.afosNotifications) {
        window.afosNotifications.markAllRead();
      }
    });
  }

  if (notifClearBtn) {
    notifClearBtn.addEventListener("click", () => {
      if (window.afosNotifications) window.afosNotifications.clearAll();
    });
  }

  document.addEventListener("afos:notifications-change", renderNotificationsPopup);

  function syncSwitchControl(btn, checked) {
    if (!btn) return;
    btn.classList.toggle("is-on", Boolean(checked));
    btn.setAttribute("aria-checked", checked ? "true" : "false");
    const label = btn.querySelector(".afos-switch-state");
    if (label) label.textContent = checked ? "ON" : "OFF";
  }

  function syncSeasonControlUI() {
    const snowApi = window.afosSeasonalSnow;
    const isWinter = Boolean(snowApi && snowApi.isWinterDate());
    if (seasonTrayItem) {
      seasonTrayItem.classList.toggle("hidden", !isWinter);
    }
    if (!snowApi || !isWinter) return;
    const st = snowApi.getSeasonState();
    syncSwitchControl(seasonSnowfallToggle, st.snowfallEnabled);
    syncSwitchControl(seasonGroundToggle, st.groundSnowEnabled);
    syncSwitchControl(seasonCleanToggle, st.cleanEnabled);
  }

  seasonSnowfallToggle?.addEventListener("click", () => {
    const snowApi = window.afosSeasonalSnow;
    if (!snowApi) return;
    const curr = snowApi.getSeasonState();
    snowApi.setSnowfallEnabled(!curr.snowfallEnabled);
    syncSeasonControlUI();
  });

  seasonGroundToggle?.addEventListener("click", () => {
    const snowApi = window.afosSeasonalSnow;
    if (!snowApi) return;
    const curr = snowApi.getSeasonState();
    snowApi.setGroundSnowEnabled(!curr.groundSnowEnabled);
    syncSeasonControlUI();
  });

  seasonCleanToggle?.addEventListener("click", () => {
    const snowApi = window.afosSeasonalSnow;
    if (!snowApi) return;
    const curr = snowApi.getSeasonState();
    snowApi.setCleanEnabled(!curr.cleanEnabled);
    syncSeasonControlUI();
  });

  document.addEventListener("afos:season-state-change", syncSeasonControlUI);

  syncSeasonControlUI();
  applyWifiUI(afosWifiEnabled);
  applyBluetoothUI(afosBluetoothEnabled);
  renderNotificationsPopup();
  applyVolumeUI(afosVolumeLevel);
  updateClockDisplay(new Date());

  window.afosSystemBar = {
    el: afosSystemBar,
    closeAllPopups,
    hasOpenPopup,
    updateClockDisplay,
    getVolumeLevel: () => afosVolumeLevel,
    isWifiEnabled: () => afosWifiEnabled,
    setWifiEnabled: applyWifiUI,
    isBluetoothEnabled: () => afosBluetoothEnabled,
    setBluetoothEnabled: applyBluetoothUI,
    getBarHeight: () => afosSystemBar.offsetHeight || 36
  };
})();
