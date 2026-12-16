# 第5B工程 | Workers 上の sip 画像縮小

画像 URL を 1 件ずつ受け付け、Cloudflare Workers 上で JPEG に縮小し、Base64 と計測結果を返す検証プロジェクトです。NNV 本体と独立して実行できます。

## 構成とバージョン

| ファイル | 用途 |
| --- | --- |
| `src/index.js` | 認証、画像取得、sip での縮小、計測 |
| `wrangler.jsonc` | 検証専用 Worker、取得許可オリジン、Workers Logs |
| `.dev.vars.example` | ローカル用シークレットの記入例 |
| `cases.example.json` | 検証用画像、出力サイズと品質の組み合わせ |
| `scripts/benchmark.mjs` | リクエストの実行、結果の集計、JPEG の保存 |

Node.js 22.12.0 以上と npm を使用します。画像処理は `@standardagents/sip` **1.0.1**、WebP デコーダー Wasm は sip が内部で使う `@jsquash/webp` **1.5.0**、ビルドと実行は Wrangler **4.171.0** です。`package-lock.json` で依存関係を固定しています。

## セットアップとローカル実行

リポジトリのルートから実行します。

```sh
cd experiments/image-resize
npm ci
npm run build
```

`npm run build` は Wrangler の dry-run で `dist/` に Worker と Wasm を出力します。

初回に `.dev.vars` を作り、`npm run dev` を実行します。既に `.dev.vars` がある場合は既存の値を使用します。

```sh
(umask 077; set -C; node -e 'console.log("EXPERIMENT_TOKEN=" + require("node:crypto").randomBytes(32).toString("hex"))' > .dev.vars)
npm run dev
```

Worker は `http://127.0.0.1:8787` で待ち受けます。サンプルには `raw.githubusercontent.com` への HTTPS アクセスが必要です。取得先を変える場合は `wrangler.jsonc` の `IMAGE_ORIGINS` を、信頼できる取得先の HTTPS オリジンのカンマ区切りにします。ローカルでは `.dev.vars` で上書きできます。

## 検証の実行

Worker を起動したまま、別のターミナルで実行します。

```sh
set -a
. ./.dev.vars
set +a
npm run benchmark
```

既定では MDN と sip のリポジトリにある固定リビジョンの画像を使い、320〜4032 px の JPEG と 1000 px の PNG、WebP を、100×100 px の枠と品質 30・50・70 で比較します。条件を変える場合は `cases.example.json` をコピーして `npm run benchmark -- cases.json` を実行します。`images` には一意の `name` と `url`、`sizes` には `width` と `height`、`qualities` には JPEG 品質、`repeats` には各条件の繰り返し回数（1〜100）を指定します。実行は逐次です。

- `results/<実行ディレクトリ>/runs.jsonl` に全結果を 1 リクエスト 1 行で保存します。HTTP ステータス、エラー、画像メタデータ、計測値、開始時刻、検証 ID、Cloudflare から返る `cf-ray` を確認できます。
- `summary.csv` に画像・サイズ・品質ごとの成功数、失敗数、成功時の容量と時間の中央値を保存します。失敗があればスクリプトの終了コードは 1 です。
- 成功した画像は同じディレクトリの `.jpg` を開いて確認できます。元画像の取得と画像縮小は Worker 内で実行します。

### リクエストと応答

`POST /resize` に `Authorization: Bearer <EXPERIMENT_TOKEN>` と JSON を送ります。送信例は同じシェルで実行できます。

```sh
curl -sS http://127.0.0.1:8787/resize \
  -H "Authorization: Bearer ${EXPERIMENT_TOKEN}" \
  -H 'Content-Type: application/json' \
  --data '{"url":"https://raw.githubusercontent.com/standardagents/sip/c3886f2ef90ffb7ffa811fb16d608ee1dda1d1f8/tests/fixtures/sample.webp","width":100,"height":100,"quality":50}'
```

`width` と `height` は 1〜512、`quality` は 1〜100 の整数です。省略時は 100×100、品質 50 です。成功応答には `input` と `output` の形式・幅・高さ・バイト数、`output.base64Bytes`、`base64`、`timings`、`requestId` が含まれます。Base64 は ASCII なので文字数がそのままバイト数になります。失敗時は `ok: false` と `error.code`、`error.message` を返します。

許可した HTTPS オリジンだけに接続し、リダイレクトは追跡しません。Bearer トークンが未設定または短すぎる場合は処理を拒否します。入力は JPEG・PNG・WebP、最大 8 MiB、各辺最大 6000 px、合計最大 1600 万画素、取得タイムアウトは 10 秒です。上限は検証リクエストごとのメモリと入力量を抑えるために設けています。

## Cloudflare 無料プランへのデプロイ

Cloudflare Workers Free のアカウントを使用します。設定の Worker 名と許可オリジンを確認し、既存 Worker と名前が重複しない状態で実行します。

```sh
npx wrangler login
npm run build
npm run deploy
npx wrangler secret put EXPERIMENT_TOKEN
```

初回デプロイ直後はシークレット未設定のためリクエストを拒否します。シークレットにはデプロイ先専用のランダムな値を設定します。次にクライアント環境へ同じトークンを設定し、`WORKER_URL=https://<検証Workerのホスト> npm run benchmark` を実行します。

## 経過時間と CPU 時間

| 項目 | 計測範囲 |
| --- | --- |
| `timings.fetchMs` | 画像の取得開始からレスポンスボディを読み切るまで |
| `timings.resizeMs` | ヘッダー検査、Wasm の準備、デコード・縮小・JPEG エンコードと出力の収集 |
| `timings.base64Ms` | JPEG から Base64 への変換 |
| `timings.workerMs` | Worker のハンドラー開始から JSON 応答を組み立てる直前まで |
| `clientMs` | ベンチマーク側でリクエストを送信してレスポンスボディを読み切るまで |

Worker 内の各値は `performance.now()` の差分です。Cloudflare 上のタイマーは I/O が発生したときに進むため、CPU を使用していても `resizeMs` や `base64Ms` が 0 になることがあります。実行開始から終了までの Cloudflare 側の経過時間は `$workers.wallTimeMs` で確認できます。[Workers のタイマー仕様](https://developers.cloudflare.com/workers/runtime-apis/performance/)

CPU は Cloudflare が記録する invocation log の `$workers.cpuTimeMs` で確認します。設定済みの Workers Logs は検証 Worker の invocation を 100% サンプリングします。

1. Cloudflare ダッシュボードで検証 Worker の **Observability → Logs** を開き、ベンチマークの実行時間帯を選びます。
2. `runs.jsonl` の `experimentId` で `image_resize_started` ログを探し、そのレコードの `$metadata.requestId` で絞り込んで invocation log を開きます。`cfRay` がある場合は、末尾の拠点コードを除いた Ray ID で `$metadata.rayId` を検索できます。
3. `$workers.cpuTimeMs` と `$workers.outcome` を各条件に対応付け、HTTP の成否と合わせて比較します。CPU 時間は整数 ms に切り捨てられます。10 ms 付近は複数回の観測と outcome を使って判断し、`exceededCpu`（クライアント側で Error 1102 など）が出た場合は上限超過として記録します。Cloudflare が処理を終了すると Worker の JSON が返らない場合があります。

Free の HTTP リクエストの CPU 上限は 10 ms です。この CPU 時間には I/O 待ちを除く Worker の実行が含まれます。ローカル測定値から Free プランへの適合は判定できません。[Workers Logs の項目](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#invocation-log-fields) · [Workers の CPU 制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

## ローカルで確認した結果

Wrangler の dry-run は成功し、アップロード相当の gzip 容量は約 237 KiB でした。ローカルの workerd ではサンプルの 15 条件すべてで JPEG を生成できました。100×100 px の指定に対して出力は 100×67 または 100×75 px、JPEG 容量は 1683〜3499 B でした。認証エラー、許可外オリジン、未対応形式、入力上限での拒否と、80×40 px の指定への変更も確認しました。

検証環境では `wrangler dev` からの外部 HTTPS 取得が失敗したため、画像取得のみ環境の HTTPS プロキシを通し、変換と応答には同じビルド済み Worker を workerd 上で実行しました。Cloudflare へのデプロイと CPU 時間の実測は未実施です。

## sip の仕様と制約

- `inspect()` で入力の形式と寸法を確認し、`ready()`、`transform()`、`collect()` で JPEG 出力を取得します。JPEG は libjpeg-turbo の DCT スケーリングと行単位のデコード、PNG は libspng の行単位のデコードを使います。この Worker は取得時間と容量を独立して計れるよう、上限付きで元画像の圧縮済みバイト列を読み切ってから処理します。WebP は sip 内部の jSquash が全体をデコードするため、入力解像度が大きいほどメモリ負荷が高まります。
- 1.0.1 の `width` / `height` は出力枠の上限です。アスペクト比を維持し、拡大は行いません。1000×667 px は 100×100 px 指定で 100×67 px になります。公開 API に中央クロップの指定はありません。
- 出力は JPEG 固定で、透明度は保持されません。出力メタデータはピクセル配列の寸法です。回転を示す EXIF がある JPEG ではビューアーの表示寸法と異なる場合があります。
- sip の `workerd` エクスポートが `sip.wasm` を直接インポートします。WebP 用の `webp_dec.wasm` もモジュールとしてインポートし、sip 1.0.1 が参照する `globalThis.__SIP_CODEC_WASM__.webp` に渡します。このフックは公開型定義に含まれていないため、sip の更新時に再確認が必要です。[sip のソースと API](https://github.com/standardagents/sip) · [sip 1.0.1 の配布パッケージ](https://www.npmjs.com/package/@standardagents/sip/v/1.0.1)

## 将来 NNV の Hono Worker に組み込む場合

1. NNV のサーバー側に `@standardagents/sip` を追加します。WebP を扱う場合は `@jsquash/webp` も直接依存に追加し、デコーダー Wasm の登録を Hono Worker のモジュール初期化時に行います。
2. NNV の Worker は Cloudflare Vite プラグインでビルドされます。Worker のビルドで sip の `workerd` エクスポートが解決され、両 Wasm が `WebAssembly.Module` として同梱されることを確認します。この検証では Wrangler の標準 Wasm 取り込みを使い、sip に含まれる Node.js 分岐の組み込みモジュールを解決できるよう `nodejs_compat` を有効にしています。NNV のビルドで同じ依存関係を導入する際は互換性フラグとローカル実行を確認します。
3. Wasm を初期化してから、Hono のサーバー側処理で画像を変換します。Vite のクライアント側エントリーから sip をインポートする必要はありません。[Cloudflare Vite プラグインの Wasm 取り込み](https://developers.cloudflare.com/workers/vite-plugin/reference/non-javascript-modules/)
