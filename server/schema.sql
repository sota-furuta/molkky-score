-- モルック記録表（公開版）グループ同期 API のテーブル
-- グループごとに、アプリの state 全体を入れた doc(JSON) を1行で持つ。
CREATE TABLE IF NOT EXISTS groups (
  code       TEXT PRIMARY KEY,
  doc        TEXT NOT NULL,
  revision   INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
