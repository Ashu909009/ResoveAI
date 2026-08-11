# Submission Checklist

Mapped against the challenge's "Final Quality Bar."

- [x] Customer can send support message — `/chat`, `POST /api/support/message`
- [x] Conversation persists in Supabase — `conversations` + `messages` tables
- [x] AI classification works — `lib/ai.ts`
- [x] Exactly four classifications supported — enforced by Zod enum + DB check constraint
- [x] Knowledge-based response works — `lib/knowledge-base.ts`, grounded in the system prompt
- [x] AI does not invent unsupported information — prompt instructs "knowledge base only";
      decision engine escalates when the model returns no response
- [x] Confidence is stored — `ai_classifications.confidence`
- [x] Human handoff works — `status: escalated` / `human_handling`, agent takeover
- [x] Escalation reason is stored — `conversations.escalation_reason`
- [x] n8n workflow exists — `n8n/escalation-workflow.json`
- [x] Required escalation payload is sent — conversation_id, customer_message,
      classification, reason (see `lib/escalation-notifier.ts`)
- [x] Duplicate escalation is handled — `escalation_notifications` ledger,
      `shouldSendNotification()`, unit tested
- [x] LLM failure is handled — `decideOnApiFailure()`, message already stored first
- [x] Invalid AI output is handled — Zod validation, `decideOnInvalidOutput()`
- [x] Agent console works — `/agent`
- [x] Human takeover behavior exists — `POST /api/agent/takeover`, AI silenced afterward
- [x] Supabase migration exists — `supabase/migrations/001_initial_schema.sql`
- [x] RLS is enabled — on every table in the migration
- [x] Secrets are not committed — `.env.local` gitignored, only `.env.example` committed
- [x] Tests exist — `npm test`, 23 passing tests across 4 files
- [x] README is complete — see `README.md`
- [x] Vercel deployment instructions exist — `VERCEL_SETUP.md`
- [x] Health endpoint exists — `GET /api/health`
- [x] `npm install` works — verified locally
- [x] `npm run build` works — verified locally (strict TypeScript, no errors)
- [x] `npm test` works — verified locally, 23/23 passing
- [x] No unnecessary technologies added — no Redis, Kafka, Docker, LangChain,
      vector DB, or separate backend

## Honest open items before a real submission

- Replace the n8n workflow's Slack node credentials with your own, or swap
  it for your preferred channel (email, Teams, etc.) — see `n8n/README.md`.
- Fill in real Supabase and OpenAI keys in `.env.local` / Vercel env vars —
  none are included in this repo.
- Run the Supabase migration against your own project before first use.
- Read through `README.md` → "Assumptions", "Trade-offs", and
  "Known Limitations" — these are written honestly and are worth
  understanding before an interview, since they're likely follow-up
  questions.
