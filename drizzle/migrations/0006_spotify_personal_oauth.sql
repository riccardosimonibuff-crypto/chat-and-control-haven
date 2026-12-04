CREATE TABLE public.spotify_accounts (user_id uuid PRIMARY KEY, spotify_id text NOT NULL, display_name text NOT NULL, product text NOT NULL DEFAULT '', access_token_ciphertext text NOT NULL, refresh_token_ciphertext text NOT NULL, expires_at timestamptz NOT NULL, reconnect_required boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.spotify_accounts TO service_role;
ALTER TABLE public.spotify_accounts ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.spotify_oauth_states (state uuid PRIMARY KEY, user_id uuid NOT NULL, verifier_ciphertext text NOT NULL, redirect_uri text NOT NULL, expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes');
GRANT ALL ON public.spotify_oauth_states TO service_role;
ALTER TABLE public.spotify_oauth_states ENABLE ROW LEVEL SECURITY;