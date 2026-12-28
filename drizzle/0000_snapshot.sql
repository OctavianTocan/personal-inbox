CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL CHECK(revision>0),
  captured_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  previous_payload TEXT
);
