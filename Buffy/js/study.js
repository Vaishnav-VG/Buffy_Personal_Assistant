"use strict";
/* ============================================================
   Study materials — upload → read → AI notes (summary, bullets, formulas,
   mind map, flashcards) + pictures from your own material + ask-your-notes
   ============================================================ */
function parseJSONLoose(t) {
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}
async function jsonCall(messages, { signal } = {}) {
  let last = "";
  for (let i = 0; i < 2; i++) {
    const msgs = i ? [...messages, { role: "assistant", content: last }, { role: "user", content: "That was not valid JSON. Reply again with ONLY the JSON object." }] : messages;
    last = await Ollama.chat({ messages: msgs, format: "json", signal, options: { temperature: 0.3 } });
    const j = parseJSONLoose(last); if (j && typeof j === "object") return j;
  }
  throw new Error("The model didn't return valid JSON. A larger model (e.g. qwen2.5:7b) works better — pick it in Settings.");
}
const decodeXml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");

/* ---------------- file reading ---------------- */
const Extract = {
  async text(file, { figures = true, onProgress } = {}) {
    const name = file.name.toLowerCase(); let text = "", figs = [], warning = "";
    if (name.endsWith(".pdf")) {
      await loadScript("vendor/pdf.min.js"); pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise, pages = [], imgPages = [], O = pdfjsLib.OPS;
      for (let n = 1; n <= pdf.numPages; n++) {
        onProgress?.(`Reading page ${n} of ${pdf.numPages}`, n / pdf.numPages);
        const page = await pdf.getPage(n), tc = await page.getTextContent(); let t = "";
        for (const it of tc.items) t += it.str + (it.hasEOL ? "\n" : " ");
        pages.push(t.replace(/[ \t]+/g, " ").trim());
        if (figures && imgPages.length < 60) { const ops = await page.getOperatorList(); if (ops.fnArray.some((f) => f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintJpegXObject)) imgPages.push(n); }
      }
      text = pages.map((t, i) => `[Page ${i + 1}]\n${t}`).join("\n\n");
      if (text.replace(/\[Page \d+\]|\s/g, "").length < 150) warning = "This PDF has almost no selectable text (maybe scanned). Notes will be limited.";
      if (figures && imgPages.length) {
        const pick = imgPages.length > 12 ? Array.from({ length: 12 }, (_, i) => imgPages[Math.floor((i * imgPages.length) / 12)]) : imgPages;
        for (const n of pick) {
          onProgress?.(`Saving figure from page ${n}`, 1);
          const page = await pdf.getPage(n), v0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(1.6, 760 / v0.width) });
          const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
          await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
          const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.78));
          figs.push({ id: await Files.save(new File([blob], `page-${n}.jpg`, { type: "image/jpeg" })), label: `Page ${n}`, page: n });
        }
      }
    } else if (name.endsWith(".pptx") || name.endsWith(".docx")) {
      await loadScript("vendor/jszip.min.js"); const zip = await JSZip.loadAsync(await file.arrayBuffer()), isP = name.endsWith(".pptx");
      const num = (s) => +(s.match(/(\d+)\.xml$/)?.[1] || 0);
      if (isP) {
        const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
        for (let i = 0; i < slides.length; i++) {
          onProgress?.(`Reading slide ${i + 1} of ${slides.length}`, i / slides.length);
          const xml = await zip.file(slides[i]).async("string");
          const paras = xml.split("</a:p>").map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join("")).filter(Boolean).map(decodeXml);
          text += `[Slide ${i + 1}]\n${paras.join("\n")}\n\n`;
        }
      } else {
        const xml = await zip.file("word/document.xml").async("string");
        text = xml.split("</w:p>").map((p) => [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("")).filter(Boolean).map(decodeXml).join("\n");
      }
      if (figures) {
        const media = Object.keys(zip.files).filter((n) => new RegExp(`^${isP ? "ppt" : "word"}/media/.+\\.(png|jpe?g|gif|webp)$`, "i").test(n)).sort();
        const cands = []; for (const n of media.slice(0, 60)) { const b = await zip.file(n).async("blob"); if (b.size > 12000) cands.push([n, b]); }
        const pick = cands.length > 12 ? Array.from({ length: 12 }, (_, i) => cands[Math.floor((i * cands.length) / 12)]) : cands;
        for (const [n, b] of pick) { const ext = n.split(".").pop().toLowerCase(); figs.push({ id: await Files.save(new File([b], n.split("/").pop(), { type: "image/" + (ext === "jpg" ? "jpeg" : ext) })), label: n.split("/").pop() }); }
      }
    } else if (file.type.startsWith("image/")) {
      const vm = Data.settings().visionModel;
      figs.push({ id: await Files.save(file), label: "Uploaded image" });
      if (!vm) warning = "Image added to Visuals. To read text from photos, set a vision model (like llava) in Settings — or paste the text.";
      else {
        onProgress?.("Reading the image with " + vm, 0.5);
        const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });
        text = await Ollama.chat({ model: vm, messages: [{ role: "user", content: "Transcribe all text in this study-notes image exactly. Write equations in LaTeX. Briefly describe any diagram.", images: [b64] }] });
      }
    } else if (/\.(txt|md|csv|tex|py|c|cpp|ino|json)$/.test(name) || file.type.startsWith("text/")) text = await file.text();
    else throw new Error("I can read PDF, PPTX, DOCX, TXT/MD and images. “" + file.name + "” isn't one of those.");
    return { text: text.trim(), figures: figs, warning };
  },
};

/* ---------------- notes pipeline ---------------- */
function chunkText(t, size = 4200) {
  const out = []; let cur = "";
  for (const ln of t.split("\n")) { if (cur.length + ln.length > size && cur) { out.push(cur); cur = ""; } cur += ln + "\n"; }
  if (cur.trim()) out.push(cur); return out;
}
const S = (x) => (typeof x === "string" ? x : x == null ? "" : String(x)).trim();
const arrS = (a) => (Array.isArray(a) ? a.map((x) => S(typeof x === "object" ? Object.values(x).join(" ") : x)).filter(Boolean) : []);
const cleanTeX = (s) => S(s).replace(/^\$+|\$+$/g, "").replace(/^\\\[|\\\]$/g, "").replace(/^\\\(|\\\)$/g, "").trim();
function normMindmap(mm, title, concepts) {
  let branches = Array.isArray(mm?.branches) ? mm.branches.map((b) => ({ label: S(b.label || b.name || b.title), children: arrS(b.children || b.items).slice(0, 6) })).filter((b) => b.label) : [];
  if (!branches.length) branches = concepts.slice(0, 7).map((c) => ({ label: c.term, children: [c.meaning.slice(0, 70)] }));
  return { root: S(mm?.root) || title, branches: branches.slice(0, 8) };
}
let studyJob = null; /* {label, pct, abort} */
function setJob(label, pct, abort) {
  studyJob = label ? { label, pct: pct || 0, abort } : null;
  const pill = $("#jobPill"); if (pill) { pill.style.display = label ? "" : "none"; pill.innerHTML = label ? `<span class="spin"></span> ${esc(label)}` : ""; }
  const bar = $("#studyJobBar"); if (bar) { bar.style.display = label ? "" : "none"; bar.innerHTML = label ? `<div class="job-top"><span><span class="spin"></span> ${esc(label)}</span><button class="btn btn-ghost btn-sm" id="jobStop">Stop</button></div><div class="bar"><i style="width:${Math.round((pct || 0) * 100)}%"></i></div>` : ""; $("#jobStop") && ($("#jobStop").onclick = () => abort?.abort()); }
}
async function generateNotes(id) {
  const ml = Data.materials(), m = ml.find((x) => x.id === id); if (!m) return;
  if (!Ollama.base && !(await Ollama.detect())) throw new Error("Ollama isn't running. Start it (`ollama serve`) and pull a model (`ollama pull llama3.2`).");
  const text = (await DB.getBig("text:" + id)) || ""; if (text.length < 80) throw new Error("There isn't enough readable text in this file to summarise.");
  const ctl = new AbortController(); m.status = "working"; Data.saveMaterials(ml); if (currentView === "study") renderStudy();
  try {
    let chunks = chunkText(text), sampled = false; const MAX = 14;
    if (chunks.length > MAX) { sampled = true; chunks = Array.from({ length: MAX }, (_, i) => chunks[Math.floor((i * chunks.length) / MAX)]); }
    const acc = { kp: [], concepts: [], formulas: [], examples: [] }, seen = new Set();
    const add = (arr, v, key) => { const k = key.toLowerCase(); if (k && !seen.has(arr + k)) { seen.add(arr + k); acc[arr].push(v); } };
    for (let i = 0; i < chunks.length; i++) {
      setJob(`Reading section ${i + 1} of ${chunks.length} — ${m.title}`, i / (chunks.length + 1), ctl);
      let j = {};
      try {
        j = await jsonCall([{ role: "system", content: "You turn study material into clear, simple notes for an engineering student. Use ONLY the text provided. Respond with JSON only." },
          { role: "user", content: `Course/subject: ${m.subject || "general"}\n\nTEXT:\n${chunks[i]}\n\nReturn JSON: {"key_points":["up to 8 short, easy bullets (max 20 words each)"],"concepts":[{"term":"","meaning":"one plain-English sentence"}],"formulas":[{"name":"","latex":"valid LaTeX without $ signs","meaning":"what each symbol means"}],"examples":["up to 2 short worked-example summaries"]}. Use empty lists when the text has none.` }], { signal: ctl.signal });
      } catch (e) { if (e.name === "AbortError") throw e; }
      arrS(j.key_points).forEach((x) => add("kp", x, x));
      (Array.isArray(j.concepts) ? j.concepts : []).forEach((c) => { const t = S(c.term), mn = S(c.meaning); if (t && mn) add("concepts", { term: t, meaning: mn }, t); });
      (Array.isArray(j.formulas) ? j.formulas : []).forEach((f) => { const l = cleanTeX(f.latex || f.formula || f.expression); if (l) add("formulas", { name: S(f.name), latex: l, meaning: S(f.meaning || f.where) }, l); });
      arrS(j.examples).forEach((x) => add("examples", x, x));
    }
    setJob(`Building summary & mind map — ${m.title}`, chunks.length / (chunks.length + 1), ctl);
    const fin = await jsonCall([{ role: "system", content: "You are a study coach. Respond with JSON only." },
      { role: "user", content: `Course: ${m.subject || m.title}\nKEY POINTS:\n${acc.kp.slice(0, 70).map((x) => "- " + x.slice(0, 140)).join("\n")}\nCONCEPTS: ${acc.concepts.slice(0, 40).map((c) => c.term).join(", ")}\n\nReturn JSON: {"title":"short title","summary":"4-6 simple sentences giving the big picture","mindmap":{"root":"main topic","branches":[{"label":"branch (max 4 words)","children":["short leaf (max 8 words)"]}]},"flashcards":[{"q":"question","a":"short answer"}],"memory_tips":["3-5 mnemonics or tricks"],"exam_tips":["3-5 things examiners love to ask"]}. Mind map: 4-7 branches, 2-5 leaves each. 8-12 flashcards.` }], { signal: ctl.signal });
    const cards = (Array.isArray(fin.flashcards) ? fin.flashcards : []).map((c) => ({ q: S(c.q || c.question), a: S(c.a || c.answer) })).filter((c) => c.q && c.a);
    const l2 = Data.materials(), mm = l2.find((x) => x.id === id);
    mm.notes = { title: S(fin.title) || m.title, summary: S(fin.summary), keyPoints: acc.kp.slice(0, 90), concepts: acc.concepts.slice(0, 40), formulas: acc.formulas.slice(0, 40), examples: acc.examples.slice(0, 12), mindmap: normMindmap(fin.mindmap, m.title, acc.concepts), flashcards: cards, memoryTips: arrS(fin.memory_tips), examTips: arrS(fin.exam_tips), model: Ollama.model(), sampled, createdAt: Date.now() };
    mm.status = "notes"; Data.saveMaterials(l2); toast(`Study notes ready: ${m.title}`, "success");
  } catch (e) {
    const l2 = Data.materials(), mm = l2.find((x) => x.id === id); if (mm) { mm.status = "ready"; Data.saveMaterials(l2); }
    if (e.name === "AbortError") toast("Stopped.", "info"); else throw e;
  } finally { setJob(null); }
}

/* ---------------- mind map (SVG) ---------------- */
const MM_COL = ["#C77D1A", "#3F7CC0", "#4C9A5B", "#C25F6A", "#7B5CC0", "#2E9C99", "#A5683A", "#6C7A89"];
function mindmapSVG(mm) {
  const FS = 13, LH = 17, PX = 12, PY = 8, GAP = 9, CW = 7;
  const wrap = (s, max) => { const w = s.split(/\s+/), out = []; let cur = ""; w.forEach((x) => { if ((cur + " " + x).trim().length > max && cur) { out.push(cur); cur = x; } else cur = (cur + " " + x).trim(); }); if (cur) out.push(cur); return out; };
  const node = (label, max) => { const ls = wrap(label, max); return { ls, w: Math.max(...ls.map((l) => l.length)) * CW + PX * 2, h: ls.length * LH + PY * 2 }; };
  const root = node(mm.root, 18), br = mm.branches.map((b) => ({ ...node(b.label, 20), kids: b.children.map((c) => node(c, 30)) }));
  const w1 = Math.max(...br.map((b) => b.w), 60), w2 = Math.max(...br.flatMap((b) => b.kids.map((k) => k.w)), 60);
  const x0 = 10, x1 = x0 + root.w + 70, x2 = x1 + w1 + 60; let cy = 10;
  br.forEach((b) => {
    const kh = b.kids.length ? b.kids.reduce((s, k) => s + k.h + GAP, -GAP) : 0, bh = Math.max(kh, b.h), start = cy; let y = start + (bh - kh) / 2;
    b.kids.forEach((k) => { k.x = x2; k.y = y; y += k.h + GAP; }); b.x = x1; b.y = start + (bh - b.h) / 2; cy = start + bh + 20;
  });
  const H = Math.max(cy - 10, root.h + 20) + 10, W = x2 + w2 + 20; root.x = x0; root.y = H / 2 - root.h / 2;
  const curve = (a, b) => { const x = a.x + a.w, y = a.y + a.h / 2, X = b.x, Y = b.y + b.h / 2, m = (x + X) / 2; return `M${x} ${y} C${m} ${y} ${m} ${Y} ${X} ${Y}`; };
  const txt = (n, fill, bold) => n.ls.map((l, i) => `<text x="${n.x + PX}" y="${n.y + PY + LH * (i + 1) - 5}" fill="${fill}" font-size="${FS}" ${bold ? 'font-weight="700"' : ""}>${esc(l)}</text>`).join("");
  let g = "";
  br.forEach((b, i) => { const c = MM_COL[i % MM_COL.length]; g += `<path d="${curve(root, b)}" stroke="${c}" stroke-width="2.4" fill="none" opacity=".8"/>`; b.kids.forEach((k) => (g += `<path d="${curve(b, k)}" stroke="${c}" stroke-width="1.6" fill="none" opacity=".6"/>`)); });
  g += `<rect x="${root.x}" y="${root.y}" width="${root.w}" height="${root.h}" rx="14" fill="#1F3A2E"/>${txt(root, "#fff", true)}`;
  br.forEach((b, i) => { const c = MM_COL[i % MM_COL.length]; g += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="${c}"/>${txt(b, "#fff", true)}`; b.kids.forEach((k) => (g += `<rect x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" rx="10" fill="#fff" stroke="${c}" stroke-width="1.6"/>${txt(k, "#33291F")}`)); });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Nunito, Segoe UI, sans-serif"><rect width="100%" height="100%" fill="#FFFDF7"/>${g}</svg>`, W, H };
}
function downloadMindmapPNG(mm, name) {
  const { svg, W, H } = mindmapSVG(mm), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  img.onload = () => { const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; const x = c.getContext("2d"); x.scale(2, 2); x.drawImage(img, 0, 0); URL.revokeObjectURL(url); c.toBlob((b) => downloadBlob(b, name + "-mindmap.png")); };
  img.src = url;
}
async function loadKatex() {
  if (!document.getElementById("katexCss")) { const l = document.createElement("link"); l.id = "katexCss"; l.rel = "stylesheet"; l.href = "vendor/katex/katex.min.css"; document.head.appendChild(l); }
  await loadScript("vendor/katex/katex.min.js");
}
function notesToMarkdown(m) {
  const n = m.notes; let o = `# ${n.title}\n_${m.subject || ""}_\n\n## Summary\n${n.summary}\n\n## Key points\n${n.keyPoints.map((x) => "- " + x).join("\n")}\n\n`;
  if (n.concepts.length) o += `## Concepts\n${n.concepts.map((c) => `- **${c.term}** — ${c.meaning}`).join("\n")}\n\n`;
  if (n.formulas.length) o += `## Formulas\n${n.formulas.map((f) => `- ${f.name}: $$${f.latex}$$ ${f.meaning}`).join("\n")}\n\n`;
  o += `## Mind map\n- ${n.mindmap.root}\n${n.mindmap.branches.map((b) => `  - ${b.label}\n${b.children.map((c) => `    - ${c}`).join("\n")}`).join("\n")}\n\n`;
  if (n.flashcards.length) o += `## Flashcards\n${n.flashcards.map((c) => `**Q:** ${c.q}\n**A:** ${c.a}\n`).join("\n")}\n`;
  if (n.examTips.length) o += `## Exam tips\n${n.examTips.map((x) => "- " + x).join("\n")}\n`;
  return o;
}

/* ---------------- study view ---------------- */
let studyFilter = "", studyOpen = null, studyTab = "summary"; const studyChats = {};
function subjectsList() { return [...new Set([...Data.materials().map((m) => m.subject), ...Data.exams().map((e) => e.subject)].filter(Boolean))]; }
function renderStudy() {
  if (studyOpen && Data.materials().some((m) => m.id === studyOpen)) return renderStudyDetail();
  studyOpen = null;
  const el = $("#view-study"), all = Data.materials(), subs = [...new Set(all.map((m) => m.subject).filter(Boolean))];
  const list = all.filter((m) => !studyFilter || (m.subject || "").toLowerCase() === studyFilter.toLowerCase()).sort((a, b) => b.addedAt - a.addedAt);
  el.innerHTML = `
    <div class="view-head"><div><h2>📚 Study room</h2><p class="muted">Drop in slides, PDFs or notes — Buffy reads them and builds bullets, formulas, a mind map, flashcards and pulls out the pictures.</p></div>
      <div class="btn-row"><button class="btn btn-secondary" id="stPaste">📋 Paste text</button><label class="btn btn-primary file-btn">+ Upload material<input type="file" id="stFile" multiple hidden accept=".pdf,.pptx,.docx,.txt,.md,.csv,image/*"></label></div></div>
    <div id="studyJobBar" class="card job-bar" style="display:none"></div>
    <div class="drop-zone" id="stDrop"><div class="kaomoji">${bear("wow")}</div><b>Drop files here</b><span class="muted small">PDF · PowerPoint · Word · text · images — nothing leaves your computer</span></div>
    ${subs.length ? `<div class="tag-row" style="margin:14px 0"><button class="chip-btn ${!studyFilter ? "active" : ""}" data-s="">All</button>${subs.map((s) => `<button class="chip-btn ${studyFilter === s ? "active" : ""}" data-s="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
    <div class="card-grid">${list.map((m) => `<div class="card mat-card" data-id="${m.id}"><div class="card-top"><span class="chip">${esc(m.subject || "No subject")}</span><span class="status-pill st-${m.status}">${{ reading: "reading…", ready: "text ready", working: "studying…", notes: "notes ready ✓", empty: "no text", error: "error" }[m.status] || m.status}</span></div>
      <h4>${esc(m.title)}</h4><p class="muted small">${esc(m.kind.toUpperCase())} · ${new Date(m.addedAt).toLocaleDateString()}${m.notes ? ` · ${m.notes.keyPoints.length} points · ${m.notes.formulas.length} formulas` : ""}</p>${m.warning ? `<p class="small warn">${esc(m.warning)}</p>` : ""}</div>`).join("") || emptyState("No study material yet", "Upload your first PDF or slide deck to get started.", "sleepy")}</div>`;
  setJob(studyJob?.label, studyJob?.pct, studyJob?.abort);
  $("#stFile").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) askUploadInfo(f); };
  $("#stPaste").onclick = openPasteModal;
  const dz = $("#stDrop"); ["dragover", "dragenter"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("over"); })); ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove("over")));
  dz.addEventListener("drop", (e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) askUploadInfo(f); });
  $$("[data-s]", el).forEach((b) => (b.onclick = () => { studyFilter = b.dataset.s; renderStudy(); }));
  $$(".mat-card", el).forEach((c) => (c.onclick = () => { studyOpen = c.dataset.id; studyTab = "summary"; renderStudy(); window.scrollTo(0, 0); }));
}
function askUploadInfo(files) {
  openModal({
    title: `Add ${files.length} file${files.length > 1 ? "s" : ""}`, submitLabel: "Start",
    fields: [{ key: "subject", label: "Subject", list: "subjList", placeholder: "e.g. Design of Machine Elements" }, { key: "gen", label: "After reading", type: "select", options: [{ value: "yes", label: "Generate study notes now (needs Ollama)" }, { value: "no", label: "Just store the file — I'll generate later" }] }],
    initial: { subject: studyFilter, gen: "yes" },
    extra: `<datalist id="subjList">${subjectsList().map((s) => `<option value="${esc(s)}">`).join("")}</datalist><p class="muted small">${files.map((f) => esc(f.name)).join(", ")}</p>`,
    onSubmit: (d) => { studyFilter = d.subject || studyFilter; processFiles(files, d.subject, d.gen === "yes"); },
  });
}
function openPasteModal() {
  openModal({
    title: "Paste study text", wide: true, submitLabel: "Add",
    fields: [{ key: "title", label: "Title", required: true }, { key: "subject", label: "Subject", list: "subjList" }, { key: "text", label: "Text", type: "textarea", rows: 10, required: true }],
    extra: `<datalist id="subjList">${subjectsList().map((s) => `<option value="${esc(s)}">`).join("")}</datalist>`,
    onSubmit: async (d) => {
      const m = { id: uid(), title: d.title, subject: d.subject, kind: "text", fileId: "", status: "ready", addedAt: Date.now() };
      await DB.setBig("text:" + m.id, d.text); const l = Data.materials(); l.unshift(m); Data.saveMaterials(l); studyOpen = m.id; rerender();
    },
  });
}
async function processFiles(files, subject, gen) {
  for (const f of files) {
    const m = { id: uid(), title: f.name.replace(/\.[^.]+$/, ""), subject, kind: (f.name.split(".").pop() || "file").toLowerCase(), fileId: "", figures: [], status: "reading", addedAt: Date.now() };
    let l = Data.materials(); l.unshift(m); Data.saveMaterials(l); if (currentView === "study" && !studyOpen) renderStudy();
    try {
      m.fileId = await Files.save(f);
      const r = await Extract.text(f, { onProgress: (lab, p) => setJob(`${lab} — ${m.title}`, p) });
      await DB.setBig("text:" + m.id, r.text); m.figures = r.figures; m.warning = r.warning; m.status = r.text.length > 80 ? "ready" : "empty";
    } catch (e) { m.status = "error"; m.warning = e.message; toast(e.message, "danger", { ms: 7000 }); }
    setJob(null); l = Data.materials(); const i = l.findIndex((x) => x.id === m.id); if (i >= 0) l[i] = m; Data.saveMaterials(l); if (currentView === "study" && !studyOpen) renderStudy();
    if (gen && m.status === "ready") { try { await generateNotes(m.id); } catch (e) { toast(e.message, "danger", { ms: 9000 }); } if (currentView === "study") renderStudy(); }
  }
}

function renderStudyDetail() {
  const el = $("#view-study"), m = Data.materials().find((x) => x.id === studyOpen), n = m.notes;
  const tabs = [["summary", "🧠 Summary"], ["points", "✅ Key points"], ["formulas", "➗ Formulas"], ["mindmap", "🗺️ Mind map"], ["visuals", "🖼️ Pictures"], ["cards", "🃏 Flashcards"], ["ask", "💬 Ask"]];
  el.innerHTML = `
    <div class="view-head"><div><button class="btn btn-ghost btn-sm" id="stBack">← Study room</button><h2 style="margin-top:8px">${esc(n?.title || m.title)}</h2><p class="muted">${esc(m.subject || "No subject")} · ${esc(m.kind.toUpperCase())}${n ? ` · made with ${esc(n.model || "Ollama")}` : ""}${n?.sampled ? " · long file: sampled evenly" : ""}</p></div>
      <div class="btn-row"><button class="btn btn-secondary btn-sm" id="stGen">${n ? "↻ Regenerate" : "✨ Generate notes"}</button>${n ? `<button class="btn btn-secondary btn-sm" id="stMd">⬇ Notes (.md)</button>` : ""}${m.fileId ? `<button class="btn btn-secondary btn-sm" id="stOrig">Original</button>` : ""}<button class="btn btn-danger btn-sm" id="stDel">🗑</button></div></div>
    <div id="studyJobBar" class="card job-bar" style="display:none"></div>
    ${m.warning ? `<div class="banner">${esc(m.warning)}</div>` : ""}
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${studyTab === k ? "active" : ""}" data-t="${k}">${l}</button>`).join("")}</div>
    <div id="stBody"></div>`;
  setJob(studyJob?.label, studyJob?.pct, studyJob?.abort);
  $("#stBack").onclick = () => { studyOpen = null; renderStudy(); };
  $("#stGen").onclick = async () => { try { await generateNotes(m.id); } catch (e) { toast(e.message, "danger", { ms: 9000 }); } if (currentView === "study") renderStudy(); };
  $("#stMd") && ($("#stMd").onclick = () => downloadBlob(new Blob([notesToMarkdown(m)], { type: "text/markdown" }), m.title + "-notes.md"));
  $("#stOrig") && ($("#stOrig").onclick = () => Files.open(m.fileId));
  $("#stDel").onclick = async () => {
    if (!confirm(`Delete “${m.title}” and its notes?`)) return;
    for (const id of [m.fileId, ...(m.figures || []).map((f) => f.id)].filter(Boolean)) await Files.remove(id);
    await DB.delBig("text:" + m.id); Data.saveMaterials(Data.materials().filter((x) => x.id !== m.id)); studyOpen = null; renderStudy();
  };
  $$(".tab", el).forEach((b) => (b.onclick = () => { studyTab = b.dataset.t; $$(".tab", el).forEach((x) => x.classList.toggle("active", x === b)); drawStudyTab(m); }));
  drawStudyTab(m);
}
function drawStudyTab(m) {
  const body = $("#stBody"), n = m.notes;
  if (studyTab !== "ask" && !n) { body.innerHTML = `<div class="card">${emptyState(m.status === "working" ? "Buffy is studying this…" : "No notes yet", m.status === "ready" ? "Press “Generate notes” above — I'll build bullets, formulas, a mind map and flashcards." : "Text is still being read or couldn't be extracted.", "wow")}</div>`; return; }
  if (studyTab === "summary") body.innerHTML = `<div class="card"><h3>The big picture</h3><div class="md"><p>${esc(n.summary)}</p></div></div>
    ${n.concepts.length ? `<div class="card"><h3>Key concepts</h3><div class="concept-grid">${n.concepts.map((c) => `<div class="concept"><b>${esc(c.term)}</b><p>${esc(c.meaning)}</p></div>`).join("")}</div></div>` : ""}
    <div class="grid-2">${n.memoryTips.length ? `<div class="card"><h3>🪄 Memory tricks</h3><ul class="md-ul">${n.memoryTips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}${n.examTips.length ? `<div class="card"><h3>🎯 Likely exam angles</h3><ul class="md-ul">${n.examTips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}</div>
    ${n.examples.length ? `<div class="card"><h3>Worked examples</h3><ul class="md-ul">${n.examples.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}`;
  else if (studyTab === "points") body.innerHTML = `<div class="card"><h3>Easy bullets</h3><ul class="md-ul big">${n.keyPoints.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  else if (studyTab === "formulas") {
    body.innerHTML = `<div class="card"><h3>Formulas</h3>${n.formulas.length ? n.formulas.map((f, i) => `<div class="formula"><div class="fx" id="fx${i}"></div><div><b>${esc(f.name)}</b><div class="muted small">${esc(f.meaning)}</div></div></div>`).join("") : `<p class="muted">No formulas were found in this material.</p>`}</div>`;
    loadKatex().then(() => n.formulas.forEach((f, i) => { try { katex.render(f.latex, $("#fx" + i), { displayMode: true, throwOnError: false }); } catch { $("#fx" + i).textContent = f.latex; } })).catch(() => n.formulas.forEach((f, i) => ($("#fx" + i).innerHTML = `<code>${esc(f.latex)}</code>`)));
  } else if (studyTab === "mindmap") {
    const { svg } = mindmapSVG(n.mindmap);
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Mind map</h3><div class="btn-row"><button class="btn btn-secondary btn-sm" id="mmPng">⬇ PNG</button><button class="btn btn-secondary btn-sm" id="mmSvg">⬇ SVG</button></div></div><div class="mm-wrap">${svg}</div></div>`;
    $("#mmPng").onclick = () => downloadMindmapPNG(n.mindmap, m.title); $("#mmSvg").onclick = () => downloadBlob(new Blob([svg], { type: "image/svg+xml" }), m.title + "-mindmap.svg");
  } else if (studyTab === "visuals") {
    const f = m.figures || [];
    body.innerHTML = `<div class="card"><h3>Pictures from your material</h3><p class="muted small">Pages and slides that contain images or diagrams, pulled straight from your file.</p>${f.length ? `<div class="gallery">${f.map((x) => `<figure><img data-blob="${x.id}" data-lb="${x.id}" alt=""><figcaption class="small muted">${esc(x.label)}</figcaption></figure>`).join("")}</div>` : `<p class="muted">No embedded images were found. (Diagrams drawn as vector lines aren't detected — open the original to see them.)</p>`}</div>`;
    Files.hydrate(body); $$("[data-lb]", body).forEach((im) => (im.onclick = () => openLightbox(f.map((x) => x.id), f.findIndex((x) => x.id === im.dataset.lb))));
  } else if (studyTab === "cards") {
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Flashcards</h3><span class="muted small">tap a card to flip</span></div><div class="flash-grid">${n.flashcards.map((c) => `<div class="flip"><div class="flip-in"><div class="front">${esc(c.q)}</div><div class="back">${esc(c.a)}</div></div></div>`).join("") || `<p class="muted">No flashcards generated.</p>`}</div></div>`;
    $$(".flip", body).forEach((c) => (c.onclick = () => c.classList.toggle("flipped")));
  } else if (studyTab === "ask") drawAsk(m, body);
}
function drawAsk(m, body) {
  const hist = (studyChats[m.id] = studyChats[m.id] || []);
  body.innerHTML = `<div class="card chat-card"><div class="chat-log" id="askLog">${hist.length ? hist.map(chatBubbleHtml).join("") : chatBubbleHtml({ role: "assistant", content: `Ask me anything about **${m.title}**. I'll look through the material for the answer. ${bear()}` })}</div>
    <form class="chat-input-row" id="askForm"><textarea id="askIn" rows="1" placeholder="e.g. Explain the Goodman line in simple words"></textarea><button class="btn btn-primary">Ask</button></form></div>`;
  const log = $("#askLog"); log.scrollTop = log.scrollHeight;
  $("#askIn").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#askForm").requestSubmit(); } };
  $("#askForm").onsubmit = async (e) => {
    e.preventDefault(); const q = $("#askIn").value.trim(); if (!q) return; $("#askIn").value = "";
    hist.push({ role: "user", content: q }); log.insertAdjacentHTML("beforeend", chatBubbleHtml({ role: "user", content: q }) + chatBubbleHtml({ role: "assistant", content: "…" })); log.scrollTop = log.scrollHeight;
    const bub = $$(".msg-assistant .md", log).pop(); let reply = "";
    try {
      const ex = await materialExcerpts(q, m.id), summary = m.notes ? `NOTES SUMMARY: ${m.notes.summary}\nKEY POINTS: ${m.notes.keyPoints.slice(0, 25).join(" | ")}` : "";
      reply = await Ollama.chat({ stream: true, onToken: (t) => { bub.innerHTML = md(t); log.scrollTop = log.scrollHeight; }, messages: [{ role: "system", content: `You are Buffy 🐻, a patient tutor. Answer the student's question using the study-material excerpts below. If the answer isn't in them, say so, then answer from general knowledge and mark that clearly. Explain simply, use short steps and examples; write formulas in plain text or LaTeX.\n\n${summary}\n\nEXCERPTS:\n${ex.join("\n---\n") || "(no close match found)"}` }, ...hist.slice(-8).map((x) => ({ role: x.role, content: x.content }))] });
    } catch (err) { reply = `I couldn't reach Ollama: ${err.message}`; bub.innerHTML = md(reply); }
    hist.push({ role: "assistant", content: reply });
  };
}
