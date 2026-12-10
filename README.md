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
- `src/shared/api/` はブラウザーと第2工程で移植する API が共有するリクエスト・レスポンス型です。
- `src/worker/index.ts` は Hono の Worker エントリーポイントです。
- `public/` は画像、アイコン、Markdown、`robots.txt` です。
- `legacy/nextjs/` に旧 API のハンドラーと Notion 操作、OAuth のコード交換とリダイレクト処理を保存しています。このディレクトリは Vite と TypeScript の実行・ビルド対象外です。

Cloudflare Vite Plugin が開発時とプレビュー時の Worker を起動します。デプロイ時は単一の Cloudflare Worker が同一オリジンで静的ファイルと API を提供します。`/api` と `/api/*` は Hono が処理し、他の画面の直アクセスは SPA の `index.html` にフォールバックします。

## セットアップ

Node.js 22.12 以上と npm を使用します。第1工程の起動に環境変数や Cloudflare のアカウントは不要です。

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

第1工程では Notion API と OAuth のトークン交換は未移植です。認証コード付きの `/callback` は既存の翻訳済みエラーを表示し、その画面に留まります。

## 環境変数

フロントエンドの公開値が必要な場合は `.env.example` を `.env.local` にコピーします。Vite は公開値を開発起動時と本番ビルド時に読み込みます。値を変更した場合は、開発サーバーの再起動または再ビルドが必要です。

| 旧環境変数 | 移行後の環境変数 | 設定先 | 用途 |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_NOTION_API_CLIENT_ID` | `VITE_NOTION_API_CLIENT_ID` | Vite の `.env.local` またはビルド環境 | Public Integration の Client ID。未設定時は従来どおり Internal Integration の画面動作。 |
| `NEXT_PUBLIC_NOTION_OAUTH_REDIRECT_URL` | `VITE_NOTION_OAUTH_REDIRECT_URL` | Vite の `.env.local` またはビルド環境 | OAuth リダイレクト URL。未設定時はブラウザーのオリジンに `/callback/` を付けた URL。 |
| `NEXT_PUBLIC_NOTION_API_CLIENT_ID` | `NOTION_API_CLIENT_ID` | Worker の `vars`（ローカルでは `.dev.vars`） | 第2工程のトークン交換で使用する Client ID。ブラウザー側と同じ値を使う。 |
| `NEXT_PUBLIC_NOTION_OAUTH_REDIRECT_URL` | `NOTION_OAUTH_REDIRECT_URL` | Worker の `vars`（ローカルでは `.dev.vars`） | 第2工程のトークン交換用。明示する場合はブラウザー側と同じ URL を使う。 |
| `NOTION_SECRET_KEY` | `NOTION_SECRET_KEY` | Workers Secret（ローカルでは `.dev.vars`） | 第2工程の Public Integration のシークレット。 |
| `NOTION_INTERNAL_KEY` | `NOTION_INTERNAL_KEY` | Workers Secret（ローカルでは `.dev.vars`） | 第2工程の Internal Integration のキー。 |

Worker 側の値は第2工程でバインディングから読み込みます。ローカルでは `.dev.vars.example` を `.dev.vars` にコピーして設定します。Cloudflare では非機密の設定を `wrangler.jsonc` の `vars` に記述し、機密値は `npx wrangler secret put NOTION_SECRET_KEY`、`npx wrangler secret put NOTION_INTERNAL_KEY` で必要なものを登録します。機密値に `VITE_` の接頭辞を付けるとブラウザーに公開されるため、Worker 側にだけ設定してください。

## Version History
### v1.1.0-alpha (2025/01/28)
- Next.jsで再構築
- 状態管理をReduxからJotaiに変更

### v1.0.3 (2022/06/09) ⇒ 現在の本番環境Ver.
- URLプロパティについて、コンテキストメニューからURLに遷移できるように対応

### v1.0.0 (2022/03/21)
- システム一般公開
- React + Express + Docker の構成