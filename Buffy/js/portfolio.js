"use strict";
/* ============================================================
   Portfolio — everything you've built, with images, links, files, team
   ============================================================ */
const PF_CATS = ["Hardware", "Robotics", "Embedded / IoT", "Mechanical design", "Software / App", "AI / ML", "Research paper", "Other"];
let pfOpen = null, pfFilter = "", pfSearch = "";

function pfFromProjectData(p) {
  return { id: uid(), title: p.name, tagline: "", summary: (p.description || "").slice(0, 280), description: p.description || "", category: "Other", techStack: p.tags || "", startDate: p.start || "", endDate: localDate(), role: "", github: p.github || "", demo: "", team: p.team || "", results: "", learnings: "", cover: "", images: [], files: [], projectId: p.id, createdAt: Date.now() };
}
function portfolioFromProject(projectId) {
  const l = Data.portfolio(), ex = l.find((x) => x.projectId === projectId);
  if (ex) { showView("portfolio"); setTimeout(() => openPortfolioDetail(ex.id), 30); return; }
  const p = Data.projects().find((x) => x.id === projectId); if (!p) return;
  const item = pfFromProjectData(p); l.unshift(item); Data.savePortfolio(l);
  showView("portfolio"); setTimeout(() => openPortfolioEditor(item.id), 40);
}

function renderPortfolio() {
  if (pfOpen && Data.portfolio().some((x) => x.id === pfOpen)) return drawPortfolioDetail(pfOpen);
  pfOpen = null;
  const el = $("#view-portfolio"), all = Data.portfolio();
  const tags = [...new Set(all.flatMap((p) => (p.techStack || "").split(",").map((t) => t.trim()).filter(Boolean)))].slice(0, 14);
  const list = all.filter((p) => (!pfFilter || (p.techStack || "").toLowerCase().includes(pfFilter.toLowerCase()) || p.category === pfFilter) && (!pfSearch || `${p.title} ${p.tagline} ${p.summary} ${p.techStack}`.toLowerCase().includes(pfSearch.toLowerCase())));
  el.innerHTML = `
    <div class="view-head"><div><h2>🏆 Portfolio</h2><p class="muted">Every project you've finished — with photos, links, files, team and an AI-written summary.</p></div>
      <div class="btn-row"><button class="btn btn-secondary" id="pfFromDone">⤵ Import finished projects</button><button class="btn btn-primary" id="pfAdd">+ Add project</button></div></div>
    ${all.length ? `<div class="pf-filters"><input id="pfSearch" placeholder="Search your work…" value="${esc(pfSearch)}"><div class="tag-row"><button class="chip-btn ${!pfFilter ? "active" : ""}" data-f="">All</button>${[...new Set(all.map((p) => p.category).filter(Boolean))].map((c) => `<button class="chip-btn ${pfFilter === c ? "active" : ""}" data-f="${esc(c)}">${esc(c)}</button>`).join("")}${tags.map((t) => `<button class="chip-btn ${pfFilter === t ? "active" : ""}" data-f="${esc(t)}">${esc(t)}</button>`).join("")}</div></div>` : ""}
    <div class="pf-grid">${list.map((p) => `<article class="pf-card" data-id="${p.id}"><div class="pf-cover">${p.cover ? `<img data-blob="${p.cover}" alt="">` : `<div class="pf-ph">${bear("happy")}</div>`}</div>
      <div class="pf-body"><h4>${esc(p.title)}</h4><p class="muted small">${esc(p.tagline || p.summary || "").slice(0, 110)}</p>
      <div class="tag-row">${p.category ? `<span class="chip chip-info">${esc(p.category)}</span>` : ""}${(p.techStack || "").split(",").filter((x) => x.trim()).slice(0, 3).map((t) => `<span class="chip">${esc(t.trim())}</span>`).join("")}</div>
      <div class="pf-meta small muted">${p.github ? "🔗 GitHub " : ""}${(p.images || []).length ? `🖼 ${(p.images || []).length} ` : ""}${(p.files || []).length ? `📎 ${(p.files || []).length} ` : ""}${lines(p.team).length ? `👥 ${lines(p.team).length}` : ""}</div></div></article>`).join("") || (all.length ? `<div class="empty-state"><p class="muted">No matches.</p></div>` : emptyState("Your showcase is empty", "Finish a project and add it here — or add one you've already completed.", "wow"))}</div>`;
  Files.hydrate(el);
  $("#pfAdd").onclick = () => openPortfolioEditor(null);
  $("#pfFromDone").onclick = () => {
    const done = Data.projects().filter((p) => p.status === "done" && !Data.portfolio().some((x) => x.projectId === p.id));
    if (!done.length) { toast("No finished projects waiting to be imported. Mark a project as Done first.", "info"); return; }
    const l = Data.portfolio(); done.forEach((p) => l.unshift(pfFromProjectData(p))); Data.savePortfolio(l); rerender(); toast(`Imported ${done.length} project${done.length > 1 ? "s" : ""} — open each to add photos & files`, "success");
  };
  $("#pfSearch") && ($("#pfSearch").oninput = (e) => { pfSearch = e.target.value; const pos = e.target.selectionStart; renderPortfolio(); const i = $("#pfSearch"); i.focus(); i.setSelectionRange(pos, pos); });
  $$(".pf-filters [data-f]", el).forEach((b) => (b.onclick = () => { pfFilter = b.dataset.f; renderPortfolio(); }));
  $$(".pf-card", el).forEach((c) => (c.onclick = () => openPortfolioDetail(c.dataset.id)));
}
function openPortfolioDetail(id) { pfOpen = id; drawPortfolioDetail(id); window.scrollTo(0, 0); }

function drawPortfolioDetail(id) {
  const el = $("#view-portfolio"), p = Data.portfolio().find((x) => x.id === id); if (!p) { pfOpen = null; return renderPortfolio(); }
  const team = lines(p.team), tech = (p.techStack || "").split(",").map((t) => t.trim()).filter(Boolean);
  const bullets = (s) => lines(s).map((x) => x.replace(/^[-•*]\s*/, ""));
  el.innerHTML = `
    <div class="view-head no-print"><button class="btn btn-ghost" id="pfBack">← All projects</button><div class="btn-row"><button class="btn btn-secondary" id="pfPrint">🖨 Print / PDF</button><button class="btn btn-secondary" id="pfAI">✨ AI summary</button><button class="btn btn-primary" id="pfEdit">✎ Edit</button></div></div>
    <article class="pf-detail">
      <div class="pf-hero">${p.cover ? `<img data-blob="${p.cover}" alt="">` : `<div class="pf-ph big">${bear("love")}</div>`}</div>
      <h2>${esc(p.title)}</h2>${p.tagline ? `<p class="pf-tagline">${esc(p.tagline)}</p>` : ""}
      <div class="tag-row">${p.category ? `<span class="chip chip-info">${esc(p.category)}</span>` : ""}${tech.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>
      <div class="pf-links">${p.github ? `<a class="link-btn" href="${esc(p.github)}" target="_blank" rel="noopener">🔗 GitHub</a>` : ""}${p.demo ? `<a class="link-btn" href="${esc(p.demo)}" target="_blank" rel="noopener">🌐 Demo / video</a>` : ""}</div>
      <div class="pf-facts">${p.role ? `<div><span>Role</span><b>${esc(p.role)}</b></div>` : ""}${p.startDate || p.endDate ? `<div><span>Timeline</span><b>${p.startDate ? fmtDate(p.startDate) : "…"} → ${p.endDate ? fmtDate(p.endDate) : "ongoing"}</b></div>` : ""}${team.length ? `<div><span>Team size</span><b>${team.length}</b></div>` : ""}</div>
      <div id="pfAIOut"></div>
      ${p.summary ? `<h4>Summary</h4><div class="md">${md(p.summary)}</div>` : ""}
      ${p.description ? `<h4>The full story</h4><div class="md">${md(p.description)}</div>` : ""}
      ${bullets(p.results).length ? `<h4>Results</h4><ul class="md-ul">${bullets(p.results).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${bullets(p.learnings).length ? `<h4>What I learned</h4><ul class="md-ul">${bullets(p.learnings).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${team.length ? `<h4>Team</h4><div class="team-grid">${team.map((m) => { const [n, ...r] = m.split(/\s[—–-]\s/); return `<div class="team-card"><div class="avatar-sm">${esc(n.trim()[0] || "?")}</div><div><b>${esc(n.trim())}</b><div class="small muted">${esc(r.join(" — "))}</div></div></div>`; }).join("")}</div>` : ""}
      ${(p.images || []).length ? `<h4>Gallery</h4><div class="gallery">${p.images.map((i) => `<img data-blob="${i}" data-lb="${i}" alt="">`).join("")}</div>` : ""}
      ${(p.files || []).length ? `<h4>Files</h4><div class="file-list">${p.files.map((f) => `<div class="file-row" data-fid="${f.id}"><span>📎 ${esc(f.name)} <small class="muted">${Math.round(f.size / 1024)} KB</small></span><span class="btn-row no-print"><button class="btn btn-ghost btn-sm" data-act="open">Open</button><button class="btn btn-ghost btn-sm" data-act="dl">Download</button></span></div>`).join("")}</div>` : ""}
      ${p.projectId && Data.projects().some((x) => x.id === p.projectId) ? `<p class="muted small no-print">Linked to your project “${esc(Data.projects().find((x) => x.id === p.projectId).name)}”.</p>` : ""}
    </article>
    <div class="no-print" style="margin-top:20px"><button class="btn btn-danger btn-sm" id="pfDel">🗑 Remove from portfolio</button></div>`;
  Files.hydrate(el);
  if (p.ai) showPfAI(p.ai, id);
  $("#pfBack").onclick = () => { pfOpen = null; renderPortfolio(); };
  $("#pfEdit").onclick = () => openPortfolioEditor(id);
  $("#pfPrint").onclick = () => window.print();
  $("#pfAI").onclick = () => polishPortfolio(id);
  $("#pfDel").onclick = () => {
    const l = Data.portfolio(), i = l.findIndex((x) => x.id === id), [gone] = l.splice(i, 1); Data.savePortfolio(l); pfOpen = null; renderPortfolio();
    undoToast("Removed from portfolio", () => { const x = Data.portfolio(); x.splice(i, 0, gone); Data.savePortfolio(x); renderPortfolio(); });
  };
  $$(".file-row", el).forEach((r) => (r.onclick = (e) => { const a = e.target.closest("[data-act]")?.dataset.act; if (a === "dl") Files.download(r.dataset.fid); else if (a === "open") Files.open(r.dataset.fid); }));
  $$("[data-lb]", el).forEach((im) => (im.onclick = () => openLightbox(p.images, p.images.indexOf(im.dataset.lb))));
}
async function openLightbox(ids, i) {
  const root = $("#modalRoot"); let idx = i;
  const show = async () => { root.innerHTML = `<div class="modal-backdrop lightbox"><button class="lb-nav l">‹</button><img src="${await Files.url(ids[idx])}" alt=""><button class="lb-nav r">›</button><button class="icon-btn lb-x">✕</button></div>`; $(".lb-nav.l", root).onclick = (e) => { e.stopPropagation(); idx = (idx - 1 + ids.length) % ids.length; show(); }; $(".lb-nav.r", root).onclick = (e) => { e.stopPropagation(); idx = (idx + 1) % ids.length; show(); }; $(".lightbox", root).onclick = (e) => { if (!e.target.classList.contains("lb-nav")) closeModal(); }; };
  show();
}

/* ---------- editor ---------- */
function openPortfolioEditor(id, preset) {
  const existing = id ? Data.portfolio().find((x) => x.id === id) : null;
  const draft = { cover: existing?.cover || "", images: [...(existing?.images || [])], files: [...(existing?.files || [])], removed: [] };
  openModal({
    title: existing ? "Edit portfolio project" : "Add a finished project", wide: true, initial: existing || preset || { category: "Hardware" },
    fields: [
      { key: "title", label: "Project title", required: true }, { key: "tagline", label: "One-line tagline", placeholder: "What it does in one sentence" },
      { key: "category", label: "Category", type: "select", half: true, options: PF_CATS.map((c) => ({ value: c, label: c })) }, { key: "role", label: "Your role", half: true, placeholder: "e.g. Electronics lead" },
      { key: "startDate", label: "Started", type: "date", half: true }, { key: "endDate", label: "Finished", type: "date", half: true },
      { key: "techStack", label: "Tech stack / tools", placeholder: "ESP32, KiCad, ROS2, Python" },
      { key: "github", label: "GitHub link", type: "url", half: true, placeholder: "https://github.com/…" }, { key: "demo", label: "Demo / video link", type: "url", half: true },
      { key: "team", label: "Team members", type: "textarea", rows: 3, placeholder: "One per line: Name — role" },
      { key: "summary", label: "Short summary", type: "textarea", rows: 3 },
      { key: "description", label: "Full description", type: "textarea", rows: 5, placeholder: "Problem, approach, what you built, how it works…" },
      { key: "results", label: "Results", type: "textarea", rows: 3, placeholder: "One per line — numbers, awards, outcomes" },
      { key: "learnings", label: "What you learned", type: "textarea", rows: 3, placeholder: "One per line" },
    ],
    extra: `<div class="field"><span>Photos (first one is the cover — click ★ to change)</span><div class="thumbs" id="edImgs"></div><label class="btn btn-secondary btn-sm file-btn">+ Add photos<input type="file" id="edImgIn" accept="image/*" multiple hidden></label></div>
            <div class="field"><span>Files (reports, slides, CAD, code zips…)</span><div class="file-list" id="edFiles"></div><label class="btn btn-secondary btn-sm file-btn">+ Add files<input type="file" id="edFileIn" multiple hidden></label><small>PDF, PPTX, DOCX and text files are read so Buffy can summarise them.</small></div>`,
    onOpen: (root) => {
      const paint = async () => {
        const ids = [...new Set([draft.cover, ...draft.images].filter(Boolean))];
        $("#edImgs", root).innerHTML = ids.map((i) => `<div class="thumb ${i === draft.cover ? "cover" : ""}"><img data-blob="${i}" alt=""><button type="button" data-star="${i}" title="Make cover">★</button><button type="button" data-rm="${i}" title="Remove">✕</button></div>`).join("");
        Files.hydrate($("#edImgs", root));
        $("#edFiles", root).innerHTML = draft.files.map((f) => `<div class="file-row"><span>📎 ${esc(f.name)} <small class="muted">${Math.round(f.size / 1024)} KB${f.text ? " · readable" : ""}</small></span><button type="button" class="icon-btn" data-frm="${f.id}">✕</button></div>`).join("");
      };
      paint();
      $("#edImgs", root).onclick = (e) => {
        const s = e.target.closest("[data-star]"), r = e.target.closest("[data-rm]");
        if (s) { const i = s.dataset.star; draft.images = [draft.cover, ...draft.images].filter((x) => x && x !== i); draft.cover = i; paint(); }
        if (r) { const i = r.dataset.rm; draft.removed.push(i); draft.images = draft.images.filter((x) => x !== i); if (draft.cover === i) draft.cover = draft.images.shift() || ""; paint(); }
      };
      $("#edFiles", root).onclick = (e) => { const r = e.target.closest("[data-frm]"); if (r) { draft.removed.push(r.dataset.frm); draft.files = draft.files.filter((f) => f.id !== r.dataset.frm); paint(); } };
      $("#edImgIn", root).onchange = async (e) => { for (const f of e.target.files) { const fid = await Files.save(f); if (!draft.cover) draft.cover = fid; else draft.images.push(fid); } paint(); };
      $("#edFileIn", root).onchange = async (e) => {
        for (const f of e.target.files) {
          let text = ""; try { if (/\.(pdf|pptx|docx|txt|md|csv)$/i.test(f.name)) text = (await Extract.text(f, { figures: false })).text.slice(0, 60000); } catch {}
          const fid = await Files.save(f); draft.files.push({ id: fid, name: f.name, type: f.type, size: f.size, text });
        }
        paint();
      };
    },
    onSubmit: (d) => {
      const l = Data.portfolio(), item = { ...(existing || { id: uid(), createdAt: Date.now() }), ...d, cover: draft.cover, images: draft.images, files: draft.files };
      if (existing) l[l.findIndex((x) => x.id === existing.id)] = item; else l.unshift(item);
      Data.savePortfolio(l); draft.removed.forEach((i) => Files.remove(i));
      pfOpen = item.id; rerender(); toast("Saved to portfolio", "success");
    },
  });
}

/* ---------- AI summary ---------- */
function showPfAI(ai, id) {
  const box = $("#pfAIOut"); if (!box) return;
  box.innerHTML = `<div class="card ai-card no-print"><div class="card-head"><h3>✨ Buffy's write-up</h3><button class="icon-btn" id="aiHide">✕</button></div>
    ${ai.tagline ? `<p><b>Tagline:</b> ${esc(ai.tagline)} <button class="btn btn-ghost btn-sm" data-use="tagline">Use</button></p>` : ""}
    ${ai.summary ? `<p><b>Summary:</b> ${esc(ai.summary)} <button class="btn btn-ghost btn-sm" data-use="summary">Use</button></p>` : ""}
    ${(ai.resume_bullets || []).length ? `<p><b>Resume bullets</b> <button class="btn btn-ghost btn-sm" data-copy="bullets">Copy</button></p><ul class="md-ul">${ai.resume_bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
    ${ai.linkedin ? `<p><b>LinkedIn post:</b> ${esc(ai.linkedin)} <button class="btn btn-ghost btn-sm" data-copy="linkedin">Copy</button></p>` : ""}</div>`;
  box.onclick = (e) => {
    const u = e.target.closest("[data-use]"), c = e.target.closest("[data-copy]");
    if (e.target.id === "aiHide") box.innerHTML = "";
    if (u) { const l = Data.portfolio(), x = l.find((q) => q.id === id); x[u.dataset.use] = ai[u.dataset.use]; Data.savePortfolio(l); drawPortfolioDetail(id); toast("Updated", "success"); }
    if (c) { navigator.clipboard?.writeText(c.dataset.copy === "bullets" ? ai.resume_bullets.map((b) => "• " + b).join("\n") : ai.linkedin); toast("Copied", "success"); }
  };
}
async function polishPortfolio(id) {
  const p = Data.portfolio().find((x) => x.id === id); if (!p) return;
  const btn = $("#pfAI"); btn.disabled = true; btn.textContent = "✨ Thinking…";
  try {
    const fileText = (p.files || []).map((f) => f.text ? `FILE ${f.name}:\n${f.text.slice(0, 2500)}` : "").filter(Boolean).join("\n\n").slice(0, 7000);
    const src = `TITLE: ${p.title}\nCATEGORY: ${p.category}\nROLE: ${p.role}\nTOOLS: ${p.techStack}\nTEAM: ${lines(p.team).join("; ")}\nDESCRIPTION: ${p.description}\nSUMMARY: ${p.summary}\nRESULTS: ${p.results}\nLEARNINGS: ${p.learnings}\n${fileText}`;
    const out = await jsonCall([{ role: "system", content: "You write honest, specific portfolio copy for an engineering student. Use ONLY facts in the text; never invent numbers, awards or tools. Respond with JSON only." }, { role: "user", content: `${src}\n\nReturn JSON: {"tagline":"max 12 words","summary":"3-4 sentence summary a recruiter would enjoy","resume_bullets":["3-4 bullets starting with strong action verbs"],"linkedin":"a short friendly post (max 90 words)"}` }]);
    const ai = { tagline: String(out.tagline || ""), summary: String(out.summary || ""), resume_bullets: (Array.isArray(out.resume_bullets) ? out.resume_bullets : []).map(String), linkedin: String(out.linkedin || "") };
    const l = Data.portfolio(); l.find((x) => x.id === id).ai = ai; Data.savePortfolio(l); showPfAI(ai, id);
  } catch (e) { toast(e.message, "danger", { ms: 7000 }); }
  btn.disabled = false; btn.textContent = "✨ AI summary";
}
