-- ============================================================================
-- Migration 030: Web Push Subscriptions (Phase 2 — Targeted Phone Alerts)
-- ============================================================================
-- Stores browser Web Push subscriptions tagged with each student's selected
-- branch_code and semester_number so Admin -> Notifications can send targeted
-- phone/browser push alerts only to matching students.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  branch_code text,
  semester_number integer check (
    semester_number is null or (semester_number >= 1 and semester_number <= 8)
  ),
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_audience
  on public.push_subscriptions (branch_code, semester_number);

alter table public.push_subscriptions enable row level security;

-- Lock down direct table access: anonymous visitors can never read other devices' keys
revoke all on table public.push_subscriptions from anon;
revoke all on table public.push_subscriptions from authenticated;
grant select, delete on table public.push_subscriptions to authenticated;

drop policy if exists "push_subscriptions_main_admin_select" on public.push_subscriptions;
create policy "push_subscriptions_main_admin_select"
  on public.push_subscriptions
  for select
  to authenticated
  using ((select private.is_main_admin()));

drop policy if exists "push_subscriptions_main_admin_delete" on public.push_subscriptions;
create policy "push_subscriptions_main_admin_delete"
  on public.push_subscriptions
  for delete
  to authenticated
  using ((select private.is_main_admin()));

-- Controlled SECURITY DEFINER RPCs for subscribing & unsubscribing safely from browsers
create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_branch_code text default null,
  p_semester_number integer default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch text;
begin
  if p_endpoint is null or length(trim(p_endpoint)) < 16 or length(p_endpoint) > 2048 then
    raise exception 'Invalid push endpoint';
  end if;
  if left(trim(p_endpoint), 8) <> 'https://' then
    raise exception 'Push endpoint must use HTTPS';
  end if;
  if p_p256dh is null or length(trim(p_p256dh)) < 16 or length(p_p256dh) > 512 then
    raise exception 'Invalid p256dh key';
  end if;
  if p_auth is null or length(trim(p_auth)) < 8 or length(p_auth) > 256 then
    raise exception 'Invalid auth key';
  end if;

  v_branch := case
    when p_branch_code is not null and length(trim(p_branch_code)) > 0
      then lower(left(trim(p_branch_code), 24))
    else null
  end;

  insert into public.push_subscriptions (
    endpoint,
    p256dh,
    auth,
    branch_code,
    semester_number,
    user_agent,
    updated_at
  )
  values (
    trim(p_endpoint),
    trim(p_p256dh),
    trim(p_auth),
    v_branch,
    case
      when p_semester_number between 1 and 8 then p_semester_number
      else null
    end,
    left(coalesce(p_user_agent, ''), 256),
    now()
  )
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    branch_code = excluded.branch_code,
    semester_number = excluded.semester_number,
    user_agent = excluded.user_agent,
    updated_at = now();
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or length(trim(p_endpoint)) = 0 then
    return;
  end if;
  delete from public.push_subscriptions where endpoint = trim(p_endpoint);
end;
$$;

revoke all on function public.upsert_push_subscription(text, text, text, text, integer, text) from public;
grant execute on function public.upsert_push_subscription(text, text, text, text, integer, text) to anon, authenticated;

revoke all on function public.delete_push_subscription(text) from public;
grant execute on function public.delete_push_subscription(text) to anon, authenticated;
