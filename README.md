# Shortory

Shortory is a lightweight, static web application for saving video ideas, preparing scripts, and organising personal video projects.

## Current foundation

- Email/password authentication through Supabase Auth.
- User-scoped project and script queries.
- Idea capture and project list.
- A manual script outline that saves a video and five scene records.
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

AI generation, fact checking, video rendering, payments, subscriptions, and social publishing are not connected in this foundation. The interface does not claim that these actions have happened. Publishing stays a separate, explicit workflow.

## Deployment

The Vercel project can serve the repository as a static site from the root. No framework preset or build command is required. The Git branch `phase-1/shortory-foundation` is intended for review before merging to `main`.

## Security notes

- The frontend includes only the Supabase publishable key.
- Queries include the signed-in user's ID in addition to relying on RLS.
- The database schema and policies are not changed by this frontend foundation.
- A real multi-account isolation test and an end-to-end auth test are still required before production approval.
