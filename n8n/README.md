# n8n Escalation Workflow

This workflow receives a webhook from ResolveAI whenever a conversation is
escalated, validates the payload, formats a human-readable notification, and
sends it to whatever channel you configure (Slack is used as the example
node — swap it for Email, Teams, PagerDuty, etc.).

## Import

1. Open your n8n instance.
2. Workflows → Import from File → select `escalation-workflow.json`.
3. Open the **Send Notification** node and connect your own credentials
   (Slack app token, SMTP account, etc.). Credentials are never stored in
   the exported JSON.
4. Set an environment variable in n8n, `N8N_WEBHOOK_SECRET`, matching the
   `N8N_WEBHOOK_SECRET` used by the Next.js app, so the **Validate Payload**
   node can reject requests that don't include the correct
   `x-webhook-secret` header.
5. Activate the workflow. n8n will show you the production webhook URL —
   copy it into the app's `N8N_ESCALATION_WEBHOOK_URL` environment variable.

## What it does

```
Webhook (POST /webhook/resolveai-escalation)
  → Validate Payload (secret header present + correct, event = "conversation_escalated", conversation_id present)
      → valid:   Format Notification → Send Notification → Respond 200
      → invalid: Respond 400
```

## Expected payload

```json
{
  "event": "conversation_escalated",
  "event_id": "conversation-id:escalation",
  "conversation_id": "conv_1024",
  "customer_message": "I was charged twice.",
  "classification": "billing",
  "reason": "Potential duplicate billing requires human review."
}
```

## Idempotency

`event_id` is `"<conversation_id>:escalation"`. The **application** (not
n8n) is responsible for idempotency: `lib/escalation-notifier.ts` checks an
`escalation_notifications` table before calling this webhook and will not
call it twice for the same conversation. This workflow is intentionally
simple and stateless — it does not need its own deduplication logic, but if
you want defense-in-depth, you could add a Set/dedupe node keyed on
`event_id` in front of the Slack node.

## Local testing without n8n

If `N8N_ESCALATION_WEBHOOK_URL` is not set, the app logs the notification as
"failed (not configured)" in `escalation_notifications` but does not error —
the conversation is still correctly stored and marked escalated. This lets
you develop and test the rest of the app without running n8n.
