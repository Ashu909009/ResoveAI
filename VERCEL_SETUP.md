# Deploying ResolveAI to Vercel

## 1. Push to GitHub

```bash
git init
git add .
git commit -m "feat: initial ResolveAI implementation"
git branch -M main
git remote add origin <your-repo-url>
git push -u origin main
```

## 2. Import into Vercel

1. Go to vercel.com → **Add New… → Project**.
2. Import your GitHub repository.
3. Framework preset should auto-detect as **Next.js** (this repo also
   includes `vercel.json` to make that explicit).
4. Leave build/install commands at their defaults
   (`npm run build` / `npm install`) — `vercel.json` already sets these.

## 3. Environment variables

In the Vercel project's **Settings → Environment Variables**, add every key
from `.env.example`:

| Key | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase project → Settings → API (keep secret — do not expose) |
| `OPENAI_API_KEY` | platform.openai.com → API keys |
| `OPENAI_MODEL` | e.g. `gpt-4o-mini` |
| `N8N_ESCALATION_WEBHOOK_URL` | your n8n instance, after activating `n8n/escalation-workflow.json` |
| `N8N_WEBHOOK_SECRET` | any random string; must match the value configured in n8n |

Set these for the **Production** (and optionally Preview) environment.

## 4. Run the Supabase migration

Before first deploy (or right after), open your Supabase project's SQL
editor and run the contents of
`supabase/migrations/001_initial_schema.sql`.

## 5. Deploy

Trigger a deploy (push to `main`, or click **Deploy** in the Vercel
dashboard). Vercel will run `npm install` then `npm run build`.

## 6. Verify

- `https://<your-app>.vercel.app/api/health` should return
  `{"ok": true, "service": "resolve-ai"}`.
- `https://<your-app>.vercel.app/chat` — send a test message
  ("How do I export a report?") and confirm you get an AI response.
- Send a message that should escalate ("I was charged twice.") and confirm
  it shows as escalated, then check `/agent` for the conversation and that
  your n8n workflow received a notification.

## Notes

- The app has no build-time dependency on the environment variables being
  set — it will build successfully either way — but API routes will return
  a 500 with a clear error message if `OPENAI_API_KEY` or the Supabase keys
  are missing at runtime, rather than silently pretending to work (see
  `lib/ai.ts` and `lib/supabase.ts`).
- If `N8N_ESCALATION_WEBHOOK_URL` is unset, escalations still work
  correctly (conversation marked escalated, reason stored) — only the
  outbound notification is skipped, and that's recorded in
  `escalation_notifications.last_error`.
