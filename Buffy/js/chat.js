"use strict";
/* ============================================================
   Ollama client + Chat with Buffy
   ============================================================ */
const Ollama = {
  base: null, models: [],
  async detect() {
    const s = Data.settings();
    const cands = [s.ollamaUrl, location.protocol.startsWith("http") ? "/ollama" : null, "http://localhost:11434", "http://127.0.0.1:11434"].filter(Boolean);
    for (const c of cands) {
      try {
        const base = c.replace(/\/$/, "");
        const r = await fetch(base + "/api/tags", { signal: AbortSignal.timeout(2500) });
        if (!r.ok) continue;
        const j = await r.json();
        this.base = base; this.models = (j.models || []).map((m) => m.name); return true;
      } catch {}
    }
    this.base = null; this.models = []; return false;
  },
  model() {
    const s = Data.settings();
    if (s.model && this.models.includes(s.model)) return s.model;
    return this.models.find((m) => !/embed|llava|vision|moondream/i.test(m)) || this.models[0] || "";
  },
  async chat({ messages, model, format, stream = false, onToken, signal, options = {} }) {
    if (!this.base && !(await this.detect())) throw new Error("Ollama isn't reachable. Start it with `ollama serve`.");
    const m = model || this.model();
    if (!m) throw new Error("No Ollama model found. Run `ollama pull llama3.2` first.");
    const r = await fetch(this.base + "/api/chat", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: m, messages, stream, ...(format ? { format } : {}), options: { num_ctx: 8192, temperature: 0.5, ...options } }),
    });
    if (!r.ok) { let t = ""; try { t = (await r.json()).error || ""; } catch {} throw new Error(t || `Ollama error ${r.status}`); }
    if (!stream) { const j = await r.json(); return j.message?.content || ""; }
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = "", full = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); const parts = buf.split("\n"); buf = parts.pop();
      for (const ln of parts) {
        if (!ln.trim()) continue;
        try { const j = JSON.parse(ln); if (j.error) throw new Error(j.error); if (j.message?.content) { full += j.message.content; onToken?.(full); } } catch (e) { if (e.message && !(e instanceof SyntaxError)) throw e; }
      }
    }
    return full;
  },
};

const PERSONA = `You are Buffy 🐻, a warm, clever study companion and planner living inside a college student's organizer app. You act like a friendly ChatGPT-style assistant who also knows the student's real data (given below).
Rules:
- Ground answers in the data. Never invent tasks, deadlines, grades or free time. If something is missing, say so and suggest adding it in the app.
- When asked to plan, produce a time-blocked schedule using only the FREE SLOTS, most urgent first (overdue, exams within a week, deadlines), include short breaks, and say why in a few words.
- Proactively analyse what the student is working on and suggest concrete skills to learn next (for example PCB design in KiCad or PLC programming for electronics work, ROS2/Nav2 for robotics, FEA workflow for mechanical design). Tie each suggestion to a specific project, task or exam and give a tiny first step.
- For general questions (concepts, maths, code, career) answer like an excellent tutor: correct, step by step, with examples. Use markdown with short paragraphs and bullet lists.
- Be encouraging and human. If they sound stressed, acknowledge it first, then make the next step very small. Use at most one emoji or kaomoji per reply.
- Keep replies focused. Ask at most one clarifying question.`;

const CHIPS = [
  ["🗓️ Plan my day", "Plan my day for today using my free slots, tasks, exams and projects. Explain the order briefly."],
  ["🎯 What should I learn next?", "Look at my projects, tasks and exams. What skills should I learn next, and what is a tiny first step for each?"],
  ["📚 Am I ready for exams?", "Check my exams and prep progress. Where am I at risk and how should I split my revision this week?"],
  ["🧩 What should I focus on?", "Which project or task deserves my attention right now and why?"],
  ["😮‍💨 I'm overwhelmed", "I'm feeling overwhelmed with everything. Help me calm down and pick just the next small step."],
];

let chatBusy = false, chatAbort = null;

async function renderChat() {
  const el = $("#view-chat");
  el.innerHTML = `
    <div class="view-head"><div><h2>💬 Chat with Buffy</h2><p class="muted">Your companion who knows your projects, tasks, exams and study notes.</p></div>
      <div class="btn-row"><button class="btn btn-ghost" id="chatNew">🧹 New chat</button></div></div>
    <div class="card chat-card">
      <div class="chat-top"><span class="pill" id="ollamaStatus">checking Ollama…</span><select id="chatModel" class="mini-select" title="Model"></select><button class="icon-btn" id="chatRecheck" title="Re-check connection">↻</button></div>
      <div id="chatBanner"></div>
      <div class="chat-log" id="chatLog"></div>
      <div class="chips" id="chatChips">${CHIPS.map((c, i) => `<button class="chip-btn" data-i="${i}">${c[0]}</button>`).join("")}</div>
      <form class="chat-input-row" id="chatForm"><textarea id="chatInput" rows="1" placeholder="Ask anything — your plan, a concept, what to learn next…"></textarea><button class="btn btn-primary" id="chatSend" type="submit">Send</button></form>
    </div>`;
  drawChatLog();
  $("#chatChips").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b && !chatBusy) sendChat(CHIPS[b.dataset.i][1]); };
  $("#chatNew").onclick = () => { if (chatBusy) return; Data.saveChat([]); drawChatLog(); };
  $("#chatRecheck").onclick = () => refreshOllamaStatus(true);
  $("#chatModel").onchange = (e) => { const s = Data.settings(); s.model = e.target.value; Data.saveSettings(s); };
  const input = $("#chatInput");
  input.oninput = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 140) + "px"; };
  input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chatForm").requestSubmit(); } };
  $("#chatForm").onsubmit = (e) => { e.preventDefault(); if (chatBusy) { chatAbort?.abort(); return; } const t = input.value.trim(); if (!t) return; input.value = ""; input.style.height = "auto"; sendChat(t); };
  refreshOllamaStatus(false);
}
async function refreshOllamaStatus(force) {
  const pill = $("#ollamaStatus"); if (!pill) return;
  if (force || !Ollama.base) { pill.textContent = "checking Ollama…"; pill.className = "pill"; await Ollama.detect(); }
  const sel = $("#chatModel"), banner = $("#chatBanner"); if (!sel) return;
  if (Ollama.base && Ollama.models.length) {
    pill.textContent = "● Ollama connected"; pill.className = "pill pill-ok";
    sel.innerHTML = Ollama.models.map((m) => `<option ${m === Ollama.model() ? "selected" : ""}>${esc(m)}</option>`).join(""); sel.style.display = ""; banner.innerHTML = "";
  } else {
    pill.textContent = Ollama.base ? "● No models installed" : "● Ollama not found"; pill.className = "pill pill-bad"; sel.style.display = "none";
    banner.innerHTML = `<div class="banner">${Ollama.base ? "Ollama is running but has no models. In a terminal run <code>ollama pull llama3.2</code>." : "I can't reach Ollama, so I'm answering with my built-in (simpler) brain. To get ChatGPT-style answers: install <b>Ollama</b>, run <code>ollama pull llama3.2</code> and keep <code>ollama serve</code> running, then press ↻."}</div>`;
  }
}
function chatBubbleHtml(m) {
  return `<div class="msg msg-${m.role}"><div class="avatar">${m.role === "user" ? "🙂" : "🐻"}</div><div class="bubble"><div class="md">${m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : md(m.content)}</div>${m.role === "assistant" ? `<button class="copy-btn" title="Copy">⧉</button>` : ""}</div></div>`;
}
function drawChatLog() {
  const log = $("#chatLog"); if (!log) return;
  const h = Data.chat();
  log.innerHTML = h.length ? h.map(chatBubbleHtml).join("") : chatBubbleHtml({ role: "assistant", content: `Hi${Data.settings().name ? " " + Data.settings().name : ""}! ${bear()} I'm Buffy. I can see your projects, tasks, exams, timetable and study notes — ask me to plan your day, explain a topic, or tell me how you're feeling.` });
  log.onclick = (e) => { const b = e.target.closest(".copy-btn"); if (b) { navigator.clipboard?.writeText(b.parentElement.querySelector(".md").innerText); toast("Copied", "success"); } };
  log.scrollTop = log.scrollHeight;
}
async function askBuffy(text) { showView("chat"); setTimeout(() => sendChat(text), 60); }

async function sendChat(text) {
  if (chatBusy) return;
  chatBusy = true;
  const hist = Data.chat(); hist.push({ role: "user", content: text, ts: Date.now() }); Data.saveChat(hist);
  const log = $("#chatLog"); if (log) { drawChatLog(); log.insertAdjacentHTML("beforeend", chatBubbleHtml({ role: "assistant", content: "…" })); log.scrollTop = log.scrollHeight; }
  const bubble = log ? $$(".msg-assistant .md", log).pop() : null, send = $("#chatSend");
  if (send) send.textContent = "Stop";
  let reply = "";
  try {
    if (!Ollama.base) await Ollama.detect();
    if (!Ollama.base || !Ollama.model()) throw Object.assign(new Error("offline"), { offline: true });
    let ctx = buildContext();
    if (/plan|schedule|today|tonight|timetable|study session/i.test(text)) ctx += "\n\nDRAFT PLAN (computed by the app from free slots — refine and explain it, don't contradict the times):\n" + planAsText();
    const ex = await materialExcerpts(text); if (ex.length) ctx += "\n\nRELEVANT EXCERPTS FROM THEIR STUDY MATERIAL:\n" + ex.join("\n---\n");
    const msgs = [{ role: "system", content: PERSONA + "\n\n=== STUDENT DATA ===\n" + ctx }, ...Data.chat().slice(-12).map((m) => ({ role: m.role, content: m.content }))];
    chatAbort = new AbortController();
    reply = await Ollama.chat({ messages: msgs, stream: true, signal: chatAbort.signal, onToken: (t) => { if (bubble) { bubble.innerHTML = md(t); log.scrollTop = log.scrollHeight; } } });
  } catch (e) {
    if (e.name === "AbortError") reply = bubble?.innerText?.replace(/…$/, "") + "\n\n_(stopped)_";
    else if (e.offline) { reply = localReply(text); refreshOllamaStatus(false); }
    else reply = `I hit a snag talking to Ollama: ${e.message}\n\nHere's my simpler answer instead:\n\n` + localReply(text);
    if (bubble) bubble.innerHTML = md(reply);
  }
  const h2 = Data.chat(); h2.push({ role: "assistant", content: reply || "…", ts: Date.now() }); Data.saveChat(h2);
  chatBusy = false; chatAbort = null; const s2 = $("#chatSend"); if (s2) s2.textContent = "Send";
  if (log) { drawChatLog(); }
}

/* built-in fallback when Ollama isn't running */
function localReply(raw) {
  const q = raw.toLowerCase(), s = Data.settings();
  const tasks = Data.tasks().filter((t) => t.status !== "done"), exams = Data.exams().filter((e) => e.status !== "appeared");
  if (/plan|schedule|today/.test(q)) return `Here's a plan for today:\n\n${planAsText()}`;
  if (/learn|skill|upskill|next/.test(q)) {
    const d = analyzeWorkload(); if (!d.length) return "Add some projects or tasks and I'll suggest skills that fit them.";
    return d.map((x) => `### ${x.icon} ${x.name}\nBecause of: ${x.evidence.slice(0, 3).join(", ")}\n${x.skills.slice(0, 3).map((k) => "- " + k).join("\n")}`).join("\n\n");
  }
  if (/overwhelm|stress|tired|anxious|sad|burn/.test(q)) { const f = buildPlan().plan.find((p) => p.kind !== "break"); return `That's a lot to carry, and it's okay to feel that way. Let's shrink it. ${bear("love")}\n\nJust one thing: **${f ? f.label : "take a 10-minute walk"}**. Set a 25-minute timer, nothing else. Then tell me how it went.`; }
  if (/exam/.test(q)) { const up = exams.filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)); return up.length ? up.slice(0, 4).map((e) => `- **${e.subject}** — ${fmtDate(e.date)} (${daysUntil(e.date)}d), prep ${e.prep || 0}%`).join("\n") : "No upcoming exams on the calendar."; }
  if (/overdue/.test(q)) { const o = tasks.filter((t) => t.due && t.due < todayStr()); return o.length ? "Overdue:\n" + o.map((t) => `- ${t.title} (${fmtDate(t.due)})`).join("\n") : "Nothing overdue 🎉"; }
  if (/project/.test(q)) { const p = Data.projects().filter((x) => x.status !== "done"); return p.length ? p.map((x) => `- **${x.name}** — ${x.status}, ${x.progress || 0}%`).join("\n") : "No projects in progress."; }
  if (/\b(hi|hello|hey)\b/.test(q)) return `Hey${s.name ? " " + s.name : ""}! ${bear()} What are we tackling today?`;
  return `I can answer questions about your plan, projects, exams and skills right now. For open-ended, ChatGPT-style help, start Ollama (see the banner above) and ask me again. ${bear()}`;
}
