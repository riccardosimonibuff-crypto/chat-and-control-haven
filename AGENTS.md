<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep chat and productivity data scoped to the authenticated user, enforced by RLS and authenticated server functions; historical unowned messages must not be assigned implicitly.
- Dedicated multi-account Google OAuth uses one-time persisted PKCE state and encrypted server-only tokens per user and Google subject; never fall back to workspace Gmail/Calendar credentials.
- Native voice recognition must fail closed unless Italian on-device processing is supported; typed and wakeword commands share one persistence/send path, and recognition pauses during speech playback.
- Shared voice preference lives in the root provider and user profile; keep speech browser APIs inside effects or user actions.
- Gemini self-modification stores per-user rules in system_configurations via the user's RLS client; never use the admin client for it (keeps rules user-scoped).

- Share Gemini logic in a server-only engine; web and Telegram wrappers must supply a verified user RLS client so tools and configuration keep the same access boundary.
- Telegram requires a verified webhook secret, the configured private sender/chat, and an expiring one-time pairing; encrypt delegated user sessions server-side and never infer their owner from existing Google accounts.
- Renewing a verified Telegram user's delegated session preserves their completed pairing; only explicit disconnect removes it, avoiding unnecessary repeat invitations.
- Persist Telegram update IDs before running tools and checkpoint replies before delivery; never replay ambiguous tool execution on webhook retries.
- Spotify uses per-user persisted one-time PKCE state and server-only encrypted tokens; verified web/Telegram contexts share the same music tools, with validated commands and no automatic playback retries to avoid duplicate actions.
- Google and Spotify consent use same-tab returns; authenticated server functions atomically consume owner-scoped PKCE state, because popup availability and browser storage differ between preview and published origins.
- Gemini credentials come only from server Secrets, never browser preferences or request overrides, to prevent credential exposure and duplicate connection configuration.

- Keep Gemini Live explicitly opted-in for cloud audio, exclusive with native wakeword/typed submission, and governed by the root output-mute preference; this prevents duplicate requests and silent audio uploads.
- Segment standard speech into short sequential chunks with one lookahead and pitch-preserving playback; this reduces first-audio latency without parallel speech or uncontrolled generation.

- Public web retrieval uses Gemini native search/URL context through the shared authenticated tool boundary; never fetch arbitrary URLs directly or forward user cookies, which avoids private-network access and session leakage.
- Treat web results as untrusted read-only evidence; persist source metadata in a versioned message envelope, strip it from model history and speech, and isolate provider search suggestions in a script-free sandbox.
