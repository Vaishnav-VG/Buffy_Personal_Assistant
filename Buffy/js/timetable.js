"use strict";
/* ============================================================
   Timetable — drag to create, drag to move, drag bottom edge to resize,
   quick-add by typing, auto-fill free time
   ============================================================ */
const TT_TYPES = { class: "🎓 Class", lab: "🔬 Lab", free: "🌿 Free time", busy: "📌 Other commitment" };
const PPH = 52; // pixels per hour
const snap = (m, step = 15) => Math.round(m / step) * step;

function ttRange() {
  const s = Data.settings(), tt = Data.timetable(); let a = toMin(s.dayStart) - 60, b = toMin(s.dayEnd) + 60;
  Object.values(tt).flat().forEach((x) => { a = Math.min(a, toMin(x.start)); b = Math.max(b, toMin(x.end)); });
  a = clamp(Math.floor(a / 60) * 60, 0, 22 * 60); b = clamp(Math.ceil(b / 60) * 60, a + 4 * 60, 24 * 60);
  return [a, b];
}
function ttSave(tt) { Data.saveTimetable(tt); }
function weeklyFreeHours() { const tt = Data.timetable(); let m = 0; DAYS.forEach((d) => freeSlotsFor(d).forEach(([a, b]) => (m += b - a))); return Math.round(m / 6) / 10; }

function renderTimetable() {
  const el = $("#view-timetable"), tt = Data.timetable(), [g0, g1] = ttRange(), ppm = PPH / 60, H = (g1 - g0) * ppm, today = dayKey();
  const hours = []; for (let m = g0; m < g1; m += 60) hours.push(m);
  el.innerHTML = `
    <div class="view-head"><div><h2>🗓️ Timetable</h2><p class="muted">Drag on a day to add · drag a block to move it · pull its bottom edge to resize · click to edit.</p></div>
      <div class="btn-row"><button class="btn btn-secondary" id="ttQuick">✨ Quick add (type it)</button><button class="btn btn-secondary" id="ttAuto">🌿 Auto-fill free time</button><button class="btn btn-primary" id="ttAdd">+ Add block</button></div></div>
    <div class="tt-legend">${Object.entries(TT_TYPES).map(([k, l]) => `<span class="tt-leg tt-${k}">${l}</span>`).join("")}<span class="muted small">≈ ${weeklyFreeHours()}h free per week</span></div>
    <div class="tt-wrap"><div class="tt-grid" style="--h:${H}px">
      <div class="tt-corner"></div>${DAYS.map((d) => `<div class="tt-dayhead ${d === today ? "today" : ""}">${d}</div>`).join("")}
      <div class="tt-times" style="height:${H}px">${hours.map((m) => `<div style="top:${(m - g0) * ppm}px">${t12(m).replace(":00", "")}</div>`).join("")}</div>
      ${DAYS.map((d) => `<div class="tt-col ${d === today ? "today" : ""}" data-day="${d}" style="height:${H}px;background-size:100% ${PPH}px">
        ${(tt[d] || []).map((b) => `<div class="tt-block tt-${b.type}" data-id="${b.id}" style="top:${(toMin(b.start) - g0) * ppm}px;height:${Math.max(18, (toMin(b.end) - toMin(b.start)) * ppm - 2)}px"><b>${esc(b.label)}</b><span>${t12(b.start)} – ${t12(b.end)}</span><i class="tt-handle"></i></div>`).join("")}
        ${d === today && nowMin() >= g0 && nowMin() <= g1 ? `<div class="tt-now" style="top:${(nowMin() - g0) * ppm}px"></div>` : ""}</div>`).join("")}
    </div></div>`;
  $("#ttAdd").onclick = () => openBlockModal({ days: [today], start: toHM(clamp(Math.ceil(nowMin() / 30) * 30, g0, g1 - 60)), end: toHM(clamp(Math.ceil(nowMin() / 30) * 30 + 60, g0 + 60, g1)) });
  $("#ttQuick").onclick = openQuickAdd;
  $("#ttAuto").onclick = autoFillFree;
  attachTTInteractions(el, g0, ppm);
}

function attachTTInteractions(el, g0, ppm) {
  const cols = $$(".tt-col", el); const colW = () => cols[0].getBoundingClientRect().width;
  const minAt = (col, clientY) => clamp(snap(g0 + (clientY - col.getBoundingClientRect().top) / ppm), g0, g0 + (col.clientHeight / ppm));
  const find = (day, id) => (Data.timetable()[day] || []).find((b) => b.id === id);
  cols.forEach((col) => {
    /* ---- drag on empty space to create ---- */
    col.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".tt-block") || e.button > 0) return;
      const day = col.dataset.day, a0 = minAt(col, e.clientY); let a1 = a0 + 60; col.setPointerCapture(e.pointerId);
      const ghost = document.createElement("div"); ghost.className = "tt-ghost"; col.appendChild(ghost);
      const upd = () => { const s = Math.min(a0, a1), t = Math.max(a0, a1); ghost.style.top = (s - g0) * ppm + "px"; ghost.style.height = Math.max(8, (t - s) * ppm) + "px"; };
      upd(); let moved = false;
      const mv = (ev) => { moved = true; a1 = minAt(col, ev.clientY); if (Math.abs(a1 - a0) < 15) a1 = a0 + (a1 >= a0 ? 15 : -15); upd(); };
      const up = () => {
        col.removeEventListener("pointermove", mv); col.removeEventListener("pointerup", up); ghost.remove();
        const s = moved ? Math.min(a0, a1) : a0, t = moved ? Math.max(a0, a1) : a0 + 60;
        openBlockModal({ days: [day], start: toHM(s), end: toHM(Math.min(t, 24 * 60 - 1)) });
      };
      col.addEventListener("pointermove", mv); col.addEventListener("pointerup", up);
    });
  });
  $$(".tt-block", el).forEach((blk) => {
    blk.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); if (e.button > 0) return;
      const col = blk.parentElement, day = col.dataset.day, id = blk.dataset.id, b = find(day, id); if (!b) return;
      const resize = e.target.classList.contains("tt-handle"), sy = e.clientY, sx = e.clientX, s0 = toMin(b.start), e0 = toMin(b.end), dur = e0 - s0;
      let ns = s0, ne = e0, nd = day, moved = false; blk.setPointerCapture(e.pointerId); blk.classList.add("dragging");
      const mv = (ev) => {
        const dy = ev.clientY - sy, dx = ev.clientX - sx; if (Math.abs(dy) + Math.abs(dx) > 5) moved = true; if (!moved) return;
        if (resize) { ne = clamp(snap(e0 + dy / ppm), s0 + 15, 24 * 60); blk.style.height = Math.max(18, (ne - s0) * ppm - 2) + "px"; }
        else {
          ns = clamp(snap(s0 + dy / ppm), g0, 24 * 60 - dur); ne = ns + dur; blk.style.top = (ns - g0) * ppm + "px";
          const di = clamp(DAYS.indexOf(day) + Math.round(dx / colW()), 0, 6); nd = DAYS[di]; blk.style.transform = `translateX(${(di - DAYS.indexOf(day)) * colW()}px)`;
        }
      };
      const up = () => {
        blk.removeEventListener("pointermove", mv); blk.removeEventListener("pointerup", up); blk.classList.remove("dragging");
        if (!moved) { openBlockModal({ ...b, days: [day] }, day, b); return; }
        const tt = Data.timetable(); tt[day] = (tt[day] || []).filter((x) => x.id !== id);
        (tt[nd] = tt[nd] || []).push({ ...b, start: toHM(ns), end: toHM(ne) }); ttSave(tt); rerender();
      };
      blk.addEventListener("pointermove", mv); blk.addEventListener("pointerup", up);
    });
  });
}

function openBlockModal(preset, day, existing) {
  const days = preset.days || [day];
  openModal({
    title: existing ? `Edit ${day} block` : "Add to timetable",
    fields: [
      { key: "label", label: "Title", placeholder: "e.g. Control Systems, Library, Free time", required: true },
      { key: "type", label: "Type", type: "select", options: Object.entries(TT_TYPES).map(([value, label]) => ({ value, label })) },
      { key: "start", label: "Start", type: "time", half: true, required: true }, { key: "end", label: "End", type: "time", half: true, required: true },
      { key: "days", label: existing ? "Also copy to these days" : "Repeat on", type: "checkboxes", options: DAYS.map((d) => ({ value: d, label: d })), hint: existing ? "Leave empty to just save this block." : "Tick every day this repeats." },
    ],
    initial: { label: preset.label || "", type: preset.type || "class", start: preset.start, end: preset.end, days: existing ? [] : days },
    submitLabel: existing ? "Save" : "Add",
    onSubmit: (d) => {
      if (toMin(d.end) <= toMin(d.start)) { toast("End time must be after the start time", "danger"); return false; }
      const tt = Data.timetable();
      if (existing) { tt[day] = (tt[day] || []).map((b) => (b.id === existing.id ? { ...b, label: d.label, type: d.type, start: d.start, end: d.end, auto: false } : b)); d.days.filter((x) => x !== day).forEach((x) => (tt[x] = [...(tt[x] || []), { id: uid(), label: d.label, type: d.type, start: d.start, end: d.end }])); }
      else { if (!d.days.length) { toast("Pick at least one day", "danger"); return false; } d.days.forEach((x) => (tt[x] = [...(tt[x] || []), { id: uid(), label: d.label, type: d.type, start: d.start, end: d.end }])); }
      ttSave(tt); rerender(); toast(existing ? "Timetable updated" : `Added to ${d.days.length} day${d.days.length > 1 ? "s" : ""}`, "success");
    },
    danger: existing ? () => {
      const tt = Data.timetable(), i = (tt[day] || []).findIndex((b) => b.id === existing.id); tt[day] = tt[day].filter((b) => b.id !== existing.id); ttSave(tt); rerender();
      undoToast("Block deleted", () => { const t2 = Data.timetable(); (t2[day] = t2[day] || []).push(existing); ttSave(t2); rerender(); });
    } : null,
  });
}

/* ---------- quick add: "Mon,Wed 9-10:30 Control Systems" ---------- */
function parseDays(tok) {
  const map = { mon: "Mon", tue: "Tue", tues: "Tue", wed: "Wed", thu: "Thu", thur: "Thu", thurs: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
  const norm = (w) => { const k = w.toLowerCase().replace(/day$/, "").replace(/sday$/, "s"); return map[k] || map[w.toLowerCase().slice(0, 3)] || null; };
  const t = tok.toLowerCase().trim();
  if (/^(daily|everyday|every day)$/.test(t)) return [...DAYS];
  if (/^weekdays?$/.test(t)) return DAYS.slice(0, 5);
  const out = []; const parts = t.split(/[,\s/&]+/).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const m = parts[i].match(/^([a-z]+)[-–]([a-z]+)$/);
    if (m && norm(m[1]) && norm(m[2])) { const a = DAYS.indexOf(norm(m[1])), b = DAYS.indexOf(norm(m[2])); for (let k = a; k !== (b + 1) % 7 || k === a; k = (k + 1) % 7) { out.push(DAYS[k]); if (k === b) break; } }
    else if (norm(parts[i])) out.push(norm(parts[i]));
    else return null;
  }
  return out.length ? [...new Set(out)] : null;
}
function parseTime(s, ref) {
  const m = s.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/); if (!m) return null;
  let h = +m[1], mi = +(m[2] || 0); if (h > 24 || mi > 59) return null;
  if (m[3] === "pm" && h < 12) h += 12; if (m[3] === "am" && h === 12) h = 0;
  if (!m[3] && h >= 1 && h <= 6 && ref === undefined) h += 12;          // "2-3" usually means afternoon
  return h * 60 + mi;
}
function parseTTLine(line) {
  const m = line.match(/^\s*([A-Za-z,\s\-–/&]+?)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|to)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(.*)$/i);
  if (!m) return null; const days = parseDays(m[1]); if (!days) return null;
  let a = parseTime(m[2]); let b = parseTime(m[3]); if (a === null || b === null) return null;
  if (b <= a && !/am|pm/i.test(m[3])) b = b + 12 * 60 < 24 * 60 && b < 12 * 60 ? b + 12 * 60 : b;
  if (b <= a) return null;
  const label = (m[4] || "").trim() || "Class";
  const type = /\bfree\b|break|library/i.test(label) ? "free" : /\blab\b/i.test(label) ? "lab" : /lunch|dinner|commute|snack/i.test(label) ? "busy" : "class";
  return { days, start: toHM(a), end: toHM(b), label, type };
}
function openQuickAdd() {
  openModal({
    title: "✨ Quick add", wide: true, fields: [], submitLabel: "Add all",
    extra: `<div class="field"><span>One entry per line</span><textarea id="qaText" rows="7" placeholder="Mon,Wed 9-10:30 Control Systems&#10;Tue-Thu 2-3 Free time&#10;Fri 10:00-12:00 Robotics Lab&#10;Weekdays 12:30-1:15 Lunch"></textarea><small>Format: days, then times, then a title. Days can be Mon, Mon,Wed, Mon-Fri or weekdays. Words like “free”, “break”, “library” become free time and “lab” becomes a lab.</small></div><div id="qaPrev" class="qa-prev"></div>`,
    onOpen: (root) => {
      const ta = $("#qaText", root), prev = $("#qaPrev", root);
      ta.oninput = () => { prev.innerHTML = lines(ta.value).map((l) => { const p = parseTTLine(l); return p ? `<div class="qa-ok">✓ ${p.days.join(", ")} · ${t12(p.start)}–${t12(p.end)} · <b>${esc(p.label)}</b> <span class="chip">${p.type}</span></div>` : `<div class="qa-bad">✗ Couldn't read: ${esc(l)}</div>`; }).join(""); };
    },
    onSubmit: () => {
      const items = lines($("#qaText").value).map(parseTTLine).filter(Boolean); if (!items.length) { toast("Nothing I could read yet — check the examples", "danger"); return false; }
      const tt = Data.timetable(); items.forEach((it) => it.days.forEach((d) => (tt[d] = [...(tt[d] || []), { id: uid(), label: it.label, type: it.type, start: it.start, end: it.end }])));
      ttSave(tt); rerender(); toast(`Added ${items.length} entr${items.length > 1 ? "ies" : "y"}`, "success");
    },
  });
}

/* ---------- auto free time between classes ---------- */
function autoFillFree() {
  const s = Data.settings(), a0 = toMin(s.dayStart), b0 = toMin(s.dayEnd), tt = Data.timetable(); let added = 0;
  DAYS.forEach((d) => {
    tt[d] = (tt[d] || []).filter((b) => !b.auto);
    const busy = tt[d].filter((b) => b.type !== "free").map((b) => [toMin(b.start), toMin(b.end)]);
    if (!busy.length) return;
    const gaps = subtractIntervals([[a0, b0]], busy);
    const existing = tt[d].filter((b) => b.type === "free").map((b) => [toMin(b.start), toMin(b.end)]);
    subtractIntervals(gaps, existing).filter(([x, y]) => y - x >= 30).forEach(([x, y]) => { tt[d].push({ id: uid(), label: "Free time", type: "free", start: toHM(x), end: toHM(y), auto: true }); added++; });
  });
  ttSave(tt); rerender(); toast(added ? `Marked ${added} gap${added > 1 ? "s" : ""} as free time (${t12(s.dayStart)}–${t12(s.dayEnd)})` : "Add your classes first — I fill the gaps between them", added ? "success" : "info");
}
