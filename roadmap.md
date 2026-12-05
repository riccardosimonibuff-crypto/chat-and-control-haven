# Roadmap

- [ ] Spotify: personal OAuth, encrypted tokens, Gemini music tools and dashboard player.
- [ ] Spotify live consent and playback verification (needs the user's Spotify authorization and active Premium device).

- [x] Sign-in, multi-account Google storage, merged calendar/email tools, voice + mute.
- [x] Self-modification: per-user system_configurations read each chat turn + update_system_configuration tool.
- [ ] End-to-end test of sign-in, Google linking, wakeword and voice in a real browser (needs user's mic/Google login).
- [x] Telegram: private expiring pairing, encrypted delegated RLS session, shared Gemini tools/history, authenticated setup, deduplication and automated tests.
- [ ] Telegram live end-to-end: bot and published webhook are active; awaiting the user's Avvia confirmation in Telegram and a real command/reply (pairing invites expire after 10 minutes).
- [ ] Confirm a live Gemini response: signed-in chat persisted the diagnostic prompt but no answer arrived within the browser test window; provider response remains unverified (shared engine behavior preserved).

- [ ] Fix Spotify published return, preserve existing Telegram pairing during authorization renewal, and verify shared tool access.
- [ ] Publish only with website access restricted to the owner and project editors; verify Telegram webhook and Spotify return remain reachable.
