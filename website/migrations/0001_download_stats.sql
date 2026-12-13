CREATE TABLE IF NOT EXISTS website_download_visitors (
  id TEXT PRIMARY KEY CHECK (length(id) = 64)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS website_download_total (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  total INTEGER NOT NULL CHECK (total >= 0)
);

INSERT OR IGNORE INTO website_download_total (singleton, total) VALUES (1, 0);

CREATE TRIGGER IF NOT EXISTS website_download_count_new_visitor
AFTER INSERT ON website_download_visitors
BEGIN
  UPDATE website_download_total SET total = total + 1 WHERE singleton = 1;
END;
