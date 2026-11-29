# Kaynaşalım

Mobile-friendly random video chat starter built with React, Vite, TypeScript, Supabase Realtime and WebRTC.

## Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor**, paste all of `supabase/setup.sql`, and run it.
3. In **Project Settings > API**, copy the Project URL and the public anon/publishable key.
4. In Vercel > Project > Settings > Environment Variables, add:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = public anon/publishable key
5. Redeploy the Vercel project.

Never put the Supabase `service_role` / secret key in frontend code or Vercel variables prefixed with VITE_.

## Notes

- Camera access requires HTTPS; Vercel provides HTTPS.
- This MVP matches anonymous sessions and exchanges WebRTC signaling through Supabase Realtime.
- The current gender preference buttons are visual only; no user gender verification/profile has been implemented.
- STUN is configured. Some carrier/mobile/Wi-Fi networks require a TURN server for reliable media connectivity.
- Before public launch, add reporting, blocking, age-appropriate safeguards, moderation, rate limits and abuse prevention.
