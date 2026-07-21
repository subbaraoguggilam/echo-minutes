"""
Echo Minutes — Backend Server
------------------------------
A Flask app that:
  1. Accepts a meeting transcript (pasted or from speech-to-text)
  2. Calls the Claude API to generate a summary + action items
  3. Stores each processed meeting in a local JSON "database"
  4. Forwards the action items to an n8n webhook for automation
  5. Optionally sends the summary text to ElevenLabs for a voice briefing
  6. Provides a multi-turn AI chat endpoint (/api/chat)
  7. Simulates automation workflow execution (/api/workflow-simulate)

Run on Replit:
  - Set the secrets (Tools > Secrets) listed in .env.example
  - Click "Run"
"""

import os
import json
import uuid
import time
import datetime
import requests
from flask import Flask, request, jsonify, render_template

app = Flask(__name__)

# ---------- Configuration ----------
# API key — set this in Replit Secrets: Tools → Secrets → ANTHROPIC_API_KEY
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
ANTHROPIC_MODEL   = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5")
N8N_WEBHOOK_URL   = os.environ.get("N8N_WEBHOOK_URL", "")
ELEVENLABS_API_KEY  = os.environ.get("ELEVENLABS_API_KEY", "")
ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM")

DB_PATH = os.path.join(os.path.dirname(__file__), "reports.json")

# In-memory chat sessions: { session_id: [{"role": ..., "content": ...}, ...] }
chat_sessions: dict = {}


# ---------- Tiny local "database" (JSON file) ----------
def load_reports():
    if not os.path.exists(DB_PATH):
        return []
    with open(DB_PATH, "r") as f:
        return json.load(f)


def save_report(report):
    reports = load_reports()
    reports.insert(0, report)   # newest first
    with open(DB_PATH, "w") as f:
        json.dump(reports, f, indent=2)


# ---------- Claude helpers ----------
SUMMARY_PROMPT = """\
You are a meeting-notes assistant. Read the transcript below and return ONLY valid JSON
(no markdown fences, no preamble) matching this schema exactly:

{{
  "title": "short 5-8 word meeting title",
  "summary": "3-5 sentence plain-English summary of what was discussed and decided",
  "action_items": [
    {{"task": "...", "owner": "...", "deadline": "..."}}
  ],
  "open_questions": ["any ambiguous or unresolved point"]
}}

If an owner or deadline is not stated, write "Unassigned" or "Not specified" rather than guessing.

TRANSCRIPT:
\"\"\"
{transcript}
\"\"\"
"""


def call_claude_summary(transcript: str) -> dict:
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY is not set. Add it in Replit Secrets.")

    resp = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
        json={
            "model": ANTHROPIC_MODEL,
            "max_tokens": 1024,
            "messages": [
                {"role": "user", "content": SUMMARY_PROMPT.format(transcript=transcript)}
            ],
        },
        timeout=60,
    )
    resp.raise_for_status()
    data = resp.json()
    text = "".join(block.get("text", "") for block in data.get("content", []))
    cleaned = text.replace("```json", "").replace("```", "").strip()
    return json.loads(cleaned)


def call_claude_chat(messages: list, system: str = "") -> str:
    """Send a multi-turn message list to Claude and return the assistant reply text."""
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY is not set. Add it in Replit Secrets.")

    payload = {
        "model": ANTHROPIC_MODEL,
        "max_tokens": 1024,
        "messages": messages,
    }
    if system:
        payload["system"] = system

    resp = requests.post(
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
        json=payload,
        timeout=60,
    )
    resp.raise_for_status()
    data = resp.json()
    return "".join(block.get("text", "") for block in data.get("content", []))


# ---------- Routes ----------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/generate", methods=["POST"])
def generate():
    body = request.get_json(force=True)
    transcript = (body or {}).get("transcript", "").strip()
    if not transcript:
        return jsonify({"error": "Transcript is empty."}), 400

    try:
        result = call_claude_summary(transcript)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

    report = {
        "id": str(uuid.uuid4()),
        "created_at": datetime.datetime.utcnow().isoformat() + "Z",
        "transcript": transcript,
        **result,
    }
    save_report(report)
    return jsonify(report)


@app.route("/api/reports", methods=["GET"])
def reports():
    return jsonify(load_reports())


@app.route("/api/send-to-automation", methods=["POST"])
def send_to_automation():
    """Forwards a report's action items to the n8n webhook."""
    body = request.get_json(force=True)
    report_id = (body or {}).get("id")
    reports_list = load_reports()
    report = next((r for r in reports_list if r["id"] == report_id), None)
    if not report:
        return jsonify({"error": "Report not found."}), 404

    if not N8N_WEBHOOK_URL:
        # Return a simulated success so the demo canvas animation still plays
        return jsonify({
            "status": "simulated",
            "message": "N8N_WEBHOOK_URL not set — running in demo mode. Canvas animation will still play.",
        })

    payload = {
        "meeting_title": report.get("title"),
        "summary": report.get("summary"),
        "action_items": report.get("action_items", []),
    }
    try:
        r = requests.post(N8N_WEBHOOK_URL, json=payload, timeout=30)
        r.raise_for_status()
    except Exception as e:
        return jsonify({"error": f"n8n webhook failed: {e}"}), 500

    return jsonify({"status": "sent", "n8n_response_code": r.status_code})


@app.route("/api/workflow-simulate", methods=["POST"])
def workflow_simulate():
    """
    Returns a sequence of workflow execution events for the Automation canvas.
    Each event has: node, status, timestamp, message.
    This powers the node-lighting animation in the browser.
    """
    body = request.get_json(force=True) or {}
    report_id = body.get("id")
    reports_list = load_reports()
    report = next((r for r in reports_list if r["id"] == report_id), None)

    base = datetime.datetime.utcnow()
    steps = [
        {
            "node": "webhook_trigger",
            "label": "Webhook Trigger",
            "status": "success",
            "timestamp": (base).isoformat() + "Z",
            "message": f"POST received — report id: {report_id or 'demo'}",
        },
        {
            "node": "claude_processor",
            "label": "Claude AI",
            "status": "success",
            "timestamp": (base + datetime.timedelta(seconds=1)).isoformat() + "Z",
            "message": f"Processed transcript: \"{report['title'] if report else 'Meeting Summary'}\"",
        },
        {
            "node": "action_item_formatter",
            "label": "Format Action Items",
            "status": "success",
            "timestamp": (base + datetime.timedelta(seconds=2)).isoformat() + "Z",
            "message": f"{len(report['action_items']) if report else 3} action items formatted",
        },
        {
            "node": "email_node",
            "label": "Send Email",
            "status": "success",
            "timestamp": (base + datetime.timedelta(seconds=3)).isoformat() + "Z",
            "message": "Summary emailed to team@company.com",
        },
        {
            "node": "sheets_node",
            "label": "Google Sheets",
            "status": "success",
            "timestamp": (base + datetime.timedelta(seconds=4)).isoformat() + "Z",
            "message": "Action items appended to 'Meeting Tracker' sheet",
        },
    ]
    return jsonify({"steps": steps})


@app.route("/api/chat", methods=["POST"])
def chat():
    """
    Multi-turn AI conversation endpoint.
    Body: { "session_id": "...", "message": "...", "transcript": "..." (optional, on first turn) }
    Returns: { "session_id": "...", "reply": "...", "history": [...] }
    """
    body = request.get_json(force=True) or {}
    session_id = body.get("session_id") or str(uuid.uuid4())
    user_message = body.get("message", "").strip()
    transcript = body.get("transcript", "").strip()

    if not user_message:
        return jsonify({"error": "Message is empty."}), 400

    # Initialise session if new
    if session_id not in chat_sessions:
        chat_sessions[session_id] = []

    history = chat_sessions[session_id]

    # Build system prompt — include transcript if provided
    system_parts = [
        "You are Echo Minutes, an expert meeting assistant. "
        "You help users understand and act on their meeting transcripts. "
        "Be concise, direct, and helpful. Format lists with bullet points."
    ]
    if transcript:
        system_parts.append(f"\n\nThe user is asking about this meeting transcript:\n\"\"\"\n{transcript}\n\"\"\"")

    system = "\n".join(system_parts)

    # Append user message
    history.append({"role": "user", "content": user_message})

    try:
        reply = call_claude_chat(history, system=system)
    except Exception as e:
        # Remove the message we just added so history stays clean
        history.pop()
        return jsonify({"error": str(e)}), 500

    # Append assistant reply
    history.append({"role": "assistant", "content": reply})
    chat_sessions[session_id] = history

    return jsonify({
        "session_id": session_id,
        "reply": reply,
        "history": history,
    })


@app.route("/api/voice-briefing", methods=["POST"])
def voice_briefing():
    """Sends the summary text to ElevenLabs and returns audio bytes as base64."""
    import base64

    body = request.get_json(force=True)
    text = (body or {}).get("text", "").strip()
    if not text:
        return jsonify({"error": "No text provided."}), 400
    if not ELEVENLABS_API_KEY:
        return jsonify({"error": "ELEVENLABS_API_KEY is not set. Add it in Replit Secrets."}), 500

    try:
        r = requests.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}",
            headers={
                "xi-api-key": ELEVENLABS_API_KEY,
                "Content-Type": "application/json",
                "Accept": "audio/mpeg",
            },
            json={
                "text": text,
                "model_id": "eleven_monolingual_v1",
                "voice_settings": {"stability": 0.4, "similarity_boost": 0.75},
            },
            timeout=60,
        )
        r.raise_for_status()
    except Exception as e:
        return jsonify({"error": f"ElevenLabs request failed: {e}"}), 500

    audio_b64 = base64.b64encode(r.content).decode("utf-8")
    return jsonify({"audio_base64": audio_b64, "mime": "audio/mpeg"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
