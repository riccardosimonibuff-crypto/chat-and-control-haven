ALTER TABLE public.messages DROP CONSTRAINT messages_source_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_source_check CHECK (source IN ('typed','voice','assistant','telegram'));