CREATE TABLE public.telegram_links (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 chat_id text UNIQUE,
 pairing_hash text UNIQUE,
 pairing_expires_at timestamptz,
 session_ciphertext text NOT NULL,
 connected_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT(user_id,chat_id,connected_at,created_at), DELETE ON public.telegram_links TO authenticated;
GRANT ALL ON public.telegram_links TO service_role;
ALTER TABLE public.telegram_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY telegram_links_own_read ON public.telegram_links FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY telegram_links_own_delete ON public.telegram_links FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE TABLE public.telegram_updates (
 update_id bigint PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 chat_id text NOT NULL,
 status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','reply_ready','completed','failed')),
 reply text,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.telegram_updates TO service_role;
ALTER TABLE public.telegram_updates ENABLE ROW LEVEL SECURITY;
