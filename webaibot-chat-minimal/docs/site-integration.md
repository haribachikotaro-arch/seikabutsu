# チャット API 組み込みガイド（サイト開発向け）

既存の Next.js サイトに、記事について質問できる AI チャットと記事検索を組み込むための資料です。
ここでは、API処理の構造ではなく、サイト側から何をどう呼べばよいかのみを記述します。

## 1. 全体の流れ

```
[ブラウザ]
  1. Turnstile（ボット対策）のウィジェットでトークンを受け取る
  2. POST /session にトークンを送り、セッショントークンを受け取る（30分有効）
  3. POST /chat・GET /search・POST /feedback を、Authorization: Bearer <セッショントークン> 付きで呼ぶ
```

- API はブラウザから直接呼びます（Next.js のサーバーを経由する必要はありません）
- Cookie は使いません。セッショントークンはメモリ（React の state など）に持ってください
- チャットの返事は、Vercel AI SDK の **UI Message Stream** 形式で少しずつ届きます。`@ai-sdk/react` の `useChat` でそのまま受け取れます

## 2. 接続先と環境変数

| 環境 | API の URL | Turnstile のサイトキー |
|---|---|---|
| 本番の Worker | `https://webaibot-api.datadreamersweb.workers.dev` | 公開まではテスト用 `1x00000000000000000000AA`。公開時に本物に差し替える |
| ローカルの Worker（`npm run dev`） | `http://localhost:8787` | テスト用 `1x00000000000000000000AA` |

テスト用のサイトキーは、Cloudflare が用意している「必ず成功する」キーです。チェックボックスが出ますが、押すだけで通ります。

Next.js 側の `.env.local`（Vercel では Environment Variables）の例:

```
NEXT_PUBLIC_CHAT_API_URL=https://webaibot-api.datadreamersweb.workers.dev
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
```

### 呼び出せるオリジン（CORS）

API を呼べるのは、次のオリジンのページだけです。それ以外のページからは、ブラウザが API の応答をブロックします。

- API 側の `SITE_BASE_URL` のオリジン（本番サイトのドメイン）
- API 側の `ALLOWED_ORIGIN` に並べたもの。今は `http://localhost:3000` を登録済み

`localhost:3000` 以外のポートや、Vercel のプレビュー URL から試すときは、API 側の `ALLOWED_ORIGIN` に追加してもらってください（カンマ区切り）。

## 3. エンドポイント

すべて JSON です。エラーは共通で次の形で返ります。

```jsonc
{ "error": { "code": "invalid_session", "message": "セッションが無効か、期限切れです。…" } }
```

### 3.1 `POST /session` — セッションを発行する

Turnstile のトークンを、30分有効のセッショントークンに交換します。

```jsonc
// リクエスト
{ "turnstileToken": "<Turnstile ウィジェットから受け取った値>" }

// レスポンス 200
{ "sessionToken": "eyJ…", "expiresAt": "2026-11-30T05:15:33.000Z" }
```

- Turnstile のトークンは **1回しか使えず、約5分で切れます**。`/session` を呼び直すときは、ウィジェットをリセットして新しいトークンを受け取ってください
- 失敗: `403 turnstile_failed`（トークンが無効・使用済み）、`400 invalid_request`

### 3.2 `POST /chat` — 質問して回答を受け取る

`useChat`（`DefaultChatTransport`）が送る形のまま受け付けます。自分で組み立てる必要はありません。

```jsonc
// リクエスト（useChat が自動で送る）
{
  "id": "…",
  "messages": [
    { "id": "m1", "role": "user", "parts": [{ "type": "text", "text": "スポーツ班はどんな活動をしていますか？" }] }
  ]
}
```

- 最後のメッセージは `role: "user"` にする
- 質問は **500文字まで**（超えると `400 question_too_long`）
- 会話の履歴は、直前の6発言まで使います（それより前は送っても無視します）。各発言は1,000文字で切ります

**レスポンス**は UI Message Stream（Server-Sent Events）です。`useChat` を使うと、assistant のメッセージに次のように入ります。

| 届くもの | `useChat` での見え方 | 内容 |
|---|---|---|
| 記事カード | `message.parts` の `{ type: "data-articles", data: ArticleCard[] }` | 回答の根拠に使った記事（最大5件）。回答の文より先に届く |
| 出典 | `message.parts` の `{ type: "source-url", sourceId, url, title }` | 記事カードと同じ記事の URL。記事ごとに1つ |
| 回答 | `message.parts` の `{ type: "text", text }` | AI の回答。文中の `[1]` `[2]` は、記事カードの何番目かを指す |
| メタデータ | `message.metadata` | `{ logId, model, degraded }`（下を参照） |

`message.metadata`:

| 項目 | 意味 |
|---|---|
| `logId` | この回答の ID。評価（`POST /feedback`）に使う |
| `model` | 回答を作ったモデル名（表示しなくてよい） |
| `degraded` | `true` なら、混雑などで AI の回答を作れず、決まった文と記事カードだけを返した |

`degraded: true` のときの回答文は次のどれかです（そのまま表示してかまいません）。

- 「ただいま混み合っているため、回答を作成できませんでした。関連しそうな記事はこちらです。」
- 「ただいま混み合っているため、回答を作成できませんでした。時間をおいて再度お試しください。」
- 「記事の検索中にエラーが発生しました。時間をおいて再度お試しください。」

失敗（ストリームが始まる前に返る）: `401 invalid_session`、`400 question_too_long`・`invalid_request`、`429 rate_limited`

### 3.3 `GET /search` — 記事を探す（AI を使わない）

```
GET /search?q=フットサル&limit=10&category=活動記録
Authorization: Bearer <セッショントークン>
```

| パラメータ | 必須 | 内容 |
|---|---|---|
| `q` | ○ | 検索語（1〜200文字） |
| `limit` | | 件数（1〜20、既定は10） |
| `category` | | カテゴリ名で絞り込む（microCMS の categories の名前と完全一致） |

```jsonc
// レスポンス 200
{ "items": [ArticleCard, …] }
```

### 3.4 `POST /feedback` — 回答を評価する

```jsonc
// リクエスト（Authorization ヘッダーが必要）
{ "logId": "<message.metadata.logId>", "rating": 1, "comment": "任意、200文字まで" }

// レスポンス 200
{ "ok": true }
```

- `rating` は `1`（よい）か `-1`（よくない）。同じ回答にもう一度送ると上書きします
- 評価できるのは、**同じセッションで受け取った回答だけ**です。セッションを取り直したあとに、前のセッションの回答を評価すると `404 log_not_found` になります

### 3.5 `ArticleCard`（記事カード）

```ts
interface ArticleCard {
  id: string;               // microCMS のコンテンツ ID
  title: string;
  url: string;              // 記事ページの URL（SITE_BASE_URL + /articles|works|group/{slug}）
  excerpt: string;          // 抜粋（120文字程度）
  publishedAt: string | null;
  category: string | null;  // カテゴリ名（group は null）
  score: number;            // 並び順の参考値（表示しなくてよい）
}
```

`url` は記事を取り込んだときの `SITE_BASE_URL` で作られます。今は本番の `SITE_BASE_URL` が `http://localhost:3000` なので、リンクはローカルのサイトを指します（公開時に本番ドメインへ切り替えます）。

## 4. 回数制限

| 対象 | 上限 | 数え方 |
|---|---|---|
| `POST /chat` | 1分あたり10回 | IP アドレスごと、セッションごとの両方 |
| `POST /session`・`GET /search`・`POST /feedback` | それぞれ1分あたり30回 | IP アドレスごと |

超えると `429 rate_limited` と `Retry-After: 60` ヘッダーが返ります。「少し待ってから送ってください」と表示してください。

## 5. 実装例（Next.js / React）

使うパッケージ: `ai`、`@ai-sdk/react`、Turnstile のウィジェット（ここでは `@marsidev/react-turnstile` を例にしますが、ほかの方法でもかまいません）。

### 5.1 セッションの管理

セッションは30分で切れます。`useChat` の `headers` には非同期の関数を渡せるので、**送信のたびに有効なセッションを用意する** 形にすると、期限切れを意識せずに済みます。

```ts
// lib/chatSession.ts
const API = process.env.NEXT_PUBLIC_CHAT_API_URL!;

let session: { token: string; expiresAt: number } | null = null;

/** 有効なセッショントークンを返す。なければ（期限の1分前を過ぎていれば）取り直す */
export async function getSessionToken(getTurnstileToken: () => Promise<string>): Promise<string> {
  if (session && session.expiresAt - Date.now() > 60_000) return session.token;
  const res = await fetch(`${API}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turnstileToken: await getTurnstileToken() }),
  });
  if (!res.ok) throw new Error(`session ${res.status}`);
  const data = (await res.json()) as { sessionToken: string; expiresAt: string };
  session = { token: data.sessionToken, expiresAt: Date.parse(data.expiresAt) };
  return session.token;
}

/** 401 を受け取ったときに呼ぶ（次の送信で取り直す） */
export function clearSession() {
  session = null;
}
```

`getTurnstileToken` は「新しい Turnstile トークンを受け取るまで待つ」関数です。ウィジェットの `onSuccess` で受け取った値を Promise で返し、使ったらウィジェットをリセットして次のトークンに備えてください。

### 5.2 チャット画面

```tsx
"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { clearSession, getSessionToken } from "@/lib/chatSession";

const API = process.env.NEXT_PUBLIC_CHAT_API_URL!;

type ArticleCard = { id: string; title: string; url: string; excerpt: string; publishedAt: string | null; category: string | null };
type ChatMessage = UIMessage<{ logId: string; model?: string | null; degraded?: boolean }, { articles: ArticleCard[] }>;

export function Chat({ getTurnstileToken }: { getTurnstileToken: () => Promise<string> }) {
  const { messages, sendMessage, status, error, regenerate } = useChat<ChatMessage>({
    transport: new DefaultChatTransport({
      api: `${API}/chat`,
      headers: async () => ({ Authorization: `Bearer ${await getSessionToken(getTurnstileToken)}` }),
    }),
    onError: (e) => {
      // セッション切れ（invalid_session）なら、次の送信で取り直す
      if (e.message.includes("invalid_session")) clearSession();
    },
  });

  return (
    <div>
      {messages.map((m) => (
        <div key={m.id}>
          {m.parts.map((p, i) => {
            if (p.type === "text") return <p key={i}>{p.text}</p>;
            if (p.type === "data-articles")
              return (
                <ol key={i}>
                  {p.data.map((a) => (
                    <li key={a.id}>
                      <a href={a.url}>{a.title}</a>
                      <small>{a.excerpt}</small>
                    </li>
                  ))}
                </ol>
              );
            return null; // source-url は data-articles と同じ記事なので、表示しなくてよい
          })}
        </div>
      ))}

      {error && <button onClick={() => regenerate()}>もう一度送る</button>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem("q") as HTMLInputElement;
          if (!input.value.trim()) return;
          sendMessage({ text: input.value });
          input.value = "";
        }}
      >
        <input name="q" maxLength={500} disabled={status !== "ready"} />
        <button disabled={status !== "ready"}>送信</button>
      </form>
    </div>
  );
}
```

ポイント:

- 記事カード（`data-articles`）は回答の文より先に届くので、カードを先に表示し、その下に回答が流れてくる形にできます
- 回答中の `[1]` は記事カードの1番目を指します。リンクに置き換えて表示すると親切です
- 入力欄は `maxLength={500}` にしておくと、`question_too_long` を防げます

### 5.3 評価ボタン

```ts
async function sendFeedback(logId: string, rating: 1 | -1, token: string) {
  await fetch(`${API}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ logId, rating }),
  });
}
// logId は message.metadata?.logId
```

## 6. ローカルで開発するとき

どちらでも開発できます。

| 方法 | API の URL | 必要なこと |
|---|---|---|
| 本番の Worker を使う（手軽） | `https://webaibot-api.datadreamersweb.workers.dev` | サイトを `http://localhost:3000` で動かす（ほかのポートなら API 側の `ALLOWED_ORIGIN` に追加が必要） |
| ローカルの Worker を使う | `http://localhost:8787` | API のリポジトリで `.dev.vars` を用意して `npm run dev`（[README](../README.md) の「開発」） |

どちらも本物の記事データ（Supabase）と AI（Gemini）を使います。AI の無料枠を使うので、自動テストなどで大量に送らないでください。

## 7. 画面に入れてほしい注意書き

- 「質問内容は回答の作成のために外部の AI サービスに送信されます。個人情報は入力しないでください。」
  - 回答の作成に使っている AI（Gemini の無料枠）は、送った内容を学習に使う場合があります
  - 会話は匿名で90日間保存します（メールアドレスや電話番号らしきものは伏せてから保存）
- プライバシーポリシーにも同じ内容を追記してください

## 8. 困ったとき

| 症状 | よくある原因 |
|---|---|
| ブラウザのコンソールに CORS エラー | 開いているページのオリジンが許可されていない（§2） |
| `/session` が `403 turnstile_failed` | Turnstile のトークンを使い回した・5分以上たった。サイトキーとシークレットキーの組み合わせが違う（テスト用と本物を混ぜている） |
| `/chat` が `401 invalid_session` | セッションが30分で切れた。`/session` を呼び直す |
| 「該当する記事が見つかりませんでした」ばかり | 記事がまだ取り込まれていない、または質問が記事の内容と合っていない |
| 回答の代わりに「混み合っているため…」 | AI の回数制限。`degraded: true` なので、記事カードだけ表示する |
