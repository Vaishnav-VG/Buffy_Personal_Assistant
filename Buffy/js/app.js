"use strict";
/* ============================================================
   Documents · Settings · startup
   ============================================================ */
const DOC_CATS = ["Resume / CV", "Project file", "Certificate", "Report", "Study", "Other"];
let docCat = "";
function docIcon(t, n) { return /pdf/.test(t) ? "📄" : /^image/.test(t) ? "🖼️" : /zip|rar|7z/.test(t + n) ? "🗜️" : /word|docx?$/.test(t + n) ? "📝" : /sheet|excel|xlsx?$|csv/.test(t + n) ? "📊" : /presentation|pptx?$/.test(t + n) ? "📽️" : "📁"; }
function renderDocuments() {
  const el = $("#view-documents"), all = Data.docs(), cats = [...new Set(all.map((d) => d.category))];
  const list = all.filter((d) => !docCat || d.category === docCat).sort((a, b) => b.addedAt - a.addedAt);
  el.innerHTML = `
    <div class="view-head"><div><h2>📁 Documents</h2><p class="muted">Resume, certificates, project files — all in one safe place on this computer.</p></div>
      <div class="btn-row"><select id="docNewCat" class="mini-select">${DOC_CATS.map((c) => `<option>${c}</option>`).join("")}</select><label class="btn btn-primary file-btn">+ Add files<input type="file" id="docIn" multiple hidden></label></div></div>
    ${cats.length > 1 ? `<div class="tag-row" style="margin-bottom:14px"><button class="chip-btn ${!docCat ? "active" : ""}" data-c="">All</button>${cats.map((c) => `<button class="chip-btn ${docCat === c ? "active" : ""}" data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
    <div class="card-grid">${list.map((d) => `<div class="card doc-card" data-id="${d.id}">${/^image/.test(d.type) ? `<img class="doc-thumb" data-blob="${d.fileId}" alt="">` : `<div class="doc-icon">${docIcon(d.type, d.name)}</div>`}<h4 class="truncate" title="${esc(d.name)}">${esc(d.name)}</h4><p class="muted small">${esc(d.category)} · ${Math.round(d.size / 1024)} KB · ${new Date(d.addedAt).toLocaleDateString()}</p>
      <div class="btn-row"><button class="btn btn-ghost btn-sm" data-act="open">Open</button><button class="btn btn-ghost btn-sm" data-act="dl">Download</button><button class="icon-btn" data-act="ren" title="Rename">✎</button><button class="icon-btn" data-act="del" title="Delete">🗑</button></div></div>`).join("") || emptyState("No documents yet", "Add your resume, certificates or project files.")}</div>`;
  Files.hydrate(el);
  $("#docIn").onchange = async (e) => { const l = Data.docs(), cat = $("#docNewCat").value; for (const f of e.target.files) l.push({ id: uid(), name: f.name, type: f.type, size: f.size, category: cat, addedAt: Date.now(), fileId: await Files.save(f) }); Data.saveDocs(l); rerender(); toast("Added", "success"); };
  $$("[data-c]", el).forEach((b) => (b.onclick = () => { docCat = b.dataset.c; rerender(); }));
  $$(".doc-card", el).forEach((c) => (c.onclick = async (e) => {
    const a = e.target.closest("[data-act]")?.dataset.act, d = Data.docs().find((x) => x.id === c.dataset.id);
    if (a === "open") Files.open(d.fileId); else if (a === "dl") Files.download(d.fileId);
    else if (a === "ren") { const n = prompt("Rename file", d.name); if (n) { const l = Data.docs(); l.find((x) => x.id === d.id).name = n; Data.saveDocs(l); rerender(); } }
    else if (a === "del") { if (!confirm(`Delete “${d.name}”?`)) return; await Files.remove(d.fileId); Data.saveDocs(Data.docs().filter((x) => x.id !== d.id)); rerender(); }
  }));
}

/* ---------------- settings ---------------- */
async function exportBackup() {
  const kv = {}; Object.keys(DB.cache).forEach((k) => (kv[k] = DB.cache[k]));
  const toUrl = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const blobs = []; for (const b of await DB.allBlobs()) blobs.push({ id: b.id, name: b.name, type: b.type, size: b.size, addedAt: b.addedAt, data: await toUrl(b.blob) });
  const big = {}; for (const m of Data.materials()) big["text:" + m.id] = await DB.getBig("text:" + m.id);
  downloadBlob(new Blob([JSON.stringify({ app: "buffy", version: 2, kv, blobs, big })], { type: "application/json" }), `buffy-backup-${todayStr()}.json`);
}
async function importBackup(file) {
  const j = JSON.parse(await file.text());
  if (j.app === "buffy" && j.version === 2) {
    for (const [k, v] of Object.entries(j.kv)) DB.set(k, v);
    for (const b of j.blobs || []) await DB.putBlob({ id: b.id, name: b.name, type: b.type, size: b.size, addedAt: b.addedAt, blob: await (await fetch(b.data)).blob() });
    for (const [k, v] of Object.entries(j.big || {})) await DB.setBig(k, v);
  } else { /* v1 backup */
    if (j.projects) Data.saveProjects(j.projects.map((p) => ({ progress: 0, updates: [], ...p }))); if (j.exams) Data.saveExams(j.exams); if (j.tasks) Data.saveTasks(j.tasks.map(normTask)); if (j.timetable) Data.saveTimetable(j.timetable);
    if (j.documents) { const l = Data.docs(); for (const d of j.documents) { const blob = await (await fetch(d.dataUrl)).blob(); l.push({ id: uid(), name: d.name, type: d.type, size: d.size, category: "Other", addedAt: d.addedAt || Date.now(), fileId: await Files.save(new File([blob], d.name, { type: d.type })) }); } Data.saveDocs(l); }
  }
  bootData(); Theme.apply(Data.settings().theme);
}
function renderSettings() {
  const el = $("#view-settings"), s = Data.settings(), notifOK = window.Notification ? Notification.permission : "unsupported";
  el.innerHTML = `
    <div class="view-head"><div><h2>⚙️ Settings</h2><p class="muted">Make Buffy yours.</p></div><button class="btn btn-primary" id="setSave">Save settings</button></div>
    <div class="card"><h3>🎨 Look & background</h3><div class="theme-grid">${Object.entries(THEMES).map(([k, t]) => `<button class="theme-card ${s.theme === k ? "active" : ""}" data-theme="${k}" style="background:linear-gradient(135deg,${t.colors[0]},${t.colors[1]});color:${t.dark ? "#fff" : "#3A2E22"}"><span>${t.emoji}</span><b>${t.label}</b></button>`).join("")}</div>
      <label class="field" style="margin-top:14px"><span>Background animation</span><select id="setFx">${[["off", "Off (static)"], ["low", "Calm"], ["normal", "Normal"], ["high", "Lively"]].map(([v, l]) => `<option value="${v}" ${s.fx === v ? "selected" : ""}>${l}</option>`).join("")}</select><small>Move your mouse and click on the background — it reacts.</small></label></div>
    <div class="card"><h3>👤 About you</h3><div class="form-grid"><label class="field"><span>What should Buffy call you?</span><input id="setName" value="${esc(s.name)}"></label>
      <label class="field half"><span>Study day starts</span><input type="time" id="setDS" value="${s.dayStart}"></label><label class="field half"><span>Study day ends</span><input type="time" id="setDE" value="${s.dayEnd}"></label></div><small class="muted">Used to auto-fill free time and to plan your day.</small></div>
    <div class="card"><h3>🧠 Buffy's brain (Ollama)</h3><p class="muted small">Chat, planning advice and study notes run on your own computer through <b>Ollama</b> — private and free. <span id="olStatus" class="pill">checking…</span></p>
      <div class="form-grid"><label class="field"><span>Ollama address (leave empty for automatic)</span><input id="setOl" value="${esc(s.ollamaUrl)}" placeholder="http://localhost:11434"></label>
      <label class="field half"><span>Chat / notes model</span><select id="setModel"><option value="">Automatic</option></select></label><label class="field half"><span>Vision model (optional, for photos of notes)</span><input id="setVis" value="${esc(s.visionModel)}" placeholder="llava"></label></div>
      <div class="btn-row"><button class="btn btn-secondary btn-sm" id="olTest">Test connection</button></div><p class="muted small">Tip: <code>ollama pull llama3.2</code> is a good small start; larger models (e.g. <code>qwen2.5:7b</code>) make cleaner study notes and mind maps.</p></div>
    <div class="card"><h3>🔔 Notifications</h3><label class="check-pill big"><input type="checkbox" id="setBrief" ${s.morningBrief ? "checked" : ""}><span>Morning brief (8–12 AM)</span></label> <label class="check-pill big"><input type="checkbox" id="setCls" ${s.classReminders ? "checked" : ""}><span>10 min before classes</span></label>
      <label class="field" style="margin-top:10px"><span>Remind me this many minutes before a timed task or exam</span><input type="number" min="5" id="setMin" value="${s.notifyMinutes}"></label>
      <div class="btn-row"><button class="btn btn-secondary btn-sm" id="notifAsk">Enable pop-up notifications</button><button class="btn btn-ghost btn-sm" id="notifTest">Send a test</button></div><p class="muted small" id="notifSt">Status: ${notifOK}. Reminders fire while Buffy is open (it can sit minimised in its own window).</p></div>
    <div class="card"><h3>💾 Your data</h3><p class="muted small">Everything is stored in this browser profile on this computer. Export a backup now and then — it includes photos, files and study notes.</p>
      <div class="btn-row"><button class="btn btn-secondary btn-sm" id="exBtn">⬇ Export backup</button><label class="btn btn-secondary btn-sm file-btn">⬆ Import backup<input type="file" id="imIn" accept=".json" hidden></label><button class="btn btn-danger btn-sm" id="resetBtn">Erase everything</button></div></div>`;
  const save = () => { const n = { ...Data.settings(), name: $("#setName").value.trim(), dayStart: $("#setDS").value || "08:00", dayEnd: $("#setDE").value || "20:00", fx: $("#setFx").value, ollamaUrl: $("#setOl").value.trim(), model: $("#setModel").value, visionModel: $("#setVis").value.trim(), morningBrief: $("#setBrief").checked, classReminders: $("#setCls").checked, notifyMinutes: Number($("#setMin").value) || 60 }; Data.saveSettings(n); return n; };
  $("#setSave").onclick = () => { const n = save(); Theme.apply(n.theme, n.fx); Ollama.base = null; toast("Settings saved", "success"); };
  $$(".theme-card", el).forEach((b) => (b.onclick = () => { const s2 = { ...Data.settings(), theme: b.dataset.theme }; Data.saveSettings(s2); Theme.apply(s2.theme, $("#setFx").value); $$(".theme-card", el).forEach((x) => x.classList.toggle("active", x === b)); }));
  $("#setFx").onchange = (e) => { const s2 = { ...Data.settings(), fx: e.target.value }; Data.saveSettings(s2); Theme.apply(s2.theme, s2.fx); };
  const test = async () => { save(); Ollama.base = null; const ok = await Ollama.detect(), st = $("#olStatus"), sel = $("#setModel"); if (!st) return; st.textContent = ok ? `● connected · ${Ollama.models.length} model${Ollama.models.length === 1 ? "" : "s"}` : "● not reachable"; st.className = "pill " + (ok ? "pill-ok" : "pill-bad"); sel.innerHTML = `<option value="">Automatic</option>` + Ollama.models.map((m) => `<option ${m === s.model ? "selected" : ""}>${esc(m)}</option>`).join(""); if (!ok) toast("Couldn't reach Ollama. Run `ollama serve` in a terminal.", "danger", { ms: 6000 }); };
  $("#olTest").onclick = test; test();
  $("#notifAsk").onclick = async () => { if (!("Notification" in window)) return toast("This browser can't show notifications", "danger"); const p = await Notification.requestPermission(); $("#notifSt").textContent = p === "granted" ? "Notifications enabled ✅" : "Blocked — allow them in the browser's site settings."; };
  $("#notifTest").onclick = () => { toast("🐻 This is how reminders look!", "reminder"); if (window.Notification && Notification.permission === "granted") new Notification("Buffy 🐻", { body: "Test reminder — I'll nudge you like this.", icon: "icons/icon-192.png" }); };
  $("#exBtn").onclick = async () => { toast("Preparing backup…", "info"); await exportBackup(); };
  $("#imIn").onchange = async (e) => { try { await importBackup(e.target.files[0]); toast("Backup imported", "success"); showView("dashboard"); } catch (err) { toast("Couldn't read that backup: " + err.message, "danger"); } };
  $("#resetBtn").onclick = async () => { if (confirm("Erase ALL Buffy data on this computer? This can't be undone.") && confirm("Really erase everything?")) { await DB.clearAll(); location.reload(); } };
}

/* ---------------- bell ---------------- */
function toggleBell() {
  const box = $("#bellBox"); if (box.innerHTML) { box.innerHTML = ""; return; }
  const l = Data.inbox();
  box.innerHTML = `<div class="bell-pop"><div class="card-head"><b>Reminders</b><button class="btn btn-ghost btn-sm" id="bellClear">Clear</button></div>${l.length ? l.slice(0, 12).map((n) => `<div class="bell-item"><b>${esc(n.title)}</b><div class="small muted">${esc(n.body)} · ${new Date(n.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div></div>`).join("") : `<p class="muted small">Nothing yet. ${bear()}</p>`}</div>`;
  Data.saveInbox(l.map((n) => ({ ...n, read: true }))); refreshChrome();
  $("#bellClear") && ($("#bellClear").onclick = () => { Data.saveInbox([]); box.innerHTML = ""; refreshChrome(); });
}

/* ---------------- startup ---------------- */
async function main() {
  try { await DB.init(); } catch (e) { document.body.insertAdjacentHTML("afterbegin", `<div class="banner" style="margin:20px">Buffy can't open its storage (${esc(e.message)}). Private/incognito windows block it — use a normal window.</div>`); return; }
  bootData();
  Theme.apply(Data.settings().theme); BG.init(); Mascot.init();
  $$(".nav-item").forEach((b) => (b.onclick = () => showView(b.dataset.view)));
  $("#bellBtn").onclick = toggleBell;
  document.addEventListener("click", (e) => { if (!e.target.closest("#bellBox,#bellBtn")) $("#bellBox").innerHTML = ""; });
  let last = "dashboard"; try { last = localStorage.getItem("buffy_last_view") || "dashboard"; } catch {}
  showView(last);
  Notify.check(); setInterval(() => { Notify.check(); refreshChrome(); }, 30000);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  Ollama.detect().catch(() => {});
}
document.addEventListener("DOMContentLoaded", main);
