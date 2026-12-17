-- Separate process feedback from the OHT rule engine. Forward-only event journal.
CREATE TABLE IF NOT EXISTS process_trip_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plant text NOT NULL,
  signal text NOT NULL CHECK (right(signal,5)='_trip'),
  raised_at timestamptz NOT NULL,
  cleared_at timestamptz CHECK (cleared_at >= raised_at),
  acknowledged_at timestamptz,
  acknowledged_by text,
  UNIQUE(plant, signal, raised_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_trip ON process_trip_events(plant,signal) WHERE cleared_at IS NULL;
CREATE INDEX IF NOT EXISTS process_trip_recent ON process_trip_events(plant,raised_at DESC);
ALTER TABLE process_trip_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON process_trip_events FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON process_trip_events FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON process_trip_events FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT, UPDATE ON process_trip_events TO service_role;
    DROP POLICY IF EXISTS trip_gateway ON process_trip_events;
    CREATE POLICY trip_gateway ON process_trip_events FOR ALL TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Only validated boolean feedback, never a guessed threshold or a command.
CREATE OR REPLACE FUNCTION public.record_trip_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  scope text := TG_ARGV[0];
  newer integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(scope),hashtext(NEW.signal));
  -- Ignore delayed observations superseded by newer good feedback.
  EXECUTE format('SELECT 1 FROM public.%I WHERE signal=$1 AND sampled_at>$2 AND quality=''good'' AND jsonb_typeof(value)=''boolean'' LIMIT 1',TG_TABLE_NAME)
    INTO newer USING NEW.signal,NEW.sampled_at;
  IF newer IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.value='true'::jsonb THEN
    INSERT INTO public.process_trip_events(plant,signal,raised_at)
      VALUES(scope,NEW.signal,NEW.sampled_at) ON CONFLICT DO NOTHING;
  ELSE
    UPDATE public.process_trip_events SET cleared_at=NEW.sampled_at
      WHERE plant=scope AND signal=NEW.signal AND cleared_at IS NULL AND raised_at<=NEW.sampled_at;
  END IF;
  RETURN NEW;
END $$;
DO $$
DECLARE scope text;
BEGIN
  FOREACH scope IN ARRAY ARRAY['intake','wtp','ips01','ips03','ips04','ips06','ips071','ips08','ips12','ips17','ips18','ips20'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS record_trip ON public.%I',scope||'_observations');
    EXECUTE format('CREATE TRIGGER record_trip AFTER INSERT ON public.%I FOR EACH ROW
      WHEN (right(NEW.signal,5)=''_trip'' AND NEW.quality=''good'' AND jsonb_typeof(NEW.value)=''boolean'')
      EXECUTE FUNCTION public.record_trip_transition(%L)',scope||'_observations',scope);
  END LOOP;
END $$;
