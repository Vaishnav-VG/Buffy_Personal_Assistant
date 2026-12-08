"use strict";
/* ============================================================
   Backgrounds (canvas scenes that react to mouse + clicks), themes, mascot
   ============================================================ */
const THEMES = {
  meadow:    { label: "Honey Meadow", emoji: "🌼", scene: "meadow",    dark: false, colors: ["#F7F0DF", "#DCEBC8"] },
  sakura:    { label: "Sakura Breeze", emoji: "🌸", scene: "sakura",   dark: false, colors: ["#FFF1F3", "#F9D5E0"] },
  fireflies: { label: "Firefly Forest", emoji: "🌲", scene: "fireflies", dark: true, colors: ["#0E1A14", "#1B3326"] },
  starry:    { label: "Starry Night", emoji: "🌙", scene: "starry",    dark: true,  colors: ["#0B1026", "#232152"] },
  rain:      { label: "Cozy Rain", emoji: "🌧️", scene: "rain",        dark: true,  colors: ["#18202A", "#2C3946"] },
  aurora:    { label: "Aurora", emoji: "🌌", scene: "aurora",         dark: true,  colors: ["#06121A", "#0E2E33"] },
};

const BG = (() => {
  const canvas = document.getElementById("bg");
  const ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, dpr = 1, sceneName = "", scene = null, items = [], fx = [], ripples = [], raf = 0, last = 0, t = 0, mult = 1, shoot = null;
  const mouse = { x: -9999, y: -9999, px: -9999, py: -9999, vx: 0 };
  const R = (a, b) => a + Math.random() * (b - a);
  const dark = () => document.documentElement.dataset.dark === "1";

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px";
    ctx && ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (scene) seed();
  }
  function seed() { items = []; const n = Math.round(scene.n * mult * Math.min(1.3, (W * H) / 1000000 + 0.4)); for (let i = 0; i < n; i++) items.push(scene.make(true)); }

  const scenes = {
    meadow: {
      n: 55,
      make: (init) => ({ x: R(0, W), y: init ? R(0, H) : H + 10, r: R(1.5, 4), vy: -R(6, 16), ph: R(0, 6.28), sp: R(0.4, 1.2), a: R(0.25, 0.7), leaf: Math.random() < 0.16, rot: R(0, 6.28), vr: R(-1, 1) }),
      update(p, dt) {
        p.ph += p.sp * dt; p.x += Math.sin(p.ph) * 16 * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < 16000) { const d = Math.sqrt(d2) || 1, f = (1 - d / 126) * 140; p.x += (dx / d) * f * dt; p.y += (dy / d) * f * dt; }
        if (p.y < -20) Object.assign(p, scene.make(false), { x: R(0, W) });
        if (p.x < -20) p.x = W + 10; if (p.x > W + 20) p.x = -10;
      },
      draw(p) {
        if (p.leaf) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = `rgba(104,160,92,${p.a * 0.8})`; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 2.6, p.r * 1.1, 0, 0, 6.28); ctx.fill(); ctx.restore(); }
        else { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3); g.addColorStop(0, `rgba(240,180,60,${p.a})`); g.addColorStop(1, "rgba(240,180,60,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3, 0, 6.28); ctx.fill(); }
      },
      click: (x, y) => burst(x, y, ["🌼", "🐝", "✨", "🍃"], 9),
    },
    sakura: {
      n: 42,
      make: (init) => ({ x: R(-50, W + 50), y: init ? R(0, H) : -20, s: R(5, 11), vy: R(22, 52), vx: R(-8, 10), rot: R(0, 6.28), vr: R(-1.5, 1.5), ph: R(0, 6.28), a: R(0.55, 0.9) }),
      update(p, dt) {
        p.ph += dt; p.x += (p.vx + Math.sin(p.ph) * 22) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const dx = p.x - mouse.x, dy = p.y - mouse.y;
        if (Math.abs(dy) < 110 && Math.abs(dx) < 140) p.x += Math.sign(dx || 1) * 90 * dt;
        if (p.y > H + 20) Object.assign(p, scene.make(false)); if (p.x > W + 60) p.x = -40; if (p.x < -60) p.x = W + 40;
      },
      draw(p) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = `rgba(238,140,170,${p.a})`;
        ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.bezierCurveTo(p.s, -p.s * 0.6, p.s * 0.9, p.s * 0.8, 0, p.s); ctx.bezierCurveTo(-p.s * 0.9, p.s * 0.8, -p.s, -p.s * 0.6, 0, -p.s); ctx.fill(); ctx.restore();
      },
      click: (x, y) => burst(x, y, ["🌸", "💮", "✨"], 10),
    },
    fireflies: {
      n: 46,
      make: () => ({ x: R(0, W), y: R(H * 0.2, H), r: R(1.6, 3.2), ph: R(0, 6.28), sp: R(0.8, 2), a: R(0, 6.28), v: R(10, 28) }),
      pre() {
        const g = ctx.createLinearGradient(0, H * 0.7, 0, H); g.addColorStop(0, "rgba(8,22,14,0)"); g.addColorStop(1, "rgba(6,18,11,.85)"); ctx.fillStyle = g; ctx.fillRect(0, H * 0.7, W, H * 0.3);
        for (let l = 0; l < 2; l++) { ctx.fillStyle = l ? "rgba(10,28,18,.9)" : "rgba(14,38,24,.7)"; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 24) ctx.lineTo(x, H - 50 - l * 30 - Math.sin(x * 0.006 + l * 2) * 32 - Math.sin(x * 0.019) * 8); ctx.lineTo(W, H); ctx.fill(); }
      },
      update(p, dt) {
        p.ph += p.sp * dt; p.a += R(-1, 1) * 2 * dt;
        let vx = Math.cos(p.a) * p.v, vy = Math.sin(p.a) * p.v;
        const dx = mouse.x - p.x, dy = mouse.y - p.y, d = Math.hypot(dx, dy);
        if (d < 260 && d > 30) { vx += (dx / d) * 48; vy += (dy / d) * 48; }
        p.x += vx * dt; p.y += vy * dt;
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0; if (p.y < H * 0.15) p.y = H * 0.15; if (p.y > H) p.y = H * 0.4;
      },
      draw(p) {
        const al = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.ph)), g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 7);
        g.addColorStop(0, `rgba(226,255,150,${al})`); g.addColorStop(0.3, `rgba(190,240,110,${al * 0.35})`); g.addColorStop(1, "rgba(190,240,110,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 7, 0, 6.28); ctx.fill();
      },
      click: (x, y) => burst(x, y, ["✨", "💛", "🌟"], 8),
    },
    starry: {
      n: 150,
      make: () => ({ x: R(0, W), y: R(0, H), r: R(0.4, 1.7), ph: R(0, 6.28), sp: R(0.6, 2.4), z: R(0.2, 1) }),
      pre() {
        const g = ctx.createRadialGradient(W * 0.85, H * 0.16, 0, W * 0.85, H * 0.16, 130); g.addColorStop(0, "rgba(255,244,200,.55)"); g.addColorStop(1, "rgba(255,244,200,0)");
        ctx.fillStyle = g; ctx.fillRect(W * 0.85 - 140, H * 0.16 - 140, 280, 280);
        ctx.fillStyle = "#FFF4CC"; ctx.beginPath(); ctx.arc(W * 0.85, H * 0.16, 28, 0, 6.28); ctx.fill();
        ctx.fillStyle = "rgba(210,196,150,.5)"; ctx.beginPath(); ctx.arc(W * 0.85 - 8, H * 0.16 - 6, 6, 0, 6.28); ctx.arc(W * 0.85 + 10, H * 0.16 + 9, 4, 0, 6.28); ctx.fill();
      },
      update(p, dt) { p.ph += p.sp * dt; },
      draw(p) {
        const ox = mouse.x > -999 ? (mouse.x - W / 2) * p.z * 0.025 : 0, oy = mouse.y > -999 ? (mouse.y - H / 2) * p.z * 0.025 : 0;
        ctx.fillStyle = `rgba(255,255,235,${0.25 + 0.7 * (0.5 + 0.5 * Math.sin(p.ph))})`; ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, p.r, 0, 6.28); ctx.fill();
      },
      post(dt) {
        if (!shoot && Math.random() < dt * 0.15) shoot = { x: R(W * 0.1, W * 0.8), y: R(0, H * 0.3), l: 0 };
        if (shoot) {
          shoot.l += dt * 900; shoot.x += 700 * dt; shoot.y += 340 * dt; const a = clamp(1 - shoot.l / 1200, 0, 1);
          const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - 120, shoot.y - 58); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - 120, shoot.y - 58); ctx.stroke();
          if (a <= 0) shoot = null;
        }
      },
      click: (x, y) => { burst(x, y, ["⭐", "✨", "🌟"], 9); shoot = { x: x - 80, y: y - 40, l: 0 }; },
    },
    rain: {
      n: 140,
      make: (init) => ({ x: R(-100, W + 100), y: init ? R(0, H) : -30, l: R(10, 24), sp: R(520, 900), gy: R(H * 0.72, H - 4) }),
      pre() { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(120,150,180,.07)"); g.addColorStop(1, "rgba(120,150,180,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); },
      update(p, dt) {
        const wind = clamp((mouse.x - W / 2) / W, -0.5, 0.5) * 220 * (mouse.x > -999 ? 1 : 0);
        p.y += p.sp * dt; p.x += (p.sp * 0.18 + wind) * dt;
        if (p.y >= p.gy) { if (ripples.length < 40) ripples.push({ x: p.x, y: p.gy, r: 1, a: 0.45 }); Object.assign(p, scene.make(false), { gy: R(H * 0.72, H - 4) }); }
      },
      draw(p) { ctx.strokeStyle = "rgba(170,205,235,.38)"; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.l * 0.18, p.y - p.l); ctx.stroke(); },
      post(dt) {
        ctx.lineWidth = 1;
        for (let i = ripples.length - 1; i >= 0; i--) { const r = ripples[i]; r.r += 38 * dt; r.a -= 0.5 * dt; if (r.a <= 0) { ripples.splice(i, 1); continue; } ctx.strokeStyle = `rgba(170,205,235,${r.a})`; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.32, 0, 0, 6.28); ctx.stroke(); }
        if (Math.abs(mouse.vx) > 8 && Math.random() < 0.3) ripples.push({ x: mouse.x, y: mouse.y, r: 1, a: 0.5 });
      },
      click: (x, y) => { for (let i = 0; i < 3; i++) ripples.push({ x, y, r: 1 + i * 14, a: 0.7 - i * 0.15 }); burst(x, y, ["💧", "☔"], 5); },
    },
    aurora: {
      n: 70,
      make: () => ({ x: R(0, W), y: R(0, H * 0.7), r: R(0.4, 1.4), ph: R(0, 6.28), sp: R(0.5, 2) }),
      pre() {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        const shift = mouse.x > -999 ? (mouse.x / W - 0.5) * 2 : 0, cols = [[80, 240, 180], [90, 170, 255], [170, 120, 255], [60, 220, 220]];
        for (let i = 0; i < 4; i++) {
          const c = cols[i], base = H * (0.2 + i * 0.07), g = ctx.createLinearGradient(0, base - 80, 0, base + 220);
          g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.35, `rgba(${c},.2)`); g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, H);
          for (let x = 0; x <= W + 16; x += 16) ctx.lineTo(x, base + Math.sin(x * 0.0036 + t * 0.35 + i * 1.7 + shift) * 70 + Math.sin(x * 0.011 + t * 0.6 + i) * 22);
          ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      },
      update(p, dt) { p.ph += p.sp * dt; },
      draw(p) { ctx.fillStyle = `rgba(255,255,255,${0.15 + 0.5 * (0.5 + 0.5 * Math.sin(p.ph))})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); },
      click: (x, y) => burst(x, y, ["✨", "💚", "🌟"], 8),
    },
  };

  function burst(x, y, chars, n = 8) { for (let i = 0; i < n; i++) fx.push({ x, y, vx: R(-90, 90), vy: R(-170, -50), life: 1, ch: chars[(Math.random() * chars.length) | 0], s: R(14, 24) }); }
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts; t += dt;
    mouse.vx *= 0.8;
    ctx.clearRect(0, 0, W, H);
    scene.pre && scene.pre(dt);
    for (const p of items) { scene.update(p, dt); scene.draw(p); }
    scene.post && scene.post(dt);
    ctx.textAlign = "center";
    for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i]; f.vy += 240 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.life -= dt * 0.8; if (f.life <= 0) { fx.splice(i, 1); continue; } ctx.globalAlpha = clamp(f.life, 0, 1); ctx.font = `${f.s}px serif`; ctx.fillText(f.ch, f.x, f.y); ctx.globalAlpha = 1; }
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function start() { if (!ctx || raf || !scene || mult === 0) return; last = performance.now(); raf = requestAnimationFrame(frame); }

  return {
    burst, mouse,
    set(name, fxLevel = "normal") {
      stop(); sceneName = name; scene = scenes[name] || null; fx = []; ripples = []; shoot = null;
      mult = { off: 0, low: 0.5, normal: 1, high: 1.7 }[fxLevel] ?? 1;
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      if (!scene || mult === 0) return;
      resize();
      if (reduce) { scene.pre && scene.pre(0); items.forEach((p) => scene.draw(p)); return; }
      start();
    },
    init() {
      if (!canvas) return;
      window.addEventListener("resize", resize);
      window.addEventListener("pointermove", (e) => { mouse.vx = e.clientX - mouse.x; mouse.x = e.clientX; mouse.y = e.clientY; });
      document.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; });
      window.addEventListener("pointerdown", (e) => {
        if (!scene || mult === 0 || e.target.closest("button,input,textarea,select,a,label,.modal,.drawer")) return;
        scene.click && scene.click(e.clientX, e.clientY); burst(e.clientX, e.clientY, ["🐾"], 2);
      });
      document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    },
  };
})();

const Theme = {
  apply(name, fx) {
    const th = THEMES[name] || THEMES.meadow;
    document.documentElement.dataset.theme = name in THEMES ? name : "meadow";
    document.documentElement.dataset.dark = th.dark ? "1" : "0";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", th.colors[0]);
    BG.set(th.scene, fx || Data.settings().fx);
  },
};

/* ---------------- mascot ---------------- */
const Mascot = {
  lines: ["Pat accepted! 🐾", "You're doing great!", "Snack break soon? 🍯", "One small step at a time.", "I believe in you!", "Look at you being productive!", "Hydrate, friend 💧"],
  init() {
    const svg = $("#bearSvg"); if (!svg) return;
    window.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height * 0.5;
      const dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 220) * 4;
      $$(".bear-eye", svg).forEach((el) => (el.style.transform = `translate(${(dx / d) * k}px, ${(dy / d) * k}px)`));
    });
    svg.addEventListener("click", () => {
      const r = svg.getBoundingClientRect(); BG.burst(r.left + r.width / 2, r.top + 20, ["💛", "🐾", "✨"], 8);
      svg.classList.add("bounce"); setTimeout(() => svg.classList.remove("bounce"), 600);
      const l = this.lines[(Math.random() * this.lines.length) | 0]; const b = $("#mascotBubble"); if (b) b.textContent = l; setTimeout(refreshChrome, 3500);
    });
    const blink = () => { svg.classList.add("blink"); setTimeout(() => svg.classList.remove("blink"), 140); setTimeout(blink, 2500 + Math.random() * 3500); };
    setTimeout(blink, 2000);
  },
  setMood(m) { $("#bearSvg")?.setAttribute("data-mood", m); },
};
