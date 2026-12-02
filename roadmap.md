# Roadmap

- [x] Sign-in, multi-account Google storage, merged calendar/email tools, voice + mute.
- [x] Self-modification: per-user system_configurations read each chat turn + update_system_configuration tool.
- [ ] End-to-end test of sign-in, Google linking, wakeword and voice in a real browser (needs user's mic/Google login).
- [x] Telegram: private expiring pairing, encrypted delegated RLS session, shared Gemini tools/history, authenticated setup, deduplication and automated tests.
- [ ] Activate and verify Telegram end-to-end: requires publishing this version, then Rete & Connessione → Collega Telegram and the user's Avvia confirmation in Telegram; the published webhook is not yet available.
- [ ] Confirm a live Gemini response: signed-in chat persisted the diagnostic prompt but no answer arrived within the browser test window; provider response remains unverified (shared engine behavior preserved).
