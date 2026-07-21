# Echo Minutes
*Every meeting has an echo — Echo Minutes turns it into action.*

A hackathon project that turns a raw meeting transcript into a structured
summary, an owner-assigned action item list, an automated distribution
workflow, and an optional spoken briefing.

## What's in this folder

```
echo-minutes/
├── server.py            # Flask backend (Replit entry point)
├── templates/index.html # Web app UI (Summary / Action Items / Reports tabs)
├── static/style.css
├── static/app.js
├── n8n-workflow.json    # Importable n8n automation workflow
├── requirements.txt
├── .env.example          # Copy values into Replit Secrets
└── README.md
```

## Tool mapping (hackathon requirements)

| Requirement | Tool used | Where |
|---|---|---|
| Web app | **Replit** | `server.py` + `templates/index.html` |
| Automation workflow | **n8n** | `n8n-workflow.json` |
| AI conversation | **Claude** | Live session in claude.ai, same prompt as `server.py` uses |
| Voice/avatar (optional) | **ElevenLabs** | `/api/voice-briefing` route |
| Other AI tool | **Whisper / Otter.ai** (speech-to-text) | Used before pasting the transcript in |

---

## 1. Deploy the web app on Replit

1. Create a new Replit → **Python (Flask)** template.
2. Upload all files in this folder, keeping the folder structure
   (`templates/`, `static/` must stay as subfolders).
3. Go to **Tools → Secrets** and add:
   - `ANTHROPIC_API_KEY`
   - `N8N_WEBHOOK_URL` (from step 3 below)
   - `ELEVENLABS_API_KEY` (optional)
   - `ELEVENLABS_VOICE_ID` (optional)
4. Click **Run**. Replit will `pip install -r requirements.txt` automatically
   and start `server.py`.
5. Open the web preview — you'll see the Echo Minutes UI.

## 2. Get a transcript (Other AI tool — Whisper/Otter.ai)

- Record a short 2–3 min mock meeting with a teammate.
- Run it through **OpenAI Whisper** (`whisper audio.mp3 --model base`) or
  upload it to **Otter.ai**.
- Copy the resulting transcript text — this is what you paste into Echo Minutes.

## 3. Set up the n8n automation

1. In your n8n instance, click **Import from File** and select `n8n-workflow.json`.
2. Open the **Webhook** node → copy its **Production URL**.
3. Paste that URL into Replit's `N8N_WEBHOOK_URL` secret.
4. Update the **Send Email** node with a real address (or swap it for a
   Slack node if you prefer) and the **Google Sheets** node with a real
   sheet ID.
5. Click **Activate** on the workflow (top right toggle).

## 4. Live Claude session (AI Conversation requirement)

Open a separate Claude session (claude.ai or the API console) and paste
this prompt with your transcript — this is the same prompt the backend
uses, so you can show the reasoning live to judges:

```
You are a meeting-notes assistant. Read the transcript below and return
a summary, action items (task, owner, deadline), and any open questions.

TRANSCRIPT:
"""
<paste your transcript here>
"""
```

Then ask a live follow-up question, e.g. *"What did [name] commit to?"*
to demonstrate Claude reasoning over the transcript in real time.

## 5. Voice briefing (optional, ElevenLabs)

Once a summary is generated in the web app, click **"Play Voice Briefing"**
— this calls the `/api/voice-briefing` route, which sends the summary text
to ElevenLabs and plays back the spoken recap directly in the browser.

---

## Demo script (~3.5 minutes)

1. **Hook (30s)** — "Meetings generate decisions, but decisions get lost.
   Echo Minutes fixes that."
2. **Speech-to-text (30s)** — Play the meeting audio, show Whisper/Otter.ai
   transcribing it.
3. **Claude live session (45s)** — Paste transcript into Claude, generate
   the summary, ask one live follow-up question.
4. **Replit web app (45s)** — Paste the same transcript, click **Generate
   Summary**, switch through the Summary / Action Items / Reports tabs.
5. **n8n automation (45s)** — Click **Send to Automation**, switch to the
   n8n canvas, show the nodes lighting up in the execution log, show the
   real email/Slack message landing.
6. **Voice briefing (15s)** — Click **Play Voice Briefing**, let the
   ElevenLabs audio play.
7. **Close (15s)** — "One meeting, zero follow-up work forgotten."

---

## Notes

- `reports.json` is used as a lightweight local database for the "Reports"
  tab. For a persistent multi-user setup, swap it for a real database
  (e.g. Replit DB, SQLite, or Postgres).
- Never commit real API keys — always use Replit Secrets or a local
  `.env` file excluded from version control.
