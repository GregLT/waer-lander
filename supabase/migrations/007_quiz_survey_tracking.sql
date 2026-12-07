-- Redemption and Klaviyo tracking on survey responses, plus the holdout audience table.
-- Also adds q1_other: the page has always sent it but the table had no column, so a typed Q1 "Other" made the save fail.
alter table quiz_survey_responses add column if not exists q1_other text;
alter table quiz_survey_responses add column if not exists code_redeemed     boolean not null default false;
alter table quiz_survey_responses add column if not exists redeemed_at       timestamptz;
alter table quiz_survey_responses add column if not exists redeemed_revenue  numeric;
alter table quiz_survey_responses add column if not exists klaviyo_synced    boolean not null default false;
alter table quiz_survey_responses add column if not exists klaviyo_error     text;

-- Rows completed before this migration were already sent to Klaviyo by the old route, so do not resend them.
update quiz_survey_responses set klaviyo_synced = true where completed = true and klaviyo_synced = false;

create index if not exists ix_quiz_survey_email on quiz_survey_responses (lower(email));
create index if not exists ix_quiz_survey_code  on quiz_survey_responses (discount_code);

-- Who was invited and who was held out, so the control group's purchase rate can be compared.
-- RLS is on with no policies: only the service role key (server side) can read or write it.
create table if not exists quiz_survey_audience (
  email           text primary key,
  grp             text not null check (grp in ('invited', 'control')),
  assigned_at     timestamptz not null default now(),
  purchased       boolean not null default false,
  purchased_at    timestamptz,
  purchase_total  numeric,
  checked_at      timestamptz
);
alter table quiz_survey_audience enable row level security;

-- Recommended once SUPABASE_SERVICE_ROLE_KEY is set on Vercel (the API route then writes with it):
-- the anon policies on quiz_survey_responses let anyone holding the public anon key overwrite any row,
-- including discount_code. Dropping them is safe because all writes go through /api/quizsurvey.
--   drop policy if exists "anon_insert" on quiz_survey_responses;
--   drop policy if exists "anon_update_own" on quiz_survey_responses;

-- Added when merging with the _kx link version of the survey.
alter table quiz_survey_responses add column if not exists q_brand    text;
alter table quiz_survey_responses add column if not exists klaviyo_kx text;  -- Klaviyo _kx token from the email link
alter table quiz_survey_responses add column if not exists results_url text; -- where to send them back to their results
