// =============================
// AF-OS SEASONAL SNOW SYSTEM (SHARED ENGINE)
// Active automatically from November 15 through January 26 (inclusive).
// Centralized state (`seasonState`):
//   { snowfallEnabled: boolean, groundSnowEnabled: boolean, cleanEnabled: boolean }
// Outside winter window, Lockscreen runs existing pink petals cleanly.
// Zero external dependencies; single Canvas + requestAnimationFrame loop.
// =============================

(function initAfosSeasonalSnow(globalScope) {
  const STORAGE_KEY = "afos.seasonalSnow.v1";
  const DEBUG_DATE_KEY = "afos.seasonalSnow.debugDate";
  const BIN_COUNT = 140;
  const SPRITE_COUNT = 8;
  const BASE_GROW_PX_PER_SEC = 0.95;

  const seasonState = {
    snowfallEnabled: true,
    groundSnowEnabled: true,
    cleanEnabled: false
  };

  let activeInstance = null;

  function parseFlexibleDate(val) {
    if (val instanceof Date) return val;
    const str = String(val || "").trim();
    const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymd) {
      return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0);
    }
    return new Date(str);
  }

  function resolveCurrentDate(overrideDate) {
    if (overrideDate instanceof Date && !Number.isNaN(overrideDate.getTime())) {
      return overrideDate;
    }
    try {
      const dbg = sessionStorage.getItem(DEBUG_DATE_KEY);
      if (dbg) {
        const parsed = parseFlexibleDate(dbg);
        if (!Number.isNaN(parsed.getTime())) return parsed;
      }
    } catch (_) {}
    return new Date();
  }

  function isWinterDate(dateInput) {
    const d = dateInput === undefined
      ? resolveCurrentDate()
      : parseFlexibleDate(dateInput);
    if (Number.isNaN(d.getTime())) return false;
    const month = d.getMonth() + 1; // 1..12
    const day = d.getDate();        // 1..31
    if (month === 11 && day >= 15) return true;
    if (month === 12) return true;
    if (month === 1 && day <= 26) return true;
    return false;
  }

  function getMaxAccumulation(height) {
    return Math.max(24, Math.round(height * 0.25));
  }

  function createEmptyBins() {
    return new Float32Array(BIN_COUNT);
  }

  function loadSessionState() {
    const bins = createEmptyBins();
    const maxCap = getMaxAccumulation(globalScope.innerHeight || 720);
    // Clean always starts disabled so no cleanup UI appears until explicitly toggled ON
    seasonState.cleanEnabled = false;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.snowfallEnabled === "boolean") {
          seasonState.snowfallEnabled = parsed.snowfallEnabled;
        } else if (typeof parsed.snowing === "boolean") {
          seasonState.snowfallEnabled = parsed.snowing;
        }
        if (typeof parsed.groundSnowEnabled === "boolean") {
          seasonState.groundSnowEnabled = parsed.groundSnowEnabled;
        }
        if (seasonState.groundSnowEnabled && Array.isArray(parsed.bins) && parsed.bins.length === BIN_COUNT) {
          for (let i = 0; i < BIN_COUNT; i++) {
            const val = Number(parsed.bins[i]);
            bins[i] = Number.isFinite(val) && val >= 0 ? Math.min(maxCap, val) : 0;
          }
        }
      }
    } catch (_) {}
    return bins;
  }

  function saveSessionState(bins) {
    try {
      const compact = new Array(BIN_COUNT);
      for (let i = 0; i < BIN_COUNT; i++) {
        compact[i] = seasonState.groundSnowEnabled ? Math.round(bins[i] * 10) / 10 : 0;
      }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        snowfallEnabled: seasonState.snowfallEnabled,
        groundSnowEnabled: seasonState.groundSnowEnabled,
        bins: compact
      }));
    } catch (_) {}
  }

  function emitStateChange() {
    document.dispatchEvent(new CustomEvent("afos:season-state-change", {
      detail: { ...seasonState }
    }));
  }

  // Pre-render varied crystalline & soft organic snow sprites
  function createSnowflakeSprites() {
    const sprites = [];
    for (let s = 0; s < SPRITE_COUNT; s++) {
      const size = 28;
      const half = size / 2;
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d");

      if (s % 2 === 0) {
        const arms = 6;
        const baseRot = (s * 0.37) % Math.PI;
        g.save();
        g.translate(half, half);
        g.rotate(baseRot);
        g.shadowColor = "rgba(130, 168, 212, 0.55)";
        g.shadowBlur = 3;
        g.strokeStyle = "rgba(248, 252, 255, 0.96)";
        g.lineCap = "round";
        g.lineWidth = s === 0 ? 1.5 : 1.25;

        for (let a = 0; a < arms; a++) {
          const theta = (a * Math.PI * 2) / arms;
          const armLen = 8.2 + ((a + s) % 3) * 1.15;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);

          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(cos * armLen, sin * armLen);
          g.stroke();

          const branchR = armLen * 0.56;
          const twigLen = 2.8 + (s % 2) * 0.7;
          for (const dir of [-0.62, 0.62]) {
            const bx = cos * branchR;
            const by = sin * branchR;
            g.beginPath();
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(theta + dir) * twigLen, by + Math.sin(theta + dir) * twigLen);
            g.stroke();
          }
        }

        const core = g.createRadialGradient(0, 0, 0.5, 0, 0, 4.5);
        core.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        core.addColorStop(1, "rgba(220, 236, 252, 0)");
        g.fillStyle = core;
        g.beginPath();
        g.arc(0, 0, 4.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        const lobes = 5 + (s % 3);
        g.save();
        g.translate(half, half);
        g.shadowColor = "rgba(128, 165, 210, 0.5)";
        g.shadowBlur = 3.5;

        const grad = g.createRadialGradient(-1.5, -1.5, 1, 0, 0, 10.5);
        grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        grad.addColorStop(0.55, "rgba(238, 246, 255, 0.88)");
        grad.addColorStop(1, "rgba(205, 224, 245, 0)");

        g.fillStyle = grad;
        g.beginPath();
        for (let k = 0; k <= lobes * 2; k++) {
          const ang = (k * Math.PI) / lobes;
          const r = 6.2 + Math.sin(k * 2.1 + s) * 2.1 + (k % 2) * 1.4;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
        g.restore();
      }
      sprites.push(c);
    }
    return sprites;
  }

  function destroyActive() {
    if (!activeInstance) return;
    activeInstance.destroy();
    activeInstance = null;
  }

  function mount(options = {}) {
    destroyActive();

    const winterActive = isWinterDate(options.date);
    if (!winterActive) {
      return null;
    }

    const bins = loadSessionState();
    const clearing = { active: false };
    let onSnowChangeCallback = typeof options.onSnowChange === "function" ? options.onSnowChange : null;

    const canvas = document.createElement("canvas");
    canvas.id = "afos-snow-canvas";
    canvas.className = "afos-snow-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = [
      "position:fixed",
      "inset:0",
      "width:100%",
      "height:100%",
      "pointer-events:none",
      `z-index:${Number.isFinite(options.zIndex) ? options.zIndex : 2}`
    ].join(";");

    const mountTarget = options.container || document.body;
    mountTarget.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const sprites = createSnowflakeSprites();

    let viewW = window.innerWidth || 1280;
    let viewH = window.innerHeight || 720;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const flakes = [];
    let rafId = null;
    let lastTs = 0;
    let lastSaveTs = 0;
    let fadeOutFlakes = false;

    function getTargetFlakeCount() {
      const area = viewW * viewH;
      return Math.max(48, Math.min(130, Math.round(area / 15500)));
    }

    function createFlake(initialSpread) {
      const depth = 0.25 + Math.random() * 0.75;
      return {
        x: Math.random() * (viewW + 80) - 40,
        y: initialSpread ? Math.random() * viewH * 0.92 : -18 - Math.random() * 60,
        depth,
        size: 5 + depth * 12 + Math.random() * 3.5,
        vy: 20 + depth * 64 + Math.random() * 16,
        vxWind: (Math.random() - 0.35) * (8 + depth * 18),
        swayAmp: 10 + (1 - depth * 0.3) * 26 * Math.random(),
        swayFreq: 0.45 + Math.random() * 0.85,
        swayPhase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * (0.45 + depth * 0.85),
        opacity: (0.36 + depth * 0.56) * (0.85 + Math.random() * 0.15),
        spriteIdx: Math.floor(Math.random() * sprites.length),
        age: Math.random() * 8
      };
    }

    function ensureFlakePopulation() {
      const target = getTargetFlakeCount();
      if (flakes.length === 0 && seasonState.snowfallEnabled) {
        for (let i = 0; i < target; i++) {
          flakes.push(createFlake(true));
        }
        return;
      }
      while (flakes.length < target) {
        flakes.push(createFlake(false));
      }
      if (flakes.length > target + 20) {
        flakes.length = target;
      }
    }

    function depositAtX(px, amount) {
      if (!seasonState.groundSnowEnabled) return;
      const maxH = getMaxAccumulation(viewH);
      const norm = Math.max(0, Math.min(0.9999, px / Math.max(1, viewW)));
      const centerIdx = Math.floor(norm * (BIN_COUNT - 1));
      for (let offset = -3; offset <= 3; offset++) {
        const idx = centerIdx + offset;
        if (idx < 0 || idx >= BIN_COUNT) continue;
        const weight = Math.exp(-(offset * offset) / 4.2);
        const cur = bins[idx];
        const headroom = Math.max(0, 1 - cur / maxH);
        bins[idx] = Math.min(maxH, cur + amount * weight * headroom);
      }
    }

    // Symmetric mass-conserving angle-of-repose relaxation so pushed piles form smooth natural mounds up to 25%
    function relaxSlope(maxSlope, strength, maxH) {
      for (let i = 0; i < BIN_COUNT - 1; i++) {
        const diff = bins[i] - bins[i + 1];
        if (Math.abs(diff) > maxSlope) {
          const transfer = (Math.abs(diff) - maxSlope) * strength * 0.5;
          if (diff > 0) {
            const moved = Math.min(transfer, bins[i], Math.max(0, maxH - bins[i + 1]));
            bins[i] -= moved;
            bins[i + 1] += moved;
          } else {
            const moved = Math.min(transfer, bins[i + 1], Math.max(0, maxH - bins[i]));
            bins[i + 1] -= moved;
            bins[i] += moved;
          }
        }
      }
      for (let i = BIN_COUNT - 2; i >= 0; i--) {
        const diff = bins[i] - bins[i + 1];
        if (Math.abs(diff) > maxSlope) {
          const transfer = (Math.abs(diff) - maxSlope) * strength * 0.5;
          if (diff > 0) {
            const moved = Math.min(transfer, bins[i], Math.max(0, maxH - bins[i + 1]));
            bins[i] -= moved;
            bins[i + 1] += moved;
          } else {
            const moved = Math.min(transfer, bins[i + 1], Math.max(0, maxH - bins[i]));
            bins[i + 1] -= moved;
            bins[i] += moved;
          }
        }
      }
    }

    function advanceTimeAccumulation(dt) {
      if (!seasonState.groundSnowEnabled) return;
      const maxH = getMaxAccumulation(viewH);
      const tNow = performance.now() * 0.0004;
      for (let i = 0; i < BIN_COUNT; i++) {
        if (bins[i] >= maxH) continue;
        const xNorm = i / (BIN_COUNT - 1);
        const ridgeMod =
          0.72 +
          0.22 * Math.sin(xNorm * 11.4 + 0.6) +
          0.16 * Math.cos(xNorm * 23.8 + tNow) +
          0.1 * Math.sin(xNorm * 41.0 + 1.9);
        const headroom = Math.max(0, 1 - bins[i] / maxH);
        bins[i] = Math.min(maxH, bins[i] + BASE_GROW_PX_PER_SEC * Math.max(0.25, ridgeMod) * headroom * dt);
      }

      relaxSlope(4.2, Math.min(0.45, dt * 4.0), maxH);
    }

    function getTotalSnowAmount() {
      if (!seasonState.groundSnowEnabled) return 0;
      let sum = 0;
      for (let i = 0; i < BIN_COUNT; i++) sum += bins[i];
      return sum;
    }

    function drawDriftLayer(scale, yShift, fillTop, fillBot, rimStroke) {
      const stepX = viewW / (BIN_COUNT - 1);
      ctx.beginPath();
      ctx.moveTo(-4, viewH + 2);
      ctx.lineTo(-4, viewH - Math.max(0, bins[0] * scale - yShift));

      for (let i = 0; i < BIN_COUNT - 1; i++) {
        const x0 = i * stepX;
        const y0 = viewH - Math.max(0, bins[i] * scale - yShift);
        const x1 = (i + 1) * stepX;
        const y1 = viewH - Math.max(0, bins[i + 1] * scale - yShift);
        ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      }
      const lastY = viewH - Math.max(0, bins[BIN_COUNT - 1] * scale - yShift);
      ctx.lineTo(viewW + 4, lastY);
      ctx.lineTo(viewW + 4, viewH + 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, viewH - getMaxAccumulation(viewH) - 6, 0, viewH);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, fillBot);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-4, viewH - Math.max(0, bins[0] * scale - yShift));
      for (let i = 0; i < BIN_COUNT - 1; i++) {
        const x0 = i * stepX;
        const y0 = viewH - Math.max(0, bins[i] * scale - yShift);
        const x1 = (i + 1) * stepX;
        const y1 = viewH - Math.max(0, bins[i + 1] * scale - yShift);
        ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      }
      ctx.lineTo(viewW + 4, lastY);
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    }

    function renderAccumulation() {
      if (!seasonState.groundSnowEnabled) return;
      if (getTotalSnowAmount() < 0.35) return;
      drawDriftLayer(
        1.14,
        -1.5,
        "rgba(222, 235, 250, 0.72)",
        "rgba(202, 220, 240, 0.84)",
        "rgba(130, 162, 198, 0.35)"
      );
      drawDriftLayer(
        1.0,
        0,
        "rgba(255, 255, 255, 0.96)",
        "rgba(228, 238, 250, 0.98)",
        "rgba(148, 178, 212, 0.45)"
      );
    }

    function renderStaticCanvas() {
      ctx.clearRect(0, 0, viewW, viewH);
      renderAccumulation();
    }

    function renderFrame(now) {
      if (!lastTs) lastTs = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      ctx.clearRect(0, 0, viewW, viewH);

      if (clearing.active) {
        let remaining = 0;
        for (let i = 0; i < BIN_COUNT; i++) {
          bins[i] = Math.max(0, bins[i] * Math.pow(0.002, dt));
          if (bins[i] < 0.08) bins[i] = 0;
          remaining += bins[i];
        }
        if (remaining <= 0.1) {
          bins.fill(0);
          clearing.active = false;
          saveSessionState(bins);
        }
      }

      if (seasonState.snowfallEnabled) {
        fadeOutFlakes = false;
        ensureFlakePopulation();
        if (!clearing.active && seasonState.groundSnowEnabled) {
          advanceTimeAccumulation(dt);
        }

        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.age += dt;
          f.y += f.vy * dt;
          f.x += (f.vxWind + Math.sin(f.age * f.swayFreq + f.swayPhase) * f.swayAmp) * dt;
          f.angle += f.spinSpeed * dt;

          if (f.x < -50) f.x = viewW + 30;
          else if (f.x > viewW + 50) f.x = -30;

          const norm = Math.max(0, Math.min(0.9999, f.x / Math.max(1, viewW)));
          const binIdx = Math.floor(norm * (BIN_COUNT - 1));
          const groundHeight = seasonState.groundSnowEnabled ? bins[binIdx] : 0;
          const groundY = viewH - groundHeight;

          if (f.y >= groundY) {
            if (!clearing.active && seasonState.groundSnowEnabled) {
              depositAtX(f.x, 0.08 + f.depth * 0.12);
            }
            Object.assign(f, createFlake(false));
          }

          ctx.save();
          ctx.globalAlpha = f.opacity;
          ctx.translate(f.x, f.y);
          ctx.rotate(f.angle);
          ctx.drawImage(sprites[f.spriteIdx], -f.size * 0.5, -f.size * 0.5, f.size, f.size);
          ctx.restore();
        }
      } else if (fadeOutFlakes && flakes.length > 0) {
        let anyVisible = false;
        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.y += f.vy * 0.5 * dt;
          f.opacity = Math.max(0, f.opacity - dt * 2.4);
          if (f.opacity > 0.01) {
            anyVisible = true;
            ctx.save();
            ctx.globalAlpha = f.opacity;
            ctx.translate(f.x, f.y);
            ctx.rotate(f.angle);
            ctx.drawImage(sprites[f.spriteIdx], -f.size * 0.5, -f.size * 0.5, f.size, f.size);
            ctx.restore();
          }
        }
        if (!anyVisible) {
          flakes.length = 0;
          fadeOutFlakes = false;
        }
      }

      renderAccumulation();

      if (onSnowChangeCallback) {
        onSnowChangeCallback(getTotalSnowAmount() / BIN_COUNT);
      }

      if (now - lastSaveTs > 1500) {
        lastSaveTs = now;
        saveSessionState(bins);
      }

      if (seasonState.snowfallEnabled || fadeOutFlakes || clearing.active) {
        rafId = globalScope.requestAnimationFrame(renderFrame);
      } else {
        rafId = null;
      }
    }

    function ensureAnimating() {
      if (rafId === null) {
        lastTs = 0;
        rafId = globalScope.requestAnimationFrame(renderFrame);
      }
    }

    function resize() {
      viewW = window.innerWidth || 1280;
      viewH = window.innerHeight || 720;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const maxH = getMaxAccumulation(viewH);
      for (let i = 0; i < BIN_COUNT; i++) {
        if (bins[i] > maxH) bins[i] = maxH;
      }

      if (rafId === null) {
        renderStaticCanvas();
      }
    }

    function applyState({ snowfallEnabled, groundSnowEnabled, cleanEnabled }) {
      const prevFall = seasonState.snowfallEnabled;
      if (typeof snowfallEnabled === "boolean") {
        seasonState.snowfallEnabled = snowfallEnabled;
      }
      if (typeof groundSnowEnabled === "boolean") {
        seasonState.groundSnowEnabled = groundSnowEnabled;
        if (!groundSnowEnabled) {
          bins.fill(0);
          clearing.active = false;
        }
      }
      if (typeof cleanEnabled === "boolean") {
        seasonState.cleanEnabled = cleanEnabled;
      }

      if (prevFall && !seasonState.snowfallEnabled) {
        fadeOutFlakes = flakes.length > 0;
      } else if (seasonState.snowfallEnabled) {
        fadeOutFlakes = false;
      }

      saveSessionState(bins);
      emitStateChange();

      if (seasonState.snowfallEnabled || fadeOutFlakes) {
        ensureAnimating();
      } else {
        renderStaticCanvas();
      }
      if (onSnowChangeCallback) {
        onSnowChangeCallback(getTotalSnowAmount() / BIN_COUNT);
      }
    }

    function isInsideDustbinX(binIdx, dustbinRect) {
      if (!dustbinRect || dustbinRect.right <= dustbinRect.left) return false;
      const binX = (binIdx / (BIN_COUNT - 1)) * viewW;
      return binX >= dustbinRect.left - 14 && binX <= dustbinRect.right + 14;
    }

    // Physical, mass-conserving snow pushing with real broom vertical/horizontal collision.
    // Snow is removed from the system ONLY when pushed into the Dustbin hitbox.
    function pushSnow({ broomRect, dx = 0, dy = 0, dustbinRect = null } = {}) {
      const zeroResult = { moved: 0, disposed: 0, remaining: getTotalSnowAmount() };
      if (!seasonState.groundSnowEnabled || !seasonState.cleanEnabled || !broomRect) {
        return zeroResult;
      }

      const totalMag = Math.hypot(dx, dy);
      if (totalMag < 0.15) {
        return zeroResult;
      }

      const maxH = getMaxAccumulation(viewH);
      const stepX = viewW / (BIN_COUNT - 1);
      const subSteps = Math.min(10, Math.max(1, Math.ceil(totalMag / 14)));
      const subDx = dx / subSteps;
      const subDy = dy / subSteps;

      let totalMoved = 0;
      let totalDisposed = 0;

      const hasDustbin = Boolean(
        dustbinRect &&
        dustbinRect.right > dustbinRect.left &&
        dustbinRect.bottom > dustbinRect.top
      );

      for (let s = 0; s < subSteps; s++) {
        const fracBack = (subSteps - 1 - s) / subSteps;
        const left = broomRect.left - dx * fracBack;
        const right = broomRect.right - dx * fracBack;
        const top = broomRect.top - dy * fracBack;
        const bottom = broomRect.bottom - dy * fracBack;

        const startBin = Math.max(0, Math.floor((left - stepX * 0.5) / stepX));
        const endBin = Math.min(BIN_COUNT - 1, Math.ceil((right + stepX * 0.5) / stepX));
        if (endBin < startBin) continue;

        const hasHoriz = Math.abs(subDx) >= 0.25;
        const dir = subDx >= 0 ? 1 : -1;
        const subMag = Math.hypot(subDx, subDy);
        const sweepEfficiency = Math.min(0.92, 0.38 + subMag / 20);

        const broomOverDustbin =
          hasDustbin &&
          right >= dustbinRect.left - 12 &&
          left <= dustbinRect.right + 12 &&
          bottom >= dustbinRect.top - 18 &&
          top <= dustbinRect.bottom + 12;

        const iterStart = dir > 0 ? endBin : startBin;
        const iterEnd = dir > 0 ? startBin - 1 : endBin + 1;
        const iterStep = dir > 0 ? -1 : 1;

        for (let i = iterStart; i !== iterEnd; i += iterStep) {
          const h = bins[i];
          if (h <= 0.01) continue;

          // Check real vertical intersection between broom hitbox and snow column [viewH - h, viewH]
          const snowTopY = viewH - h;
          const overlapTop = Math.max(snowTopY, top);
          const overlapBot = Math.min(viewH, bottom);
          const overlapH = Math.max(0, overlapBot - overlapTop);
          if (overlapH <= 0) continue;

          const slumpBonus = h > overlapH ? (h - overlapH) * 0.28 : 0;
          const desiredTake = Math.min(h, (overlapH + slumpBonus) * sweepEfficiency);
          if (desiredTake <= 0.005) continue;

          bins[i] = Math.max(0, h - desiredTake);
          let remainingToPlace = desiredTake;

          if (broomOverDustbin || (hasDustbin && isInsideDustbinX(i, dustbinRect) && bottom >= dustbinRect.top - 22)) {
            totalDisposed += remainingToPlace;
            totalMoved += remainingToPlace;
            continue;
          }

          if (hasHoriz) {
            const leadEdgeBin = dir > 0 ? endBin + 1 : startBin - 1;
            const firstDest = dir > 0 ? Math.max(i + 1, leadEdgeBin) : Math.min(i - 1, leadEdgeBin);
            const maxSpread = 22;

            for (let k = 0; k < maxSpread && remainingToPlace > 0.001; k++) {
              const destIdx = firstDest + dir * k;
              if (destIdx < 0 || destIdx >= BIN_COUNT) break;

              if (hasDustbin && isInsideDustbinX(destIdx, dustbinRect) && bottom >= dustbinRect.top - 24) {
                totalDisposed += remainingToPlace;
                totalMoved += remainingToPlace;
                remainingToPlace = 0;
                break;
              }

              const headroom = Math.max(0, maxH - bins[destIdx]);
              if (headroom > 0) {
                const shareWeight = k < 3 ? 0.58 : 0.85;
                const actualPut = Math.min(headroom, remainingToPlace, remainingToPlace * shareWeight + 0.25);
                bins[destIdx] += actualPut;
                remainingToPlace -= actualPut;
                totalMoved += actualPut;
              }
            }

            if (remainingToPlace > 0.001) {
              for (let k = 1; k <= 6 && remainingToPlace > 0.001; k++) {
                const spillIdx = firstDest - dir * k;
                if (spillIdx < 0 || spillIdx >= BIN_COUNT || spillIdx === i) continue;
                const headroom = Math.max(0, maxH - bins[spillIdx]);
                if (headroom > 0) {
                  const actualPut = Math.min(headroom, remainingToPlace * 0.5);
                  bins[spillIdx] += actualPut;
                  remainingToPlace -= actualPut;
                  totalMoved += actualPut;
                }
              }
            }
          } else {
            const offsets = [-2, -1, 1, 2, -3, 3];
            for (let oi = 0; oi < offsets.length && remainingToPlace > 0.001; oi++) {
              const destIdx = i + offsets[oi];
              if (destIdx < 0 || destIdx >= BIN_COUNT) continue;
              if (hasDustbin && isInsideDustbinX(destIdx, dustbinRect) && bottom >= dustbinRect.top - 24) {
                totalDisposed += remainingToPlace;
                totalMoved += remainingToPlace;
                remainingToPlace = 0;
                break;
              }
              const headroom = Math.max(0, maxH - bins[destIdx]);
              if (headroom > 0) {
                const actualPut = Math.min(headroom, remainingToPlace * 0.45);
                bins[destIdx] += actualPut;
                remainingToPlace -= actualPut;
                totalMoved += actualPut;
              }
            }
          }

          if (remainingToPlace > 0) {
            bins[i] = Math.min(maxH, bins[i] + remainingToPlace);
          }
        }
      }

      if (totalMoved > 0 || totalDisposed > 0) {
        relaxSlope(4.2, 0.38, maxH);
        relaxSlope(4.2, 0.34, maxH);
        saveSessionState(bins);
        if (rafId === null) renderStaticCanvas();
        if (onSnowChangeCallback) onSnowChangeCallback(getTotalSnowAmount() / BIN_COUNT);
      }

      return {
        moved: Number(totalMoved.toFixed(3)),
        disposed: Number(totalDisposed.toFixed(3)),
        remaining: Number(getTotalSnowAmount().toFixed(3))
      };
    }

    function clearSnow() {
      bins.fill(0);
      clearing.active = false;
      saveSessionState(bins);
      if (rafId === null) renderStaticCanvas();
      if (onSnowChangeCallback) onSnowChangeCallback(0);
    }

    function onPageHide() {
      saveSessionState(bins);
    }

    globalScope.addEventListener("resize", resize);
    globalScope.addEventListener("pagehide", onPageHide);

    resize();
    emitStateChange();

    if (seasonState.snowfallEnabled) {
      ensureAnimating();
    } else {
      renderStaticCanvas();
    }

    const controller = {
      clearSnow,
      pushSnow,
      setOnSnowChange: (cb) => { onSnowChangeCallback = typeof cb === "function" ? cb : null; },
      setSnowfallEnabled: (v) => applyState({ snowfallEnabled: Boolean(v) }),
      setGroundSnowEnabled: (v) => applyState({ groundSnowEnabled: Boolean(v) }),
      setCleanEnabled: (v) => applyState({ cleanEnabled: Boolean(v) }),
      setSeasonState: (partial) => applyState(partial || {}),
      getState: () => ({
        winterActive: true,
        snowfallEnabled: seasonState.snowfallEnabled,
        groundSnowEnabled: seasonState.groundSnowEnabled,
        cleanEnabled: seasonState.cleanEnabled,
        flakeCount: flakes.length,
        avgAccumulation: Number((getTotalSnowAmount() / BIN_COUNT).toFixed(2)),
        maxAccumulation: seasonState.groundSnowEnabled ? Math.max(...bins) : 0,
        maxCap: getMaxAccumulation(viewH),
        bins: Array.from(bins)
      }),
      destroy: () => {
        if (rafId !== null) {
          globalScope.cancelAnimationFrame(rafId);
          rafId = null;
        }
        globalScope.removeEventListener("resize", resize);
        globalScope.removeEventListener("pagehide", onPageHide);
        canvas.remove();
        flakes.length = 0;
      }
    };

    activeInstance = controller;
    return controller;
  }

  globalScope.afosSeasonalSnow = Object.freeze({
    isWinterDate,
    mount,
    destroy: destroyActive,
    getSeasonState: () => ({ ...seasonState }),
    setSnowfallEnabled: (v) => activeInstance && activeInstance.setSnowfallEnabled(v),
    setGroundSnowEnabled: (v) => activeInstance && activeInstance.setGroundSnowEnabled(v),
    setCleanEnabled: (v) => activeInstance && activeInstance.setCleanEnabled(v),
    setSeasonState: (s) => activeInstance && activeInstance.setSeasonState(s),
    clearSnow: () => activeInstance && activeInstance.clearSnow(),
    pushSnow: (params) => activeInstance ? activeInstance.pushSnow(params) : { moved: 0, disposed: 0, remaining: 0 },
    stopSnowfall: () => activeInstance && activeInstance.setSnowfallEnabled(false),
    startSnowfall: () => activeInstance && activeInstance.setSnowfallEnabled(true),
    setOnSnowChange: (cb) => activeInstance && activeInstance.setOnSnowChange(cb),
    getState: () => activeInstance ? activeInstance.getState() : {
      winterActive: isWinterDate(),
      snowfallEnabled: seasonState.snowfallEnabled,
      groundSnowEnabled: seasonState.groundSnowEnabled,
      cleanEnabled: seasonState.cleanEnabled,
      flakeCount: 0,
      avgAccumulation: 0,
      maxAccumulation: 0,
      maxCap: getMaxAccumulation(globalScope.innerHeight || 720),
      bins: []
    },
    setDebugDate: (isoOrNull) => {
      try {
        if (!isoOrNull) sessionStorage.removeItem(DEBUG_DATE_KEY);
        else sessionStorage.setItem(DEBUG_DATE_KEY, String(isoOrNull));
      } catch (_) {}
    }
  });
})(window);
