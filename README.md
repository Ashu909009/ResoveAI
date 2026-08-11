# ResolveAI

A small customer-support system for a SaaS product. A customer sends a
message; the system classifies it, tries to answer it from a controlled
knowledge base, and hands off to a human the moment it isn't sure.

## Problem

Support automation usually fails in one of two ways: it's either useless
(a glorified FAQ search) or it's dangerous (a chatbot confidently making up
an answer, approving a refund, or repeating advice a customer already told
it didn't work). The interesting engineering problem here isn't "can an LLM
answer support questions" — it obviously can, most of the time. The
interesting problem is building a system that knows the boundary of what it
can safely do, and treats crossing that boundary as a normal, expected
outcome rather than a failure state.

## Product Principle

> **AI should know when not to answer.**

Concretely: the AI is a narrow classifier and knowledge-base lookup. It
never decides on its own whether to act — a separate, deterministic
**decision engine** (`lib/decision-engine.ts`) makes that call, using the
AI's output as one input among several. A good outcome is often
`AI → HUMAN`, not `AI → forced answer`.

## Demo

- `/chat` — customer-facing support chat
- `/agent` — agent console for escalated conversations
- `/api/health` — health check

## Features

- Customer chat with conversation history and live escalation state
- AI classification into exactly four categories, with confidence and a
  structured, validated JSON contract
- A small, hand-written knowledge base (no RAG/vector DB — see below)
- A deterministic decision engine that is the only thing allowed to decide
  "respond" vs. "escalate"
- Conversation-aware context: a second message like "I already tried that"
  is treated differently from the first
- Agent console with a decision trace, human takeover, and reply
- n8n webhook integration on escalation, with idempotent notifications
- Fail-safe handling of LLM/API failures and invalid AI output
- Row Level Security on every table; secrets never reach the browser

## Architecture

```
Browser (chat)                          Browser (agent console)
   │                                          │
   │ POST /api/support/message                │ GET /api/agent/conversations
   │ GET  /api/support/conversation            │ POST /api/agent/takeover|reply|resolve
   ▼                                          ▼
              Next.js API routes (server only)
                        │
     ┌──────────────────┼───────────────────────┐
     ▼                  ▼                        ▼
  Supabase          lib/ai.ts               lib/escalation-notifier.ts
 (service role)   (OpenAI, structured             │
     │             output, Zod-validated)          ▼
     │                  │                     n8n webhook
     │                  ▼
     │          lib/decision-engine.ts
     │          (pure, deterministic,
     │           the ONLY place that
     │           decides respond vs.
     │           escalate)
     └──────────────────┘
```

The browser never talks to Supabase or OpenAI directly. Every request goes
through a Next.js API route running on the server, which holds the only
copies of the Supabase service-role key and the OpenAI key.

## How the System Works

```
Customer message
  → stored in Supabase immediately (before any AI call)
  → if a human already owns the conversation: AI stays silent, stop here
  → otherwise: full conversation history sent to the LLM
  → LLM returns structured JSON (classification, confidence, needs_human, reason, response)
  → Zod validates the JSON; invalid output is treated as a failure, not used
  → lib/decision-engine.ts evaluates classification + confidence + needs_human
    + explicit human request + repeated-failed-attempt heuristic + knowledge
    availability
  → outcome: AI_RESPONSE (send the grounded response) or ESCALATE
  → if ESCALATE: conversation marked escalated, reason stored, n8n notified
    (idempotently)
```

## AI Classification

Every customer message is classified into exactly one of:
`general_question`, `technical_issue`, `billing`, `urgent`.

The model is prompted to return **only** JSON matching a fixed shape
(`lib/ai.ts`, `SYSTEM_PROMPT`), using OpenAI's `response_format: json_object`
mode. That raw JSON is never trusted directly — it's parsed and checked
against a Zod schema (`lib/validation.ts`) before anything else can use it.
If parsing or validation fails for any reason, the message is treated as an
"invalid output" failure, which always escalates.

## Decision Engine

`lib/decision-engine.ts` is the most important file in this project, so it
gets its own section. The LLM is good at understanding language; it is a
bad place to put business rules, because:

- it can be inconsistent between calls,
- a customer can try to prompt-inject it,
- and "trust whatever JSON field the model decided to set" quietly couples
  business logic to prompt wording that will drift over time.

So the decision engine is a **pure, synchronous function** that takes the
model's (already-validated) output plus the conversation history, and
applies fixed rules to decide `AI_RESPONSE` vs. `ESCALATE`:

1. Confidence below 0.70 → escalate
2. Model set `needs_human: true` → escalate
3. Classification is `urgent` → escalate, always, regardless of confidence
4. Customer's own words explicitly ask for a human → escalate (checked
   independently of the model, so it can't be missed if the model doesn't
   flag it)
5. Customer's own words indicate the documented fix already failed
   ("I already tried that", "still haven't received it") → escalate (also
   checked independently of the model, using only the customer's messages —
   this can't be gamed by an AI-authored message)
6. Model returned `needs_human: false` but no usable `response` → escalate
   (treated as "knowledge base couldn't answer" rather than silently doing
   nothing)
7. Otherwise → respond with the model's grounded answer

Two additional fail-safe functions, `decideOnApiFailure()` and
`decideOnInvalidOutput()`, always return `ESCALATE` — they exist so a
network error or a malformed model response has the exact same product
outcome as an intentional "I'm not sure" from the model, rather than a
special-cased error path.

Being pure and synchronous means this file is fully unit-testable without
ever calling OpenAI or Supabase — see `tests/decision-engine.test.ts`.

## Human Handoff

Escalation is a **first-class conversation state** (`status: "escalated"`),
not an error. Once escalated:

- the customer sees a clear, honest message and can keep messaging,
- the conversation is stored with an `escalation_reason`,
- an agent can **take over** (`status: "human_handling"`), after which the
  AI never auto-responds in that conversation again — enforced at the top
  of `POST /api/support/message`, not just in the UI,
- an agent can reply directly, or mark the conversation resolved.

## Knowledge Base

`lib/knowledge-base.ts` is a hand-written block of text covering password
reset, report export, billing, subscriptions, account access, security,
common technical issues, and supported features. The model is instructed to
answer **only** from this text and to say so when a topic isn't covered.

## Supabase Schema

See `supabase/migrations/001_initial_schema.sql`. Tables: `profiles`,
`conversations`, `messages`, `ai_classifications`, and
`escalation_notifications` (the idempotency ledger for n8n calls). Indexes
on the foreign keys and on `status`/`updated_at` for the agent console
query. RLS is enabled on every table.

## n8n Automation

See `n8n/escalation-workflow.json` and `n8n/README.md`. On escalation, the
app posts to an n8n webhook with `conversation_id`, `customer_message`,
`classification`, and `reason`. The workflow validates the payload (shared
secret header + required fields) before formatting and sending a
notification.

**Idempotency**: `event_id = "<conversation_id>:escalation"`. Before
calling the webhook, `lib/escalation-notifier.ts` checks the
`escalation_notifications` table; if that event was already marked `sent`,
it does nothing. This is checked in the application, not in n8n, because the
application is what knows whether the underlying business event ("this
conversation is now escalated") has already happened.

## Reliability

| Failure | Handling |
|---|---|
| LLM/API call fails | Customer message is already stored (saved before the AI is ever called). `decideOnApiFailure()` escalates with a safe fallback message. |
| AI returns invalid/malformed JSON | Zod validation catches it; `decideOnInvalidOutput()` escalates rather than risk using untrusted data. |
| Same conversation escalates twice | `escalation_notifications` ledger + `shouldSendNotification()` check prevents a duplicate webhook call. |
| n8n webhook is down or misconfigured | Failure is caught and logged to `escalation_notifications.last_error`; the conversation itself stays correctly stored and escalated regardless. |

## Security

- No OpenAI key, Supabase service-role key, or n8n secret is ever sent to
  the browser — all three are read only in server-side files (`lib/ai.ts`,
  `lib/supabase.ts`, `lib/escalation-notifier.ts`, all marked
  `import "server-only"`).
- Row Level Security is enabled on every table.
- A customer can only read/write their own conversation — enforced both by
  RLS policies (`customer_id = auth.uid()`) and, since this demo doesn't use
  Supabase Auth (see Assumptions), by an explicit application-level check in
  every API route (`lib/authorization.ts`, unit tested).
- Message length is capped (2000 chars for customer input, enforced by both
  Zod and a DB-level `check` constraint).
- All AI output is validated before use; nothing from the model reaches the
  customer or the database unchecked.

**Honest limitation**: this demo identifies a "customer" by a UUID generated
client-side and stored in `localStorage`, not by a real login. That UUID is
what `customer_id` and the RLS `auth.uid()` checks are built around
conceptually, but without Supabase Auth actually issuing a JWT for it, RLS's
`auth.uid()` policies won't match a real session in this demo — the API
routes (using the service-role key, which bypasses RLS) are what actually
enforce the ownership check today. See "Known Limitations."

## Testing

```bash
npm test
```

23 tests across `tests/decision-engine.test.ts`,
`tests/validation.test.ts`, `tests/authorization.test.ts`, and
`tests/escalation-idempotency.test.ts`, covering the required scenarios:

| # | Scenario | Test file |
|---|---|---|
| 1 | Safe general question | decision-engine |
| 2 | Technical issue | decision-engine |
| 3 | Billing issue | decision-engine |
| 4 | Urgent issue | decision-engine |
| 5 | Low confidence | decision-engine |
| 6 | Customer explicitly asks for human | decision-engine |
| 7 | Customer already tried the solution | decision-engine |
| 8 | Invalid AI output | validation |
| 9 | LLM failure | decision-engine |
| 10 | Invalid output → decision engine fail-safe | decision-engine |
| 11 | Duplicate escalation | escalation-idempotency |
| 12 | Unauthorized conversation access | authorization |

### Manual test matrix

| Input | Expected classification | Expected outcome |
|---|---|---|
| "How do I export a report?" | `general_question` | AI response |
| "I was charged twice." | `billing` | Escalation |
| "Someone accessed my account." | `urgent` | Escalation |
| "I tried resetting my password twice and still haven't received the email." | `technical_issue` | Escalation |
| "I want to talk to a human." | (any) | Escalation |
| "Do you support SSO on the free plan?" | `general_question` | Escalation (not in knowledge base as supported) |

## Setup

```bash
git clone <your-repo-url>
cd resolve-ai
npm install
cp .env.example .env.local   # fill in the values, see below
npm run dev
```

1. **GitHub**: push this repo to your own GitHub account.
2. **Supabase**: create a project at supabase.com, then in the SQL editor
   run `supabase/migrations/001_initial_schema.sql`.
3. **OpenAI**: create an API key, set `OPENAI_API_KEY`.
4. **n8n**: import `n8n/escalation-workflow.json` (see `n8n/README.md`),
   activate it, and set `N8N_ESCALATION_WEBHOOK_URL` to the production
   webhook URL it gives you.
5. **Vercel**: see `VERCEL_SETUP.md`.

```bash
npm run build   # production build
npm test        # run the test suite
```

## Environment Variables

See `.env.example` for the full list and descriptions:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`,
`N8N_ESCALATION_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`.

## Assumptions

- No full account authentication is implemented. A customer is identified
  by a UUID generated in the browser and persisted in `localStorage`. This
  was a deliberate scope cut — the challenge asked for a small system, and
  building real auth would have added time without demonstrating anything
  the rest of the project doesn't already cover (structured AI output,
  decision logic, escalation, reliability).
- The agent console (`/agent`) has no authentication in this demo. In
  production this would require a real agent login before the route returns
  any data.
- Billing disputes, security incidents, and account-level changes always
  require human review — the AI is instructed never to resolve these
  itself.
- The knowledge base is intentionally small and static for this demo.
- The n8n notification channel (Slack node in the exported workflow) is a
  placeholder — swap it for whatever channel you actually use.

## Technical Decisions

**Why Next.js?** One deployable app for both the customer chat and the
agent console, with API routes that keep secrets server-side by default —
no separate backend needed for a project this size.

**Why Supabase?** Postgres with RLS built in, plus a generous free tier and
a JS client that's easy to use from API routes. A relational schema fits
this domain naturally (conversations have messages have classifications).

**Why OpenAI?** `gpt-4o-mini` is cheap, fast, and has a native JSON mode,
which removes an entire class of "the model wrapped its JSON in prose"
failures.

**Why structured output + Zod?** Because the alternative is parsing free
text with regex and hoping. A typed, validated contract is what makes it
safe to let the decision engine trust the shape of what it's reading.

**Why a deterministic decision engine instead of trusting the model's own
`needs_human` field?** Covered above — see "Decision Engine". In short:
business-critical branching shouldn't live inside a prompt.

**Why a static knowledge base instead of RAG/a vector DB?** The brief
explicitly discourages unnecessary infrastructure, and at this size
(8 topics, a few hundred words each) the entire knowledge base fits in one
prompt with room to spare. A vector DB adds an embedding pipeline, a new
failure mode (bad retrieval), and no accuracy benefit until the corpus is
much larger. If this knowledge base grew to hundreds of articles, retrieval
would earn its complexity — see "What I would improve."

**Why n8n?** It's a good fit for "when X happens, format and send a
notification" without writing and hosting a notification microservice.

**Why save the customer message before calling the AI?** So an LLM timeout,
rate limit, or crash can never lose what the customer actually said. The
message is durable the instant it's submitted; everything downstream is
best-effort.

**Why human handoff instead of forcing an AI response?** This is the
product principle. A wrong automated answer to a billing or security issue
is worse than no automated answer.

## Trade-offs

- No real authentication means RLS policies are present and correct in
  intent, but the actual authorization boundary enforced today is the
  application layer, not the database — documented honestly above rather
  than glossed over.
- The "customer already tried this" detection is a simple phrase-based
  heuristic, not a learned model. It's transparent and testable, but it will
  miss phrasings it wasn't written for.
- The agent console polls every 5 seconds instead of using realtime
  subscriptions, which is simpler to reason about and test, at the cost of
  a small delay before new escalations appear.

## Known Limitations

- No real customer or agent authentication (see Assumptions).
- No rate limiting on the API routes.
- The knowledge base can't be edited without a code change/deploy.
- No automated end-to-end (browser-level) tests — only unit tests of the
  business logic.
- Confidence is a self-reported number from the model, not independently
  calibrated against a labeled dataset.

## What I Would Improve If I Had Another Week

1. A larger, labeled evaluation dataset of real (or realistic) support
   messages to measure classification accuracy against.
2. A metric for escalation accuracy specifically — false escalations
   (annoying but safe) vs. false non-escalations (the actually dangerous
   failure mode) are not equally bad, and I'd want to measure them
   separately.
3. An automated way to score AI response quality against the knowledge
   base, not just "did it escalate or not."
4. Retrieval/embeddings once the knowledge base is too big to fit in one
   prompt.
5. Real agent assignment (round-robin or skill-based) instead of a shared
   queue.
6. SLA tracking on escalated conversations (time-to-first-response).
7. Internal agent notes on a conversation, separate from customer-visible
   messages.
8. Observability: structured logs and a dashboard for classification
   distribution, escalation rate, and API failure rate over time.
9. Rate limiting per customer_id on the message endpoint.
10. Full end-to-end tests (e.g. Playwright) covering the chat and agent
    flows, not just the decision logic.
11. A feedback loop where an agent can mark "the AI should have handled
    this" or "the AI should have escalated this," feeding future prompt or
    threshold tuning.
