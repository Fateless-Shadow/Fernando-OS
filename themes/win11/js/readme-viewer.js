// =============================
// AF-OS READ-ONLY GITHUB README MARKDOWN VIEWER
// Renders actual GitHub README.md files in a GitHub-style
// Markdown presentation with strict XSS/URL sanitization.
// =============================

(function initAfosReadmeViewer(globalScope) {
  const SAFE_HTML_TAGS = new Set([
    "P", "BR", "HR", "STRONG", "B", "EM", "I", "CODE", "PRE", "KBD",
    "DEL", "S", "SUB", "SUP", "BLOCKQUOTE", "UL", "OL", "LI",
    "H1", "H2", "H3", "H4", "H5", "H6",
    "TABLE", "THEAD", "TBODY", "TR", "TH", "TD",
    "A", "IMG", "DIV", "SPAN", "DETAILS", "SUMMARY"
  ]);

  function resolveUrl(rawUrl, baseDir, forImage) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed) return "";
    if (/^(javascript|vbscript|data|file):/i.test(trimmed)) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith("//")) return "https:" + trimmed;
    if (trimmed.startsWith("#")) return forImage ? "" : trimmed;

    if (!baseDir) return "";
    try {
      const resolved = new URL(trimmed.replace(/^\/+/, ""), baseDir);
      if (resolved.protocol === "https:" || resolved.protocol === "http:") {
        return resolved.href;
      }
    } catch (_) {}
    return "";
  }

  function sanitizeInlineHtml(htmlSnippet, ctx) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${htmlSnippet}</div>`, "text/html");
      const wrapper = doc.body.firstElementChild;
      if (!wrapper) return document.createTextNode(htmlSnippet);

      function cleanNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          return document.createTextNode(node.textContent || "");
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return null;
        }
        const tag = node.tagName.toUpperCase();
        if (!SAFE_HTML_TAGS.has(tag)) {
          // Unwrap unknown/unsafe tags safely by text only for dangerous containers
          if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|FORM|INPUT|TEXTAREA|BUTTON)$/i.test(tag)) {
            return null;
          }
          const span = document.createElement("span");
          Array.from(node.childNodes).forEach(ch => {
            const cleaned = cleanNode(ch);
            if (cleaned) span.appendChild(cleaned);
          });
          return span;
        }

        const el = document.createElement(tag.toLowerCase());
        if (tag === "A") {
          const href = resolveUrl(node.getAttribute("href"), ctx.baseBlobDir, false);
          if (href) {
            el.setAttribute("href", href);
            if (!href.startsWith("#")) {
              el.setAttribute("target", "_blank");
              el.setAttribute("rel", "noopener noreferrer");
            }
          }
        } else if (tag === "IMG") {
          const src = resolveUrl(node.getAttribute("src"), ctx.baseRawDir, true);
          if (!src) return null;
          el.setAttribute("src", src);
          el.setAttribute("alt", node.getAttribute("alt") || "README image");
          el.setAttribute("loading", "lazy");
          el.setAttribute("referrerpolicy", "no-referrer");
          const w = node.getAttribute("width");
          if (w && /^\d+(px|%)?$/.test(w)) el.style.maxWidth = /^\d+$/.test(w) ? `${w}px` : w;
        } else if (tag === "DIV" || tag === "P" || tag === "H1" || tag === "H2" || tag === "H3") {
          const align = node.getAttribute("align");
          if (align && /^(left|center|right)$/i.test(align)) {
            el.style.textAlign = align.toLowerCase();
          }
        }

        Array.from(node.childNodes).forEach(ch => {
          const cleaned = cleanNode(ch);
          if (cleaned) el.appendChild(cleaned);
        });
        return el;
      }

      const frag = document.createDocumentFragment();
      Array.from(wrapper.childNodes).forEach(ch => {
        const cleaned = cleanNode(ch);
        if (cleaned) frag.appendChild(cleaned);
      });
      return frag;
    } catch (_) {
      return document.createTextNode(htmlSnippet);
    }
  }

  function appendFormattedInline(parent, text, ctx) {
    const str = String(text || "");
    // Tokenize code spans, linked images, images, links, bare URLs, inline safe HTML tags, bold/italic/strike
    const tokenRegex = /(`[^`]+`)|(\[!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\]\(([^)\s]+)\))|(!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\))|(\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\))|(https?:\/\/[^\s<)]+)|(<(?:br|hr)\s*\/?>|<a\b[^>]*>.*?<\/a>|<img\b[^>]*\/?>)|(\*\*[^*]+\*\*|__[^_]+__)|(~~[^~]+~~)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)/gi;

    let lastIdx = 0;
    let match;
    while ((match = tokenRegex.exec(str)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(document.createTextNode(str.slice(lastIdx, match.index)));
      }

      if (match[1]) {
        const code = document.createElement("code");
        code.textContent = match[1].slice(1, -1);
        parent.appendChild(code);
      } else if (match[2]) {
        const href = resolveUrl(match[6], ctx.baseBlobDir, false);
        const src = resolveUrl(match[4], ctx.baseRawDir, true);
        if (href && src) {
          const a = document.createElement("a");
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          const img = document.createElement("img");
          img.src = src;
          img.alt = match[3] || "Badge or image";
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          a.appendChild(img);
          parent.appendChild(a);
        }
      } else if (match[7]) {
        const src = resolveUrl(match[9], ctx.baseRawDir, true);
        if (src) {
          const img = document.createElement("img");
          img.src = src;
          img.alt = match[8] || "README image";
          if (match[10]) img.title = match[10];
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          parent.appendChild(img);
        } else {
          parent.appendChild(document.createTextNode(match[8] || ""));
        }
      } else if (match[11]) {
        const href = resolveUrl(match[13], ctx.baseBlobDir, false);
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          if (!href.startsWith("#")) {
            a.target = "_blank";
            a.rel = "noopener noreferrer";
          }
          if (match[14]) a.title = match[14];
          appendFormattedInline(a, match[12], ctx);
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(match[12]));
        }
      } else if (match[15]) {
        const href = resolveUrl(match[15], ctx.baseBlobDir, false);
        if (href) {
          const a = document.createElement("a");
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = match[15];
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(match[15]));
        }
      } else if (match[16]) {
        parent.appendChild(sanitizeInlineHtml(match[16], ctx));
      } else if (match[17]) {
        const strong = document.createElement("strong");
        appendFormattedInline(strong, match[17].slice(2, -2), ctx);
        parent.appendChild(strong);
      } else if (match[18]) {
        const del = document.createElement("del");
        appendFormattedInline(del, match[18].slice(2, -2), ctx);
        parent.appendChild(del);
      } else if (match[19]) {
        const em = document.createElement("em");
        appendFormattedInline(em, match[19].slice(1, -1), ctx);
        parent.appendChild(em);
      }

      lastIdx = tokenRegex.lastIndex;
    }

    if (lastIdx < str.length) {
      parent.appendChild(document.createTextNode(str.slice(lastIdx)));
    }
  }

  function splitTableRow(line) {
    let clean = line.trim();
    if (clean.startsWith("|")) clean = clean.slice(1);
    if (clean.endsWith("|")) clean = clean.slice(0, -1);
    return clean.split("|").map(cell => cell.trim());
  }

  function isTableSeparator(line) {
    const cells = splitTableRow(line);
    return cells.length > 0 && cells.every(c => /^:?-{3,}:?$/.test(c));
  }

  function parseTableAlignments(line) {
    return splitTableRow(line).map(c => {
      if (c.startsWith(":") && c.endsWith(":")) return "center";
      if (c.endsWith(":")) return "right";
      return "left";
    });
  }

  function renderMarkdownToDom(markdown, ctx) {
    const root = document.createElement("article");
    root.className = "afos-markdown-body";
    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Fenced code blocks ```lang
      const fenceMatch = trimmed.match(/^(```+|~~~+)\s*([a-zA-Z0-9_+-]*)/);
      if (fenceMatch) {
        const fence = fenceMatch[1];
        const lang = fenceMatch[2];
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const pre = document.createElement("pre");
        if (lang) pre.dataset.lang = lang;
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        pre.appendChild(code);
        root.appendChild(pre);
        continue;
      }

      // Horizontal rules
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        root.appendChild(document.createElement("hr"));
        i++;
        continue;
      }

      // ATX Headings (# .. ######)
      const hMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const heading = document.createElement(`h${level}`);
        const rawTitle = hMatch[2];
        heading.id = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        appendFormattedInline(heading, rawTitle, ctx);
        root.appendChild(heading);
        i++;
        continue;
      }

      // Block-level safe HTML block (e.g. centered title/badges)
      if (/^<(?:div|p|h[1-6]|details|table|ul|ol|blockquote)\b/i.test(trimmed)) {
        const blockLines = [line];
        if (!trimmed.endsWith(">") || (!trimmed.includes("</") && !trimmed.endsWith("/>"))) {
          const openTag = (trimmed.match(/^<([a-z0-9]+)/i) || [])[1]?.toLowerCase();
          const closeRe = openTag ? new RegExp(`</${openTag}>`, "i") : null;
          i++;
          while (i < lines.length) {
            blockLines.push(lines[i]);
            if (closeRe && closeRe.test(lines[i])) {
              i++;
              break;
            }
            if (!lines[i].trim()) {
              i++;
              break;
            }
            i++;
          }
        } else {
          i++;
        }
        root.appendChild(sanitizeInlineHtml(blockLines.join("\n"), ctx));
        continue;
      }

      // GFM Table
      if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableRow(line);
        const aligns = parseTableAlignments(lines[i + 1]);
        i += 2;
        const tableWrap = document.createElement("div");
        tableWrap.className = "afos-md-table-wrap";
        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");
        headers.forEach((cellText, idx) => {
          const th = document.createElement("th");
          if (aligns[idx]) th.style.textAlign = aligns[idx];
          appendFormattedInline(th, cellText, ctx);
          headTr.appendChild(th);
        });
        thead.appendChild(headTr);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          const cells = splitTableRow(lines[i]);
          const tr = document.createElement("tr");
          headers.forEach((_, idx) => {
            const td = document.createElement("td");
            if (aligns[idx]) td.style.textAlign = aligns[idx];
            appendFormattedInline(td, cells[idx] || "", ctx);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        root.appendChild(tableWrap);
        continue;
      }

      // Blockquote
      if (/^\s{0,3}>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ""));
          i++;
        }
        const bq = document.createElement("blockquote");
        const nested = renderMarkdownToDom(quoteLines.join("\n"), ctx);
        while (nested.firstChild) bq.appendChild(nested.firstChild);
        root.appendChild(bq);
        continue;
      }

      // Ordered / Unordered / Task Lists
      const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (listMatch) {
        const ordered = /\d+\./.test(listMatch[2]);
        const listEl = document.createElement(ordered ? "ol" : "ul");
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
          if (!m) break;
          const isCurrOrdered = /\d+\./.test(m[2]);
          if (isCurrOrdered !== ordered && m[1].length === listMatch[1].length) break;

          const li = document.createElement("li");
          const indentSpaces = Math.max(0, m[1].length - listMatch[1].length);
          if (indentSpaces >= 2) {
            li.style.marginLeft = `${Math.min(48, Math.floor(indentSpaces / 2) * 18)}px`;
          }
          let itemText = m[3];
          const taskMatch = itemText.match(/^\[([ xX])\]\s+(.*)$/);
          if (taskMatch) {
            li.className = "task-list-item";
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = taskMatch[1].toLowerCase() === "x";
            cb.disabled = true;
            cb.setAttribute("aria-label", taskMatch[1].toLowerCase() === "x" ? "Completed item" : "Incomplete item");
            li.appendChild(cb);
            li.appendChild(document.createTextNode(" "));
            itemText = taskMatch[2];
          }
          appendFormattedInline(li, itemText, ctx);
          listEl.appendChild(li);
          i++;
        }
        root.appendChild(listEl);
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (i < lines.length) {
        const cur = lines[i];
        const t = cur.trim();
        if (!t || /^(```+|~~~+)/.test(t) || /^\s{0,3}#{1,6}\s+/.test(cur) || /^\s{0,3}>\s?/.test(cur) || /^(\s*)([-*+]|\d+\.)\s+/.test(cur) || /^(?:-{3,}|\*{3,}|_{3,})$/.test(t)) {
          break;
        }
        if (cur.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break;
        paraLines.push(t);
        i++;
      }
      if (paraLines.length > 0) {
        const p = document.createElement("p");
        appendFormattedInline(p, paraLines.join(" "), ctx);
        root.appendChild(p);
      } else {
        i++;
      }
    }

    return root;
  }

  // DOM Binding for #readme-viewer-window
  const titleEl = document.getElementById("readme-window-title");
  const pathBadgeEl = document.getElementById("readme-path-badge");
  const githubLinkEl = document.getElementById("readme-github-link");
  const refreshBtn = document.getElementById("readme-refresh-btn");
  const loadingEl = document.getElementById("readme-loading");
  const errorEl = document.getElementById("readme-error");
  const errorMsgEl = document.getElementById("readme-error-msg");
  const retryBtn = document.getElementById("readme-retry-btn");
  const contentEl = document.getElementById("readme-rendered-content");

  let activeRequest = null; // { repo, branch, path, token }
  let requestSeq = 0;

  async function openReadme({ repo, branch = "main", path = "README.md", forceRefresh = false } = {}) {
    if (!repo || !globalScope.afosGithubFS) return;

    if (typeof globalScope.launchApp === "function") {
      globalScope.launchApp("readme-viewer");
    }

    const token = ++requestSeq;
    activeRequest = { repo, branch, path };

    if (titleEl) titleEl.textContent = `${path.split("/").pop() || "README.md"} — ${repo}`;
    if (pathBadgeEl) pathBadgeEl.textContent = `Fateless-Shadow/${repo}/${path}`;
    if (githubLinkEl) {
      githubLinkEl.href = globalScope.afosGithubFS.buildGitHubWebUrl(repo, branch, "file", path);
    }

    if (loadingEl) loadingEl.classList.remove("hidden");
    if (errorEl) errorEl.classList.add("hidden");
    if (contentEl) contentEl.innerHTML = "";

    try {
      const readme = await globalScope.afosGithubFS.fetchReadme(repo, branch, path, forceRefresh);
      if (token !== requestSeq) return;

      if (githubLinkEl && readme.htmlUrl) {
        githubLinkEl.href = readme.htmlUrl;
      }
      if (loadingEl) loadingEl.classList.add("hidden");

      if (!readme.content || !readme.content.trim()) {
        if (contentEl) {
          const empty = document.createElement("p");
          empty.className = "readme-empty-note";
          empty.textContent = "This README file is empty.";
          contentEl.appendChild(empty);
        }
        return;
      }

      const rendered = renderMarkdownToDom(readme.content, {
        baseRawDir: readme.baseRawDir,
        baseBlobDir: readme.baseBlobDir
      });
      if (contentEl) {
        contentEl.innerHTML = "";
        contentEl.appendChild(rendered);
        contentEl.scrollTop = 0;
      }
    } catch (err) {
      if (token !== requestSeq) return;
      if (loadingEl) loadingEl.classList.add("hidden");
      if (errorEl && errorMsgEl) {
        errorMsgEl.textContent = (err && err.message) ? err.message : "Failed to load README.md from GitHub.";
        errorEl.classList.remove("hidden");
      }
      if (globalScope.afosErrorSystem) {
        globalScope.afosErrorSystem.report("README Viewer", (err && err.message) || "Failed to fetch README", `${repo}/${path}`);
      }
    }
  }

  refreshBtn?.addEventListener("click", () => {
    if (activeRequest) {
      openReadme({ ...activeRequest, forceRefresh: true });
    }
  });

  retryBtn?.addEventListener("click", () => {
    if (activeRequest) {
      openReadme({ ...activeRequest, forceRefresh: true });
    }
  });

  globalScope.afosReadmeViewer = Object.freeze({
    openReadme,
    renderMarkdownToDom,
    sanitizeInlineHtml
  });
})(window);
