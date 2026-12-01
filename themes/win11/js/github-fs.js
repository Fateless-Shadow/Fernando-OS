// =============================
// AF-OS GITHUB VIRTUAL FILESYSTEM DATA LAYER (READ-ONLY)
// Single source of truth: GitHub public repositories & trees
// for owner `Fateless-Shadow`. Zero DOM/UI logic; zero write APIs.
// =============================

(function initAfosGithubFS(globalScope) {
  const OWNER = "Fateless-Shadow";
  const PROFILE_URL = `https://github.com/${OWNER}`;
  const API_BASE = "https://api.github.com";
  const RAW_BASE = "https://raw.githubusercontent.com";
  const CACHE_PREFIX = "afos.githubfs.v1.";
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes session cache

  const memoryCache = {
    repos: null, // { data, fetchedAt, rateLimit }
    trees: new Map(), // repoLower -> { branch, root, flat, truncated, empty, fetchedAt }
    readmes: new Map() // key -> { content, path, name, htmlUrl, rawUrl, branch, fetchedAt }
  };

  function getHeaders(accept) {
    return {
      Accept: accept || "application/vnd.github+json"
    };
  }

  function readSessionCache(key) {
    try {
      if (typeof sessionStorage === "undefined") return null;
      const raw = sessionStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.fetchedAt !== "number") return null;
      if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) {
        sessionStorage.removeItem(CACHE_PREFIX + key);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeSessionCache(key, payload) {
    try {
      if (typeof sessionStorage === "undefined") return;
      sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(payload));
    } catch (_) {
      // Ignore quota exceeded cleanly; in-memory cache still works
    }
  }

  function clearSessionCache(prefixFilter) {
    try {
      if (typeof sessionStorage === "undefined") return;
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX + (prefixFilter || ""))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => sessionStorage.removeItem(k));
    } catch (_) {}
  }

  function classifyError(res, bodyJson, err) {
    if (err) {
      return {
        code: "network",
        message: "Unable to reach GitHub. Check your internet connection and retry."
      };
    }
    if (!res) {
      return {
        code: "unavailable",
        message: "GitHub data is temporarily unavailable."
      };
    }
    const remaining = res.headers ? res.headers.get("x-ratelimit-remaining") : null;
    const resetUnix = res.headers ? Number(res.headers.get("x-ratelimit-reset") || 0) : 0;
    const resetTime = resetUnix ? new Date(resetUnix * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

    if ((res.status === 403 || res.status === 429) && (remaining === "0" || (bodyJson && /rate limit/i.test(bodyJson.message || "")))) {
      return {
        code: "rate_limit",
        status: res.status,
        resetAt: resetTime,
        message: resetTime
          ? `GitHub API rate limit reached. Try refreshing after ${resetTime}.`
          : "GitHub API rate limit reached. Please wait a bit and refresh."
      };
    }
    if (res.status === 409) {
      return {
        code: "empty_repo",
        status: 409,
        message: "This repository is currently empty on GitHub."
      };
    }
    if (res.status === 404) {
      return {
        code: "not_found",
        status: 404,
        message: "Requested GitHub repository or file was not found."
      };
    }
    return {
      code: "api_error",
      status: res.status,
      message: (bodyJson && bodyJson.message) ? `GitHub returned: ${bodyJson.message}` : `GitHub request failed (HTTP ${res.status}).`
    };
  }

  async function fetchJson(url, bypassCache) {
    let res;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: getHeaders(),
        cache: bypassCache ? "no-store" : "default"
      });
    } catch (err) {
      const error = classifyError(null, null, err);
      throw error;
    }

    let json = null;
    try {
      json = await res.json();
    } catch (_) {
      if (res.ok) {
        throw { code: "malformed", status: res.status, message: "GitHub returned a malformed JSON response." };
      }
    }

    if (!res.ok) {
      throw classifyError(res, json, null);
    }

    if (json === null || typeof json !== "object") {
      throw { code: "malformed", status: res.status, message: "Unexpected GitHub response format." };
    }

    return { res, json };
  }

  function encodeGitHubPath(pathStr) {
    return String(pathStr || "")
      .split("/")
      .filter(Boolean)
      .map(seg => encodeURIComponent(seg))
      .join("/");
  }

  function buildGitHubWebUrl(repoName, branch, type, relPath) {
    const base = `${PROFILE_URL}/${encodeURIComponent(repoName)}`;
    if (!relPath) return base;
    const ref = encodeURIComponent(branch || "main");
    const cleanRel = encodeGitHubPath(relPath);
    if (type === "folder") return `${base}/tree/${ref}/${cleanRel}`;
    return `${base}/blob/${ref}/${cleanRel}`;
  }

  function detectFileType(fileName) {
    const lower = String(fileName || "").toLowerCase();
    if (lower === "readme.md") return "Markdown";
    const idx = lower.lastIndexOf(".");
    if (idx === -1) return "File";
    const ext = lower.slice(idx + 1);
    const map = {
      md: "Markdown",
      markdown: "Markdown",
      html: "HTML",
      htm: "HTML",
      js: "JavaScript",
      mjs: "JavaScript",
      cjs: "JavaScript",
      ts: "TypeScript",
      tsx: "TypeScript",
      jsx: "JavaScript",
      css: "CSS",
      scss: "SCSS",
      json: "JSON",
      yml: "YAML",
      yaml: "YAML",
      xml: "XML",
      svg: "SVG Image",
      png: "PNG Image",
      jpg: "JPEG Image",
      jpeg: "JPEG Image",
      gif: "GIF Image",
      webp: "WebP Image",
      jfif: "JPEG Image",
      ico: "Icon",
      txt: "Text Document",
      py: "Python",
      java: "Java",
      c: "C Source",
      cpp: "C++ Source",
      sh: "Shell Script",
      ps1: "PowerShell",
      bat: "Batch File",
      ttf: "Font",
      woff: "Web Font",
      woff2: "Web Font"
    };
    return map[ext] || `${ext.toUpperCase()} File`;
  }

  function isReadmeName(fileName) {
    return /^readme\.md$/i.test(String(fileName || "").trim());
  }

  function isImageName(fileName) {
    return /\.(png|jpe?g|webp|gif|svg|jfif)$/i.test(String(fileName || "").trim());
  }

  function buildTreeFromEntries(repoMeta, branch, rawEntries, truncated) {
    const repoName = repoMeta.name;
    const root = {
      kind: "folder",
      name: repoName,
      path: "",
      repo: repoName,
      branch,
      githubUrl: buildGitHubWebUrl(repoName, branch, "folder", ""),
      children: []
    };

    const folderMap = new Map();
    folderMap.set("", root);
    const flat = [];

    // Ensure parent folders exist before attaching children even if tree listing omits empty intermediates
    function ensureFolder(folderPath) {
      if (folderMap.has(folderPath)) return folderMap.get(folderPath);
      const parts = folderPath.split("/").filter(Boolean);
      const name = parts[parts.length - 1];
      const parentPath = parts.slice(0, -1).join("/");
      const parentNode = ensureFolder(parentPath);
      const node = {
        kind: "folder",
        name,
        path: folderPath,
        repo: repoName,
        branch,
        typeLabel: "Folder",
        githubUrl: buildGitHubWebUrl(repoName, branch, "folder", folderPath),
        children: []
      };
      parentNode.children.push(node);
      folderMap.set(folderPath, node);
      flat.push(node);
      return node;
    }

    rawEntries.forEach(entry => {
      if (!entry || !entry.path || (entry.type !== "tree" && entry.type !== "blob")) return;
      if (entry.type === "tree") {
        ensureFolder(entry.path);
      }
    });

    rawEntries.forEach(entry => {
      if (!entry || entry.type !== "blob" || !entry.path) return;
      const parts = entry.path.split("/").filter(Boolean);
      const name = parts[parts.length - 1];
      const parentPath = parts.slice(0, -1).join("/");
      const parentNode = ensureFolder(parentPath);
      const node = {
        kind: "file",
        name,
        path: entry.path,
        repo: repoName,
        branch,
        size: typeof entry.size === "number" ? entry.size : null,
        typeLabel: detectFileType(name),
        isReadme: isReadmeName(name),
        isImage: isImageName(name),
        githubUrl: buildGitHubWebUrl(repoName, branch, "file", entry.path),
        downloadUrl: `${RAW_BASE}/${encodeURIComponent(OWNER)}/${encodeURIComponent(repoName)}/${encodeURIComponent(branch)}/${encodeGitHubPath(entry.path)}`
      };
      parentNode.children.push(node);
      flat.push(node);
    });

    return {
      repo: repoName,
      branch,
      root,
      folderMap,
      flat,
      truncated: Boolean(truncated),
      empty: flat.length === 0
    };
  }

  function decodeBase64Utf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8").decode(bytes);
    }
    return decodeURIComponent(escape(binary));
  }

  async function fetchPublicRepos(forceRefresh = false) {
    if (!forceRefresh && memoryCache.repos) {
      return memoryCache.repos.data;
    }
    if (!forceRefresh) {
      const cached = readSessionCache("repos");
      if (cached && Array.isArray(cached.data)) {
        memoryCache.repos = cached;
        return cached.data;
      }
    }

    const url = `${API_BASE}/users/${encodeURIComponent(OWNER)}/repos?per_page=100&sort=updated`;
    const { json } = await fetchJson(url, forceRefresh);
    if (!Array.isArray(json)) {
      throw { code: "malformed", message: "GitHub repositories payload was not a list." };
    }

    const normalized = json
      .filter(r => r && !r.private && typeof r.name === "string")
      .map(r => ({
        kind: "repo",
        name: r.name,
        repo: r.name,
        path: "",
        defaultBranch: r.default_branch || "main",
        description: r.description || "",
        language: r.language || "",
        stars: Number(r.stargazers_count || 0),
        updatedAt: r.updated_at || "",
        archived: Boolean(r.archived),
        fork: Boolean(r.fork),
        typeLabel: "GitHub Repository",
        githubUrl: r.html_url || `${PROFILE_URL}/${encodeURIComponent(r.name)}`
      }));

    const record = { data: normalized, fetchedAt: Date.now() };
    memoryCache.repos = record;
    writeSessionCache("repos", record);
    return normalized;
  }

  async function fetchRepoTree(repoMetaOrName, forceRefresh = false) {
    let repoMeta = typeof repoMetaOrName === "string"
      ? (memoryCache.repos?.data || []).find(r => r.name.toLowerCase() === repoMetaOrName.toLowerCase()) || {
          name: repoMetaOrName,
          defaultBranch: "main"
        }
      : repoMetaOrName;

    const repoName = repoMeta.name;
    const branch = repoMeta.defaultBranch || "main";
    const key = repoName.toLowerCase();

    if (!forceRefresh && memoryCache.trees.has(key)) {
      return memoryCache.trees.get(key);
    }

    if (!forceRefresh) {
      const cached = readSessionCache(`tree.${key}`);
      if (cached && Array.isArray(cached.entries)) {
        const built = buildTreeFromEntries(repoMeta, cached.branch || branch, cached.entries, cached.truncated);
        memoryCache.trees.set(key, built);
        return built;
      }
    }

    const treeUrl = `${API_BASE}/repos/${encodeURIComponent(OWNER)}/${encodeURIComponent(repoName)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
    try {
      const { json } = await fetchJson(treeUrl, forceRefresh);
      if (!json || !Array.isArray(json.tree)) {
        throw { code: "malformed", message: `Malformed tree returned for ${repoName}.` };
      }
      const entries = json.tree.map(it => ({
        path: it.path,
        type: it.type,
        size: it.size
      }));
      const built = buildTreeFromEntries(repoMeta, branch, entries, Boolean(json.truncated));
      memoryCache.trees.set(key, built);
      writeSessionCache(`tree.${key}`, {
        branch,
        entries,
        truncated: Boolean(json.truncated),
        fetchedAt: Date.now()
      });
      return built;
    } catch (err) {
      if (err && err.code === "empty_repo") {
        const built = buildTreeFromEntries(repoMeta, branch, [], false);
        built.empty = true;
        memoryCache.trees.set(key, built);
        writeSessionCache(`tree.${key}`, { branch, entries: [], truncated: false, fetchedAt: Date.now() });
        return built;
      }
      throw err;
    }
  }

  async function fetchReadme(repoName, branch, filePath, forceRefresh = false) {
    const cleanBranch = branch || "main";
    const cleanPath = filePath || "README.md";
    const cacheKey = `${repoName.toLowerCase()}/${cleanBranch}/${cleanPath}`;

    if (!forceRefresh && memoryCache.readmes.has(cacheKey)) {
      return memoryCache.readmes.get(cacheKey);
    }
    if (!forceRefresh) {
      const cached = readSessionCache(`readme.${cacheKey}`);
      if (cached && typeof cached.content === "string") {
        memoryCache.readmes.set(cacheKey, cached);
        return cached;
      }
    }

    const encodedPath = encodeGitHubPath(cleanPath);
    const apiUrl = `${API_BASE}/repos/${encodeURIComponent(OWNER)}/${encodeURIComponent(repoName)}/contents/${encodedPath}?ref=${encodeURIComponent(cleanBranch)}`;

    let content = "";
    let htmlUrl = buildGitHubWebUrl(repoName, cleanBranch, "file", cleanPath);
    let rawUrl = `${RAW_BASE}/${encodeURIComponent(OWNER)}/${encodeURIComponent(repoName)}/${encodeURIComponent(cleanBranch)}/${encodedPath}`;

    try {
      const { json } = await fetchJson(apiUrl, forceRefresh);
      if (json && typeof json.content === "string" && json.encoding === "base64") {
        content = decodeBase64Utf8(json.content);
      } else if (json && json.download_url) {
        const rawRes = await fetch(json.download_url, { cache: forceRefresh ? "no-store" : "default" });
        if (!rawRes.ok) throw classifyError(rawRes, null, null);
        content = await rawRes.text();
      }
      if (json && json.html_url) htmlUrl = json.html_url;
      if (json && json.download_url) rawUrl = json.download_url;
    } catch (apiErr) {
      // Fallback once to raw.githubusercontent if rate limited or API blocked CORS
      if (apiErr && (apiErr.code === "rate_limit" || apiErr.code === "network")) {
        try {
          const rawRes = await fetch(rawUrl, { cache: forceRefresh ? "no-store" : "default" });
          if (rawRes.ok) {
            content = await rawRes.text();
          } else {
            throw apiErr;
          }
        } catch (_) {
          throw apiErr;
        }
      } else {
        throw apiErr;
      }
    }

    const pathParts = cleanPath.split("/").filter(Boolean);
    const dirParts = pathParts.slice(0, -1);
    const dirRel = dirParts.length ? `${dirParts.join("/")}/` : "";
    const result = {
      repo: repoName,
      branch: cleanBranch,
      path: cleanPath,
      name: pathParts[pathParts.length - 1] || "README.md",
      content,
      htmlUrl,
      rawUrl,
      baseRawDir: `${RAW_BASE}/${encodeURIComponent(OWNER)}/${encodeURIComponent(repoName)}/${encodeURIComponent(cleanBranch)}/${encodeGitHubPath(dirRel)}${dirRel ? "/" : ""}`,
      baseBlobDir: `${PROFILE_URL}/${encodeURIComponent(repoName)}/blob/${encodeURIComponent(cleanBranch)}/${encodeGitHubPath(dirRel)}${dirRel ? "/" : ""}`,
      fetchedAt: Date.now()
    };

    memoryCache.readmes.set(cacheKey, result);
    writeSessionCache(`readme.${cacheKey}`, result);
    return result;
  }

  function listCachedEntries() {
    const all = [];
    memoryCache.trees.forEach(tree => {
      if (tree && Array.isArray(tree.flat)) {
        tree.flat.forEach(item => all.push(item));
      }
    });
    return all;
  }

  function invalidateCache(repoName) {
    if (!repoName) {
      memoryCache.repos = null;
      memoryCache.trees.clear();
      memoryCache.readmes.clear();
      clearSessionCache("");
      return;
    }
    const key = repoName.toLowerCase();
    memoryCache.trees.delete(key);
    Array.from(memoryCache.readmes.keys()).forEach(k => {
      if (k.startsWith(key + "/")) memoryCache.readmes.delete(k);
    });
    clearSessionCache(`tree.${key}`);
    clearSessionCache(`readme.${key}/`);
  }

  globalScope.afosGithubFS = Object.freeze({
    OWNER,
    PROFILE_URL,
    DEFAULT_PROJECT_REPO: "Fernando-OS",
    DEFAULT_BRANCH: "main",
    detectFileType,
    isReadmeName,
    isImageName,
    buildGitHubWebUrl,
    fetchPublicRepos,
    fetchRepoTree,
    fetchReadme,
    listCachedEntries,
    invalidateCache
  });
})(window);
