/* ==========================================================
   Echo Minutes — App Logic
   Features: Tab switching, Generate summary, Typewriter,
             AI Chat, Automation Canvas, Reports
   ========================================================== */

// ── State ────────────────────────────────────────────────
let currentReport  = null;
let chatSessionId  = null;
let currentTranscript = "";

// ── Helpers ──────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

function setStatus(msg, type = "") {
  const pill  = $("statusPill");
  const label = pill.querySelector(".status-label");
  label.textContent = msg;
  pill.className = "status-pill" + (type ? " " + type : "");
}

function setInputStatus(msg) {
  $("statusMsg").textContent = msg;
}

// ── Sample Transcript ─────────────────────────────────────
const SAMPLE_TRANSCRIPT = `Product Sync — July 21 2026

Attendees: Alice (PM), Bob (Engineering), Carol (Design), Dan (QA)

Alice: Let's kick off. First agenda item — the new onboarding flow redesign.
Carol: I finished the high-fidelity mockups yesterday. Ready for dev review.
Bob: I can start implementation next Monday. I need the design tokens exported to Figma by Friday.
Carol: Done, I'll export them today.
Alice: Perfect. Bob, can you target a dev-complete by July 31?
Bob: Yes, that works.
Alice: Second item — the mobile crash bug that Dan flagged.
Dan: We're seeing a 4% crash rate on Android 13 when the user taps the notification while the app is backgrounded.
Bob: I think it's a null pointer in the notification handler. Let me investigate and aim to fix it by July 24.
Alice: Great. Dan, can you write a regression test for that once Bob's fix is in?
Dan: Sure, will do by July 25.
Alice: Last item — Q3 roadmap sign-off. We still have an open question about whether we should prioritize the AI search feature or the analytics dashboard.
Carol: The UX research showed users want better search more than dashboards.
Bob: Search will also take longer to build — roughly 6 weeks vs 3 for dashboards.
Alice: Let me check with leadership on budget constraints. I'll confirm the priority by end of this week.

Summary: Onboarding flow redesign is on track. Mobile crash fix targeted for July 24. Q3 roadmap priority still to be decided by Alice.`;

$("sampleBtn").addEventListener("click", () => {
  $("transcript").value = SAMPLE_TRANSCRIPT;
  setInputStatus("Sample transcript loaded. Click Generate Summary to continue.");
});

// ── Tab Switching ─────────────────────────────────────────
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.remove("active");
      b.setAttribute("aria-selected", "false");
    });
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    btn.setAttribute("aria-selected", "true");
    const tabId = btn.dataset.tab;
    $(tabId).classList.add("active");
    if (tabId === "reports") loadReports();
  });
});

// ── Generate Summary ──────────────────────────────────────
$("generateBtn").addEventListener("click", async () => {
  const transcript = $("transcript").value.trim();
  if (!transcript) {
    setInputStatus("Please paste a transcript first.");
    return;
  }

  currentTranscript = transcript;
  const btn = $("generateBtn");
  const label = $("generateBtnLabel");
  btn.disabled = true;
  label.textContent = "Analyzing…";
  setStatus("Analyzing…", "loading");
  setInputStatus("Claude is processing your transcript…");

  try {
    const res  = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript }),
    });
    const data = await res.json();

    if (data.error) {
      setInputStatus("Error: " + data.error);
      setStatus("Error", "error");
      return;
    }

    currentReport = data;
    renderReport(data);
    setStatus("Done", "success");
    setInputStatus("✓ Analysis complete — switch tabs to explore results.");

    // Show quick stats
    $("statActions").textContent   = (data.action_items || []).length;
    $("statQuestions").textContent = (data.open_questions || []).length;
    $("quickStats").style.display  = "grid";

    // Auto-switch to summary tab
    document.querySelector("[data-tab='summary']").click();

  } catch (e) {
    setInputStatus("Request failed: " + e.message);
    setStatus("Error", "error");
  } finally {
    btn.disabled = false;
    label.textContent = "Generate Summary";
  }
});

// ── Render Report ─────────────────────────────────────────
function renderReport(report) {
  // ── Summary Tab ──
  $("summaryEmpty").style.display   = "none";
  $("summaryContent").style.display = "block";

  $("reportTitle").textContent = report.title || "Untitled meeting";

  // Typewriter animation for summary text
  typewriterEffect($("summaryText"), report.summary || "", 18);

  const oq = $("openQuestions");
  oq.innerHTML = "";
  const questions = report.open_questions || [];
  if (questions.length) {
    $("openQuestionsSection").style.display = "block";
    questions.forEach((q) => {
      const li = document.createElement("li");
      li.textContent = q;
      oq.appendChild(li);
    });
  } else {
    $("openQuestionsSection").style.display = "none";
  }

  // ── Action Items Tab ──
  $("actionsEmpty").style.display   = "none";
  $("actionsContent").style.display = "block";

  const body = $("actionItemsBody");
  body.innerHTML = "";
  (report.action_items || []).forEach((item) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${item.task}</td>
      <td><span class="owner-badge">${item.owner}</span></td>
      <td><span class="deadline-badge">📅 ${item.deadline}</span></td>
    `;
    body.appendChild(tr);
  });
}

// ── Typewriter Effect ─────────────────────────────────────
function typewriterEffect(el, text, speed = 20) {
  el.textContent = "";
  el.classList.add("typewriter");
  let i = 0;
  const timer = setInterval(() => {
    el.textContent += text[i] || "";
    i++;
    if (i >= text.length) {
      clearInterval(timer);
      el.classList.remove("typewriter");
    }
  }, speed);
}

// ── Voice Briefing ────────────────────────────────────────
$("voiceBtn").addEventListener("click", async () => {
  if (!currentReport) return;
  const player = $("audioPlayer");
  $("voiceBtn").disabled = true;
  $("voiceBtn").textContent = "Loading audio…";
  try {
    const res  = await fetch("/api/voice-briefing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: currentReport.summary }),
    });
    const data = await res.json();
    if (data.error) {
      alert("Voice briefing: " + data.error);
      return;
    }
    player.src = `data:${data.mime};base64,${data.audio_base64}`;
    player.style.display = "block";
    player.play();
  } catch (e) {
    alert("Request failed: " + e.message);
  } finally {
    $("voiceBtn").disabled = false;
    $("voiceBtn").innerHTML = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 1v12M4 3v8M1 5v4M10 3v8M13 5v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg> Play Voice Briefing`;
  }
});

// ── Send to Automation ────────────────────────────────────
$("sendAutomationBtn").addEventListener("click", async () => {
  const statusEl = $("automationStatus");
  if (!currentReport) {
    statusEl.textContent = "Generate a summary first.";
    return;
  }
  statusEl.textContent = "Triggering automation…";
  try {
    const res  = await fetch("/api/send-to-automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: currentReport.id }),
    });
    const data = await res.json();
    if (data.error) {
      statusEl.textContent = "Error: " + data.error;
    } else {
      statusEl.textContent = data.status === "simulated"
        ? "✓ Demo mode — automation simulated successfully."
        : "✓ Workflow triggered! n8n is running.";
      // Also animate the canvas
      document.querySelector("[data-tab='automation']").click();
      setTimeout(() => runWorkflowAnimation(currentReport.id), 300);
    }
  } catch (e) {
    statusEl.textContent = "Request failed: " + e.message;
  }
});

// ── Automation Canvas ─────────────────────────────────────
$("triggerWorkflowBtn").addEventListener("click", async () => {
  if (!currentReport) {
    // Run demo animation without a report
    runWorkflowAnimation(null);
    return;
  }
  runWorkflowAnimation(currentReport.id);
});

async function runWorkflowAnimation(reportId) {
  const logEl   = $("execLog");
  const badgeEl = $("logBadge");

  // Reset nodes & connections
  document.querySelectorAll(".wf-node").forEach(n => n.classList.remove("active","success"));
  document.querySelectorAll(".wf-conn").forEach(c => c.classList.remove("active"));
  logEl.innerHTML = "";
  badgeEl.textContent = "Running";
  badgeEl.className   = "log-badge running";

  // Fetch execution steps
  let steps;
  try {
    const res = await fetch("/api/workflow-simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: reportId }),
    });
    const data = await res.json();
    steps = data.steps || [];
  } catch (e) {
    logEl.innerHTML = `<span class="log-placeholder">Failed to load workflow: ${e.message}</span>`;
    badgeEl.textContent = "Error";
    badgeEl.className   = "log-badge";
    return;
  }

  const connMap = {
    webhook_trigger:       [],
    claude_processor:      ["conn-1-2"],
    action_item_formatter: ["conn-1-3"],
    email_node:            ["conn-2-4"],
    sheets_node:           ["conn-3-5"],
  };

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    await delay(700 * (i + 1));

    // Activate node
    const nodeEl = $("node-" + step.node);
    if (nodeEl) {
      nodeEl.classList.add("active");
      if (i > 0) {
        // Mark previous node as success
        const prevNodeEl = $("node-" + steps[i - 1].node);
        if (prevNodeEl) {
          prevNodeEl.classList.remove("active");
          prevNodeEl.classList.add("success");
        }
      }
    }

    // Light up connections
    (connMap[step.node] || []).forEach(connId => {
      const c = $(connId);
      if (c) c.classList.add("active");
    });

    // Append log entry
    const entry = document.createElement("div");
    entry.className = "log-entry";
    const t = new Date(step.timestamp).toLocaleTimeString();
    entry.innerHTML = `
      <span class="log-time">${t}</span>
      <span class="log-node">[${step.label}]</span>
      <span class="log-msg">${step.message}</span>
      <span class="log-ok">✓</span>
    `;
    logEl.appendChild(entry);
    logEl.scrollTop = logEl.scrollHeight;
  }

  // Mark last node success
  if (steps.length) {
    const lastNodeEl = $("node-" + steps[steps.length - 1].node);
    if (lastNodeEl) {
      lastNodeEl.classList.remove("active");
      lastNodeEl.classList.add("success");
    }
  }

  badgeEl.textContent = "Done";
  badgeEl.className   = "log-badge done";
}

function delay(ms) { return new Promise(res => setTimeout(res, ms)); }

// ── AI Chat ───────────────────────────────────────────────
$("sendChatBtn").addEventListener("click", sendChatMessage);
$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
});

// Auto-resize textarea
$("chatInput").addEventListener("input", function () {
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 120) + "px";
});

// Suggestion chips
document.querySelectorAll(".suggestion-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    $("chatInput").value = chip.dataset.msg;
    sendChatMessage();
  });
});

$("clearChatBtn").addEventListener("click", () => {
  chatSessionId = null;
  $("chatMessages").innerHTML = `
    <div class="chat-bubble ai">
      <div class="bubble-content">
        Chat cleared. Generate a summary, then ask me anything about the meeting!
      </div>
    </div>
  `;
});

async function sendChatMessage() {
  const input   = $("chatInput");
  const message = input.value.trim();
  if (!message) return;

  appendBubble("user", message);
  input.value  = "";
  input.style.height = "auto";

  // Typing indicator
  const typingId = appendTypingIndicator();

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: chatSessionId,
        message,
        transcript: currentTranscript || "",
      }),
    });
    const data = await res.json();

    removeTypingIndicator(typingId);

    if (data.error) {
      appendBubble("ai", "Error: " + data.error);
      return;
    }

    chatSessionId = data.session_id;
    appendBubble("ai", data.reply);
  } catch (e) {
    removeTypingIndicator(typingId);
    appendBubble("ai", "Request failed: " + e.message);
  }
}

function appendBubble(role, text) {
  const msgs = $("chatMessages");
  const div  = document.createElement("div");
  div.className = `chat-bubble ${role}`;

  // Convert markdown-like formatting
  const formatted = text
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(/^• /gm, "• ")
    .replace(/\n/g, "<br>");

  div.innerHTML = `<div class="bubble-content">${formatted}</div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return div;
}

function appendTypingIndicator() {
  const msgs = $("chatMessages");
  const div  = document.createElement("div");
  const id   = "typing-" + Date.now();
  div.id = id;
  div.className = "chat-bubble ai";
  div.innerHTML = `<div class="bubble-content"><div class="typing-indicator"><span></span><span></span><span></span></div></div>`;
  msgs.appendChild(div);
  msgs.scrollTop = msgs.scrollHeight;
  return id;
}

function removeTypingIndicator(id) {
  const el = $(id);
  if (el) el.remove();
}

// ── Reports ───────────────────────────────────────────────
$("refreshReportsBtn").addEventListener("click", loadReports);

async function loadReports() {
  const list = $("reportsList");
  list.innerHTML = "<div class='log-placeholder'>Loading…</div>";
  try {
    const res     = await fetch("/api/reports");
    const reports = await res.json();
    list.innerHTML = "";

    if (!reports.length) {
      list.innerHTML = "<div class='log-placeholder'>No meetings processed yet.</div>";
      return;
    }

    reports.forEach((r) => {
      const card = document.createElement("div");
      card.className = "report-card";
      const date = new Date(r.created_at).toLocaleString();
      card.innerHTML = `
        <div>
          <div class="report-title">${r.title || "Untitled"}</div>
          <div class="report-date">${date}</div>
        </div>
        <svg class="report-arrow" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      `;
      card.addEventListener("click", () => {
        currentReport = r;
        currentTranscript = r.transcript || "";
        renderReport(r);
        document.querySelector("[data-tab='summary']").click();
      });
      list.appendChild(card);
    });
  } catch (e) {
    list.innerHTML = `<div class='log-placeholder'>Failed to load reports: ${e.message}</div>`;
  }
}

// ── Init ──────────────────────────────────────────────────
// Load reports on page load if the tab is active
loadReports();
