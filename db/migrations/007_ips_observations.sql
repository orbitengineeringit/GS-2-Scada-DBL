-- Read-only IPS01 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips01_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips01_signal_time ON ips01_observations(signal, sampled_at DESC);
ALTER TABLE ips01_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips01_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips01_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips01_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips01_observations TO service_role;
    DROP POLICY IF EXISTS ips01_gateway ON ips01_observations;
    CREATE POLICY ips01_gateway ON ips01_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Read-only IPS03 observation history. Only approved gateway mappings write here.
CREATE TABLE IF NOT EXISTS ips03_observations (
  sampled_at timestamptz NOT NULL,
  signal text NOT NULL,
  value jsonb,
  quality text NOT NULL CHECK (quality IN ('good','bad','uncertain','missing')),
  PRIMARY KEY (sampled_at, signal)
);
CREATE INDEX IF NOT EXISTS ips03_signal_time ON ips03_observations(signal, sampled_at DESC);
ALTER TABLE ips03_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ips03_observations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON ips03_observations FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON ips03_observations FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN
    GRANT SELECT, INSERT ON ips03_observations TO service_role;
    DROP POLICY IF EXISTS ips03_gateway ON ips03_observations;
    CREATE POLICY ips03_gateway ON ips03_observations TO service_role USING (true) WITH CHECK (true);
  END IF;
END $$;
