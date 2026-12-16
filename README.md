<div align="center">
  <h1>
    Notion Network Viewer
  </h1>
  <div>
    <img src="https://img.shields.io/badge/-React-grey.svg?logo=react&flat" alt="React" />
    <img src="https://img.shields.io/badge/-Cloudflare%20Workers-grey.svg?logo=cloudflare&flat" alt="Cloudflare Workers" />
    <img src="https://img.shields.io/badge/-NotionAPI-gray.svg?logo=notion&flat" alt="Notion API" />
    <img src="https://img.shields.io/badge/-Cytoscape-gray.svg?logo=cytoscapedotjs&flat" alt="Cytoscape" />
    <img src="https://img.shields.io/badge/-TypeScript-gray.svg?logo=typescript&flat" alt="TypeScript" />
  </div>

  <img src="./public/nnv-img.png" width="400" />
  <p>
    <a href="https://nnv.satocheeen.com/">
        Web Site
    </a>
  </p>
</div>

## Overview
リレーション項目で繋がった複数のNotionデータベースの関連を可視化するシステムです。

<img src="./public/img/clothes-nnv.png" alt="Sample Image" width="600" />

### Main Features

- リレーション項目を持つNotionデータベースを図示
- ページ間のリレーション作成
- 新規ページ作成
- フィルタ機能


## プロジェクト構成

- `src/main.tsx` は React のエントリーポイントと React Router のルート定義です。
- `src/app/` は画面、SCSS、翻訳、Jotai の状態管理、Cytoscape.js のグラフ描画です。
- `src/shared/api/` はブラウザーと Worker が共有する API のリクエスト・レスポンス型です。
- `src/worker/` は Hono の Worker エントリーポイントと Notion API の処理です。
- `public/` は画像、アイコン、Markdown、`robots.txt` です。

Cloudflare Vite Plugin が開発時とプレビュー時の Worker を起動します。デプロイ時は単一の Cloudflare Worker が同一オリジンで静的ファイルと API を提供します。`/api` と `/api/*` は Hono が処理し、`/callback` と `/callback/` は OAuth のため Worker にルーティングし、他の画面の直アクセスは SPA の `index.html` にフォールバックします。

## セットアップ

Node.js 22.12 以上と npm を使用します。ローカルサーバーの起動には環境変数や Cloudflare アカウントは不要です。Notion と連携する場合は下記の認証方式を設定してください。

```sh
npm ci
npm run dev
```

Vite が表示する URL（既定は `http://localhost:5173`）を開きます。同じオリジンのブラウザーコンソールで次を実行すると、Hono が `{ status: "ok" }` を返します。

```js
await fetch('/api/health').then(response => response.json())
```

| 操作 | コマンド |
| --- | --- |
| ローカル開発 | `npm run dev` |
| 型チェックと本番ビルド | `npm run build` |
| ビルド済み成果物のローカルプレビュー | `npm start` |
| デプロイ用バンドルの確認（公開なし） | ビルド後に `npx wrangler deploy --dry-run` |
| Cloudflare へのデプロイ | `npx wrangler login` で認証後、`npm run deploy` |

## Notion 連携の設定

ローカルの Notion 認証設定は `.dev.vars.example` をコピーして `.dev.vars` に記述します。値の変更後は開発サーバーを再起動します。

| 変数 | 設定先 | 用途 |
| --- | --- | --- |
| `NOTION_API_CLIENT_ID` | Worker の `vars` またはローカルの `.dev.vars` | Public Integration の Client ID。 |
| `NOTION_OAUTH_REDIRECT_URL` | Worker の `vars` またはローカルの `.dev.vars` | OAuth リダイレクト URI（任意）。 |
| `NOTION_SECRET_KEY` | Workers Secret またはローカルの `.dev.vars` | Public Integration の Client Secret。 |
| `NOTION_SESSION_KEY` | Workers Secret またはローカルの `.dev.vars` | Public Integration のセッション暗号化鍵。32 バイトのランダム値を Base64 化したもの。 |
| `NOTION_INTERNAL_KEY` | Workers Secret またはローカルの `.dev.vars` | Internal Integration のキー。 |

Cloudflare で運用する場合は非機密の Worker 設定を `wrangler.jsonc` の `vars` に指定し、使用する方式に応じて `npx wrangler secret put NOTION_SECRET_KEY`、`npx wrangler secret put NOTION_SESSION_KEY`、`npx wrangler secret put NOTION_INTERNAL_KEY` で機密値を登録します。機密値を `VITE_` 付きの変数に設定するとブラウザーに公開されます。

### Internal Integration

1. `.dev.vars` に `NOTION_INTERNAL_KEY` を設定します。Public Integration の設定は未設定にします。
2. Notion で、テスト用のデータベースを Integration に共有します。DB 一覧にはリレーション項目を持つデータベースが表示されます。
3. `npm run dev` を起動し、NNV の設定から DB を選択します。グラフの取得、ページ作成、リレーションの作成・解除を、テスト用データベースで確認します。

### Public Integration

1. `.dev.vars` に `NOTION_API_CLIENT_ID`、`NOTION_SECRET_KEY`、`NOTION_SESSION_KEY` を設定します。暗号化鍵は `openssl rand -base64 32` で生成できます。Public Integration の設定がある環境では、リクエストにトークンがない場合に Internal Integration キーへのフォールバックは行いません。
2. Notion Integration にリダイレクト URI を登録します。未指定時はアプリのオリジンに `/callback/` を付けた URL（Vite の既定ポートなら `http://localhost:5173/callback/`）です。明示する場合は `NOTION_OAUTH_REDIRECT_URL` にアプリと同じオリジンの `/callback` または `/callback/` を指定します。
3. `npm run dev` を起動し、リダイレクト URI と同じオリジンで NNV を開きます。設定画面から Notion を認証し、許可後に DB 選択へ戻り、許可したワークスペースの DB が表示されることを確認します。ページの再読み込み後も同じワークスペースを利用できることを確認します。設定の認証リンクで別のワークスペースを許可した場合は、新しいワークスペースだけが接続先になります。前のデータセットを操作するときは、設定画面からそのワークスペースを再認証します。認証を拒否した場合はコールバック画面にエラーが表示されます。

Hono が OAuth の state を検証し、認可コードを交換します。アクセストークンは AES-256-GCM で暗号化した HttpOnly Cookie に保持します。セッションの有効期限は発行から7日で、暗号化鍵の変更時と期限切れ時は再認証が必要です。セッション Cookie は `SameSite=Strict`、OAuth の state Cookie は有効期間10分の `SameSite=Lax` です。HTTPS では両 Cookie に `Secure` と `__Host-` 接頭辞が付きます。HTTP の OAuth はループバックの開発環境に限ります。OAuth 開始と Notion API の POST は同一オリジンの `Origin` を検証します。

React は `GET /api/oauth/notion/session` で認証方式、接続状態、ワークスペース情報を取得します。旧版の `notionOAuths` は起動時にブラウザーの localStorage から削除されます。

## データソースと表示上限

Notion SDK は `5.35.0`、Notion API は `2026-12-01` を使用します。データセットの定義、ノードのキャッシュと配置、リレーションの識別には Notion のデータソース ID を使います。選択画面には接続先のデータソースが表示され、同じデータベースに複数の候補がある場合は親データベース名も表示します。親データベース ID はデータセットに保存しません。

NNV はデータソースごとに、最終更新日時が新しい順で最大10,000件を取得・表示します。10,000件を超える場合は通知し、取得範囲外のページは削除として扱いません。

データソース単位の定義とキャッシュは `dataSourceDataSets` と `currentDataSourceDatasetId` に保存します。第3工程の配列形式も読み込めます。移行時は `dataSourceDataSets` に形式バージョンと移行済みの記録を含め、データセットと一度に保存します。

## 保存済みデータの移行

同じブラウザー、プロファイル、オリジンで移行版を開くと、旧VPS版の `persist:data` と `persist:operation` を読み込みます。データベース ID で保存した旧Jotai版の `dataSets` と `currentDatasetId` も読み込めます。旧データセットを IndexedDB に退避してから localStorage の旧データセットを解放し、Notion で認証したワークスペースのデータセットを順次変換します。旧OAuthトークンと旧OAuthコールバック用の途中状態は新形式に引き継ぎません。

データセット、プロパティ選択、リレーション、配置、表示設定、ガイド履歴、キャッシュ済みサムネイルと取得済みフラグを引き継ぎます。サムネイルのバイト列はそのまま使います。取得上限で非表示になったページのキャッシュも、取得範囲外にある間は保持します。新規の画像取得・縮小は第5工程の対象です。

Notion で別のワークスペースを認証すると、そのワークスペースの待機データを移行できます。データソースが複数あるデータベース、アクセスできないデータベース、変換に失敗したデータセットは待機状態のまま保存されます。アクセス権や空き容量を確保した後は「移行を再試行」で続行できます。

### ローカルでの確認

1. 旧VPS版と `localhost` は保存領域が別です。旧VPS版を開いたブラウザーの開発者ツールで、トークンを含まないテスト用コピーを作ります。次の例は Chrome のコンソール用です。

   ```js
   const legacy = JSON.parse(localStorage.getItem('persist:data') ?? '{}');
   copy(JSON.stringify({
     'persist:data': JSON.stringify({ dataSets: legacy.dataSets }),
     'persist:operation': localStorage.getItem('persist:operation'),
   }));
   ```

2. `npm run dev` で移行版を起動し、テスト用ブラウザープロファイルの Vite のオリジンで、コピーした JSON を `saved` に代入します。開発者ツールで以下を実行して再読み込みします。

   ```js
   for (const [key, value] of Object.entries(saved)) {
     if (value !== null) localStorage.setItem(key, value);
   }
   location.reload();
   ```

3. 同じ Notion ワークスペースをテスト用インテグレーションで再認証します。移行したデータセットを開いて、配置、ノードと矢印のスタイル、タグ、URLメニュー、サムネイルを確認します。「最新データを取得」で追加・変更・削除が反映されることと、ページ作成、リレーションの作成・解除、データセットの編集・削除を確認します。
4. 再読み込みして重複がないことを確認します。別のワークスペースのデータセットがあれば、該当ワークスペースの認証後に移行されることも確認します。

## Version History
### v1.1.0-alpha (2025/01/28)
- Next.jsで再構築
- 状態管理をReduxからJotaiに変更

### v1.0.3 (2022/06/09) ⇒ 現在の本番環境Ver.
- URLプロパティについて、コンテキストメニューからURLに遷移できるように対応

### v1.0.0 (2022/03/21)
- システム一般公開
- React + Express + Docker の構成
