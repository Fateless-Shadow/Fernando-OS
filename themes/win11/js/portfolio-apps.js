// =============================
// AF-OS P2 PORTFOLIO APPS & SETTINGS PANES
// Reuses central appRegistry, launchApp, afosAppManager, theme tokens,
// afosNotifications, afosErrorSystem, and afosSystemBar.
// =============================

(function initAfosPortfolioApps() {
  const projects = typeof afosProjects !== "undefined" ? afosProjects : [];
  const profile = typeof afosProfile !== "undefined" ? afosProfile : {};

  function openProjectReadme(project) {
    const repoUrl = project && project.repoUrl ? String(project.repoUrl) : "";
    const match = repoUrl.match(/github\.com\/Fateless-Shadow\/([^/?#]+)/i);
    if (match && window.afosReadmeViewer) {
      window.afosReadmeViewer.openReadme({
        repo: match[1],
        branch: "main",
        path: "README.md"
      });
      return;
    }
    if (window.afosFilesExplorer && typeof launchApp === "function") {
      launchApp("files");
      return;
    }
    if (window.afosReadmeViewer) {
      window.afosReadmeViewer.openReadme({
        repo: "Fernando-OS",
        branch: "main",
        path: "README.md"
      });
    }
  }

  // -----------------------------
  // 2. BROWSER / PROJECT VIEWER
  // -----------------------------
  const viewerSelect = document.getElementById("viewer-project-select");
  const viewerReloadBtn = document.getElementById("viewer-reload-btn");
  const viewerSourceBtn = document.getElementById("viewer-source-btn");
  const viewerExtLink = document.getElementById("viewer-external-link");
  const viewerFallbackExt = document.getElementById("viewer-fallback-ext");
  const viewerMeta = document.getElementById("viewer-meta");
  const viewerIframe = document.getElementById("viewer-iframe");
  const viewerLoading = document.getElementById("viewer-loading");
  const viewerError = document.getElementById("viewer-error");
  const viewerErrorMsg = document.getElementById("viewer-error-msg");
  const viewerRetryBtn = document.getElementById("viewer-retry-btn");

  let activeViewerProjectId = projects[0] ? projects[0].id : "andrew-os";
  let viewerTimeout = null;

  function populateViewerSelect() {
    if (!viewerSelect) return;
    viewerSelect.innerHTML = "";
    projects.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      viewerSelect.appendChild(opt);
    });
  }

  function loadProjectIntoViewer(projectId, shouldNavigate = true) {
    const proj = projects.find(p => p.id === projectId);
    if (!proj) {
      if (viewerError && viewerErrorMsg) {
        viewerErrorMsg.textContent = `Project "${projectId}" not found in portfolio registry.`;
        viewerError.classList.remove("hidden");
      }
      if (typeof afosErrorSystem !== "undefined") {
        afosErrorSystem.report("Project Viewer", `Unknown project "${projectId}"`);
      }
      return;
    }

    activeViewerProjectId = proj.id;
    if (viewerSelect) viewerSelect.value = proj.id;
    if (viewerExtLink) viewerExtLink.href = proj.liveUrl;
    if (viewerFallbackExt) viewerFallbackExt.href = proj.liveUrl;
    if (viewerSourceBtn) {
      viewerSourceBtn.dataset.projectId = proj.id;
    }
    if (viewerMeta) {
      viewerMeta.innerHTML = "";
      const titleSpan = document.createElement("strong");
      titleSpan.textContent = proj.name;
      const techSpan = document.createElement("span");
      techSpan.textContent = ` · ${proj.tech.join(", ")} · ${proj.status}`;
      viewerMeta.append(titleSpan, techSpan);
    }

    if (!shouldNavigate || !viewerIframe) return;

    if (viewerTimeout) {
      clearTimeout(viewerTimeout);
      viewerTimeout = null;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (viewerLoading) viewerLoading.classList.add("hidden");
      if (viewerError && viewerErrorMsg) {
        viewerErrorMsg.textContent = "You appear to be offline. Live project preview cannot be loaded.";
        viewerError.classList.remove("hidden");
      }
      viewerIframe.src = "about:blank";
      return;
    }

    if (viewerError) viewerError.classList.add("hidden");
    if (viewerLoading) viewerLoading.classList.remove("hidden");
    viewerIframe.src = proj.liveUrl;

    viewerTimeout = setTimeout(() => {
      if (viewerLoading) viewerLoading.classList.add("hidden");
    }, 9000);
  }

  function openProjectInViewer(projectId) {
    if (typeof launchApp === "function") launchApp("viewer");
    loadProjectIntoViewer(projectId || activeViewerProjectId, true);
  }

  if (viewerSelect) {
    populateViewerSelect();
    loadProjectIntoViewer(activeViewerProjectId, false);
    viewerSelect.addEventListener("change", () => loadProjectIntoViewer(viewerSelect.value, true));
  }

  viewerIframe?.addEventListener("load", () => {
    if (viewerTimeout) {
      clearTimeout(viewerTimeout);
      viewerTimeout = null;
    }
    if (viewerLoading) viewerLoading.classList.add("hidden");
  });

  viewerIframe?.addEventListener("error", () => {
    if (viewerTimeout) {
      clearTimeout(viewerTimeout);
      viewerTimeout = null;
    }
    if (viewerLoading) viewerLoading.classList.add("hidden");
    if (viewerError && viewerErrorMsg) {
      viewerErrorMsg.textContent = "Failed to embed project preview. Open externally or retry.";
      viewerError.classList.remove("hidden");
    }
  });

  viewerReloadBtn?.addEventListener("click", () => loadProjectIntoViewer(activeViewerProjectId, true));
  viewerRetryBtn?.addEventListener("click", () => loadProjectIntoViewer(activeViewerProjectId, true));
  viewerSourceBtn?.addEventListener("click", () => {
    const proj = projects.find(p => p.id === (viewerSourceBtn.dataset.projectId || activeViewerProjectId));
    openProjectReadme(proj);
  });

  // Unload viewer iframe when window is closed & refresh when opened cleanly
  document.addEventListener("afos:app-state-change", (e) => {
    const detail = e.detail;
    if (!detail) return;
    if (detail.id === "viewer" && detail.closed && viewerIframe && viewerIframe.getAttribute("src") !== "about:blank") {
      if (viewerTimeout) { clearTimeout(viewerTimeout); viewerTimeout = null; }
      viewerIframe.src = "about:blank";
      if (viewerLoading) viewerLoading.classList.add("hidden");
      if (viewerError) viewerError.classList.add("hidden");
    }
  });

  document.addEventListener("afos:window-opened", (e) => {
    const winId = e.detail?.windowId;
    if (winId === "viewer-window" && viewerIframe && viewerIframe.getAttribute("src") === "about:blank") {
      loadProjectIntoViewer(activeViewerProjectId, true);
    } else if (winId === "sysinfo-window") {
      renderSystemInfo();
    } else if (winId === "settings-window") {
      renderSettingsDynamicPane(activeSettingsPane);
    }
  });

  // -----------------------------
  // 3. PROJECTS LAUNCHER & SEARCH (#portfolio-window)
  // -----------------------------
  const portfolioGrid = document.getElementById("portfolio-grid");
  const portfolioTabsEl = document.getElementById("portfolio-tabs");
  const portfolioSearchInput = document.getElementById("portfolio-search-input");
  const portfolioEmptyState = document.getElementById("portfolio-empty-state");

  let activePortfolioFilter = "all";
  let portfolioQuery = "";

  function renderPortfolioProjects() {
    if (!portfolioGrid) return;
    const q = portfolioQuery.trim().toLowerCase();

    const filtered = projects.filter(p => {
      if (activePortfolioFilter !== "all" && p.category !== activePortfolioFilter) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.description} ${p.categoryLabel} ${p.tech.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });

    portfolioGrid.innerHTML = "";
    if (portfolioEmptyState) {
      portfolioEmptyState.classList.toggle("hidden", filtered.length > 0);
    }

    filtered.forEach(p => {
      const card = document.createElement("div");
      card.className = "project-card";
      card.dataset.category = p.category;
      card.dataset.projectId = p.id;

      const preview = document.createElement("div");
      preview.className = "project-preview";
      const img = document.createElement("img");
      img.src = p.preview;
      img.alt = p.name;
      img.className = "project-image";
      img.loading = "lazy";
      preview.appendChild(img);

      const brief = document.createElement("div");
      brief.className = "project-brief";
      const title = document.createElement("h3");
      title.className = "project-title";
      title.textContent = p.name;
      const desc = document.createElement("p");
      desc.className = "project-description";
      desc.textContent = p.description;
      const meta = document.createElement("div");
      meta.className = "project-meta-chips";
      const catChip = document.createElement("span");
      catChip.className = "project-chip is-accent";
      catChip.textContent = p.categoryLabel;
      meta.appendChild(catChip);
      p.tech.slice(0, 3).forEach(t => {
        const chip = document.createElement("span");
        chip.className = "project-chip";
        chip.textContent = t;
        meta.appendChild(chip);
      });
      brief.append(title, desc, meta);

      const expanded = document.createElement("div");
      expanded.className = "project-expanded";
      expanded.style.display = "none";
      const expTitle = document.createElement("h3");
      expTitle.textContent = p.name;
      const expDesc = document.createElement("p");
      expDesc.textContent = p.description;
      const expTech = document.createElement("p");
      expTech.className = "tech-stack";
      expTech.textContent = `Tech: ${p.tech.join(", ")} · Status: ${p.status}`;

      const btns = document.createElement("div");
      btns.className = "project-buttons";

      const launchViewerBtn = document.createElement("button");
      launchViewerBtn.type = "button";
      launchViewerBtn.className = "project-btn live-btn";
      launchViewerBtn.textContent = p.appId ? "Open App" : "Preview";
      launchViewerBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (p.appId && typeof launchApp === "function") {
          launchApp(p.appId);
        } else {
          openProjectInViewer(p.id);
        }
      });

      const srcBtn = document.createElement("button");
      srcBtn.type = "button";
      srcBtn.className = "project-btn";
      srcBtn.textContent = "Files";
      srcBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openProjectReadme(p);
      });

      const ghLink = document.createElement("a");
      ghLink.href = p.repoUrl;
      ghLink.target = "_blank";
      ghLink.rel = "noopener noreferrer";
      ghLink.className = "project-btn github-btn";
      ghLink.textContent = "GitHub";
      ghLink.addEventListener("click", (ev) => ev.stopPropagation());

      btns.append(launchViewerBtn, srcBtn, ghLink);
      expanded.append(expTitle, expDesc, expTech, btns);

      card.addEventListener("click", () => {
        const isExpanded = expanded.style.display !== "none";
        expanded.style.display = isExpanded ? "none" : "flex";
        brief.style.display = isExpanded ? "flex" : "none";
      });

      card.append(preview, brief, expanded);
      portfolioGrid.appendChild(card);
    });
  }

  if (portfolioGrid) {
    renderPortfolioProjects();
  }

  portfolioTabsEl?.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      portfolioTabsEl.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      activePortfolioFilter = btn.dataset.filter || "all";
      renderPortfolioProjects();
    });
  });

  portfolioSearchInput?.addEventListener("input", () => {
    portfolioQuery = portfolioSearchInput.value || "";
    renderPortfolioProjects();
  });

  // Override global focusPortfolioProjectCard cleanly so registry project shortcuts work with dynamic cards
  window.focusPortfolioProjectCard = function focusDynamicPortfolioCard(projectTitle) {
    if (!projectTitle || !portfolioGrid) return;
    activePortfolioFilter = "all";
    portfolioQuery = "";
    if (portfolioSearchInput) portfolioSearchInput.value = "";
    portfolioTabsEl?.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
    renderPortfolioProjects();
    portfolioGrid.querySelectorAll(".project-card").forEach(card => {
      const titleEl = card.querySelector(".project-title");
      const expanded = card.querySelector(".project-expanded");
      const brief = card.querySelector(".project-brief");
      if (titleEl && titleEl.textContent.trim().toLowerCase().includes(projectTitle.toLowerCase()) && expanded && brief) {
        brief.style.display = "none";
        expanded.style.display = "flex";
        card.scrollIntoView({ block: "nearest" });
      }
    });
  };

  // Section 4 (Files / Local Disk A:) is handled cleanly by js/files-explorer.js + js/github-fs.js.

  // -----------------------------
  // 5. GITHUB APP REPOSITORIES (#git-window) & ABOUT QUICK LINKS
  // -----------------------------
  const githubReposList = document.getElementById("github-repos-list");
  if (githubReposList) {
    const uniqueRepos = [];
    const seen = new Set();
    projects.forEach(p => {
      if (seen.has(p.repoName)) return;
      seen.add(p.repoName);
      uniqueRepos.push(p);
    });

    githubReposList.innerHTML = "";
    uniqueRepos.forEach(p => {
      const card = document.createElement("div");
      card.className = "github-repo-card";

      const head = document.createElement("div");
      head.className = "github-repo-head";
      const nameLink = document.createElement("a");
      nameLink.href = p.repoUrl;
      nameLink.target = "_blank";
      nameLink.rel = "noopener noreferrer";
      nameLink.textContent = p.repoName;
      const badge = document.createElement("span");
      badge.className = "project-chip";
      badge.textContent = p.tech[0] || "Web";
      head.append(nameLink, badge);

      const desc = document.createElement("p");
      desc.className = "github-repo-desc";
      desc.textContent = p.description;

      const actions = document.createElement("div");
      actions.className = "github-repo-actions";
      const srcBtn = document.createElement("button");
      srcBtn.type = "button";
      srcBtn.className = "afos-inline-btn";
      srcBtn.textContent = "Open Files";
      srcBtn.addEventListener("click", () => openProjectReadme(p));
      const liveBtn = document.createElement("button");
      liveBtn.type = "button";
      liveBtn.className = "afos-inline-btn is-primary";
      liveBtn.textContent = "Preview";
      liveBtn.addEventListener("click", () => openProjectInViewer(p.id));
      actions.append(srcBtn, liveBtn);

      card.append(head, desc, actions);
      githubReposList.appendChild(card);
    });
  }

  document.querySelectorAll(".about-quick-links [data-launch]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.launch;
      if (id && typeof launchApp === "function") launchApp(id);
    });
  });

  // -----------------------------
  // 6. CALCULATOR (#calc-window)
  // -----------------------------
  const calcExprEl = document.getElementById("calc-expr");
  const calcDisplayEl = document.getElementById("calc-display");
  const calcKeysEl = document.getElementById("calc-keys");

  const calc = {
    display: "0",
    prev: null,
    op: null,
    waitingNext: false,
    error: false
  };

  function updateCalcUI() {
    if (calcDisplayEl) calcDisplayEl.textContent = calc.display;
    if (calcExprEl) {
      const opLabel = calc.op === "*" ? "×" : (calc.op === "/" ? "÷" : (calc.op || ""));
      calcExprEl.textContent = (calc.prev !== null && opLabel) ? `${calc.prev} ${opLabel}` : "\u00a0";
    }
  }

  function computeArithmetic(a, op, b) {
    if (op === "+") return a + b;
    if (op === "-") return a - b;
    if (op === "*") return a * b;
    if (op === "/") {
      if (b === 0) return null;
      return a / b;
    }
    return b;
  }

  function formatCalcNumber(num) {
    if (num === null || !Number.isFinite(num)) return "Error";
    return String(Math.round(num * 1e10) / 1e10);
  }

  function handleCalcAction(type, val = "") {
    if (type === "clear") {
      calc.display = "0";
      calc.prev = null;
      calc.op = null;
      calc.waitingNext = false;
      calc.error = false;
      updateCalcUI();
      return;
    }

    if (calc.error) {
      if (type === "digit" || type === "dot") {
        calc.display = type === "dot" ? "0." : val;
        calc.error = false;
        calc.prev = null;
        calc.op = null;
        calc.waitingNext = false;
        updateCalcUI();
      }
      return;
    }

    if (type === "digit") {
      if (calc.waitingNext || calc.display === "0") {
        calc.display = val;
        calc.waitingNext = false;
      } else if (calc.display.length < 16) {
        calc.display += val;
      }
    } else if (type === "dot") {
      if (calc.waitingNext) {
        calc.display = "0.";
        calc.waitingNext = false;
      } else if (!calc.display.includes(".")) {
        calc.display += ".";
      }
    } else if (type === "del") {
      if (!calc.waitingNext) {
        calc.display = calc.display.length > 1 ? calc.display.slice(0, -1) : "0";
        if (calc.display === "-") calc.display = "0";
      }
    } else if (type === "sign") {
      if (calc.display !== "0") {
        calc.display = calc.display.startsWith("-") ? calc.display.slice(1) : "-" + calc.display;
      }
    } else if (type === "percent") {
      calc.display = formatCalcNumber(parseFloat(calc.display) / 100);
    } else if (type === "op") {
      const current = parseFloat(calc.display);
      if (calc.prev !== null && calc.op && !calc.waitingNext) {
        const res = computeArithmetic(calc.prev, calc.op, current);
        if (res === null) {
          calc.display = "Cannot divide by zero";
          calc.error = true;
          calc.prev = null;
          calc.op = null;
          updateCalcUI();
          return;
        }
        calc.prev = res;
        calc.display = formatCalcNumber(res);
      } else {
        calc.prev = current;
      }
      calc.op = val;
      calc.waitingNext = true;
    } else if (type === "eq") {
      if (calc.prev !== null && calc.op) {
        const res = computeArithmetic(calc.prev, calc.op, parseFloat(calc.display));
        if (res === null) {
          calc.display = "Cannot divide by zero";
          calc.error = true;
        } else {
          calc.display = formatCalcNumber(res);
        }
        calc.prev = null;
        calc.op = null;
        calc.waitingNext = true;
      }
    }
    updateCalcUI();
  }

  calcKeysEl?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-calc]");
    if (!btn) return;
    handleCalcAction(btn.dataset.calc, btn.dataset.val || "");
  });

  const calcWindow = document.getElementById("calc-window");
  calcWindow?.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); handleCalcAction("digit", e.key); }
    else if (e.key === ".") { e.preventDefault(); handleCalcAction("dot"); }
    else if (["+", "-", "*", "/"].includes(e.key)) { e.preventDefault(); handleCalcAction("op", e.key); }
    else if (e.key === "Enter" || e.key === "=") { e.preventDefault(); handleCalcAction("eq"); }
    else if (e.key === "Backspace") { e.preventDefault(); handleCalcAction("del"); }
    else if (e.key === "Delete" || e.key.toLowerCase() === "c") { e.preventDefault(); handleCalcAction("clear"); }
  });

  // -----------------------------
  // 7. NOTEPAD (#notepad-window)
  // -----------------------------
  const NOTES_STORAGE_KEY = "mrFernandoOS.notes";
  const notepadSelect = document.getElementById("notepad-select");
  const notepadEditor = document.getElementById("notepad-editor");
  const notepadNewBtn = document.getElementById("notepad-new-btn");
  const notepadSaveBtn = document.getElementById("notepad-save-btn");
  const notepadDownloadBtn = document.getElementById("notepad-download-btn");
  const notepadSaveState = document.getElementById("notepad-save-state");
  const notepadCounts = document.getElementById("notepad-counts");
  const notepadConfirm = document.getElementById("notepad-confirm");
  const notepadDiscardYes = document.getElementById("notepad-discard-yes");
  const notepadDiscardNo = document.getElementById("notepad-discard-no");

  function loadNotesMap() {
    try {
      const raw = localStorage.getItem(NOTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) return parsed;
      }
    } catch (_) { }
    return {
      "Welcome Note.txt": "Welcome to AF-OS Notepad.\nNotes entered here persist locally in your browser."
    };
  }

  function saveNotesMap(map) {
    try { localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(map)); } catch (_) { }
  }

  let notesMap = loadNotesMap();
  let activeNoteTitle = Object.keys(notesMap)[0];
  let notepadDirty = false;
  let pendingNewAction = null;

  function renderNotepadSelect() {
    if (!notepadSelect) return;
    notepadSelect.innerHTML = "";
    Object.keys(notesMap).forEach(name => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      notepadSelect.appendChild(opt);
    });
    notepadSelect.value = activeNoteTitle;
  }

  function updateNotepadStats() {
    const val = notepadEditor ? notepadEditor.value : "";
    const words = val.trim() === "" ? 0 : val.trim().split(/\s+/).length;
    if (notepadCounts) notepadCounts.textContent = `${words} words · ${val.length} chars`;
    if (notepadSaveState) notepadSaveState.textContent = notepadDirty ? "Unsaved changes" : "Saved";
  }

  function saveCurrentNote() {
    if (!notepadEditor) return;
    notesMap[activeNoteTitle] = notepadEditor.value;
    saveNotesMap(notesMap);
    notepadDirty = false;
    updateNotepadStats();
    showToast(`Saved "${activeNoteTitle}"`);
  }

  function loadNoteByTitle(title) {
    activeNoteTitle = title;
    if (notepadEditor) notepadEditor.value = notesMap[title] || "";
    notepadDirty = false;
    renderNotepadSelect();
    updateNotepadStats();
  }

  if (notepadEditor) {
    renderNotepadSelect();
    loadNoteByTitle(activeNoteTitle);

    notepadEditor.addEventListener("input", () => {
      notepadDirty = (notepadEditor.value !== (notesMap[activeNoteTitle] || ""));
      updateNotepadStats();
    });

    notepadEditor.addEventListener("keydown", (e) => {
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveCurrentNote();
      }
    });

    notepadSelect?.addEventListener("change", () => {
      const target = notepadSelect.value;
      if (notepadDirty) {
        pendingNewAction = () => loadNoteByTitle(target);
        notepadConfirm?.classList.remove("hidden");
        notepadSelect.value = activeNoteTitle;
      } else {
        loadNoteByTitle(target);
      }
    });

    const createBlankNote = () => {
      let n = Object.keys(notesMap).length + 1;
      let name = `Note ${n}.txt`;
      while (notesMap[name]) { n++; name = `Note ${n}.txt`; }
      notesMap[name] = "";
      saveNotesMap(notesMap);
      loadNoteByTitle(name);
    };

    notepadNewBtn?.addEventListener("click", () => {
      if (notepadDirty) {
        pendingNewAction = createBlankNote;
        notepadConfirm?.classList.remove("hidden");
      } else {
        createBlankNote();
      }
    });

    notepadDiscardYes?.addEventListener("click", () => {
      notepadConfirm?.classList.add("hidden");
      const fn = pendingNewAction;
      pendingNewAction = null;
      if (fn) fn();
    });

    notepadDiscardNo?.addEventListener("click", () => {
      notepadConfirm?.classList.add("hidden");
      pendingNewAction = null;
    });

    notepadSaveBtn?.addEventListener("click", saveCurrentNote);

    notepadDownloadBtn?.addEventListener("click", () => {
      const blob = new Blob([notepadEditor.value], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = activeNoteTitle;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    });
  }

  // -----------------------------
  // 8. SYSTEM INFORMATION (#sysinfo-window)
  // -----------------------------
  const sysinfoGrid = document.getElementById("sysinfo-content");

  function renderSystemInfo() {
    if (!sysinfoGrid) return;
    const runningCount = window.afosAppManager ? window.afosAppManager.getRunningApps().length : 0;
    const rows = [
      ["OS Environment", profile.version || "AF-OS 1.0"],
      ["Architecture", profile.stack || "HTML5, CSS3, Vanilla JS"],
      ["Portfolio Author", profile.name || "Andrew Amirtharaj Fernando"],
      ["Theme", `${document.body.dataset.appearanceMode || "dark"} (${document.body.dataset.theme || "dark"})`],
      ["Open Applications", String(runningCount)],
      ["Platform", navigator.platform || "Web"],
      ["Screen Resolution", `${window.screen.width} × ${window.screen.height}`],
      ["Viewport Size", `${window.innerWidth} × ${window.innerHeight}`],
      ["Pixel Ratio", `${window.devicePixelRatio || 1}x`],
      ["Network Status", (typeof navigator.onLine === "boolean" && !navigator.onLine) ? "Offline" : "Online"],
      ["User Agent", navigator.userAgent]
    ];

    sysinfoGrid.innerHTML = "";
    rows.forEach(([label, value]) => {
      const item = document.createElement("div");
      item.className = "sysinfo-row";
      const k = document.createElement("span");
      k.className = "sysinfo-key";
      k.textContent = label;
      const v = document.createElement("span");
      v.className = "sysinfo-val";
      v.textContent = value;
      item.append(k, v);
      sysinfoGrid.appendChild(item);
    });
  }

  renderSystemInfo();
  window.addEventListener("resize", renderSystemInfo);
  document.addEventListener("afos:app-state-change", renderSystemInfo);

  // -----------------------------
  // 9. SETTINGS COMPLETION (#settings-window)
  // -----------------------------
  const settingsNavItems = Array.from(document.querySelectorAll("#settings-window .settings-nav-item"));
  const settingsSearchInput = document.getElementById("settings-search-input");
  const settingsAppearancePane = document.getElementById("settings-appearance-pane");
  const settingsDynamicPane = document.getElementById("settings-dynamic-pane");

  let activeSettingsPane = "appearance";

  function makeSettingsCard(titleText, bodyBuilder) {
    const card = document.createElement("div");
    card.className = "settings-card";
    if (titleText) {
      const title = document.createElement("div");
      title.className = "settings-row-title";
      title.textContent = titleText;
      card.appendChild(title);
    }
    bodyBuilder(card);
    return card;
  }

  function renderSettingsDynamicPane(paneId) {
    activeSettingsPane = paneId || "appearance";
    if (!settingsAppearancePane || !settingsDynamicPane) return;

    if (activeSettingsPane === "appearance") {
      settingsAppearancePane.classList.remove("hidden");
      settingsDynamicPane.classList.add("hidden");
      settingsDynamicPane.innerHTML = "";
      return;
    }

    settingsAppearancePane.classList.add("hidden");
    settingsDynamicPane.classList.remove("hidden");
    settingsDynamicPane.innerHTML = "";

    const heading = document.createElement("h2");
    heading.className = "settings-heading";
    const activeItem = settingsNavItems.find(i => i.dataset.pane === activeSettingsPane);
    heading.textContent = activeItem ? activeItem.textContent.trim() : activeSettingsPane;
    settingsDynamicPane.appendChild(heading);

    const bar = window.afosSystemBar;

    if (activeSettingsPane === "wifi") {
      const enabled = bar ? bar.isWifiEnabled() : true;
      settingsDynamicPane.appendChild(makeSettingsCard("Simulated Wireless Adapter", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = enabled ? "Status: Connected (Signal: Excellent, Simulated)" : "Status: Disconnected (Simulated)";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "afos-inline-btn is-primary";
        btn.textContent = enabled ? "Disconnect Wi-Fi" : "Connect Wi-Fi";
        btn.addEventListener("click", () => {
          bar?.setWifiEnabled(!enabled);
          renderSettingsDynamicPane("wifi");
        });
        c.append(p, btn);
      }));
    } else if (activeSettingsPane === "bluetooth") {
      const enabled = bar ? bar.isBluetoothEnabled() : true;
      settingsDynamicPane.appendChild(makeSettingsCard("Bluetooth Radio", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = `Bluetooth is currently ${enabled ? "ON" : "OFF"} (simulated tray state).`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "afos-inline-btn is-primary";
        btn.textContent = enabled ? "Turn Off Bluetooth" : "Turn On Bluetooth";
        btn.addEventListener("click", () => {
          bar?.setBluetoothEnabled(!enabled);
          renderSettingsDynamicPane("bluetooth");
        });
        c.append(p, btn);
      }));
    } else if (activeSettingsPane === "network") {
      settingsDynamicPane.appendChild(makeSettingsCard("Browser Network Status", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = `Navigator online state: ${navigator.onLine ? "Online" : "Offline"} · Simulated Wi-Fi: ${bar?.isWifiEnabled() ? "Connected" : "Disconnected"}`;
        c.appendChild(p);
      }));
    } else if (activeSettingsPane === "energy") {
      settingsDynamicPane.appendChild(makeSettingsCard("Power & Sleep Actions", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = "Simulated battery: 85%. Trigger simulated session power states:";
        const row = document.createElement("div");
        row.className = "settings-action-row";
        [["Sleep AF-OS", "sleep"], ["Lock AF-OS", "lock"], ["Restart AF-OS", "restart"]].forEach(([label, act]) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "afos-inline-btn";
          b.textContent = label;
          b.addEventListener("click", () => typeof triggerPowerAction === "function" && triggerPowerAction(act));
          row.appendChild(b);
        });
        c.append(p, row);
      }));
    } else if (activeSettingsPane === "general") {
      settingsDynamicPane.appendChild(makeSettingsCard("AF-OS System Overview", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = `${profile.version || "AF-OS 1.0"} · Open apps: ${window.afosAppManager ? window.afosAppManager.getRunningApps().length : 0}`;
        const row = document.createElement("div");
        row.className = "settings-action-row";
        const infoBtn = document.createElement("button");
        infoBtn.type = "button";
        infoBtn.className = "afos-inline-btn is-primary";
        infoBtn.textContent = "Open System Information";
        infoBtn.addEventListener("click", () => launchApp("sysinfo"));
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "afos-inline-btn";
        resetBtn.textContent = "Reset Desktop & Theme Prefs";
        resetBtn.addEventListener("click", () => {
          try {
            localStorage.removeItem("mrFernandoOS.appearance");
            localStorage.removeItem("mrFernandoOS.accent");
            localStorage.removeItem("mrFernandoOS.reducedMotion");
            localStorage.removeItem("mrFernandoOS.desktopIcons");
          } catch (_) { }
          if (typeof applyAppearanceMode === "function") applyAppearanceMode("dark", true);
          if (typeof applyAccentColor === "function") applyAccentColor("#0a84ff", true);
          if (typeof applyReducedMotionPref === "function") applyReducedMotionPref(false, true);
          if (typeof arrangeDesktopIcons === "function") arrangeDesktopIcons();
          showToast({ title: "Settings Reset", message: "Default AF-OS preferences restored", log: true });
        });
        row.append(infoBtn, resetBtn);
        c.append(p, row);
      }));
    } else if (activeSettingsPane === "accessibility") {
      settingsDynamicPane.appendChild(makeSettingsCard("Motion & Keyboard Accessibility", (c) => {
        const isReduced = document.body.classList.contains("reduce-motion");
        const row = document.createElement("div");
        row.className = "settings-action-row";
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "afos-inline-btn is-primary";
        toggleBtn.textContent = isReduced ? "Disable Reduced Motion" : "Enable Reduced Motion";
        toggleBtn.addEventListener("click", () => {
          if (typeof applyReducedMotionPref === "function") applyReducedMotionPref(!isReduced, true);
          renderSettingsDynamicPane("accessibility");
        });
        const helpBtn = document.createElement("button");
        helpBtn.type = "button";
        helpBtn.className = "afos-inline-btn";
        helpBtn.textContent = "View Shortcuts in Help";
        helpBtn.addEventListener("click", () => launchApp("help"));
        row.append(toggleBtn, helpBtn);
        c.appendChild(row);
      }));
    } else if (activeSettingsPane === "desktop") {
      settingsDynamicPane.appendChild(makeSettingsCard("Fixed 5-Icon Dock & Desktop Icons", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = "Permanent bottom dock: Click To Grow, About Me, Terminal, Files, Settings.";
        const row = document.createElement("div");
        row.className = "settings-action-row";
        const arrangeBtn = document.createElement("button");
        arrangeBtn.type = "button";
        arrangeBtn.className = "afos-inline-btn is-primary";
        arrangeBtn.textContent = "Arrange Desktop Icons";
        arrangeBtn.addEventListener("click", () => typeof arrangeDesktopIcons === "function" && arrangeDesktopIcons());
        const wpBtn = document.createElement("button");
        wpBtn.type = "button";
        wpBtn.className = "afos-inline-btn";
        wpBtn.textContent = "Customize Wallpaper";
        wpBtn.addEventListener("click", () => {
          settingsNavItems.forEach(i => i.classList.toggle("active", i.dataset.pane === "appearance"));
          renderSettingsDynamicPane("appearance");
        });
        row.append(arrangeBtn, wpBtn);
        c.append(p, row);
      }));
    } else if (activeSettingsPane === "displays") {
      settingsDynamicPane.appendChild(makeSettingsCard("Display Metrics", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = `Screen: ${window.screen.width}×${window.screen.height} · Viewport: ${window.innerWidth}×${window.innerHeight} · DPR: ${window.devicePixelRatio || 1}x`;
        c.appendChild(p);
      }));
    } else if (activeSettingsPane === "menubar") {
      settingsDynamicPane.appendChild(makeSettingsCard("Top System Bar & Notification Center", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = `Volume: ${bar ? bar.getVolumeLevel() : 65}% · Unread notifications: ${window.afosNotifications ? window.afosNotifications.getUnreadCount() : 0}`;
        c.appendChild(p);
      }));
    } else if (activeSettingsPane === "spotlight") {
      settingsDynamicPane.appendChild(makeSettingsCard("Search & Quick Switch", (c) => {
        const p = document.createElement("p");
        p.className = "settings-pane-copy";
        p.textContent = "Use Start Menu, Top Bar Search, or Ctrl + Alt + Tab to jump between open applications.";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "afos-inline-btn is-primary";
        btn.textContent = "Launch Quick Switch";
        btn.addEventListener("click", () => typeof triggerApplicationSwitcher === "function" && triggerApplicationSwitcher(1));
        c.append(p, btn);
      }));
    }
  }

  settingsNavItems.forEach(item => {
    item.addEventListener("click", () => {
      settingsNavItems.forEach(i => i.classList.remove("active"));
      item.classList.add("active");
      renderSettingsDynamicPane(item.dataset.pane || "appearance");
    });
  });

  settingsSearchInput?.addEventListener("input", () => {
    const q = (settingsSearchInput.value || "").trim().toLowerCase();
    settingsNavItems.forEach(item => {
      const label = item.textContent.trim().toLowerCase();
      item.classList.toggle("hidden", q !== "" && !label.includes(q));
    });
  });

  document.addEventListener("afos:tray-change", () => {
    if (activeSettingsPane === "wifi" || activeSettingsPane === "bluetooth" || activeSettingsPane === "network") {
      renderSettingsDynamicPane(activeSettingsPane);
    }
  });

  window.afosPortfolioApps = Object.freeze({
    openProjectInViewer,
    renderPortfolioProjects,
    renderSystemInfo,
    renderSettingsDynamicPane
  });
})();
