-- ZingTok portable schema. Works on Neon (Postgres) and Turso (SQLite).
-- Run once. Timestamps are milliseconds since the epoch, stored as BIGINT / INTEGER.

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  handle TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  sound TEXT NOT NULL DEFAULT 'Original sound',
  tone INTEGER NOT NULL DEFAULT 0,
  src TEXT,
  "createdAt" BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS reactions (
  id TEXT PRIMARY KEY,               -- videoId|userId|kind
  "videoId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  kind TEXT NOT NULL,
  "createdAt" BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  "videoId" TEXT NOT NULL,
  "videoOwnerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  handle TEXT NOT NULL,
  text TEXT NOT NULL,
  "createdAt" BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "targetOwnerId" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  reason TEXT NOT NULL,
  "createdAt" BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,               -- blockerId|blockedId
  "blockerId" TEXT NOT NULL,
  "blockedId" TEXT NOT NULL,
  "createdAt" BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS videos_owner_idx ON videos ("ownerId", "createdAt");
CREATE INDEX IF NOT EXISTS reactions_video_idx ON reactions ("videoId");
CREATE INDEX IF NOT EXISTS comments_video_idx ON comments ("videoId", "createdAt");
CREATE INDEX IF NOT EXISTS comments_owner_idx ON comments ("videoOwnerId", "createdAt");
