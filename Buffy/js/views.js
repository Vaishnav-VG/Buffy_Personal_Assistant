"use strict";
/* ============================================================
   Dashboard · Tasks · Exams · Projects
   ============================================================ */
const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 21 ? "Good evening" : "Good night"; };
const KIND_ICON = { task: "✅", exam: "📝", project: "🧩", break: "☕" };

/* ================= DASHBOARD ================= */
function renderDashboard() {
  const el = $("#view-dashboard"), s = Data.settings(), today = todayStr();
  const open = Data.tasks().filter((t) => t.status !== "done");
  const over = open.filter((t) => t.due && t.due < today), dueToday = open.filter((t) => t.due === today);
  const exams = Data.exams().filter((e) => e.status !== "appeared" && daysUntil(e.date) !== null && daysUntil(e.date) >= 0 && daysUntil(e.date) <= 14).sort((a, b) => a.date.localeCompare(b.date));
  const active = Data.projects().filter((p) => p.status === "active");
  const todayBlocks = (Data.timetable()[dayKey()] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  const dom = analyzeWorkload();
  el.innerHTML = `
    <div class="view-head"><div><h2>${greeting()}, ${esc(s.name) || "friend"} <span class="kaomoji">${bear()}</span></h2><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p></div>
      <div class="btn-row"><button class="btn btn-secondary" id="dashAsk">💬 Ask Buffy to refine</button><button class="btn btn-primary" id="dashAdd">+ Quick task</button></div></div>
    <div class="stat-row">
      <div class="stat-card"><div class="stat-num">${active.length}</div><div class="stat-label">Active projects</div></div>
      <div class="stat-card ${over.length ? "stat-alert" : ""}"><div class="stat-num">${over.length}</div><div class="stat-label">Overdue</div></div>
      <div class="stat-card"><div class="stat-num">${dueToday.length}</div><div class="stat-label">Due today</div></div>
      <div class="stat-card"><div class="stat-num">${exams.length}</div><div class="stat-label">Exams · 2 weeks</div></div>
    </div>
    <div class="card highlight-card"><div class="card-head"><h3>🐻 Today's plan</h3><button class="btn btn-ghost btn-sm" id="replan">↻ Re-plan</button></div><div id="planBox"></div></div>
    <div class="grid-2">
      <div class="card"><h3>🔔 Needs attention</h3>${over.length || dueToday.length ? `<ul class="list">${[...over.map((t) => [t, "overdue"]), ...dueToday.map((t) => [t, "today"])].map(([t, k]) => `<li class="list-row ${k === "overdue" ? "alert-row" : ""}" data-task="${t.id}"><span>${esc(t.title)}</span><span class="tag ${k === "overdue" ? "tag-alert" : ""}">${k}</span></li>`).join("")}</ul>` : `<p class="empty">Nothing urgent. ${bear("happy")}</p>`}</div>
      <div class="card"><h3>📝 Exams coming up</h3>${exams.length ? `<ul class="list">${exams.map((e) => `<li class="list-row"><span>${esc(e.subject)} <small class="muted">${esc(e.kind || "")}</small></span><span class="tag ${daysUntil(e.date) <= 3 ? "tag-alert" : ""}">${fmtDate(e.date)} · ${daysUntil(e.date)}d</span></li>`).join("")}</ul>` : `<p class="empty">No exams in the next two weeks.</p>`}</div>
    </div>
    <div class="grid-2">
      <div class="card"><h3>🎓 Today's classes & free time</h3>${todayBlocks.length ? `<ul class="list">${todayBlocks.map((b) => `<li class="list-row"><span><i class="dot dot-${b.type}"></i>${esc(b.label)}</span><span class="tag">${t12(b.start)}–${t12(b.end)}</span></li>`).join("")}</ul>` : `<p class="empty">Nothing in your timetable for ${dayKey()}. <a href="#" data-go="timetable">Add it →</a></p>`}</div>
      <div class="card"><h3>🧩 Active projects</h3>${active.length ? `<ul class="list">${active.map((p) => `<li class="list-row" data-proj="${p.id}"><span>${esc(p.name)}</span><span class="mini-bar"><i style="width:${p.progress || 0}%"></i></span></li>`).join("")}</ul>` : `<p class="empty">No active projects.</p>`}</div>
    </div>
    ${dom.length ? `<div class="card"><div class="card-head"><h3>🚀 Level-up ideas from your work</h3><button class="btn btn-ghost btn-sm" id="dashLearn">Ask Buffy for a path</button></div>
      <div class="skill-grid">${dom.map((d) => `<div class="skill-card"><div class="skill-title">${d.icon} ${d.name}</div><p class="muted small">Because of: ${d.evidence.slice(0, 3).map(esc).join(", ")}</p><ul>${d.skills.slice(0, 3).map((k) => `<li>${esc(k)}</li>`).join("")}</ul></div>`).join("")}</div></div>` : ""}`;
  drawPlan();
  $("#replan").onclick = drawPlan;
  $("#dashAsk").onclick = () => askBuffy(CHIPS[0][1]);
  $("#dashLearn") && ($("#dashLearn").onclick = () => askBuffy(CHIPS[1][1]));
  $("#dashAdd").onclick = () => openTaskModal();
  $$("[data-task]", el).forEach((r) => (r.onclick = () => openTaskModal(Data.tasks().find((t) => t.id === r.dataset.task))));
  $$("[data-proj]", el).forEach((r) => (r.onclick = () => openProjectDrawer(r.dataset.proj)));
  $$("[data-go]", el).forEach((a) => (a.onclick = (e) => { e.preventDefault(); showView(a.dataset.go); }));
}
function drawPlan() {
  const box = $("#planBox"); if (!box) return;
  const { plan, assumed, left } = buildPlan();
  box.innerHTML = plan.length ? `<ol class="plan-list">${plan.map((p) => `<li class="plan-${p.kind}"><span class="plan-time">${t12(p.start)} – ${t12(p.end)}</span><span class="plan-label">${KIND_ICON[p.kind]} ${esc(p.label)}</span>${p.why ? `<span class="tag">${esc(p.why)}</span>` : ""}</li>`).join("")}</ol>
      ${assumed ? `<p class="muted small">No free-time blocks are set for today, so I assumed you're free from now until ${t12(Data.settings().dayEnd)}. <a href="#" data-go="timetable">Set your free time →</a></p>` : ""}
      ${left.length ? `<p class="muted small">Didn't fit today: ${left.map((l) => esc(l.label)).join(", ")}</p>` : ""}`
    : `<p class="empty">Nothing to schedule right now — enjoy the breathing room. ${bear("happy")}</p>`;
  $$("[data-go]", box).forEach((a) => (a.onclick = (e) => { e.preventDefault(); showView(a.dataset.go); }));
}

/* ================= TASKS ================= */
let taskFilter = "open";
const TASK_CATS = ["", "Study", "Project", "Lab / Hardware", "Coding", "Research / Writing", "Admin", "Personal"];
const ST_ICON = { todo: "○", doing: "◐", done: "●" }, ST_LABEL = { todo: "To do", doing: "In progress", done: "Done" };
function taskFields() {
  const projs = Data.projects().filter((p) => p.status !== "done");
  return [
    { key: "title", label: "Task", placeholder: "What needs doing?", required: true },
    { key: "due", label: "Due date", type: "date", half: true }, { key: "dueTime", label: "Due time (optional)", type: "time", half: true },
    { key: "priority", label: "Priority", type: "select", half: true, options: [{ value: "high", label: "🔴 High" }, { value: "medium", label: "🟡 Medium" }, { value: "low", label: "🟢 Low" }] },
    { key: "status", label: "Status", type: "select", half: true, options: Object.entries(ST_LABEL).map(([value, label]) => ({ value, label })) },
    { key: "projectId", label: "Linked project", type: "select", half: true, options: [{ value: "", label: "— none —" }, ...projs.map((p) => ({ value: p.id, label: p.name }))] },
    { key: "category", label: "Category", type: "select", half: true, options: TASK_CATS.map((c) => ({ value: c, label: c || "— none —" })) },
    { key: "est", label: "Estimated minutes", type: "number", half: true, placeholder: "45" },
    { key: "repeat", label: "Repeat", type: "select", half: true, options: [{ value: "none", label: "Doesn't repeat" }, { value: "daily", label: "Every day" }, { value: "weekdays", label: "Weekdays" }, { value: "weekly", label: "Every week" }] },
    { key: "notes", label: "Notes", type: "textarea", placeholder: "Details, links, what 'done' looks like…" },
  ];
}
function setTaskStatus(id, status, fromEl) {
  const list = Data.tasks(); const t = list.find((x) => x.id === id); if (!t) return;
  t.status = status; t.completedAt = status === "done" ? Date.now() : undefined;
  if (status === "done") {
    if (t.repeat && t.repeat !== "none" && t.due) {
      const step = t.repeat === "weekly" ? 7 : 1; let nd = addDays(t.due, step);
      if (t.repeat === "weekdays") while ([0, 6].includes(new Date(nd + "T00:00:00").getDay())) nd = addDays(nd, 1);
      if (nd <= todayStr()) nd = addDays(todayStr(), 1);
      list.push({ ...t, id: uid(), status: "todo", due: nd, completedAt: undefined });
    }
    const r = fromEl?.getBoundingClientRect?.(); if (r) BG.burst(r.left + 12, r.top + 12, ["🎉", "💛", "⭐"], 7);
    toast(`Nice work! ${bear("love")}`, "success");
  }
  Data.saveTasks(list);
}
function deleteTask(id) {
  const list = Data.tasks(), i = list.findIndex((t) => t.id === id); if (i < 0) return; const [gone] = list.splice(i, 1); Data.saveTasks(list);
  rerender(); undoToast("Task deleted", () => { const l = Data.tasks(); l.splice(i, 0, gone); Data.saveTasks(l); rerender(); });
}
function openTaskModal(existing, preset = {}) {
  openModal({
    title: existing ? "Edit task" : "Add task", fields: taskFields(), initial: existing || { priority: "medium", status: "todo", due: todayStr(), repeat: "none", ...preset },
    onSubmit: (d) => {
      let list = Data.tasks();
      d.est = d.est || ""; const wasDone = existing?.status === "done";
      if (existing) list = list.map((t) => (t.id === existing.id ? { ...t, ...d, completedAt: d.status === "done" ? t.completedAt || Date.now() : undefined } : t));
      else list.push({ id: uid(), ...d });
      Data.saveTasks(list);
      if (existing && d.status === "done" && !wasDone && d.repeat !== "none") { /* repeat handled via quick toggle only */ }
      rerender(); toast(existing ? "Task updated" : "Task added", "success");
    },
    danger: existing ? () => deleteTask(existing.id) : null,
  });
}
function renderTasks() {
  const el = $("#view-tasks"), all = Data.tasks(), today = todayStr();
  const cnt = { open: all.filter((t) => t.status !== "done").length, todo: all.filter((t) => t.status === "todo").length, doing: all.filter((t) => t.status === "doing").length, done: all.filter((t) => t.status === "done").length };
  const projName = (id) => Data.projects().find((p) => p.id === id)?.name;
  const row = (t) => {
    const d = daysUntil(t.due), od = t.status !== "done" && d !== null && d < 0, pn = projName(t.projectId);
    return `<div class="row task-row ${od ? "alert-row" : ""}" data-id="${t.id}">
      <button class="st-btn st-${t.status}" data-act="cycle" title="Change status (${ST_LABEL[t.status]})">${ST_ICON[t.status]}</button>
      <div class="row-main"><strong class="${t.status === "done" ? "strike" : ""}">${esc(t.title)}</strong>
        <div class="row-sub">${t.status === "doing" ? `<span class="chip chip-info">in progress</span>` : ""}${pn ? `<span class="chip">🧩 ${esc(pn)}</span>` : ""}${t.category ? `<span class="chip">${esc(t.category)}</span>` : ""}${t.repeat && t.repeat !== "none" ? `<span class="chip">🔁 ${t.repeat}</span>` : ""}${t.est ? `<span class="chip">⏱ ${t.est}m</span>` : ""}${t.notes ? `<span class="muted small">${esc(t.notes).slice(0, 70)}</span>` : ""}</div></div>
      <div class="row-right">${t.due ? `<span class="tag ${od ? "tag-alert" : ""}">${d === 0 ? "Today" : d === 1 ? "Tomorrow" : fmtDate(t.due)}${t.dueTime ? " · " + t12(t.dueTime) : ""}</span>` : ""}<span class="chip chip-${t.priority}">${t.priority}</span>
        <button class="icon-btn" data-act="edit" title="Edit">✎</button><button class="icon-btn" data-act="del" title="Delete">🗑</button></div></div>`;
  };
  let body = "";
  if (taskFilter === "done") {
    const d = all.filter((t) => t.status === "done").sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    body = d.length ? d.map(row).join("") : emptyState("Nothing finished yet", "Complete a task and it lands here.");
  } else {
    const list = all.filter((t) => (taskFilter === "open" ? t.status !== "done" : t.status === taskFilter)).sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (a.dueTime || "").localeCompare(b.dueTime || ""));
    const G = [["⚠️ Overdue", (t) => t.due && t.due < today], ["📌 Today", (t) => t.due === today], ["🌅 Tomorrow", (t) => t.due === addDays(today, 1)], ["📆 This week", (t) => t.due && daysUntil(t.due) > 1 && daysUntil(t.due) <= 7], ["🗓 Later", (t) => t.due && daysUntil(t.due) > 7], ["🫧 No date", (t) => !t.due]];
    body = G.map(([lab, f]) => { const g = list.filter(f); return g.length ? `<h4 class="section-label">${lab} <span>${g.length}</span></h4>${g.map(row).join("")}` : ""; }).join("") || emptyState("All clear!", "No tasks here. Add one above whenever something comes up.", "happy");
  }
  el.innerHTML = `
    <div class="view-head"><div><h2>✅ Tasks</h2><p class="muted">Tap the circle to move a task: To do → In progress → Done.</p></div><button class="btn btn-primary" id="addTask">+ New task</button></div>
    <form class="quick-add card" id="quickAdd"><input id="qaTitle" placeholder="Quick add — type a task and press Enter…" autocomplete="off"><input type="date" id="qaDue" value="${today}"><select id="qaPri"><option value="medium">Medium</option><option value="high">High</option><option value="low">Low</option></select><button class="btn btn-primary">Add</button></form>
    <div class="tabs">${[["open", "Open"], ["todo", "To do"], ["doing", "In progress"], ["done", "Done"]].map(([k, l]) => `<button class="tab ${taskFilter === k ? "active" : ""}" data-f="${k}">${l} <span>${cnt[k]}</span></button>`).join("")}</div>
    <div class="list-panel" id="taskList">${body}</div>`;
  $("#addTask").onclick = () => openTaskModal();
  $("#quickAdd").onsubmit = (e) => { e.preventDefault(); const title = $("#qaTitle").value.trim(); if (!title) return; const l = Data.tasks(); l.push({ id: uid(), title, due: $("#qaDue").value, priority: $("#qaPri").value, status: "todo", repeat: "none", category: "", notes: "" }); Data.saveTasks(l); rerender(); $("#qaTitle")?.focus(); };
  $$(".tab", el).forEach((b) => (b.onclick = () => { taskFilter = b.dataset.f; rerender(); }));
  $("#taskList").onclick = (e) => {
    const r = e.target.closest(".task-row"); if (!r) return; const id = r.dataset.id, act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "cycle") { const t = Data.tasks().find((x) => x.id === id); setTaskStatus(id, { todo: "doing", doing: "done", done: "todo" }[t.status], e.target.closest("[data-act]")); rerender(); }
    else if (act === "del") deleteTask(id);
    else openTaskModal(Data.tasks().find((x) => x.id === id));
  };
}

/* ================= EXAMS ================= */
const EXAM_KINDS = ["CAT-1", "CAT-2", "FAT", "Quiz", "Lab / Viva", "Assignment", "Other"];
const EXAM_ST = { upcoming: "Upcoming", preparing: "Preparing", appeared: "Appeared" };
function examFields() {
  return [
    { key: "subject", label: "Subject", placeholder: "e.g. Control Systems", required: true, list: "subjectList" },
    { key: "kind", label: "Type", type: "select", half: true, options: EXAM_KINDS.map((k) => ({ value: k, label: k })) },
    { key: "status", label: "Status", type: "select", half: true, options: Object.entries(EXAM_ST).map(([value, label]) => ({ value, label })) },
    { key: "date", label: "Date", type: "date", half: true }, { key: "time", label: "Time", type: "time", half: true },
    { key: "venue", label: "Venue / seat", half: true, placeholder: "Hall, seat no." }, { key: "marks", label: "Marks / result", half: true, placeholder: "e.g. 42/50 (after the exam)" },
    { key: "prep", label: "Preparation progress", type: "range", step: 5 },
    { key: "topics", label: "Syllabus / topics", type: "textarea", rows: 4, placeholder: "One topic per line", hint: "Buffy uses these to plan revision." },
    { key: "notes", label: "Notes", type: "textarea" },
  ];
}
function deleteExam(id) {
  const list = Data.exams(), i = list.findIndex((x) => x.id === id); if (i < 0) return; const [gone] = list.splice(i, 1); Data.saveExams(list);
  rerender(); undoToast("Exam deleted", () => { const l = Data.exams(); l.splice(i, 0, gone); Data.saveExams(l); rerender(); });
}
function openExamModal(existing) {
  openModal({
    title: existing ? "Edit exam" : "Add exam", fields: examFields(), initial: existing || { kind: "CAT-1", status: "upcoming", prep: 0 },
    onOpen: (root) => { if (!$("#subjectList")) root.insertAdjacentHTML("beforeend", `<datalist id="subjectList">${[...new Set([...Data.exams().map((e) => e.subject), ...Data.materials().map((m) => m.subject)].filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join("")}</datalist>`); },
    onSubmit: (d) => { let l = Data.exams(); if (existing) l = l.map((e) => (e.id === existing.id ? { ...e, ...d } : e)); else l.push({ id: uid(), ...d }); Data.saveExams(l); rerender(); toast(existing ? "Exam updated" : "Exam added", "success"); },
    danger: existing ? () => deleteExam(existing.id) : null,
  });
}
function renderExams() {
  const el = $("#view-exams"), all = Data.exams();
  const up = all.filter((e) => e.status !== "appeared").sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const past = all.filter((e) => e.status === "appeared").sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const card = (e) => {
    const d = daysUntil(e.date), mats = Data.materials().filter((m) => m.subject && e.subject && m.subject.toLowerCase() === e.subject.toLowerCase()).length;
    const dt = e.date ? new Date(e.date + "T00:00:00") : null, topics = lines(e.topics);
    return `<div class="card exam-card ${d !== null && d >= 0 && d <= 3 && e.status !== "appeared" ? "alert-row" : ""}" data-id="${e.id}">
      <div class="date-badge">${dt ? `<b>${dt.getDate()}</b><span>${dt.toLocaleDateString(undefined, { month: "short" })}</span>` : "<b>?</b><span>TBD</span>"}</div>
      <div class="exam-main"><div class="exam-title"><strong>${esc(e.subject)}</strong><span class="chip">${esc(e.kind || "")}</span>${d !== null && e.status !== "appeared" ? `<span class="tag ${d <= 3 && d >= 0 ? "tag-alert" : ""}">${d < 0 ? "date passed" : d === 0 ? "today!" : d + " days"}</span>` : ""}${e.marks ? `<span class="chip chip-ok">🏆 ${esc(e.marks)}</span>` : ""}</div>
        <div class="muted small">${e.date ? fmtDate(e.date) : ""}${e.time ? " · " + t12(e.time) : ""}${e.venue ? " · " + esc(e.venue) : ""}</div>
        ${topics.length ? `<div class="tag-row">${topics.slice(0, 4).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}${topics.length > 4 ? `<span class="chip">+${topics.length - 4}</span>` : ""}</div>` : ""}
        <div class="prep-row"><span class="small muted">Prep</span><input type="range" min="0" max="100" step="5" value="${e.prep || 0}" data-act="prep"><b class="small">${e.prep || 0}%</b></div></div>
      <div class="exam-side"><select class="mini-select" data-act="status">${Object.entries(EXAM_ST).map(([k, l]) => `<option value="${k}" ${e.status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
        <div class="btn-row"><button class="icon-btn" data-act="edit" title="Edit">✎</button><button class="icon-btn" data-act="del" title="Delete">🗑</button></div>
        ${mats ? `<button class="btn btn-ghost btn-sm" data-act="study">📚 ${mats} material${mats > 1 ? "s" : ""}</button>` : `<button class="btn btn-ghost btn-sm" data-act="study">+ study notes</button>`}</div></div>`;
  };
  el.innerHTML = `<div class="view-head"><div><h2>📝 Exams</h2><p class="muted">Countdowns, prep progress and status — change them right on the card.</p></div><button class="btn btn-primary" id="addExam">+ Add exam</button></div>
    ${up.length ? up.map(card).join("") : emptyState("No upcoming exams", "Add one and I'll weave revision into your plan.")}
    ${past.length ? `<h4 class="section-label">Appeared <span>${past.length}</span></h4>${past.map(card).join("")}` : ""}`;
  $("#addExam").onclick = () => openExamModal();
  el.onclick = (e) => {
    const c = e.target.closest(".exam-card"); if (!c) return; const id = c.dataset.id, act = e.target.closest("[data-act]")?.dataset.act, ex = Data.exams().find((x) => x.id === id);
    if (act === "edit") openExamModal(ex); else if (act === "del") deleteExam(id);
    else if (act === "study") { studyFilter = ex.subject; showView("study"); }
    else if (!act && !e.target.closest("select,input")) openExamModal(ex);
  };
  el.onchange = (e) => {
    const c = e.target.closest(".exam-card"); if (!c) return; const l = Data.exams(), ex = l.find((x) => x.id === c.dataset.id);
    if (e.target.dataset.act === "status") { ex.status = e.target.value; Data.saveExams(l); rerender(); if (ex.status === "appeared") toast("Great job getting through it! 🎓", "success"); }
    if (e.target.dataset.act === "prep") { ex.prep = Number(e.target.value); if (ex.prep > 0 && ex.status === "upcoming") ex.status = "preparing"; Data.saveExams(l); rerender(); }
  };
  el.oninput = (e) => { if (e.target.dataset.act === "prep") e.target.nextElementSibling.textContent = e.target.value + "%"; };
}

/* ================= PROJECTS ================= */
const PSTATUS = [["planning", "💡 Planning"], ["active", "🔥 Active"], ["blocked", "⛔ Blocked"], ["done", "✅ Done"]];
function projectFields() {
  return [
    { key: "name", label: "Project name", required: true },
    { key: "status", label: "Status", type: "select", half: true, options: PSTATUS.map(([value, label]) => ({ value, label })) },
    { key: "progress", label: "Progress", type: "range", half: true, step: 5 },
    { key: "start", label: "Start date", type: "date", half: true }, { key: "deadline", label: "Deadline", type: "date", half: true },
    { key: "github", label: "GitHub / repo link", type: "url", placeholder: "https://github.com/…" },
    { key: "tags", label: "Tags", placeholder: "robotics, ROS2, hardware", hint: "Comma separated — Buffy reads these to suggest skills." },
    { key: "team", label: "Team members", type: "textarea", rows: 3, placeholder: "One per line: Name — role" },
    { key: "description", label: "Description", type: "textarea", rows: 4, placeholder: "What is it, what's the goal, what stack?" },
    { key: "notes", label: "Private notes", type: "textarea", rows: 3 },
  ];
}
function setProjectStatus(id, st) {
  const l = Data.projects(), p = l.find((x) => x.id === id); if (!p || p.status === st) return;
  p.updates = p.updates || []; p.updates.push({ id: uid(), ts: Date.now(), text: `Status: ${p.status} → ${st}`, auto: true });
  p.status = st; p.updatedAt = Date.now(); if (st === "done") p.progress = 100;
  Data.saveProjects(l);
  if (st === "done") toast("Project finished! Add it to your portfolio?", "success", { action: { label: "Add", fn: () => portfolioFromProject(id) }, ms: 8000 });
}
function deleteProject(id) {
  const l = Data.projects(), i = l.findIndex((p) => p.id === id); if (i < 0) return; const [gone] = l.splice(i, 1); Data.saveProjects(l); closeDrawer();
  rerender(); undoToast("Project deleted", () => { const x = Data.projects(); x.splice(i, 0, gone); Data.saveProjects(x); rerender(); });
}
function openProjectModal(existing) {
  openModal({
    title: existing ? "Edit project" : "New project", wide: true, fields: projectFields(), initial: existing || { status: "planning", progress: 0 },
    onSubmit: (d) => {
      let l = Data.projects();
      if (existing) l = l.map((p) => (p.id === existing.id ? { ...p, ...d, updatedAt: Date.now() } : p)); else l.push({ id: uid(), updates: [], updatedAt: Date.now(), ...d });
      Data.saveProjects(l); rerender(); if (existing) openProjectDrawer(existing.id); toast(existing ? "Project updated" : "Project added", "success");
    },
  });
}
function renderProjects() {
  const el = $("#view-projects"), all = Data.projects();
  const card = (p) => {
    const d = daysUntil(p.deadline), last = (p.updates || []).filter((u) => !u.auto).slice(-1)[0];
    return `<div class="proj-card" draggable="true" data-id="${p.id}">
      <div class="proj-name">${esc(p.name)}</div>
      <div class="bar"><i style="width:${p.progress || 0}%"></i></div><div class="small muted bar-lab">${p.progress || 0}% ${d !== null ? `· <span class="${d < 0 ? "bad" : d <= 3 ? "warn" : ""}">${d < 0 ? "overdue" : d === 0 ? "due today" : d + "d left"}</span>` : ""}</div>
      ${p.tags ? `<div class="tag-row">${p.tags.split(",").slice(0, 3).map((t) => `<span class="chip">${esc(t.trim())}</span>`).join("")}</div>` : ""}
      ${last ? `<div class="small muted proj-last">“${esc(last.text).slice(0, 70)}”</div>` : ""}</div>`;
  };
  el.innerHTML = `<div class="view-head"><div><h2>🧩 Projects</h2><p class="muted">Drag cards between columns to change status. Click one for details, updates and tasks.</p></div><button class="btn btn-primary" id="addProj">+ New project</button></div>
    <div class="board">${PSTATUS.map(([k, l]) => { const items = all.filter((p) => p.status === k).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); return `<div class="board-col" data-status="${k}"><div class="board-head">${l}<span>${items.length}</span></div><div class="board-list">${items.map(card).join("") || `<div class="board-empty">drop here</div>`}</div></div>`; }).join("")}</div>`;
  $("#addProj").onclick = () => openProjectModal();
  $$(".proj-card", el).forEach((c) => {
    c.onclick = () => openProjectDrawer(c.dataset.id);
    c.ondragstart = (e) => { e.dataTransfer.setData("text/plain", c.dataset.id); c.classList.add("dragging"); };
    c.ondragend = () => c.classList.remove("dragging");
  });
  $$(".board-col", el).forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = (e) => { e.preventDefault(); col.classList.remove("over"); const id = e.dataTransfer.getData("text/plain"); if (id) { setProjectStatus(id, col.dataset.status); rerender(); } };
  });
}
function openProjectDrawer(id) { openDrawer(""); drawProjectDrawer(id); }
function drawProjectDrawer(id) {
  const root = $(".drawer"); const p = Data.projects().find((x) => x.id === id); if (!root || !p) return;
  const tasks = Data.tasks().filter((t) => t.projectId === id), d = daysUntil(p.deadline), team = lines(p.team);
  root.innerHTML = `
    <div class="drawer-head"><div><h3>${esc(p.name)}</h3><select class="mini-select" id="dStatus">${PSTATUS.map(([k, l]) => `<option value="${k}" ${p.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></div><button class="icon-btn" id="dClose">✕</button></div>
    <div class="drawer-body">
      <div class="prep-row"><span class="small muted">Progress</span><input type="range" min="0" max="100" step="5" value="${p.progress || 0}" id="dProg"><b class="small" id="dProgV">${p.progress || 0}%</b></div>
      <div class="tag-row">${p.deadline ? `<span class="tag ${d < 0 ? "tag-alert" : ""}">📅 ${fmtDate(p.deadline)} (${d < 0 ? "overdue" : d + "d"})</span>` : ""}${p.start ? `<span class="tag">🚩 started ${fmtDate(p.start)}</span>` : ""}${(p.tags || "").split(",").filter((x) => x.trim()).map((t) => `<span class="chip">${esc(t.trim())}</span>`).join("")}</div>
      ${p.github ? `<p><a class="link-btn" href="${esc(p.github)}" target="_blank" rel="noopener">🔗 ${esc(p.github.replace(/^https?:\/\//, "").slice(0, 48))}</a></p>` : ""}
      ${team.length ? `<h4>Team</h4><div class="tag-row">${team.map((m) => `<span class="chip">👤 ${esc(m)}</span>`).join("")}</div>` : ""}
      ${p.description ? `<h4>About</h4><div class="md">${md(p.description)}</div>` : ""}
      ${p.notes ? `<h4>Notes</h4><div class="md muted">${md(p.notes)}</div>` : ""}
      <h4>Tasks <span class="muted small">${tasks.filter((t) => t.status !== "done").length} open</span></h4>
      <div class="mini-list">${tasks.map((t) => `<div class="mini-row" data-tid="${t.id}"><button class="st-btn st-${t.status}" data-act="cyc">${ST_ICON[t.status]}</button><span class="${t.status === "done" ? "strike" : ""}">${esc(t.title)}</span><small class="muted">${t.due ? fmtDate(t.due) : ""}</small></div>`).join("") || `<p class="muted small">No tasks linked yet.</p>`}</div>
      <form class="inline-form" id="dTaskForm"><input id="dTaskIn" placeholder="Add a task for this project…"><button class="btn btn-secondary btn-sm">Add</button></form>
      <h4>Updates</h4>
      <form class="inline-form" id="dUpdForm"><input id="dUpdIn" placeholder="What changed? e.g. Finished the amplifier wiring"><button class="btn btn-secondary btn-sm">Log</button></form>
      <div class="timeline">${(p.updates || []).slice().reverse().map((u) => `<div class="tl-item ${u.auto ? "auto" : ""}"><i></i><div><div class="small muted">${new Date(u.ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}${u.auto ? "" : ` <button class="icon-btn tiny" data-udel="${u.id}">✕</button>`}</div><div>${esc(u.text)}</div></div></div>`).join("") || `<p class="muted small">No updates yet — log your progress as you go.</p>`}</div>
    </div>
    <div class="drawer-foot"><button class="btn btn-danger btn-sm" id="dDel">🗑 Delete</button><div class="btn-row"><button class="btn btn-secondary btn-sm" id="dPort">🏆 ${Data.portfolio().some((x) => x.projectId === id) ? "Open in portfolio" : "Add to portfolio"}</button><button class="btn btn-primary btn-sm" id="dEdit">✎ Edit details</button></div></div>`;
  $("#dClose", root).onclick = closeDrawer;
  $("#dStatus", root).onchange = (e) => { setProjectStatus(id, e.target.value); rerender(); openProjectDrawer(id); };
  $("#dProg", root).oninput = (e) => ($("#dProgV", root).textContent = e.target.value + "%");
  $("#dProg", root).onchange = (e) => { const l = Data.projects(), x = l.find((q) => q.id === id); x.progress = Number(e.target.value); x.updatedAt = Date.now(); Data.saveProjects(l); };
  $("#dEdit", root).onclick = () => openProjectModal(p);
  $("#dDel", root).onclick = () => deleteProject(id);
  $("#dPort", root).onclick = () => portfolioFromProject(id);
  $("#dTaskForm", root).onsubmit = (e) => { e.preventDefault(); const v = $("#dTaskIn", root).value.trim(); if (!v) return; const l = Data.tasks(); l.push({ id: uid(), title: v, projectId: id, due: "", priority: "medium", status: "todo", repeat: "none", category: "Project", notes: "" }); Data.saveTasks(l); drawProjectDrawer(id); };
  $("#dUpdForm", root).onsubmit = (e) => { e.preventDefault(); const v = $("#dUpdIn", root).value.trim(); if (!v) return; const l = Data.projects(), x = l.find((q) => q.id === id); x.updates = x.updates || []; x.updates.push({ id: uid(), ts: Date.now(), text: v }); x.updatedAt = Date.now(); Data.saveProjects(l); drawProjectDrawer(id); renderProjectsIfActive(); };
  root.onclick = (e) => {
    const u = e.target.closest("[data-udel]"); if (u) { const l = Data.projects(), x = l.find((q) => q.id === id); x.updates = x.updates.filter((q) => q.id !== u.dataset.udel); Data.saveProjects(l); drawProjectDrawer(id); return; }
    const c = e.target.closest("[data-act=cyc]"); if (c) { const tid = c.closest("[data-tid]").dataset.tid, t = Data.tasks().find((q) => q.id === tid); setTaskStatus(tid, { todo: "doing", doing: "done", done: "todo" }[t.status], c); drawProjectDrawer(id); }
  };
}
function renderProjectsIfActive() { if (currentView === "projects") { const sc = window.scrollY; renderProjects(); window.scrollTo(0, sc); } }
