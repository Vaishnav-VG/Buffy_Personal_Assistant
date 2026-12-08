"use strict";
/* ============================================================
   Brain: workload analysis, day planner, context for the AI, reminders
   ============================================================ */
const DOMAINS = [
  { id: "electronics", icon: "🔌", name: "Electronics & embedded",
    kw: ["pcb", "circuit", "arduino", "esp32", "stm32", "sensor", "dac", "adc", "amplifier", "amp", "battery", "lipo", "voltage", "microcontroller", "impedance", "buck", "mosfet", "relay", "motor driver", "schematic", "solder", "electronics", "firmware", "eis", "bms", "plc", "wiring"],
    skills: ["PCB design in KiCad — schematic → layout → Gerbers (start with a small sensor-board)", "PLC programming — ladder logic & IEC 61131-3 (try OpenPLC or CODESYS, free)", "Analog front-end basics — op-amps, filters, ADC/DAC noise", "Power electronics — buck/boost design, thermal and fuse sizing", "Embedded C on STM32/ESP32 — timers, interrupts, DMA"] },
  { id: "robotics", icon: "🤖", name: "Robotics & control",
    kw: ["ros", "ros2", "slam", "nav2", "jetson", "lidar", "rover", "aruco", "apriltag", "uav", "drone", "navigation", "kinematics", "pid", "control", "robot", "autonomous", "gazebo", "lora", "homing"],
    skills: ["ROS2 fundamentals — nodes, topics, tf2, launch files", "Nav2 tuning & costmaps for a real rover", "Control theory — PID tuning, then state-space", "OpenCV marker pose estimation (ArUco/AprilTag)", "Simulation-first testing in Gazebo / Isaac Sim"] },
  { id: "mechanical", icon: "⚙️", name: "Mechanical design & analysis",
    kw: ["fea", "ansys", "stress", "deformation", "knuckle", "spring", "fatigue", "cad", "solidworks", "gear", "dme", "machine design", "gd&t", "shaft", "bearing", "mesh", "von mises", "thermal", "cfd"],
    skills: ["FEA workflow — meshing, boundary conditions, convergence study (ANSYS / SimScale)", "Fatigue design — S-N curves, Goodman / Soderberg diagrams", "Parametric CAD in SolidWorks or Fusion 360", "GD&T basics for manufacturable drawings"] },
  { id: "software", icon: "💻", name: "Software & apps",
    kw: ["python", "streamlit", "app", "web", "api", "react", "git", "github", "code", "script", "assistant", "javascript", "flask", "database", "software"],
    skills: ["Git branching & clean commit history", "Testing Python with pytest", "Small REST APIs with FastAPI", "Docker basics for reproducible projects"] },
  { id: "ai", icon: "🧠", name: "AI & machine learning",
    kw: ["ml", "ai", "model", "neural", "vision", "gesture", "mediapipe", "landmark", "llm", "ollama", "translation", "classifier", "dataset", "tensorflow", "pytorch", "recognition"],
    skills: ["PyTorch fundamentals — datasets, training loops, evaluation", "MediaPipe landmark pipelines for gesture work", "Model evaluation — cross-validation, confusion matrices", "Local LLMs & RAG basics with Ollama"] },
  { id: "writing", icon: "📝", name: "Research & documentation",
    kw: ["paper", "ieee", "latex", "report", "ppt", "documentation", "proposal", "abstract", "literature", "presentation", "sponsorship", "letter", "policy", "thesis", "review"],
    skills: ["LaTeX / Overleaf with the IEEE template", "Literature review workflow with Zotero", "Structuring a paper — IMRaD", "Slide storytelling: one idea per slide"] },
  { id: "prototyping", icon: "🛠️", name: "Hardware prototyping",
    kw: ["prototype", "3d print", "cnc", "enclosure", "assembly", "bom", "heat sink", "fabrication", "build", "test rig"],
    skills: ["3D-printing enclosures — tolerances & heat-set inserts", "Writing a clean BOM and wiring diagram", "Bench testing with a multimeter + logic analyzer"] },
  { id: "business", icon: "🚀", name: "Startup & outreach",
    kw: ["startup", "pitch", "market", "funding", "sponsor", "customer", "business", "outreach", "product"],
    skills: ["Customer discovery interviews (talk to 10 people first)", "Lean canvas in one page", "Pitch-deck structure: problem → solution → traction → ask"] },
];
const DOMAIN_RX = DOMAINS.map((d) => d.kw.map((k) => new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (k.length <= 3 ? "\\b" : ""), "i")));

function workItems() {
  const items = [];
  Data.tasks().filter((t) => t.status !== "done").forEach((t) => items.push({ kind: "task", title: t.title, text: `${t.title} ${t.notes || ""} ${t.category || ""}` }));
  Data.projects().filter((p) => p.status !== "done").forEach((p) => items.push({ kind: "project", title: p.name, text: `${p.name} ${p.description || ""} ${p.tags || ""} ${(p.updates || []).slice(-2).map((u) => u.text).join(" ")}` }));
  Data.exams().filter((e) => e.status !== "appeared").forEach((e) => items.push({ kind: "exam", title: e.subject, text: `${e.subject} ${e.topics || ""}` }));
  return items;
}
function analyzeWorkload() {
  const items = workItems(), res = [];
  DOMAINS.forEach((d, i) => {
    let hits = 0; const ev = [];
    items.forEach((it) => { const h = DOMAIN_RX[i].filter((rx) => rx.test(it.text)).length; if (h) { hits += h; if (!ev.includes(it.title)) ev.push(it.title); } });
    if (hits) res.push({ ...d, hits, evidence: ev });
  });
  return res.sort((a, b) => b.hits - a.hits).slice(0, 3);
}

/* ---------------- planner ---------------- */
function subtractIntervals(slots, busy) {
  let out = slots;
  for (const [bs, be] of busy) {
    out = out.flatMap(([s, e]) => {
      if (be <= s || bs >= e) return [[s, e]];
      const parts = []; if (bs > s) parts.push([s, bs]); if (be < e) parts.push([be, e]); return parts;
    });
  }
  return out;
}
function freeSlotsFor(day, from = 0) {
  const blocks = Data.timetable()[day] || [];
  const free = blocks.filter((b) => b.type === "free").map((b) => [toMin(b.start), toMin(b.end)]);
  const busy = blocks.filter((b) => b.type !== "free").map((b) => [toMin(b.start), toMin(b.end)]);
  return subtractIntervals(free, busy).map(([s, e]) => [Math.max(s, from), e]).filter(([s, e]) => e - s >= 20).sort((a, b) => a[0] - b[0]);
}
function buildPlan() {
  const s = Data.settings(), now = nowMin();
  let slots = freeSlotsFor(dayKey(), now), assumed = false;
  if (!slots.length) {
    const a = Math.ceil((now + 5) / 30) * 30, b = toMin(s.dayEnd);
    if (b - a >= 30) { slots = [[a, b]]; assumed = true; }
  }
  const queue = [];
  Data.tasks().filter((t) => t.status !== "done").forEach((t) => {
    const d = daysUntil(t.due); const urg = d === null ? 6 : d < 0 ? 100 : d === 0 ? 80 : d === 1 ? 60 : d <= 3 ? 40 : d <= 7 ? 20 : 8;
    const sc = urg + ({ high: 15, medium: 7, low: 0 }[t.priority] ?? 7) + (t.status === "doing" ? 10 : 0);
    const why = d === null ? "no deadline" : d < 0 ? `overdue by ${-d}d` : d === 0 ? "due today" : d === 1 ? "due tomorrow" : `due in ${d}d`;
    queue.push({ kind: "task", label: t.title, score: sc, est: Number(t.est) || 45, why: `${why} · ${t.priority}` });
  });
  Data.exams().filter((e) => e.status !== "appeared").forEach((e) => {
    const d = daysUntil(e.date); if (d === null || d < 0 || d > 10) return;
    const prep = Number(e.prep) || 0;
    queue.push({ kind: "exam", label: `Revise: ${e.subject}`, score: 92 - d * 6 + (100 - prep) * 0.2, est: prep < 50 ? 75 : 50, why: `exam in ${d}d · prep ${prep}%` });
  });
  Data.projects().filter((p) => p.status === "active" || p.status === "blocked").forEach((p) => {
    const d = daysUntil(p.deadline);
    if (p.status === "blocked") { queue.push({ kind: "project", label: `Unblock: ${p.name}`, score: 28, est: 20, why: "marked blocked" }); return; }
    queue.push({ kind: "project", label: `Work on: ${p.name}`, score: d === null ? 14 : Math.max(12, 72 - d * 3), est: 60, why: d === null ? `${p.progress || 0}% done` : `deadline in ${d}d · ${p.progress || 0}% done` });
  });
  queue.sort((a, b) => b.score - a.score);
  const plan = [];
  for (const [a, b] of slots) {
    let cur = a;
    while (b - cur >= 25 && queue.length) {
      const it = queue[0], len = Math.min(it.est, b - cur, 90);
      if (len < Math.min(it.est, 25)) break;
      plan.push({ start: cur, end: cur + len, kind: it.kind, label: it.label, why: it.why });
      it.est -= len; if (it.est <= 10) queue.shift(); else queue.push(queue.shift());
      cur += len;
      if (len >= 60 && b - cur > 35 && queue.length) { plan.push({ start: cur, end: cur + 10, kind: "break", label: "Short break — stretch, water 💧", why: "" }); cur += 10; }
    }
  }
  return { plan, assumed, left: queue.filter((q) => q.est > 10).slice(0, 5) };
}
function planAsText() {
  const { plan, assumed, left } = buildPlan();
  if (!plan.length) return "No free time left in today's schedule — or nothing pending. 🐻";
  let out = plan.map((p) => `- **${t12(p.start)}–${t12(p.end)}** ${p.label}${p.why ? ` _(${p.why})_` : ""}`).join("\n");
  if (assumed) out += "\n\n_I assumed you're free this evening because no free-time blocks are set for today._";
  if (left.length) out += `\n\nDidn't fit today: ${left.map((l) => l.label).join(", ")}.`;
  return out;
}

/* ---------------- AI context ---------------- */
function tokenize(s) { return (s || "").toLowerCase().match(/[a-z0-9]{3,}/g) || []; }
const STOP = new Set(["the", "and", "for", "with", "that", "this", "what", "how", "are", "you", "can", "about", "from", "have", "give", "tell", "explain", "please", "when", "why", "does", "which", "your", "into"]);
function retrieveChunks(text, query, k = 4, size = 900) {
  const q = new Set(tokenize(query).filter((w) => !STOP.has(w)));
  if (!text || !q.size) return [];
  const paras = text.split(/\n{2,}|(?<=\.)\s{2,}/); const chunks = []; let cur = "";
  for (const p of paras) { if ((cur + p).length > size && cur) { chunks.push(cur); cur = ""; } cur += p + "\n"; }
  if (cur.trim()) chunks.push(cur);
  return chunks.map((c, i) => { const toks = tokenize(c); let sc = 0; toks.forEach((w) => { if (q.has(w)) sc++; }); return { c, i, sc: sc / Math.sqrt(toks.length + 20) }; })
    .filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, k).sort((a, b) => a.i - b.i).map((x) => x.c.trim());
}
async function materialExcerpts(query, onlyId) {
  const mats = Data.materials().filter((m) => m.status !== "empty" && (!onlyId || m.id === onlyId)); const out = [];
  for (const m of mats) {
    const text = await DB.getBig("text:" + m.id).catch(() => ""); const ch = retrieveChunks(text, query, onlyId ? 5 : 2);
    ch.forEach((c) => out.push(`[${m.title}${m.subject ? " · " + m.subject : ""}] ${c.slice(0, 900)}`));
  }
  return out.slice(0, onlyId ? 5 : 4);
}
function buildContext() {
  const s = Data.settings(), now = new Date(), L = [];
  L.push(`Now: ${now.toLocaleString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}. Student name: ${s.name || "unknown"}. Study day window: ${t12(s.dayStart)}–${t12(s.dayEnd)}.`);
  const tt = Data.timetable()[dayKey()] || [];
  L.push("TODAY'S TIMETABLE: " + (tt.length ? tt.sort((a, b) => a.start.localeCompare(b.start)).map((b) => `${b.start}-${b.end} ${b.label} (${b.type})`).join("; ") : "nothing entered"));
  const free = freeSlotsFor(dayKey(), nowMin());
  L.push("FREE SLOTS LEFT TODAY: " + (free.length ? free.map(([a, b]) => `${toHM(a)}-${toHM(b)}`).join(", ") : "none defined"));
  const tasks = Data.tasks().filter((t) => t.status !== "done").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")).slice(0, 25);
  L.push("OPEN TASKS:\n" + (tasks.map((t) => `- ${t.title} | due ${t.due || "none"}${t.dueTime ? " " + t.dueTime : ""} | ${t.priority} | ${t.status}${t.category ? " | " + t.category : ""}${t.est ? " | ~" + t.est + "min" : ""}`).join("\n") || "none"));
  const projs = Data.projects().filter((p) => p.status !== "done");
  L.push("PROJECTS IN PROGRESS:\n" + (projs.map((p) => `- ${p.name} | ${p.status} | ${p.progress || 0}% | deadline ${p.deadline || "none"} | tags ${p.tags || "-"} | ${(p.description || "").slice(0, 160)}${(p.updates || []).length ? " | latest update: " + p.updates[p.updates.length - 1].text.slice(0, 100) : ""}`).join("\n") || "none"));
  const exams = Data.exams().filter((e) => e.status !== "appeared").sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  L.push("EXAMS:\n" + (exams.map((e) => `- ${e.subject} ${e.kind || ""} | ${e.date || "TBD"}${e.date ? " (" + daysUntil(e.date) + " days)" : ""} | prep ${e.prep || 0}% | topics: ${(e.topics || "").replace(/\n/g, ", ").slice(0, 160) || "-"}`).join("\n") || "none"));
  const pf = Data.portfolio(); if (pf.length) L.push("COMPLETED PROJECTS (portfolio): " + pf.map((p) => `${p.title}${p.techStack ? " [" + p.techStack + "]" : ""}`).join("; "));
  const mats = Data.materials(); if (mats.length) L.push("STUDY MATERIALS: " + mats.map((m) => `${m.title}${m.subject ? " (" + m.subject + ")" : ""}`).join("; "));
  const dom = analyzeWorkload();
  if (dom.length) L.push("SKILL IDEAS MATCHING THEIR WORK (starting points, personalise them):\n" + dom.map((d) => `- ${d.name} (from: ${d.evidence.slice(0, 3).join(", ")}): ${d.skills.slice(0, 3).join("; ")}`).join("\n"));
  return L.join("\n");
}

/* ---------------- reminders engine ---------------- */
const Notify = {
  fire(key, title, body) {
    const seen = Data.notified(); if (seen.includes(key)) return; seen.push(key); Data.saveNotified(seen);
    toast(`${title} — ${body}`, "reminder", { ms: 7000 });
    const inbox = Data.inbox(); inbox.unshift({ id: uid(), ts: Date.now(), title, body, read: false }); Data.saveInbox(inbox);
    if (window.Notification && Notification.permission === "granted") { try { new Notification(title, { body, icon: "icons/icon-192.png", tag: key }); } catch {} }
    refreshChrome();
  },
  check() {
    const s = Data.settings(), lead = (Number(s.notifyMinutes) || 60) * 60000, now = Date.now(), today = todayStr(), nm = nowMin();
    const at = (d, t) => new Date(d + "T" + (t || "00:00")).getTime();
    if (s.morningBrief && nm >= 8 * 60 && nm < 12 * 60) {
      const open = Data.tasks().filter((t) => t.status !== "done" && t.due && t.due <= today);
      if (open.length) this.fire("brief-" + today, `${bear()} Good morning${s.name ? ", " + s.name : ""}!`, `${open.length} task${open.length > 1 ? "s" : ""} need attention today.`);
    }
    Data.tasks().filter((t) => t.status !== "done" && t.due).forEach((t) => {
      if (t.dueTime) { const due = at(t.due, t.dueTime); if (due - now <= lead && due - now > -3600e3) this.fire(`task-${t.id}-${t.due}-${t.dueTime}`, "⏰ Task due soon", `${t.title} at ${t5(t.dueTime)}`); }
      else if (t.due === today && nm >= 9 * 60) this.fire(`task-${t.id}-${t.due}-day`, "📌 Due today", t.title);
      else if (t.due < today) this.fire(`task-${t.id}-over-${today}`, "⚠️ Overdue", t.title);
    });
    Data.exams().filter((e) => e.status !== "appeared" && e.date).forEach((e) => {
      const start = at(e.date, e.time || "09:00"), d = daysUntil(e.date);
      if (d === 1 && nm >= 18 * 60) this.fire(`exam-${e.id}-eve`, "📝 Exam tomorrow", `${e.subject}${e.time ? " at " + t5(e.time) : ""} — last revision tonight!`);
      if (start - now <= lead && start - now > -3600e3) this.fire(`exam-${e.id}-lead`, "📝 Exam soon", `${e.subject} at ${e.time ? t5(e.time) : "TBD"}${e.venue ? " · " + e.venue : ""}`);
    });
    Data.projects().filter((p) => p.deadline && p.status !== "done").forEach((p) => {
      const d = daysUntil(p.deadline);
      if (d === 2 && nm >= 9 * 60) this.fire(`proj-${p.id}-2d`, "🧩 Deadline in 2 days", p.name);
      if (d === 0 && nm >= 9 * 60) this.fire(`proj-${p.id}-0d`, "🧩 Project due today", p.name);
    });
    if (s.classReminders) (Data.timetable()[dayKey()] || []).filter((b) => b.type === "class" || b.type === "lab").forEach((b) => {
      const diff = toMin(b.start) - nm; if (diff <= 10 && diff >= 0) this.fire(`class-${b.id}-${today}`, "🎓 Class starting", `${b.label} at ${t12(b.start)}`);
    });
  },
};
const t5 = (t) => t12(t);

/* ---------------- header chrome: mascot bubble, bell, job pill ---------------- */
function refreshChrome() {
  const open = Data.tasks().filter((t) => t.status !== "done"), today = todayStr();
  const over = open.filter((t) => t.due && t.due < today).length, dueToday = open.filter((t) => t.due === today).length;
  const b = $("#mascotBubble");
  if (b && !b.dataset.hold) b.textContent = over ? `${over} overdue — one at a time, I'm here 🐾` : dueToday ? `${dueToday} due today. You've got this!` : new Date().getHours() >= 22 ? "Time to rest soon 🌙" : "All caught up. Lovely.";
  Mascot.setMood(over ? "worried" : new Date().getHours() >= 23 || new Date().getHours() < 5 ? "sleepy" : "happy");
  const unread = Data.inbox().filter((n) => !n.read).length, bell = $("#bellCount");
  if (bell) { bell.textContent = unread; bell.style.display = unread ? "" : "none"; }
}
