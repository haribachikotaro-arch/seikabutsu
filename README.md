# DataDreamers

学生の制作物や活動を紹介するための、公開サイトとメンバー向けスタジオを備えたWebアプリケーションです。Next.js / TypeScriptを中心に構成し、公開用の画面と管理用の画面を同じアプリケーションで提供します。

## 主な機能

- 制作物（Works）と記事（Articles）の一覧・検索・詳細表示
- 制作物の外部サイトをiframeで表示
- メンバー登録、ログイン、メールOTP認証
- メンバー向けStudioでの制作物・記事の作成、編集、公開管理
- 管理者向け画面での権限管理と公開状態の変更
- microCMSとの連携によるコンテンツ管理
- Cloudflare Workers + D1による認証・公開状態・操作履歴の管理

## 技術スタック

- Next.js / React / TypeScript
- Clerk（認証）
- microCMS（コンテンツ管理）
- Cloudflare Workers / D1（API・データベース）
- Playwright（UIテスト）

## 必要な環境

- Node.js 22.13 以降
- npm
- microCMS、Clerk、Cloudflareの各サービスを本番接続する場合は、それぞれのアカウント

## ローカルで起動する

```bash
npm ci
npm run dev
```

ブラウザで <http://localhost:3000> を開きます。

開発時はサンプルデータを使用できます。ローカル用の認証・公開処理は本番サービスとは別のデモ構成です。本番のアカウントや秘密情報をコミットしないでください。

### 環境変数

`.env.example` を `.env.local` にコピーし、使用する環境に合わせて設定します。

```bash
cp .env.example .env.local
```

主な設定項目は次のとおりです。

- Clerkの公開キーとシークレット
- `WORKER_SHARED_SECRET`（Next.jsとWorkerで同じ値）
- `MICROCMS_WORKER_URL`
- `MICROCMS_WORKER_TOKEN`
- Clerkの許可メールドメイン、招待コード関連の設定
- `INVITE_SESSION_SECRET`（招待確認Cookieの署名用。32文字以上のランダム値。Clerkのキーとは別の値にする）
- `SITE_ORIGIN`（サイトの公開URL。本番では必須で、未設定だと書き込みとログインを拒否します）

`INVITE_SESSION_SECRET` は次のコマンドで生成できます。

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

`.env.local` と `.dev.vars` はGitにコミットしないでください。Worker専用の秘密情報は`.dev.vars`またはCloudflare WorkersのSecretに保存します。

## 画面とURL

| URL | 内容 |
| --- | --- |
| `/` | トップページ、注目の制作物、活動紹介 |
| `/works` | 制作物の一覧・検索 |
| `/works/:slug` | 制作物の詳細、外部サイトの埋め込み |
| `/articles` | 記事の一覧・検索 |
| `/articles/:slug` | 記事の詳細 |
| `/about` | DataDreamersの紹介 |
| `/login` | ログイン |
| `/register` | メンバー登録 |
| `/studio` | 自分の制作物・記事の管理 |
| `/studio/new/works` | 制作物の新規作成 |
| `/studio/new/articles` | 記事の新規作成 |
| `/studio/edit/:kind/:id` | 既存コンテンツの編集 |
| `/admin` | 管理者向けの権限・公開管理 |

## プロジェクト構成

```text
src/app/                 Next.jsの画面とRoute Handler
src/components/          共通UI
src/lib/                 型、シードデータ、共通ロジック
worker/                  Cloudflare WorkerとD1スキーマ
public/                  静的ファイル（public/uploads/ は開発用デモの保存先でGit管理外）
scripts/                 UIチェック、アセット生成など
legacy/                  旧HTML / JavaScript / CSS
 tests/                  ユニットテスト
```

## WorkerとD1をローカルで使う

```bash
npx wrangler d1 execute datadreamers --local --file worker/schema.sql
npm run worker:dev
```

WorkerのローカルSecretは`.dev.vars`に設定します。`SITE_ORIGIN` は `wrangler.jsonc` に書かず、ローカルでは `.dev.vars` に `SITE_ORIGIN=http://localhost:3001` のように設定します。未設定の場合、Workerはすべてのリクエストを拒否します。

## 公開前の権限・埋め込み設定

記事と成果物の編集・下書き閲覧は、投稿者本人または管理者に限ります。所有者情報のない旧投稿、お知らせ、グループ紹介は管理者が管理します。

管理画面の埋め込み許可リストには、実際に使用する HTTPS オリジンを登録してください。登録されていない作品は別タブで開きます。

`WORKER_API_URL` が指す D1 版 Worker を更新する場合は、先に既存の本番 D1 にスキーマを適用します。

```bash
npx wrangler d1 execute datadreamers --remote --file worker/schema.sql
```

初期の許可リストを環境変数で用意する場合は、D1 版 Worker では `EMBED_ORIGINS`、Next.js が認可を行う microCMS 接続では `NEXT_PUBLIC_EMBED_ORIGINS` に HTTPS オリジンをカンマ区切りで設定します。

## microCMSを接続する

本番接続では、Next.jsからmicroCMSへ直接アクセスせず、Cloudflare Workerを経由します。

1. `wrangler.jsonc`の`MICROCMS_SERVICE`を設定し、本番の公開URLを `npx wrangler secret put SITE_ORIGIN` で登録する（`wrangler deploy` で消えないようSecretとして登録します）
2. `articles`、`works`、`group`など必要なAPIをmicroCMSに作成する
3. Content APIキーとManagement APIキーをWorker Secretとして登録する
4. Next.jsの`MICROCMS_WORKER_URL`と`MICROCMS_WORKER_TOKEN`を設定する
5. WorkerをデプロイしてからNext.jsをデプロイする

```bash
npm run worker:deploy
npm run build
npm run start
```

画像アップロードにはManagement APIキーを使用します。APIキーをブラウザやNext.jsの公開環境に置かないでください。

### 主なコンテンツ項目

`articles`と`works`では、タイトル、slug、説明、作者、カテゴリ、アイキャッチ、公開状態、更新日時などを扱います。制作物では、技術スタック、アプリURL、リポジトリURL、デモ動画URL、埋め込み状態なども使用します。

## 開発・テスト

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

UIテストは開発サーバーを起動した状態で実行します。

```bash
npm run dev
npm run test:ui
```

UIテストのスクリーンショットは`tmp/screenshots/`に保存されます。

## セキュリティと運用上の注意

- 認証情報、APIキー、共有シークレットをソースコードに書かない
- Clerkの認証処理はNext.js側で行い、WorkerにはClerkキーを設定しない
- WorkerとNext.jsの共有シークレットは同じ値にする
- 公開状態はCMSの状態だけでなく、D1の公開状態も確認する
- 外部iframeの表示成否はブラウザだけでは完全に判定できないため、画面上の確認導線を用意する
- 本番デプロイ前にOTP、登録、画像アップロード、公開・非公開切り替え、CSPを確認する

## 参考ドキュメント

- [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [Clerk token verification](https://clerk.com/docs/reference/backend/verify-token)
- [microCMS Content API](https://document.microcms.io/content-api/introduction)
- [microCMS Management API](https://document.microcms.io/management-api/post-media)
