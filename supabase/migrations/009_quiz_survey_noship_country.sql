-- Optional "where do you live?" shown when someone picks "You do not ship to me yet" in Q5.
alter table quiz_survey_responses add column if not exists q5_country text;
