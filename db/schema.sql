-- Réservations La Pause Coiffure (Postgres / Neon)
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS bookings (
  id            bigserial PRIMARY KEY,
  token         text NOT NULL UNIQUE,              -- lien client (annuler / déplacer)
  barber        text NOT NULL,                     -- 'marwen' | 'moncef'
  service       text NOT NULL,                     -- clé de prestation (api/_lib/config.js)
  service_label text NOT NULL,
  price_cents   integer NOT NULL,
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  name          text NOT NULL,
  phone         text NOT NULL,
  email         text NOT NULL,
  pay_mode      text NOT NULL CHECK (pay_mode IN ('onsite','online')),
  status        text NOT NULL CHECK (status IN ('pending_payment','confirmed','cancelled','expired')),
  paid          boolean NOT NULL DEFAULT false,
  stripe_session text,
  stripe_payment_intent text,
  refunded      boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- un coiffeur ne peut pas avoir deux rendez-vous qui se chevauchent
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    barber WITH =, tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('pending_payment','confirmed'))
);
CREATE INDEX IF NOT EXISTS bookings_starts_idx ON bookings (starts_at);

CREATE TABLE IF NOT EXISTS blocks (                -- congés, pauses, créneaux fermés
  id         bigserial PRIMARY KEY,
  barber     text NOT NULL,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blocks_starts_idx ON blocks (starts_at);
