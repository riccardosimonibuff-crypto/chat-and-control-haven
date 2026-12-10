# Roadmap

- [ ] Web navigation: public web search and page reading across chat, Live and Telegram, with cited sources and no private-account access.

- [x] Apply voice plan: faster natural speech, mounted Gemini Live, isolated microphone modes, automated checks and browser verification.

- [ ] Persistent connections: complete same-tab Spotify linking without popup blockers, preserve encrypted automatic renewal, keep Google/Telegram/Gemini connections saved, and verify the return flow.
- [x] Gemini Live: mounted opt-in real-time voice with per-user memory, authorized shared tools, transcript persistence and root mute; authenticated browser received a real Google greeting.
- [ ] Human voice acceptance: verify microphone commands, interruptions and perceived speech quality on the user’s devices (requires the user’s real microphone).

- [x] Spotify: personal OAuth, encrypted tokens, Gemini music tools and dashboard player; 9 automated tests passed.
- [ ] Spotify live consent and playback verification (needs the user's Spotify authorization and active Premium device).

- [x] Sign-in, multi-account Google storage, merged calendar/email tools, voice + mute.
- [x] Self-modification: per-user system_configurations read each chat turn + update_system_configuration tool.
- [ ] End-to-end test of sign-in, Google linking, wakeword and voice in a real browser (needs user's mic/Google login).
- [x] Telegram: private expiring pairing, encrypted delegated RLS session, shared Gemini tools/history, authenticated setup, deduplication and automated tests.
- [ ] Telegram live end-to-end: user's pairing is connected and 8 updates completed; verify a fresh command/reply with the user after this release.
- [ ] Confirm a live Gemini response: signed-in chat persisted the diagnostic prompt but no answer arrived within the browser test window; provider response remains unverified (shared engine behavior preserved).

- [x] Fix Spotify published return (HTTP 200), preserve existing Telegram pairing during authorization renewal, and verify shared tool access (19 automated checks passed).
- [x] Publish without broadening the existing private named-only audience; anonymous site access returns 401, and the unsigned Telegram webhook returns 401.
- [ ] Add editor colleagues individually to the published site's Invite only audience (requires the owner to select recipients in Publish; editor permissions alone do not grant site access).
- [ ] Verify Telegram renewal in the live UI (automated renewal checks passed; subsequent sandbox sign-in did not hydrate the app session).
