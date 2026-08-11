-- ResolveAI initial schema
-- Design notes:
--   * All application writes/reads go through Next.js API routes using the
--     Supabase service-role key (server-side only). The browser never talks
--     to Supabase directly.
--   * RLS is enabled on every table as defense-in-depth: if a key were ever
--     leaked, or if the app is later extended with direct client access via
--     Supabase Auth, the database itself still enforces isolation instead of
--     relying solely on application code.
--   * "customer_id" is a client-generated UUID stored in the browser
--     (localStorage) for this demo instead of full account auth. See
--     README.md "Assumptions" for why, and what a production version would do.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  name text,
  role text not null default 'customer' check (role in ('customer', 'agent', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- conversations
-- ---------------------------------------------------------------------------
create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  status text not null default 'open'
    check (status in ('open', 'escalated', 'human_handling', 'resolved')),
  escalation_reason text,
  escalation_notified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_customer_id on conversations (customer_id);
create index if not exists idx_conversations_status on conversations (status);
create index if not exists idx_conversations_updated_at on conversations (updated_at desc);

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'ai', 'agent', 'system')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_id on messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- ai_classifications
-- ---------------------------------------------------------------------------
create table if not exists ai_classifications (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages (id) on delete cascade,
  classification text not null
    check (classification in ('general_question', 'technical_issue', 'billing', 'urgent')),
  confidence numeric(4, 3) not null check (confidence >= 0 and confidence <= 1),
  needs_human boolean not null default false,
  reason text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_classifications_message_id on ai_classifications (message_id);

-- ---------------------------------------------------------------------------
-- escalation_notifications  (idempotency ledger for n8n notifications)
-- ---------------------------------------------------------------------------
create table if not exists escalation_notifications (
  event_id text primary key, -- "<conversation_id>:escalation"
  conversation_id uuid not null references conversations (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_escalation_notifications_conversation_id
  on escalation_notifications (conversation_id);

-- ---------------------------------------------------------------------------
-- updated_at trigger for conversations
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_conversations_updated_at on conversations;
create trigger trg_conversations_updated_at
  before update on conversations
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- The service role used by API routes bypasses RLS by design (Supabase's
-- service role always bypasses RLS). These policies protect the tables in
-- case the anon/public key is ever used for direct client reads, and document
-- the intended access boundary: a customer may only see their own
-- conversations and messages; only server-side (service role) code manages
-- classifications and escalation notifications.

alter table profiles enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table ai_classifications enable row level security;
alter table escalation_notifications enable row level security;

-- profiles: a user may read their own profile row only.
create policy "profiles_select_own"
  on profiles for select
  using (auth.uid() = id);

-- conversations: a customer may see only their own conversations.
create policy "conversations_select_own"
  on conversations for select
  using (auth.uid() = customer_id);

-- messages: a customer may see only messages that belong to their own
-- conversation.
create policy "messages_select_own"
  on messages for select
  using (
    exists (
      select 1 from conversations c
      where c.id = messages.conversation_id
        and c.customer_id = auth.uid()
    )
  );

-- ai_classifications and escalation_notifications are internal/operational
-- data. No public/anon select policy is defined for them, so they are only
-- readable via the service role (used by the agent console API route),
-- which bypasses RLS.
