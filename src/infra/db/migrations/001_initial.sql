CREATE TYPE image_status AS ENUM (
  'UPLOADING',
  'PENDING',
  'PROCESSING',
  'PROCESSED',
  'DENIED',
  'FAILED'
);

CREATE TABLE images (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key    TEXT         NOT NULL UNIQUE,
  status        image_status NOT NULL DEFAULT 'UPLOADING',
  content_type  TEXT,
  size_bytes    BIGINT,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  moderated_at  TIMESTAMPTZ,
  denial_reason TEXT
);

CREATE INDEX idx_images_uploading ON images (created_at) WHERE status = 'UPLOADING';
CREATE INDEX idx_images_failed    ON images (updated_at) WHERE status = 'FAILED';

CREATE TABLE outbox_events (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  image_id      UUID        NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  event_type    TEXT        NOT NULL,
  status        TEXT        NOT NULL DEFAULT 'PENDING',
  payload       JSONB       NOT NULL DEFAULT '{}',
  attempt_count INT         NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at     TIMESTAMPTZ,
  locked_by     TEXT
);

CREATE INDEX idx_outbox_pending ON outbox_events (created_at) WHERE status = 'PENDING';
