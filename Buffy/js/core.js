"use strict";
/* ============================================================
   BUFFY v2 — core: utils, storage, modal, toast, markdown, router
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => (s ?? "").toString().replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => localDate();
const addDays = (ds, n) => { const d = new Date(ds + "T00:00:00"); d.setDate(d.getDate() + n); return localDate(d); };
const daysUntil = (ds) => {
  if (!ds) return null;
  const a = new Date(ds + "T00:00:00"), b = new Date(todayStr() + "T00:00:00");
  return Math.round((a - b) / 864e5);
};
const fmtDate = (ds) => {
  if (!ds) return "";
  const d = new Date(ds + "T00:00:00");
  return isNaN(d) ? ds : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};
const toMin = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const toHM = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const t12 = (t) => { const m = typeof t === "number" ? t : toMin(t); const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? "AM" : "PM"}`; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayKey = (d = new Date()) => DAYS[(d.getDay() + 6) % 7];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = (s) => (s || "").split("\n").map((x) => x.trim()).filter(Boolean);
const bear = (mood = "happy") => ({ happy: "ʕ•ᴥ•ʔ", sleepy: "ʕ-ᴥ-ʔ", wow: "ʕ°ᴥ°ʔ", love: "ʕ♡ᴥ♡ʔ", sad: "ʕ•̀ω•́ʔ" }[mood] || "ʕ•ᴥ•ʔ");
function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const loadedScripts = {};
function loadScript(src) {
  if (loadedScripts[src]) return loadedScripts[src];
  return (loadedScripts[src] = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = src; s.onload = res;
    s.onerror = () => { delete loadedScripts[src]; rej(new Error("Could not load " + src)); };
    document.head.appendChild(s);
  }));
}

/* ---------------- storage: IndexedDB with in-memory cache ---------------- */
const DB = (() => {
  let db = null; const cache = {};
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open("buffy_v2", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("blobs", { keyPath: "id" }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = (store, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(store, mode); let out;
    try { out = fn(t.objectStore(store)); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out && "result" in out ? out.result : undefined);
    t.onerror = t.onabort = () => rej(t.error);
  });
  return {
    cache,
    async init() {
      db = await open();
      await new Promise((res) => {
        const req = db.transaction("kv").objectStore("kv").openCursor();
        req.onsuccess = () => { const c = req.result; if (c) { if (!String(c.key).startsWith("big:")) cache[c.key] = c.value; c.continue(); } else res(); };
        req.onerror = () => res();
      });
      navigator.storage?.persist?.().catch(() => {});
    },
    get: (k, fb) => (k in cache ? cache[k] : fb),
    set(k, v) { cache[k] = v; run("kv", "readwrite", (s) => s.put(v, k)).catch((e) => toast("Couldn't save (" + (e?.message || "storage error") + ")", "danger")); },
    getBig: (k) => run("kv", "readonly", (s) => s.get("big:" + k)),
    setBig: (k, v) => run("kv", "readwrite", (s) => s.put(v, "big:" + k)),
    delBig: (k) => run("kv", "readwrite", (s) => s.delete("big:" + k)),
    putBlob: (rec) => run("blobs", "readwrite", (s) => s.put(rec)),
    getBlob: (id) => run("blobs", "readonly", (s) => s.get(id)),
    delBlob: (id) => run("blobs", "readwrite", (s) => s.delete(id)),
    allBlobs: () => run("blobs", "readonly", (s) => s.getAll()),
    clearAll: async () => { await run("kv", "readwrite", (s) => s.clear()); await run("blobs", "readwrite", (s) => s.clear()); Object.keys(cache).forEach((k) => delete cache[k]); },
  };
})();

/* blob helpers: save a File/Blob, get object URL (cached) */
const Files = {
  urls: {},
  async save(file, extra = {}) {
    const id = uid();
    await DB.putBlob({ id, name: file.name || "file", type: file.type || "application/octet-stream", size: file.size, blob: file, addedAt: Date.now(), ...extra });
    return id;
  },
  async url(id) {
    if (!id) return "";
    if (this.urls[id]) return this.urls[id];
    const r = await DB.getBlob(id);
    return r ? (this.urls[id] = URL.createObjectURL(r.blob)) : "";
  },
  async remove(id) { if (this.urls[id]) { URL.revokeObjectURL(this.urls[id]); delete this.urls[id]; } await DB.delBlob(id); },
  async download(id) { const r = await DB.getBlob(id); if (r) downloadBlob(r.blob, r.name); },
  async open(id) { const u = await this.url(id); if (u) window.open(u, "_blank"); },
  /* fill <img data-blob="id"> elements inside root */
  async hydrate(root) {
    for (const img of $$("img[data-blob]", root)) { const u = await this.url(img.dataset.blob); if (u) img.src = u; }
  },
};

/* ---------------- data accessors ---------------- */
const SETTINGS_DEFAULT = { name: "", notifyMinutes: 60, dayStart: "08:00", dayEnd: "20:00", theme: "meadow", fx: "normal", ollamaUrl: "", model: "", visionModel: "", morningBrief: true, classReminders: true };
const Data = {
  projects: () => DB.get("projects", []), saveProjects: (v) => DB.set("projects", v),
  tasks: () => DB.get("tasks", []), saveTasks: (v) => DB.set("tasks", v),
  exams: () => DB.get("exams", []), saveExams: (v) => DB.set("exams", v),
  timetable: () => DB.get("timetable", {}), saveTimetable: (v) => DB.set("timetable", v),
  portfolio: () => DB.get("portfolio", []), savePortfolio: (v) => DB.set("portfolio", v),
  materials: () => DB.get("materials", []), saveMaterials: (v) => DB.set("materials", v),
  docs: () => DB.get("docs", []), saveDocs: (v) => DB.set("docs", v),
  chat: () => DB.get("chat", []), saveChat: (v) => DB.set("chat", v.slice(-80)),
  inbox: () => DB.get("inbox", []), saveInbox: (v) => DB.set("inbox", v.slice(0, 60)),
  notified: () => DB.get("notified", []), saveNotified: (v) => DB.set("notified", v.slice(-500)),
  settings: () => ({ ...SETTINGS_DEFAULT, ...DB.get("settings", {}) }), saveSettings: (v) => DB.set("settings", v),
};
function normTask(t) {
  return { priority: "medium", category: "", repeat: "none", notes: "", ...t, status: t.status || (t.done ? "done" : "todo"), done: undefined };
}

/* first run + migrations (v1 localStorage data -> v2) */
function bootData() {
  if (!DB.get("seeded", false)) {
    DB.set("seeded", true);
    const v1 = (k) => { try { return JSON.parse(localStorage.getItem("buffy_" + k) || "null"); } catch { return null; } };
    const old = { projects: v1("projects"), exams: v1("exams"), tasks: v1("tasks"), timetable: v1("timetable") };
    if (old.projects || old.tasks) {
      Data.saveProjects(old.projects || []); Data.saveExams(old.exams || []); Data.saveTasks(old.tasks || []); Data.saveTimetable(old.timetable || {});
    } else {
      Data.saveProjects([
        { id: uid(), name: "Acoustic Fire Extinguisher", status: "active", progress: 30, description: "Low-frequency sound-wave fire extinguisher. V1 proof-of-concept built; exploring an EV battery-pack application next.", tags: "hardware, electronics", updatedAt: Date.now(), updates: [] },
        { id: uid(), name: "Autonomous Rover Navigation", status: "active", progress: 20, description: "Camera-only rover navigation on NVIDIA Jetson using ROS2 and Nav2.", tags: "robotics, ROS2", updatedAt: Date.now(), updates: [] },
        { id: uid(), name: "Team MOVIS Documentation", status: "active", progress: 40, description: "Sponsorship outreach, policy clauses and facility letters for Team MOVIS.", tags: "MOVIS, documentation", updatedAt: Date.now(), updates: [] },
      ]);
      Data.saveTasks([{ id: uid(), title: "Say hi to Buffy and add your real deadlines", notes: "Click a task to edit it. Tap the circle to change its status.", due: todayStr(), priority: "medium", status: "todo" }]);
    }
  }
  Data.saveTasks(Data.tasks().map(normTask));
  Data.saveProjects(Data.projects().map((p) => ({ progress: 0, updates: [], tags: "", ...p })));
}

/* ---------------- toast (with optional action) ---------------- */
function toast(msg, kind = "info", opts = {}) {
  const c = $("#toastContainer"); if (!c) return;
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button class="toast-act">${esc(opts.action.label)}</button>` : ""}`;
  c.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  const kill = () => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); };
  if (opts.action) $(".toast-act", el).onclick = () => { opts.action.fn(); kill(); };
  setTimeout(kill, opts.ms || (opts.action ? 6500 : 4200));
}

/* ---------------- modal (generic form builder) ---------------- */
function fieldHtml(f, val) {
  const v = val ?? f.default ?? "";
  const hint = f.hint ? `<small>${f.hint}</small>` : "";
  const cls = `field${f.half ? " half" : ""}`;
  const lab = `<span>${f.label}${f.required ? " *" : ""}</span>`;
  if (f.type === "textarea") return `<label class="${cls}">${lab}<textarea name="${f.key}" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || "")}">${esc(v)}</textarea>${hint}</label>`;
  if (f.type === "select") return `<label class="${cls}">${lab}<select name="${f.key}">${f.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>${hint}</label>`;
  if (f.type === "range") return `<label class="${cls}">${lab}<div class="range-row"><input type="range" name="${f.key}" min="${f.min ?? 0}" max="${f.max ?? 100}" step="${f.step ?? 5}" value="${v || 0}" oninput="this.nextElementSibling.textContent=this.value+'%'"><b>${v || 0}%</b></div>${hint}</label>`;
  if (f.type === "checkboxes") {
    const sel = Array.isArray(v) ? v : [];
    return `<div class="${cls}">${lab}<div class="check-row">${f.options.map((o) => `<label class="check-pill"><input type="checkbox" name="${f.key}" value="${esc(o.value)}" ${sel.includes(o.value) ? "checked" : ""}><span>${esc(o.label)}</span></label>`).join("")}</div>${hint}</div>`;
  }
  return `<label class="${cls}">${lab}<input name="${f.key}" type="${f.type || "text"}" value="${esc(v)}" placeholder="${esc(f.placeholder || "")}" ${f.list ? `list="${f.list}"` : ""}>${hint}</label>`;
}
function openModal({ title, fields = [], initial = {}, onSubmit, danger, wide, extra = "", onOpen, submitLabel = "Save" }) {
  const root = $("#modalRoot");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${wide ? "modal-wide" : ""}" role="dialog">
    <div class="modal-head"><h3>${title}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <form class="modal-body form-grid" id="modalForm">${fields.map((f) => fieldHtml(f, initial[f.key])).join("")}${extra}</form>
    <div class="modal-foot">${danger ? `<button type="button" class="btn btn-danger" id="modalDelete">🗑 Delete</button>` : "<span></span>"}
      <div class="btn-row"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button type="submit" form="modalForm" class="btn btn-primary">${submitLabel}</button></div></div></div></div>`;
  const close = () => { root.innerHTML = ""; document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  $$("[data-close]", root).forEach((b) => (b.onclick = close));
  $(".modal-backdrop", root).addEventListener("mousedown", (e) => { if (e.target.classList.contains("modal-backdrop")) close(); });
  $("#modalForm", root).onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target); const out = {};
    for (const f of fields) {
      out[f.key] = f.type === "checkboxes" ? fd.getAll(f.key) : f.type === "range" || f.type === "number" ? Number(fd.get(f.key) || 0) : (fd.get(f.key) ?? "").toString().trim();
      if (f.required && !out[f.key]) { toast(`Please fill in “${f.label}”`, "danger"); $(`[name="${f.key}"]`, root)?.focus(); return; }
    }
    if (onSubmit(out) === false) return;
    close();
  };
  if (danger) $("#modalDelete", root).onclick = () => { danger(); close(); };
  onOpen?.(root, close);
  setTimeout(() => $("#modalForm input:not([type=checkbox]):not([type=range]), #modalForm textarea", root)?.focus(), 30);
  return close;
}
function closeModal() { $("#modalRoot").innerHTML = ""; }

/* ---------------- drawer (right side panel) ---------------- */
function openDrawer(html) {
  const r = $("#drawerRoot");
  r.innerHTML = `<div class="drawer-backdrop"><aside class="drawer">${html}</aside></div>`;
  $(".drawer-backdrop", r).addEventListener("mousedown", (e) => { if (e.target.classList.contains("drawer-backdrop")) closeDrawer(); });
  requestAnimationFrame(() => $(".drawer", r)?.classList.add("open"));
  return $(".drawer", r);
}
function closeDrawer() { $("#drawerRoot").innerHTML = ""; }

/* ---------------- tiny markdown renderer ---------------- */
function md(src) {
  let s = esc(src || "");
  if ((s.match(/```/g) || []).length % 2) s += "\n```";
  const blocks = [];
  s = s.replace(/```(\w*)\n?([\s\S]*?)```/g, (m, l, c) => { blocks.push(`<pre><code>${c.replace(/\n$/, "")}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  const inline = (t) => t
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = []; let list = null;
  const endList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of s.split("\n")) {
    const line = raw.trimEnd(); let m;
    if (/^\u0000\d+\u0000$/.test(line.trim())) { endList(); out.push(line.trim()); continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { endList(); out.push(`<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`); continue; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list !== "ul") { endList(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== "ol") { endList(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^&gt;\s?(.*)$/))) { endList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if (/^---+$/.test(line.trim())) { endList(); out.push("<hr>"); continue; }
    if (!line.trim()) { endList(); continue; }
    endList(); out.push(`<p>${inline(line)}</p>`);
  }
  endList();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (m, i) => blocks[+i]);
}

/* ---------------- undo-able delete ---------------- */
function undoToast(label, restore) { toast(label, "info", { action: { label: "Undo", fn: restore } }); }

/* ---------------- router ---------------- */
const VIEWS = {
  dashboard: () => renderDashboard(), projects: () => renderProjects(), tasks: () => renderTasks(), exams: () => renderExams(),
  timetable: () => renderTimetable(), study: () => renderStudy(), portfolio: () => renderPortfolio(), documents: () => renderDocuments(),
  chat: () => renderChat(), settings: () => renderSettings(),
};
let currentView = "dashboard";
function showView(name, opts = {}) {
  if (!VIEWS[name]) name = "dashboard";
  currentView = name; opts.keepScroll || window.scrollTo(0, 0);
  closeDrawer(); closeModal();
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  try { VIEWS[name](opts); } catch (e) { console.error(e); $("#view-" + name).innerHTML = `<div class="card"><h3>Something went wrong</h3><p class="muted">${esc(e.message)}</p></div>`; }
  try { localStorage.setItem("buffy_last_view", name); } catch {}
  refreshChrome();
}
function rerender() { showView(currentView, { keepScroll: true }); }
function emptyState(title, sub, mood = "sleepy") {
  return `<div class="empty-state"><div class="kaomoji">${bear(mood)}</div><h4>${title}</h4><p class="muted">${sub}</p></div>`;
}
