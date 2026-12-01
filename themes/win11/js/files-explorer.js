// =============================
// AF-OS FILES EXPLORER — LOCAL DISK (A:)
// Windows File Explorer-inspired UI/interaction layer backed
// dynamically by window.afosGithubFS (read-only GitHub source).
// =============================

(function initAfosFilesExplorer(globalScope) {
  const fsApi = globalScope.afosGithubFS;
  const explorerWindow = document.getElementById("explorer-window");
  const container = document.getElementById("file-system");
  if (!explorerWindow || !container || !fsApi) return;

  const titleEl = document.getElementById("explorer-window-title");
  const backBtn = document.getElementById("explorer-back");
  const forwardBtn = document.getElementById("explorer-forward");
  const upBtn = document.getElementById("explorer-up");
  const refreshBtn = document.getElementById("explorer-refresh");
  const viewBtn = document.getElementById("explorer-view");
  const viewLabelEl = document.getElementById("explorer-view-label");
  const sortBtn = document.getElementById("explorer-sort");
  const sortLabelEl = document.getElementById("explorer-sort-label");
  const searchInput = document.getElementById("explorer-search-input");
  const treeEl = document.getElementById("explorer-tree");
  const breadcrumbEl = document.getElementById("explorer-breadcrumb");
  const listHeaderEl = document.getElementById("explorer-list-header");
  const colSortBtns = Array.from(document.querySelectorAll("#explorer-list-header .explorer-col-btn[data-sort]"));
  const loadingEl = document.getElementById("explorer-loading");
  const errorEl = document.getElementById("explorer-error");
  const errorMsgEl = document.getElementById("explorer-error-msg");
  const retryBtn = document.getElementById("explorer-retry-btn");
  const metaBarEl = document.getElementById("explorer-meta-bar");
  const ctxMenuEl = document.getElementById("explorer-context-menu");

  const state = {
    repos: [],
    repo: null, // null = Local Disk (A:) root; string = repository name
    path: "", // "" = repo root; "themes/win11" = subfolder path
    backStack: [],
    forwardStack: [],
    viewMode: "details", // "details" (default) | "icons"
    sortBy: "name", // "name" | "type" | "size"
    sortAsc: true,
    query: "",
    selectedKey: null,
    renderedItems: [],
    reposLoaded: false,
    loadingCount: 0,
    error: null,
    treeExpanded: new Set(["A:"]),
    treeCache: new Map(), // repoLower -> tree object
    treeLoading: new Set() // repoLower currently loading tree for sidebar expansion
  };

  let navSeq = 0;

  function formatBytes(bytes) {
    if (typeof bytes !== "number" || Number.isNaN(bytes)) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getFileIconVariant(item) {
    const name = String(item?.name || "").toLowerCase();
    if (fsApi.isReadmeName(name) || /\.(md|markdown)$/.test(name)) {
      return { variant: "is-type-md", badge: "MD" };
    }
    const idx = name.lastIndexOf(".");
    if (idx === -1) return { variant: "is-type-generic", badge: "" };
    const ext = name.slice(idx + 1);
    if (ext === "html" || ext === "htm") return { variant: "is-type-html", badge: "HTML" };
    if (ext === "css" || ext === "scss") return { variant: "is-type-css", badge: "CSS" };
    if (ext === "js" || ext === "mjs" || ext === "cjs" || ext === "jsx") return { variant: "is-type-js", badge: "JS" };
    if (ext === "json") return { variant: "is-type-json", badge: "JSON" };
    if (item.isImage || ext === "ico") return { variant: "is-type-img", badge: "IMG" };
    return { variant: "is-type-generic", badge: "" };
  }

  function createImageFallbackGlyph() {
    const wrap = document.createElement("div");
    wrap.className = "afos-doc-glyph is-type-img afos-img-fallback";
    wrap.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 28 24");
    svg.classList.add("afos-fs-svg", "is-img-glyph");

    const frame = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    frame.setAttribute("x", "2");
    frame.setAttribute("y", "2.5");
    frame.setAttribute("width", "24");
    frame.setAttribute("height", "19");
    frame.setAttribute("rx", "2.5");
    frame.setAttribute("class", "afos-img-frame");

    const sun = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    sun.setAttribute("cx", "9.5");
    sun.setAttribute("cy", "8.5");
    sun.setAttribute("r", "2.1");
    sun.setAttribute("class", "afos-img-accent");

    const mtn = document.createElementNS("http://www.w3.org/2000/svg", "path");
    mtn.setAttribute("d", "M4.5 18.5l6.5-6.5 4.2 4.2 3.3-3.3 5 5.6z");
    mtn.setAttribute("class", "afos-img-mountain");

    svg.append(frame, sun, mtn);
    wrap.appendChild(svg);
    return wrap;
  }

  function createFileGlyph(item, isIconView = false) {
    if (item.isImage) {
      if (isIconView && item.downloadUrl) {
        const frame = document.createElement("div");
        frame.className = "explorer-thumb-frame";
        frame.setAttribute("aria-hidden", "true");

        const img = document.createElement("img");
        img.className = "explorer-thumb-img";
        img.src = item.downloadUrl;
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.addEventListener("error", () => {
          frame.replaceWith(createImageFallbackGlyph());
        });
        frame.appendChild(img);
        return frame;
      }
      return createImageFallbackGlyph();
    }

    const meta = getFileIconVariant(item);
    const wrap = document.createElement("div");
    wrap.className = `afos-doc-glyph ${meta.variant}${item.isReadme ? " is-readme" : ""}`;
    wrap.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 28");
    svg.classList.add("afos-fs-svg", "is-file-glyph");

    const body = document.createElementNS("http://www.w3.org/2000/svg", "path");
    body.setAttribute("d", "M3.5 2h11.5L20.5 7.5V24.5a1.5 1.5 0 0 1-1.5 1.5H3.5A1.5 1.5 0 0 1 2 24.5V3.5A1.5 1.5 0 0 1 3.5 2z");
    body.setAttribute("class", "afos-doc-sheet");

    const fold = document.createElementNS("http://www.w3.org/2000/svg", "path");
    fold.setAttribute("d", "M15 2v5.5h5.5");
    fold.setAttribute("class", "afos-doc-fold");

    svg.append(body, fold);
    wrap.appendChild(svg);

    if (meta.badge) {
      const badge = document.createElement("span");
      badge.className = "afos-doc-ext";
      badge.textContent = meta.badge;
      wrap.appendChild(badge);
    } else {
      const lines = document.createElementNS("http://www.w3.org/2000/svg", "path");
      lines.setAttribute("d", "M6.5 12h11M6.5 16h11M6.5 20h7.5");
      lines.setAttribute("class", "afos-doc-lines");
      svg.appendChild(lines);
    }

    return wrap;
  }

  function createFolderGlyph(isRepo) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 20");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("afos-fs-svg", isRepo ? "is-repo-glyph" : "is-folder-glyph");

    const back = document.createElementNS("http://www.w3.org/2000/svg", "path");
    back.setAttribute("d", "M1.5 3.5C1.5 2.4 2.4 1.5 3.5 1.5H9l1.7 2H20.5c1.1 0 2 .9 2 2v11c0 1.1-.9 2-2 2h-17c-1.1 0-2-.9-2-2v-13z");
    back.setAttribute("class", "afos-folder-tab");

    const front = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    front.setAttribute("x", "1.5");
    front.setAttribute("y", "5.5");
    front.setAttribute("width", "21");
    front.setAttribute("height", "13");
    front.setAttribute("rx", "2");
    front.setAttribute("class", "afos-folder-front");

    svg.append(back, front);
    return svg;
  }

  function createDriveGlyph() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("explorer-tree-svg");
    const box = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    box.setAttribute("x", "1.5");
    box.setAttribute("y", "4");
    box.setAttribute("width", "13");
    box.setAttribute("height", "8");
    box.setAttribute("rx", "1.5");
    box.setAttribute("fill", "none");
    box.setAttribute("stroke", "currentColor");
    box.setAttribute("stroke-width", "1.3");
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("d", "M1.5 9.5h13");
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "1.2");
    svg.append(box, line);
    return svg;
  }

  function createTreeChevronSvg(expanded) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("width", "10");
    svg.setAttribute("height", "10");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("tree-chevron-svg");
    if (expanded) svg.classList.add("is-expanded");
    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    poly.setAttribute("points", "4,2.5 8,6 4,9.5");
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", "currentColor");
    poly.setAttribute("stroke-width", "1.5");
    poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round");
    svg.appendChild(poly);
    return svg;
  }

  function cloneLoc(repo, path) {
    return { repo: repo || null, path: path || "" };
  }

  function sameLoc(a, b) {
    return (a.repo || null) === (b.repo || null) && (a.path || "") === (b.path || "");
  }

  function getItemKey(item) {
    return `${item.kind}:${item.repo || ""}:${item.path || item.name}`;
  }

  function setLoading(isLoading) {
    state.loadingCount = Math.max(0, state.loadingCount + (isLoading ? 1 : -1));
    const active = state.loadingCount > 0;
    if (loadingEl) loadingEl.classList.toggle("hidden", !active);
    if (refreshBtn) {
      refreshBtn.classList.toggle("is-spinning", active);
      refreshBtn.disabled = active;
    }
  }

  function hideContextMenu() {
    if (ctxMenuEl) {
      ctxMenuEl.classList.add("hidden");
      ctxMenuEl.innerHTML = "";
    }
  }

  function updateWindowTitleAndSearch() {
    let placeName = "Local Disk (A:)";
    if (state.repo) {
      if (state.path) {
        const segs = state.path.split("/").filter(Boolean);
        placeName = segs[segs.length - 1] || state.repo;
      } else {
        placeName = state.repo;
      }
    }

    if (titleEl) {
      titleEl.textContent = `AF-OS Files — ${placeName}`;
    }
    if (searchInput) {
      const placeholder = `Search ${placeName}...`;
      searchInput.placeholder = placeholder;
      searchInput.setAttribute("aria-label", placeholder);
    }
  }

  function updateToolbarControls() {
    if (backBtn) backBtn.disabled = state.backStack.length === 0;
    if (forwardBtn) forwardBtn.disabled = state.forwardStack.length === 0;
    if (upBtn) upBtn.disabled = !state.repo && !state.query.trim();

    if (viewBtn) {
      const isIcons = state.viewMode === "icons";
      const nextLabel = isIcons ? "Switch to Details View" : "Switch to Icon View";
      viewBtn.title = nextLabel;
      viewBtn.setAttribute("aria-label", nextLabel);
      viewBtn.setAttribute("aria-pressed", isIcons ? "true" : "false");
      viewBtn.classList.toggle("is-active", isIcons);
      if (viewLabelEl) {
        viewLabelEl.textContent = isIcons ? "View: Icons" : "View: Details";
      }
    }

    const sortNameMap = { name: "Name", type: "Type", size: "Size" };
    const sortArrow = state.sortAsc ? "↑" : "↓";
    if (sortLabelEl) {
      sortLabelEl.textContent = `Sort: ${sortNameMap[state.sortBy] || "Name"} ${sortArrow}`;
    }

    colSortBtns.forEach(btn => {
      const col = btn.dataset.sort;
      const active = col === state.sortBy;
      btn.classList.toggle("is-sorted", active);
      const chev = btn.querySelector(".sort-chevron");
      if (chev) {
        chev.textContent = active ? (state.sortAsc ? "▲" : "▼") : "";
      }
    });

    updateWindowTitleAndSearch();
  }

  async function toggleTreeNodeExpansion(nodeKey, repoName) {
    if (state.treeExpanded.has(nodeKey)) {
      state.treeExpanded.delete(nodeKey);
      renderSidebarTree();
      return;
    }

    state.treeExpanded.add(nodeKey);
    renderSidebarTree();

    if (repoName) {
      const rKey = repoName.toLowerCase();
      if (!state.treeCache.has(rKey) && !state.treeLoading.has(rKey)) {
        state.treeLoading.add(rKey);
        renderSidebarTree();
        const repoMeta = state.repos.find(r => r.name.toLowerCase() === rKey) || {
          name: repoName,
          defaultBranch: fsApi.DEFAULT_BRANCH
        };
        try {
          const tree = await fsApi.fetchRepoTree(repoMeta, false);
          state.treeCache.set(rKey, tree);
        } catch (_) {
          // Graceful fallback: tree row stays cleanly collapsed or shows empty children without breaking
        } finally {
          state.treeLoading.delete(rKey);
          renderSidebarTree();
        }
      }
    }
  }

  function renderTreeFolders(parentEl, repoName, folderNode, depth) {
    const folders = (folderNode.children || [])
      .filter(ch => ch.kind === "folder")
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    folders.forEach(folder => {
      const nodeKey = `folder:${repoName}/${folder.path}`;
      const childFolders = (folder.children || []).filter(c => c.kind === "folder");
      const hasChildren = childFolders.length > 0;
      const isExpanded = state.treeExpanded.has(nodeKey);
      const isActive = state.repo && state.repo.toLowerCase() === repoName.toLowerCase() && state.path === folder.path && !state.query.trim();

      const itemWrap = document.createElement("div");
      itemWrap.className = "explorer-tree-branch";
      itemWrap.setAttribute("role", "treeitem");
      if (hasChildren) itemWrap.setAttribute("aria-expanded", isExpanded ? "true" : "false");

      const row = document.createElement("div");
      row.className = isActive ? "explorer-tree-row is-active" : "explorer-tree-row";
      row.style.paddingLeft = `${8 + depth * 14}px`;

      if (hasChildren) {
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "tree-toggle-btn";
        toggleBtn.setAttribute("aria-label", `${isExpanded ? "Collapse" : "Expand"} ${folder.name}`);
        toggleBtn.appendChild(createTreeChevronSvg(isExpanded));
        toggleBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          toggleTreeNodeExpansion(nodeKey, null);
        });
        row.appendChild(toggleBtn);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "tree-toggle-spacer";
        row.appendChild(spacer);
      }

      const navBtn = document.createElement("button");
      navBtn.type = "button";
      navBtn.className = "tree-label-btn";
      navBtn.dataset.treeType = "folder";
      navBtn.dataset.repo = repoName;
      navBtn.dataset.path = folder.path;

      const folderBadge = document.createElement("span");
      folderBadge.className = "tree-folder-mini";
      folderBadge.appendChild(createFolderGlyph(false));

      const txt = document.createElement("span");
      txt.className = "tree-label-text";
      txt.textContent = folder.name;

      navBtn.append(folderBadge, txt);
      navBtn.addEventListener("click", () => navigateTo(repoName, folder.path, true));

      row.appendChild(navBtn);
      itemWrap.appendChild(row);

      if (hasChildren && isExpanded) {
        const subGroup = document.createElement("div");
        subGroup.setAttribute("role", "group");
        renderTreeFolders(subGroup, repoName, folder, depth + 1);
        itemWrap.appendChild(subGroup);
      }

      parentEl.appendChild(itemWrap);
    });
  }

  function renderSidebarTree() {
    if (!treeEl) return;
    treeEl.innerHTML = "";

    const rootExpanded = state.treeExpanded.has("A:");
    const rootSelected = !state.repo && !state.query.trim();

    const rootItem = document.createElement("div");
    rootItem.className = "explorer-tree-branch";
    rootItem.setAttribute("role", "treeitem");
    rootItem.setAttribute("aria-expanded", rootExpanded ? "true" : "false");

    const rootRow = document.createElement("div");
    rootRow.className = rootSelected ? "explorer-tree-row is-root is-active" : "explorer-tree-row is-root";
    rootRow.id = "explorer-root-row";

    const rootToggle = document.createElement("button");
    rootToggle.type = "button";
    rootToggle.id = "explorer-root-toggle";
    rootToggle.className = "tree-toggle-btn";
    rootToggle.setAttribute("aria-label", `${rootExpanded ? "Collapse" : "Expand"} Local Disk (A:)`);
    rootToggle.appendChild(createTreeChevronSvg(rootExpanded));
    rootToggle.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleTreeNodeExpansion("A:", null);
    });

    const rootNav = document.createElement("button");
    rootNav.type = "button";
    rootNav.id = "explorer-root-nav";
    rootNav.className = "tree-label-btn";
    rootNav.appendChild(createDriveGlyph());
    const rootTxt = document.createElement("span");
    rootTxt.className = "tree-label-text";
    rootTxt.textContent = "Local Disk (A:)";
    rootNav.appendChild(rootTxt);
    rootNav.addEventListener("click", () => navigateTo(null, "", true));

    rootRow.append(rootToggle, rootNav);
    rootItem.appendChild(rootRow);

    if (rootExpanded) {
      const repoGroup = document.createElement("div");
      repoGroup.setAttribute("role", "group");
      repoGroup.id = "explorer-sidebar-repos";

      if (!state.repos.length) {
        const hint = document.createElement("div");
        hint.className = "sidebar-empty-hint";
        hint.textContent = state.loadingCount > 0 ? "Loading repositories..." : "No repositories loaded";
        repoGroup.appendChild(hint);
      } else {
        state.repos.forEach(r => {
          const rKey = r.name.toLowerCase();
          const nodeKey = `repo:${r.name}`;
          const isExpanded = state.treeExpanded.has(nodeKey);
          const isActive = state.repo && state.repo.toLowerCase() === rKey && !state.path && !state.query.trim();

          const repoBranch = document.createElement("div");
          repoBranch.className = "explorer-tree-branch";
          repoBranch.setAttribute("role", "treeitem");
          repoBranch.setAttribute("aria-expanded", isExpanded ? "true" : "false");

          const row = document.createElement("div");
          row.className = isActive ? "explorer-tree-row is-active" : "explorer-tree-row";
          row.style.paddingLeft = "18px";

          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "tree-toggle-btn";
          toggleBtn.dataset.repoToggle = r.name;
          toggleBtn.setAttribute("aria-label", `${isExpanded ? "Collapse" : "Expand"} ${r.name}`);
          toggleBtn.appendChild(createTreeChevronSvg(isExpanded));
          toggleBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            toggleTreeNodeExpansion(nodeKey, r.name);
          });

          const navBtn = document.createElement("button");
          navBtn.type = "button";
          navBtn.className = "tree-label-btn sidebar-repo-item";
          navBtn.dataset.repo = r.name;
          const label = document.createElement("span");
          label.className = "tree-label-text";
          label.textContent = r.name;
          navBtn.appendChild(label);
          navBtn.addEventListener("click", () => navigateTo(r.name, "", true));

          row.append(toggleBtn, navBtn);
          repoBranch.appendChild(row);

          if (isExpanded) {
            const subGroup = document.createElement("div");
            subGroup.setAttribute("role", "group");
            if (state.treeLoading.has(rKey)) {
              const ld = document.createElement("div");
              ld.className = "sidebar-empty-hint";
              ld.style.paddingLeft = "38px";
              ld.textContent = "Loading...";
              subGroup.appendChild(ld);
            } else if (state.treeCache.has(rKey)) {
              const tree = state.treeCache.get(rKey);
              const subFolders = (tree.root.children || []).filter(c => c.kind === "folder");
              if (subFolders.length > 0) {
                renderTreeFolders(subGroup, r.name, tree.root, 2);
              } else {
                const noSub = document.createElement("div");
                noSub.className = "sidebar-empty-hint";
                noSub.style.paddingLeft = "38px";
                noSub.textContent = "No subfolders";
                subGroup.appendChild(noSub);
              }
            }
            repoBranch.appendChild(subGroup);
          }

          repoGroup.appendChild(repoBranch);
        });
      }

      rootItem.appendChild(repoGroup);
    }

    treeEl.appendChild(rootItem);
  }

  function renderBreadcrumbs() {
    if (!breadcrumbEl) return;
    breadcrumbEl.innerHTML = "";

    const appendSep = () => {
      const sep = document.createElement("span");
      sep.className = "explorer-crumb-sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "›";
      breadcrumbEl.appendChild(sep);
    };

    const q = state.query.trim();
    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "explorer-crumb";
    rootBtn.textContent = "Local Disk (A:)";
    if (!state.repo && !q) {
      rootBtn.classList.add("is-current");
      rootBtn.setAttribute("aria-current", "location");
    }
    rootBtn.addEventListener("click", () => navigateTo(null, "", true));
    breadcrumbEl.appendChild(rootBtn);

    if (state.repo) {
      appendSep();
      const parts = state.path ? state.path.split("/").filter(Boolean) : [];
      const repoBtn = document.createElement("button");
      repoBtn.type = "button";
      repoBtn.className = "explorer-crumb";
      repoBtn.textContent = state.repo;
      if (parts.length === 0 && !q) {
        repoBtn.classList.add("is-current");
        repoBtn.setAttribute("aria-current", "location");
      }
      repoBtn.addEventListener("click", () => navigateTo(state.repo, "", true));
      breadcrumbEl.appendChild(repoBtn);

      let acc = "";
      parts.forEach((seg, idx) => {
        appendSep();
        acc = acc ? `${acc}/${seg}` : seg;
        const targetPath = acc;
        const segBtn = document.createElement("button");
        segBtn.type = "button";
        segBtn.className = "explorer-crumb";
        segBtn.textContent = seg;
        if (idx === parts.length - 1 && !q) {
          segBtn.classList.add("is-current");
          segBtn.setAttribute("aria-current", "location");
        }
        segBtn.addEventListener("click", () => navigateTo(state.repo, targetPath, true));
        breadcrumbEl.appendChild(segBtn);
      });
    }

    if (q) {
      appendSep();
      const searchCrumb = document.createElement("span");
      searchCrumb.className = "explorer-crumb is-current";
      searchCrumb.textContent = `Search: "${q}"`;
      breadcrumbEl.appendChild(searchCrumb);
    }

    breadcrumbEl.scrollLeft = breadcrumbEl.scrollWidth;
  }

  function renderMetaFooter(selectedItem, totalCount) {
    if (!metaBarEl) return;
    metaBarEl.innerHTML = "";
    metaBarEl.classList.remove("hidden");

    const text = document.createElement("span");
    text.className = "explorer-meta-text";

    if (!selectedItem) {
      text.textContent = state.repo
        ? `${totalCount} item${totalCount === 1 ? "" : "s"}`
        : `${totalCount} repositor${totalCount === 1 ? "y" : "ies"}`;
      metaBarEl.appendChild(text);
      return;
    }

    if (selectedItem.kind === "repo") {
      const desc = selectedItem.description ? ` — ${selectedItem.description}` : "";
      text.textContent = `${selectedItem.name} (Repository, ${selectedItem.defaultBranch})${desc}`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "afos-inline-btn is-primary";
      openBtn.textContent = "Open";
      openBtn.addEventListener("click", () => activateItem(selectedItem));
      metaBarEl.append(text, openBtn);
    } else if (selectedItem.kind === "folder") {
      text.textContent = `${selectedItem.name} · File folder`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "afos-inline-btn is-primary";
      openBtn.textContent = "Open";
      openBtn.addEventListener("click", () => activateItem(selectedItem));
      metaBarEl.append(text, openBtn);
    } else if (selectedItem.isReadme) {
      const sizeStr = typeof selectedItem.size === "number" ? ` · ${formatBytes(selectedItem.size)}` : "";
      text.textContent = `${selectedItem.name} · ${selectedItem.typeLabel}${sizeStr}`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "afos-inline-btn is-primary";
      openBtn.textContent = "Open README";
      openBtn.addEventListener("click", () => activateItem(selectedItem));
      metaBarEl.append(text, openBtn);
    } else if (selectedItem.isImage) {
      const sizeStr = typeof selectedItem.size === "number" ? ` · ${formatBytes(selectedItem.size)}` : "";
      text.textContent = `${selectedItem.name} · ${selectedItem.typeLabel}${sizeStr}`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "afos-inline-btn is-primary";
      openBtn.textContent = "Open Image";
      openBtn.addEventListener("click", () => activateItem(selectedItem));
      metaBarEl.append(text, openBtn);
    } else {
      const sizeStr = typeof selectedItem.size === "number" ? ` · ${formatBytes(selectedItem.size)}` : "";
      text.textContent = `${selectedItem.name} · ${selectedItem.typeLabel}${sizeStr} · Read-only`;
      metaBarEl.appendChild(text);
    }

    if (selectedItem.githubUrl) {
      const ghLink = document.createElement("a");
      ghLink.href = selectedItem.githubUrl;
      ghLink.target = "_blank";
      ghLink.rel = "noopener noreferrer";
      ghLink.className = "afos-inline-btn";
      ghLink.textContent = "Open GitHub";
      metaBarEl.appendChild(ghLink);
    }
  }

  function sortItems(items) {
    const dir = state.sortAsc ? 1 : -1;
    return items.slice().sort((a, b) => {
      const aGroup = (a.kind === "repo" || a.kind === "folder") ? 0 : 1;
      const bGroup = (b.kind === "repo" || b.kind === "folder") ? 0 : 1;
      if (aGroup !== bGroup) return aGroup - bGroup;

      if (state.sortBy === "type") {
        const typeCmp = (a.typeLabel || "").localeCompare(b.typeLabel || "", undefined, { sensitivity: "base" });
        if (typeCmp !== 0) return typeCmp * dir;
      } else if (state.sortBy === "size") {
        const aSize = typeof a.size === "number" ? a.size : -1;
        const bSize = typeof b.size === "number" ? b.size : -1;
        if (aSize !== bSize) return (aSize - bSize) * dir;
      }

      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * dir;
    });
  }

  function activateItem(item) {
    if (!item) return;
    hideContextMenu();
    if (item.kind === "repo") {
      navigateTo(item.name, "", true);
    } else if (item.kind === "folder") {
      navigateTo(item.repo, item.path, true);
    } else if (item.kind === "file" && item.isReadme && globalScope.afosReadmeViewer) {
      globalScope.afosReadmeViewer.openReadme({
        repo: item.repo,
        branch: item.branch,
        path: item.path
      });
    } else if (item.kind === "file" && item.isImage && globalScope.afosImageViewer) {
      globalScope.afosImageViewer.openImage(item);
    }
  }

  function openItemContextMenu(item, x, y) {
    if (!ctxMenuEl || !item) return;
    ctxMenuEl.innerHTML = "";

    const actions = [];
    if (item.kind === "repo" || item.kind === "folder" || item.isReadme || item.isImage) {
      actions.push({ label: "Open", primary: true, onClick: () => activateItem(item) });
    }
    if (item.githubUrl) {
      actions.push({ label: "Open GitHub", href: item.githubUrl });
    }
    if (actions.length === 0) return;

    actions.forEach(act => {
      if (act.href) {
        const link = document.createElement("a");
        link.className = "explorer-ctx-item";
        link.href = act.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("role", "menuitem");
        link.textContent = act.label;
        link.addEventListener("click", () => hideContextMenu());
        ctxMenuEl.appendChild(link);
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = act.primary ? "explorer-ctx-item is-primary" : "explorer-ctx-item";
        btn.setAttribute("role", "menuitem");
        btn.textContent = act.label;
        btn.addEventListener("click", () => {
          hideContextMenu();
          act.onClick();
        });
        ctxMenuEl.appendChild(btn);
      }
    });

    ctxMenuEl.classList.remove("hidden");
    const winRect = explorerWindow.getBoundingClientRect();
    const menuWidth = ctxMenuEl.offsetWidth || 168;
    const menuHeight = ctxMenuEl.offsetHeight || 82;
    const relX = Math.max(8, Math.min(x - winRect.left, winRect.width - menuWidth - 8));
    const relY = Math.max(36, Math.min(y - winRect.top, winRect.height - menuHeight - 8));
    ctxMenuEl.style.left = `${relX}px`;
    ctxMenuEl.style.top = `${relY}px`;
  }

  function getSearchItems(qLower, activeTree) {
    const matches = [];
    if (state.repo && activeTree && Array.isArray(activeTree.flat)) {
      const prefix = state.path ? `${state.path}/`.toLowerCase() : "";
      activeTree.flat.forEach(item => {
        if (prefix && !item.path.toLowerCase().startsWith(prefix)) return;
        const hay = `${item.name} ${item.path} ${item.typeLabel}`.toLowerCase();
        if (hay.includes(qLower)) {
          matches.push(item);
        }
      });
      return matches;
    }

    state.repos.forEach(r => {
      if (`${r.name} ${r.description} ${r.language}`.toLowerCase().includes(qLower)) {
        matches.push(r);
      }
    });

    fsApi.listCachedEntries().forEach(item => {
      const hay = `${item.repo} ${item.name} ${item.path} ${item.typeLabel}`.toLowerCase();
      if (hay.includes(qLower)) {
        matches.push(item);
      }
    });
    return matches;
  }

  function renderItems(items, emptyMessage) {
    state.renderedItems = sortItems(items);
    const selectedItem = state.renderedItems.find(it => getItemKey(it) === state.selectedKey) || null;
    if (!selectedItem) state.selectedKey = null;

    const isDetails = state.viewMode === "details";
    container.classList.toggle("is-list", isDetails);
    container.classList.toggle("is-icons", !isDetails);
    if (listHeaderEl) listHeaderEl.classList.toggle("hidden", !isDetails);

    container.innerHTML = "";
    renderMetaFooter(selectedItem, state.renderedItems.length);

    if (state.renderedItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "explorer-empty";
      empty.textContent = emptyMessage || "This folder is empty.";
      container.appendChild(empty);
      return;
    }

    state.renderedItems.forEach((item, index) => {
      const key = getItemKey(item);
      const isFolderLike = item.kind === "repo" || item.kind === "folder";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = isFolderLike ? "explorer-folder" : "explorer-file";
      if (item.isReadme) btn.classList.add("is-readme-file");
      if (key === state.selectedKey) btn.classList.add("is-selected");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", key === state.selectedKey ? "true" : "false");
      btn.dataset.index = String(index);
      const itemTypeLabel = item.typeLabel || (isFolderLike ? "Folder" : "File");
      btn.setAttribute("aria-label", `${item.name}, ${itemTypeLabel}`);
      btn.title = state.query.trim() && item.path ? `${item.repo}/${item.path}` : `${item.name} (${itemTypeLabel})`;

      const iconWrap = document.createElement("div");
      iconWrap.className = "explorer-icon";
      iconWrap.appendChild(isFolderLike ? createFolderGlyph(item.kind === "repo") : createFileGlyph(item, !isDetails));

      const nameWrap = document.createElement("div");
      nameWrap.className = "explorer-name";
      nameWrap.textContent = item.name;

      const typeWrap = document.createElement("div");
      typeWrap.className = "explorer-sub explorer-col-type";
      typeWrap.textContent = state.query.trim() && item.path
        ? `${item.typeLabel} · ${item.repo}/${item.path}`
        : (item.typeLabel || (isFolderLike ? "File folder" : "File"));

      const sizeWrap = document.createElement("div");
      sizeWrap.className = "explorer-size explorer-col-size";
      sizeWrap.textContent = isFolderLike ? "—" : formatBytes(item.size);

      btn.append(iconWrap, nameWrap, typeWrap, sizeWrap);

      btn.addEventListener("click", () => {
        hideContextMenu();
        state.selectedKey = key;
        container.querySelectorAll("[role='option']").forEach(el => {
          const active = el === btn;
          el.classList.toggle("is-selected", active);
          el.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderMetaFooter(item, state.renderedItems.length);
      });

      btn.addEventListener("dblclick", () => activateItem(item));

      btn.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedKey = key;
        container.querySelectorAll("[role='option']").forEach(el => {
          const active = el === btn;
          el.classList.toggle("is-selected", active);
          el.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderMetaFooter(item, state.renderedItems.length);
        openItemContextMenu(item, ev.clientX, ev.clientY);
      });

      container.appendChild(btn);
    });
  }

  async function renderCurrentView({ forceRefresh = false } = {}) {
    const seq = ++navSeq;
    hideContextMenu();
    updateToolbarControls();
    renderBreadcrumbs();
    renderSidebarTree();

    if (errorEl) errorEl.classList.add("hidden");
    state.error = null;

    try {
      if (!state.reposLoaded || forceRefresh) {
        setLoading(true);
        try {
          state.repos = await fsApi.fetchPublicRepos(forceRefresh);
          state.reposLoaded = true;
        } finally {
          setLoading(false);
        }
        if (seq !== navSeq) return;
        renderSidebarTree();
      }

      const q = state.query.trim().toLowerCase();

      if (!state.repo) {
        if (q) {
          const found = getSearchItems(q, null);
          renderItems(found, `No repositories or loaded items matching "${state.query.trim()}".`);
        } else {
          renderItems(state.repos, `No public repositories found for ${fsApi.OWNER}.`);
        }
        return;
      }

      const repoMeta = state.repos.find(r => r.name.toLowerCase() === state.repo.toLowerCase()) || {
        name: state.repo,
        defaultBranch: fsApi.DEFAULT_BRANCH
      };

      setLoading(true);
      state.renderedItems = [];
      container.innerHTML = "";
      let tree;
      try {
        tree = await fsApi.fetchRepoTree(repoMeta, forceRefresh);
        state.treeCache.set(state.repo.toLowerCase(), tree);
      } finally {
        setLoading(false);
      }
      if (seq !== navSeq) return;

      renderSidebarTree();

      if (q) {
        const found = getSearchItems(q, tree);
        renderItems(found, `No matching files or folders in ${state.path || state.repo}.`);
        return;
      }

      const folderNode = tree.folderMap.get(state.path);
      if (!folderNode) {
        throw {
          code: "not_found",
          message: `Folder "${state.path || state.repo}" was not found in GitHub repository ${state.repo}.`
        };
      }

      const msg = tree.empty ? "This GitHub repository is currently empty." : "This folder is empty.";
      renderItems(folderNode.children || [], msg);
    } catch (err) {
      if (seq !== navSeq) return;
      state.error = err;
      container.innerHTML = "";
      state.renderedItems = [];
      if (errorEl && errorMsgEl) {
        errorMsgEl.textContent = (err && err.message) ? err.message : "Failed to load GitHub filesystem data.";
        errorEl.classList.remove("hidden");
      }
      if (metaBarEl) {
        metaBarEl.classList.remove("hidden");
        metaBarEl.textContent = "GitHub data unavailable — retry when ready.";
      }
      if (globalScope.afosErrorSystem) {
        globalScope.afosErrorSystem.report("Files (Local Disk A:)", (err && err.message) || "GitHub fetch failed", state.repo || fsApi.OWNER);
      }
    }
  }

  function navigateTo(repo, path = "", pushHistory = true) {
    const nextLoc = cloneLoc(repo, path);
    const currLoc = cloneLoc(state.repo, state.path);

    if (pushHistory && !sameLoc(currLoc, nextLoc)) {
      state.backStack.push(currLoc);
      state.forwardStack.length = 0;
    }

    state.repo = nextLoc.repo;
    state.path = nextLoc.path;
    state.selectedKey = null;
    if (state.query && pushHistory) {
      state.query = "";
      if (searchInput) searchInput.value = "";
    }
    renderCurrentView();
  }

  function goUp() {
    if (state.query.trim()) {
      state.query = "";
      if (searchInput) searchInput.value = "";
      renderCurrentView();
      return;
    }
    if (!state.repo) return;
    if (!state.path) {
      navigateTo(null, "", true);
      return;
    }
    const parts = state.path.split("/").filter(Boolean);
    parts.pop();
    navigateTo(state.repo, parts.join("/"), true);
  }

  function goBack() {
    if (state.backStack.length === 0) return;
    state.forwardStack.push(cloneLoc(state.repo, state.path));
    const prev = state.backStack.pop();
    state.repo = prev.repo;
    state.path = prev.path;
    state.selectedKey = null;
    renderCurrentView();
  }

  function goForward() {
    if (state.forwardStack.length === 0) return;
    state.backStack.push(cloneLoc(state.repo, state.path));
    const next = state.forwardStack.pop();
    state.repo = next.repo;
    state.path = next.path;
    state.selectedKey = null;
    renderCurrentView();
  }

  function refreshCurrent() {
    if (state.repo) {
      state.treeCache.delete(state.repo.toLowerCase());
      fsApi.invalidateCache(state.repo);
    } else {
      state.treeCache.clear();
      fsApi.invalidateCache(null);
      state.reposLoaded = false;
    }
    renderCurrentView({ forceRefresh: true });
  }

  function toggleSortByColumn(col) {
    if (state.sortBy === col) {
      state.sortAsc = !state.sortAsc;
    } else {
      state.sortBy = col;
      state.sortAsc = true;
    }
    updateToolbarControls();
    renderItems(state.renderedItems);
  }

  function isEditableElement(el) {
    if (!el || typeof el.closest !== "function") return false;
    if (el.isContentEditable) return true;
    const tag = (el.tagName || "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el.closest("#readme-viewer-window, #cmd-window, #notepad-window"));
  }

  // Toolbar & column header bindings
  backBtn?.addEventListener("click", goBack);
  forwardBtn?.addEventListener("click", goForward);
  upBtn?.addEventListener("click", goUp);
  refreshBtn?.addEventListener("click", refreshCurrent);
  retryBtn?.addEventListener("click", refreshCurrent);

  viewBtn?.addEventListener("click", () => {
    state.viewMode = state.viewMode === "details" ? "icons" : "details";
    updateToolbarControls();
    renderItems(state.renderedItems);
  });

  sortBtn?.addEventListener("click", () => {
    if (state.sortAsc) {
      state.sortAsc = false;
    } else {
      state.sortAsc = true;
      const order = ["name", "type", "size"];
      const idx = order.indexOf(state.sortBy);
      state.sortBy = order[(idx + 1) % order.length];
    }
    updateToolbarControls();
    renderItems(state.renderedItems);
  });

  colSortBtns.forEach(btn => {
    btn.addEventListener("click", () => toggleSortByColumn(btn.dataset.sort || "name"));
  });

  searchInput?.addEventListener("input", () => {
    state.query = searchInput.value || "";
    renderCurrentView();
  });

  // Keyboard navigation inside Explorer file list
  container.addEventListener("keydown", (ev) => {
    const opts = Array.from(container.querySelectorAll("[role='option']"));
    if (!opts.length) return;
    const focused = document.activeElement;
    let idx = opts.indexOf(focused);

    if (ev.key === "ArrowDown" || ev.key === "ArrowRight") {
      ev.preventDefault();
      idx = idx < 0 ? 0 : Math.min(opts.length - 1, idx + 1);
      opts[idx].focus();
      opts[idx].click();
    } else if (ev.key === "ArrowUp" || ev.key === "ArrowLeft") {
      ev.preventDefault();
      idx = idx <= 0 ? 0 : idx - 1;
      opts[idx].focus();
      opts[idx].click();
    } else if (ev.key === "Enter" && idx >= 0) {
      ev.preventDefault();
      activateItem(state.renderedItems[idx]);
    }
  });

  // Explorer-wide Backspace & Alt+ArrowUp navigation when Files window is active
  // (never hijacks global AF-OS shortcuts or editable inputs / README viewer)
  document.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;

    const filesFocused = (globalScope.afosAppManager && typeof globalScope.afosAppManager.isAppFocused === "function")
      ? globalScope.afosAppManager.isAppFocused("files")
      : (!explorerWindow.classList.contains("hidden") && explorerWindow.contains(document.activeElement));

    if (!filesFocused || explorerWindow.classList.contains("hidden")) return;
    if (isEditableElement(ev.target) || isEditableElement(document.activeElement)) return;

    if (ev.key === "Backspace" && !ev.altKey) {
      if (state.repo || state.query.trim()) {
        ev.preventDefault();
        goUp();
      }
    } else if (ev.altKey && ev.key === "ArrowUp") {
      if (state.repo || state.query.trim()) {
        ev.preventDefault();
        goUp();
      }
    }
  });

  // Dismiss Explorer context menu cleanly on outside click
  document.addEventListener("click", (ev) => {
    if (ctxMenuEl && !ctxMenuEl.classList.contains("hidden") && !ctxMenuEl.contains(ev.target)) {
      hideContextMenu();
    }
  });

  // Load automatically when Files window opens
  document.addEventListener("afos:window-opened", (ev) => {
    if (ev.detail?.windowId === "explorer-window" && (!state.reposLoaded || state.error)) {
      renderCurrentView();
    }
  });

  // Initial load
  renderCurrentView();

  globalScope.afosFilesExplorer = Object.freeze({
    navigate: (repo, path) => navigateTo(repo || null, path || "", true),
    openRepo: (repoName) => navigateTo(repoName, "", true),
    up: goUp,
    back: goBack,
    forward: goForward,
    refresh: refreshCurrent,
    getState: () => ({
      repo: state.repo,
      path: state.path,
      viewMode: state.viewMode,
      sortBy: state.sortBy,
      sortAsc: state.sortAsc,
      loading: state.loadingCount > 0,
      repoCount: state.repos.length,
      itemCount: state.renderedItems.length,
      rootExpanded: state.treeExpanded.has("A:"),
      error: state.error
    })
  });
})(window);
