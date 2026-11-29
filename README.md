# Kaynaşalım

Minimal, mobile-friendly random video chat starter built with React, Vite, TypeScript and Supabase Realtime.

## Setup

1. Install dependencies with `npm install`.
2. Create a Supabase project.
3. Run `supabase/setup.sql` in the Supabase SQL Editor.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to your Vercel environment variables.
5. Deploy from the connected GitHub repository.

Camera access requires HTTPS (Vercel provides HTTPS). Real peer-to-peer connections can require a TURN server on restrictive mobile networks. Add moderation, reporting and blocking before opening the service publicly.