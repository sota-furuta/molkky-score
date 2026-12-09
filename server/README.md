# グループ同期 API のデプロイ手順（Cloudflare Workers + D1）

モルック記録表（公開版）の記録を、グループの合言葉（コード）で共有するための小さなAPIです。
無料枠で足ります（Workers: 10万リクエスト/日、D1: 5GB）。

## 前提
- Cloudflare アカウント
- Node.js（wrangler の実行用）
- 以下のコマンドはすべて、この `server/` フォルダの中で実行します（最初に `cd server` してください）

## 手順

1. **ログイン**
   ```bash
   npx wrangler login
   ```

2. **データベースを作る**
   ```bash
   npx wrangler d1 create molkky-db
   ```
   表示された `database_id` を `wrangler.toml` の `REPLACE_WITH_YOUR_D1_DATABASE_ID` と差し替える。

3. **テーブルを作る**
   ```bash
   npx wrangler d1 execute molkky-db --remote --file=schema.sql
   ```

4. **デプロイ**
   ```bash
   npx wrangler deploy
   ```
   表示された URL（例: `https://molkky-api.<あなたのサブドメイン>.workers.dev`）を控える。

5. **動作確認**
   ```bash
   curl https://molkky-api.<...>.workers.dev/
   # -> {"name":"molkky-sync-api","ok":true}
   curl -X POST https://molkky-api.<...>.workers.dev/api/groups
   # -> {"code":"XXXXXXXXXX"}
   ```

6. **アプリ側への反映**
   デプロイした URL をポチに伝える。`index.html` の `SYNC_API_BASE` に入れて、レビューを経て本番公開する。
   （`SYNC_API_BASE` が空のうちは、アプリ側は同期を「準備中」と表示し、どこにも送信しません）

## デプロイ記録

デプロイしたら、ここに記録を残す（後から接続先と実施日を追えるように）。

| 実施日 | Worker URL | database_id（末尾4文字） | 備考 |
|---|---|---|---|
| （未実施） | | | |

## 月1回のバックアップと動作点検

無料枠の Time Travel は過去7日間だけが対象で、それより前の時点には戻れない。
月1回、次の2点をセットで行う。

1. **バックアップ（D1 export）**
   ```bash
   npx wrangler d1 export molkky-db --remote --output=backup-YYYYMM.sql
   ```
   書き出したファイルは、このリポジトリとは別の場所に保管する。
2. **動作点検**
   - [ ] Worker のルート URL が `{"name":"molkky-sync-api","ok":true}` を返す
   - [ ] テスト用グループを作り、2台目（または別ブラウザ）で参加して記録が共有される
   - [ ] 片方で記録を追加し、もう片方に反映される
   - [ ] アプリ側の同期ステータスが「同期済み」になる

## 復旧と運用

- **データを間違って消した・壊した場合**：D1 には Time Travel（時点復旧）が常時有効で、過去7日間は無料枠でも戻せます。
  ```bash
  npx wrangler d1 time-travel restore molkky-db --timestamp=<戻したい時刻>
  ```
- **バックアップ**：月1回、「月1回のバックアップと動作点検」の節の手順で書き出します（ファイル名は backup-YYYYMM.sql）。
- **グループの行が消えた場合**：参加している端末に記録が残っていれば、次回の同期で同じコードのグループが自動で作り直されます（端末側の記録が正になります）。どの端末にも記録が残っていない場合は復旧できません。（この復旧手順は実地確認が未実施です。デプロイ後に台帳330として確認します）
- **グループコードを失くした場合**：参加中の端末が1台でもあれば、その端末の設定画面でコード確認と参加リンクのコピーができます。全端末で失うと、サーバー側の記録には二度とアクセスできません（コードが唯一の鍵です）。
- **doc が上限（1.5MB）に達した場合**：そのグループは同期できなくなります（記録は端末内に残ります）。新しいグループを作って参加し直すのが引っ越し手順です。
- **グループの削除**：API に削除の手段はありません。不要なグループは放置で問題ありません（容量はごく小さいです）。

## 仕様メモ
- 認証はグループコード自体（10文字・約50bit）。コードを知る人は読み書きできます。記録以外の個人情報は入れない前提です。
- データはグループごとに doc(JSON) を丸ごと保存し、revision で楽観ロックします。競合時のマージはアプリ側が行います。
- doc の上限は 1.5MB です。
