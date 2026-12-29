# Shortory

Shortory is a lightweight, static web application for saving video ideas, preparing scripts, and organising personal video projects.

## Current foundation

- Email/password authentication through Supabase Auth.
- User-scoped project and script queries.
- Idea capture and project list.
- Authenticated AI idea summarisation and script generation through a Vercel serverless endpoint.\n- AI scripts saved as video records with individual scene rows.\n- Per-user display name, audience, topic context, language, and tone preferences.
- Per-user generation-template preferences.
- Responsive layout, light/dark theme, and a web app manifest.

## Local preview

This is a static ES-module app; there is no build step. Serve the repository root with any static file server that supports ES modules, for example:

```bash
npx serve .
```

Open the local URL printed by the server.

## Supabase configuration

The browser uses the project's Supabase publishable key. This key is designed for public clients; database access must remain protected by Row Level Security. Never put a Supabase secret or service-role key in browser code.

Current project URL and publishable key are configured in `src/lib/supabase.js`. If the Supabase project changes, update those values there.

## Important boundaries

Video rendering, independent fact checking, payments, subscriptions, and social publishing are not connected in this phase. Source suggestions in generated scripts are search leads, not verified citations. The interface does not claim that these actions have happened. Publishing stays a separate, explicit workflow.\n\n## AI endpoint configuration\n\nAdd these Environment Variables to the Vercel project for Preview and Production:\n\n- `OPENAI_API_KEY` — secret API key from the OpenAI Platform.\n- `SUPABASE_URL` — `https://kgmsepilpayhtzklejjg.supabase.co`.\n- `SUPABASE_ANON_KEY` — the project's Supabase publishable key (public-client key; never use a service-role key here).\n\nThe endpoint validates the Supabase access token against Supabase Auth before calling OpenAI. The OpenAI key is only read server-side by `api/generate-script.js`. Set a usage budget/rate limit for the OpenAI project.\n\nThe database migration `supabase/migrations/20261230_add_ai_script_preferences.sql` adds the user's audience and topic context fields to `generation_templates`. It has already been applied to the connected Supabase project.

## Deployment

The Vercel project can serve the repository as a static site from the root. No framework preset or build command is required. The Git branch `phase-1/shortory-foundation` is intended for review before merging to `main`.

## Security notes

- The frontend includes only the Supabase publishable key.
- Queries include the signed-in user's ID in addition to relying on RLS.
- The database schema and policies are not changed by this frontend foundation.
- A real multi-account isolation test and an end-to-end auth test are still required before production approval.
