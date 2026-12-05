# WebAIBot チャット 最小サンプル（Next.js）

WebAIBot のチャット API を呼ぶだけの、最小限の Next.js アプリです。
既存サイトにチャットを組み込むときの参考にしてください。API の仕様は同梱の [docs/site-integration.md](docs/site-integration.md) にあります。

## 動かし方

Node.js 20.9 以上が必要です。

```powershell
npm install
copy .env.example .env.local
npm run dev
```

ブラウザで http://localhost:3000 を開き、質問を送ってください。

- **ポートは 3000 のままにしてください。** API は `http://localhost:3000` からの呼び出しだけを許可しています。ほかのポートやドメインから試すときは、API 側の `ALLOWED_ORIGIN` に追加してもらう必要があります
- `.env.example` の Turnstile のサイトキーは、Cloudflare のテスト用（必ず成功する）です

## ファイル

| ファイル | 内容 |
|---|---|
| `app/chat.tsx` | チャット画面。`@ai-sdk/react` の `useChat` で `/chat` を呼び、チャット AI のように回答（`text`）を先に出し、その下に引用した記事（`data-articles` のうち、回答中の `[n]` で示されたもの）のタイトルと URL を並べる |
| `lib/chatSession.ts` | セッション（30分有効）の管理。送信のたびに、期限が近いときだけ `/session` で取り直す |
| `lib/turnstile.ts` | Turnstile（ボット対策）のウィジェット。公式スクリプトを直接読み込み、トークンを1つずつ渡す |
| `app/page.tsx`・`app/layout.tsx` | ページの枠 |

## 流れ

1. ページを開くと Turnstile のウィジェットが表示され、トークンが用意される
2. 最初の送信で、トークンを `POST /session` に送ってセッショントークンを受け取る
3. `POST /chat` に `Authorization: Bearer <セッショントークン>` を付けて質問を送る
4. 回答が少しずつ表示され、回答中の `[1]` `[2]` が出典へのリンクになる。回答の下に、引用した記事のタイトルと URL が並ぶ（混雑で回答を作れなかったときは「関連しそうな記事」を全部並べる）

セッションが切れた（`401 invalid_session`）ときは、「もう一度送る」を押すと取り直して送り直します。

## 既存サイトに組み込むときの注意

- 回答中の `[1]` `[2]` は、`data-articles` の記事の何番目かを指します
- 回答は Markdown（`**太字**` や `- ` の箇条書き）で届くことがあります。サンプルは太字だけを表示しています。本格的に表示するなら `react-markdown` などを使ってください
- 質問は500文字まで、チャットは1分あたり10回までです
- 画面下の注意書き（外部の AI に送信されること・個人情報を入力しないこと）は、本番でも表示してください
- サイトを公開するときは、Turnstile のサイトキーを本物に差し替えます（API 側のシークレットキーも同時に差し替えます）
