-- Shortory phase 1: persistent AI generation preferences.
alter table public.generation_templates
  add column if not exists audience text;

alter table public.generation_templates
  add column if not exists topic_context text;
