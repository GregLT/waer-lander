create table if not exists quiz_survey_responses (
  id              bigserial primary key,
  respondent_id   text unique not null,
  email           text,
  quiz_result     text,
  started_at      timestamptz not null default now(),
  completed_at    timestamptz,
  time_taken_s    integer,
  device          text,
  completed       boolean default false,
  current_screen  text,
  q1              text,
  q2_rating       integer,
  q2_text         text,
  q3_rating       integer,
  q3_why          text[],
  q3_why_other    text,
  q3_why_order    text[],
  q4              text,
  q5              text[],
  q5_other        text,
  q5_order        text[],
  q6              text,
  q7              text,
  q8              text[],
  q8_other        text,
  q8_order        text[],
  discount_code   text,
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

alter table quiz_survey_responses enable row level security;

create policy "anon_insert" on quiz_survey_responses
  for insert to anon with check (true);

create policy "anon_update_own" on quiz_survey_responses
  for update to anon using (true) with check (true);
