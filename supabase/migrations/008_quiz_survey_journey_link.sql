-- Links each survey response back to the quiz journey it came from (looked up from the Klaviyo "Quiz Answers" event).
alter table quiz_survey_responses add column if not exists invite_id          text;
alter table quiz_survey_responses add column if not exists journey_session_id text;  -- the quiz session_id, used as the resume link token. Never shown on screen.
alter table quiz_survey_responses add column if not exists lead_scent         text;  -- first recommended SKU from the quiz result
create index if not exists ix_quiz_survey_invite on quiz_survey_responses (invite_id);
