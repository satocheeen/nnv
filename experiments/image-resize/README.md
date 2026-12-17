# 第5B工程 | Workers 上の Wasm 画像縮小比較

画像 URL を 1 件ずつ受け付け、Cloudflare Workers 上で JPEG に縮小し、Base64 と計測結果を返す検証プロジェクトです。1 つの Worker で `sip` と `wasm-image-optimization` を切り替えます。NNV 本体と独立して実行できます。

## 構成とバージョン

| ファイル | 用途 |
| --- | --- |
| `src/index.js` | 認証、画像取得、入力制限、ライブラリ選択、計測、応答 |
| `src/resize/` | ライブラリごとの Wasm 初期化と JPEG 変換 |
| `wrangler.jsonc` | 検証専用 Worker、取得許可オリジン、Workers Logs |
| `.dev.vars.example` | ローカル用シークレットの記入例 |
| `cases.example.json` | 検証用画像、出力サイズと品質の組み合わせ |
| `scripts/benchmark.mjs` | リクエストの実行、結果の集計、JPEG の保存 |

Node.js 22.12.0 以上と npm を使用します。画像処理は `@standardagents/sip` **1.0.1** と `wasm-image-optimization` **2.0.15** を比較します。sip の WebP デコーダーは `@jsquash/webp` **1.5.0**、ビルドと実行は Wrangler **4.171.0** です。`package-lock.json` で依存関係を固定しています。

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
RESIZE_LIBRARY=sip npm run benchmark
RESIZE_LIBRARY=wasm-image-optimization npm run benchmark
```

既定のライブラリは `sip` です。上の 2 回の実行では、同じ `cases.example.json` の JPEG・PNG・WebP 7 件（最大辺 4032 px、最大約 6.55 MiB）を、100×100 px の枠と品質 30・50・70 でそれぞれ 21 回変換します。条件を変える場合は `cases.example.json` をコピーし、両方のコマンドに同じ `-- cases.json` を付けます。`images` には一意の `name` と `url`、`sizes` には `width` と `height`、`qualities` には JPEG 品質、`repeats` には各条件の繰り返し回数（1〜100）を指定します。実行は逐次です。

- `results/<日時>-<ライブラリ>-<識別子>/runs.jsonl` に全結果を 1 リクエスト 1 行で保存します。指定した `library`、HTTP ステータス、エラー、画像メタデータ、計測値、開始時刻、検証 ID、Cloudflare から返る `cf-ray` を確認できます。Worker が JSON を返せなかった場合も `library` は記録されます。
- `summary.csv` にライブラリ・画像・サイズ・品質ごとの成功数、失敗数、成功時の JPEG と Base64 の容量および経過時間の中央値を保存します。失敗があればスクリプトの終了コードは 1 です。
- 成功した画像は同じディレクトリの `.jpg` を開いて確認できます。元画像の取得と画像縮小は Worker 内で実行します。

### リクエストと応答

`POST /resize` に `Authorization: Bearer <EXPERIMENT_TOKEN>` と JSON を送ります。送信例は同じシェルで実行できます。

```sh
curl -sS http://127.0.0.1:8787/resize \
  -H "Authorization: Bearer ${EXPERIMENT_TOKEN}" \
  -H 'Content-Type: application/json' \
  --data '{"url":"https://raw.githubusercontent.com/standardagents/sip/c3886f2ef90ffb7ffa811fb16d608ee1dda1d1f8/tests/fixtures/sample.webp","library":"wasm-image-optimization","width":100,"height":100,"quality":50}'
```

`library` は `sip` または `wasm-image-optimization` で、省略時は `sip` です。`width` と `height` は 1〜512、`quality` は 1〜100 の整数です。省略時は 100×100、品質 50 です。成功応答には `library`、`input` と `output` の形式・幅・高さ・バイト数、`output.base64Bytes`、`base64`、`timings`、`requestId` が含まれます。Base64 は ASCII なので文字数がそのままバイト数になります。失敗時は `ok: false` と `error.code`、`error.message` を返します。

許可した HTTPS オリジンだけに接続し、リダイレクトは追跡しません。Bearer トークンが未設定または短すぎる場合は処理を拒否します。入力は JPEG・PNG・WebP、最大 8 MiB、各辺最大 6000 px、合計最大 1600 万画素、取得タイムアウトは 10 秒です。上限は検証リクエストごとのメモリと入力量を抑えるために設けています。

## Cloudflare 無料プランへのデプロイ

Cloudflare Workers Free のアカウントを使用します。設定の Worker 名と許可オリジンを確認し、既存 Worker と名前が重複しない状態で実行します。

```sh
npx wrangler login
npm run build
npm run deploy
npx wrangler secret put EXPERIMENT_TOKEN
```

初回デプロイ直後はシークレット未設定のためリクエストを拒否します。シークレットにはデプロイ先専用のランダムな値を設定します。クライアント環境の `EXPERIMENT_TOKEN` に同じ値を設定し、デプロイした同じ Worker に対して 2 回実行します。

```sh
export WORKER_URL='https://<検証Workerのホスト>'
RESIZE_LIBRARY=sip npm run benchmark
RESIZE_LIBRARY=wasm-image-optimization npm run benchmark
```

複数回の観測には `repeats` を増やした同じケースファイルを使います。実行順や Wasm の初期化の有無が CPU 使用時間に影響し得るため、最初の観測と繰り返し時の分布を確認します。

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
2. `runs.jsonl` の `experimentId` で `image_resize_started` ログを探し、`library` を確認します。そのレコードの `$metadata.requestId` で絞り込んで invocation log を開きます。`cfRay` がある場合は、末尾の拠点コードを除いた Ray ID で `$metadata.rayId` を検索できます。
3. `$workers.cpuTimeMs` と `$workers.outcome` を各条件に対応付け、HTTP の成否と合わせて比較します。容量は `summary.csv` の `outputBytesMedian` と `base64BytesMedian` を見比べます。CPU 時間は整数 ms に切り捨てられます。10 ms 付近は複数回の観測と outcome を使って判断し、`exceededCpu`（クライアント側で Error 1102 など）が出た場合は上限超過として記録します。Cloudflare が処理を終了すると Worker の JSON が返らない場合があります。

Free の HTTP リクエストの CPU 上限は 10 ms です。この CPU 時間には I/O 待ちを除く Worker の実行が含まれます。ローカル測定値から Free プランへの適合は判定できません。[Workers Logs の項目](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#invocation-log-fields) · [Workers の CPU 制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

## ローカルで確認した結果

ビルド済み Worker をローカルの workerd で実行し、同じ入力 7 件と品質 3 種類で、両方とも 21/21 件の JPEG と Base64 を生成できました。高解像度 JPEG 2 件はいずれも 3000×4000 px で、入力容量は約 6.55 MiB と 3.38 MiB でした。

| ライブラリ | 成功 | 出力寸法 | JPEG 容量 |
| --- | ---: | --- | ---: |
| sip | 21/21 | 100×67、100×75、75×100 px | 1280〜3540 B |
| wasm-image-optimization | 21/21 | 100×66、100×75、75×100 px | 1483〜3866 B |

この画像セットでは、同じ画像・品質の組み合わせすべてで、追加候補の JPEG が 120〜591 B 大きくなりました。ライブラリ省略時の sip、無効なライブラリ指定、認証・許可オリジン・寸法の制限、破損画像、拡大なし、EXIF の向き、アニメーション WebP の扱いも確認しました。

この実行環境の `wrangler dev` からの外部 HTTPS 取得は失敗したため、同じ元画像を別途取得し、workerd の外向き fetch にローカルで供給しました。Worker の処理とベンチマークスクリプトは本番用と同じです。Cloudflare へのデプロイ、CPU 時間およびメモリ使用量の実測は行っていません。

## Worker のバンドルサイズ

| Wrangler 4.171.0 の dry-run | Total Upload | gzip |
| --- | ---: | ---: |
| 追加前の sip Worker | 897.29 KiB | 236.83 KiB |
| wasm-image-optimization 単体の最小 Worker | 6976.60 KiB | 2282.54 KiB |
| 両ライブラリ入りの比較 Worker | 7875.23 KiB | 2516.60 KiB |

単体の最小 Worker はライブラリを読み込んで JPEG を生成する規模確認用の計測です。比較 Worker には 3 つの Wasm モジュールが同梱されます。Cloudflare の現行ドキュメントでは Free の Worker サイズ上限は非圧縮 64 MiB です。実際のアップロードと起動時間はデプロイ時に確認します。[Worker のサイズと起動時間の制限](https://developers.cloudflare.com/workers/platform/limits/#worker-size)

## sip の仕様と制約

- `inspect()` で入力の形式と寸法を確認し、`ready()`、`transform()`、`collect()` で JPEG 出力を取得します。JPEG は libjpeg-turbo の DCT スケーリングと行単位のデコード、PNG は libspng の行単位のデコードを使います。この Worker は取得時間と容量を独立して計れるよう、上限付きで元画像の圧縮済みバイト列を読み切ってから処理します。WebP は sip 内部の jSquash が全体をデコードするため、入力解像度が大きいほどメモリ負荷が高まります。
- 1.0.1 の `width` / `height` は出力枠の上限です。アスペクト比を維持し、拡大は行いません。1000×667 px は 100×100 px 指定で 100×67 px になります。公開 API に中央クロップの指定はありません。
- 出力は JPEG 固定で、透明度は保持されません。出力メタデータはピクセル配列の寸法です。回転を示す EXIF がある JPEG ではビューアーの表示寸法と異なる場合があります。
- sip の `workerd` エクスポートが `sip.wasm` を直接インポートします。WebP 用の `webp_dec.wasm` もモジュールとしてインポートし、sip 1.0.1 が参照する `globalThis.__SIP_CODEC_WASM__.webp` に渡します。このフックは公開型定義に含まれていないため、sip の更新時に再確認が必要です。[sip のソースと API](https://github.com/standardagents/sip) · [sip 1.0.1 の配布パッケージ](https://www.npmjs.com/package/@standardagents/sip/v/1.0.1)

## wasm-image-optimization の仕様と比較上の差

- `wasm-image-optimization/workerd` を明示的に使います。配布パッケージの Worker 用エクスポートは `.wasm` をインポートし、Wrangler が用意する `WebAssembly.Module` を Emscripten に渡します。Worker では、初回の変換リクエストで変換器を初期化し、同じ isolate 内で再利用します。入力形式と寸法の読み取りには両方とも sip の `inspect()` を使います。[2.0.15 の配布パッケージ](https://www.npmjs.com/package/wasm-image-optimization/v/2.0.15) · [Cloudflare Workers の Wasm 仕様](https://developers.cloudflare.com/workers/runtime-apis/webassembly/)
- `fit: 'contain'` でクロップせず、拡大を防ぐよう指定枠を制限します。sip は寸法を四捨五入し、Skia の `contain` は切り捨てるため、1000×667 px の画像は同じ枠でも sip では 100×67 px、追加候補では 100×66 px になります。極端に細長い画像では短辺が 1 px 未満になり、追加候補で JPEG を生成できない場合があります。
- sip は JPEG の EXIF 向きを出力タグとして保持し、追加候補は向きを画素に適用してから縮小します。EXIF で幅と高さが入れ替わる画像では、出力の幅・高さに加えて、非正方形の枠への収まり方にも差が出ます。再サンプリング、色の扱い、JPEG エンコーダーの設定が異なるため、同じ品質の数値でも画質・容量・処理時間に差が出ます。[Skia のデコード・縮小・JPEG エンコードの実装](https://github.com/node-libraries/wasm-image-optimization/blob/v2.0.15/src/cpp/api/image_converter_api.cpp)
- 追加候補は縮小前に入力を原寸の 32 bit 画素へデコードします。1200 万画素の 1 枚で画素バッファは約 46 MiB です。EXIF の向きによっては別の原寸バッファが追加されます。圧縮入力のコピー、Wasm ヒープ、JavaScript、同時リクエストのメモリも isolate ごとの 128 MB 制限に含まれます。共有の 16 MP 入力制限を通過した画像でも、メモリ超過は起こり得ます。Cloudflare でメモリによる失敗が疑われる場合は、HTTP 応答と Workers Logs の outcome、画像の容量と寸法を照合します。[Workers のメモリ制限](https://developers.cloudflare.com/workers/platform/limits/#memory)
- 追加候補は静止 JPEG を指定してもアニメーション WebP の全フレームを原寸でデコードするため、WebP ヘッダーのアニメーションフラグを検査して変換前に HTTP 415 `animated_webp_not_supported` を返します。既存の sip 経路は従来どおりです。既定の比較ケースは静止画です。[2.0.15 のフレームデコード実装](https://github.com/node-libraries/wasm-image-optimization/blob/v2.0.15/src/cpp/api/image_converter_api.cpp)

## 将来 NNV の Hono Worker に組み込む場合

1. NNV のサーバー側に `@standardagents/sip` を追加します。WebP を扱う場合は `@jsquash/webp` も直接依存に追加し、デコーダー Wasm の登録を Hono Worker のモジュール初期化時に行います。
2. NNV の Worker は Cloudflare Vite プラグインでビルドされます。Worker のビルドで sip の `workerd` エクスポートが解決され、両 Wasm が `WebAssembly.Module` として同梱されることを確認します。この検証では Wrangler の標準 Wasm 取り込みを使い、sip に含まれる Node.js 分岐の組み込みモジュールを解決できるよう `nodejs_compat` を有効にしています。NNV のビルドで同じ依存関係を導入する際は互換性フラグとローカル実行を確認します。
3. Wasm を初期化してから、Hono のサーバー側処理で画像を変換します。Vite のクライアント側エントリーから sip をインポートする必要はありません。[Cloudflare Vite プラグインの Wasm 取り込み](https://developers.cloudflare.com/workers/vite-plugin/reference/non-javascript-modules/)
