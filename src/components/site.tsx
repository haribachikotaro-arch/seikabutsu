"use client";
import Link from "next/link";
import OfficialPage, { OfficialIntro } from "./official";
import { GroupManager, GroupPages, NewsEditor, NewsPage } from "./groups";
import AuthenticationLogin from "./authentication-login";
import AuthenticationSignup from "./authentication-signup";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef } from "react";
import { SignIn, useAuth, UserButton } from "@clerk/nextjs";
import ReactMarkdown from "react-markdown";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { seed } from "@/lib/seed";
import { GROUP_SEEDS, type GroupProfile } from "@/lib/group-data";
import {
  type Entry,
  type Member,
  type Kind,
  emptyEntry,
  validateEntry,
  imageError,
  publicUrl,
} from "@/lib/model";
type RequestFn = (path: string, options?: RequestInit) => Promise<any>;
const date = (s: string) =>
  s
    ? new Date(s)
        .toLocaleDateString("ja-JP", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        })
        .replaceAll("/", ".")
    : "—";
const arrow = <span aria-hidden="true">↗</span>;
function canEmbed(entry: Entry) {
  if (!entry.appUrl) return false;
  if (entry.appUrl.startsWith("/demos/")) return entry.displayMode === "iframe";
  return entry.displayMode === "iframe" && publicUrl(entry.appUrl);
}
function RichBody({ content }: { content: string }) {
  if (!/<(p|h[1-5]|figure|img|ul|ol|blockquote|strong|em|br)\b/i.test(content))
    return <ReactMarkdown>{content}</ReactMarkdown>;
  const html = sanitizeHtml(content, {
    allowedTags: ["h1", "h2", "h3", "h4", "h5", "p", "br", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "a", "blockquote", "pre", "code", "figure", "img", "figcaption", "hr"],
    allowedAttributes: { a: ["href", "target", "rel"], img: ["src", "alt", "width", "height"], figure: ["style"] },
    allowedStyles: { figure: { textAlign: [/^(left|center|right)$/] } },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
  });
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
function Mark() {
  return (
    <img className="mark" src="/images/official/icon-removebg.png" alt="" aria-hidden="true" />
  );
}
function SocialIcon({ type }: { type: "x" | "youtube" | "form" | "qiita" }) {
  if (type === "x") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18.9 2H22l-6.77 7.74L23.2 22h-6.25l-4.9-6.4L6.45 22H3.3l7.24-8.28L2.8 2h6.4l4.43 5.84L18.9 2Zm-1.1 17.9h1.73L8.3 3.98H6.44L17.8 19.9Z" />
      </svg>
    );
  }
  if (type === "youtube") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.12C19.54 3.6 12 3.6 12 3.6s-7.54 0-9.4.48A3 3 0 0 0 .5 6.2 31.2 31.2 0 0 0 .02 12c0 2.03.16 4.05.48 5.8a3 3 0 0 0 2.1 2.12c1.86.48 9.4.48 9.4.48s7.54 0 9.4-.48a3 3 0 0 0 2.1-2.12c.32-1.75.48-3.77.48-5.8s-.16-4.05-.48-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
      </svg>
    );
  }
  if (type === "qiita") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.1 2.5h15.8v19H4.1v-19Zm2.1 2.1v14.8h11.6V4.6H6.2Zm2.1 3.1h4.3a3.1 3.1 0 0 1 3.1 3.1v4.8h-2.1v-4.8c0-.55-.45-1-1-1H8.3V9.8Zm0 5.9h4.1v2.1H8.3v-2.1Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v3h16V5H4Zm0 5v9h16v-9H4Zm2 2h5v2H6v-2Zm0 3h8v2H6v-2Z" />
    </svg>
  );
}
function Cover({
  entry,
  className = "",
}: {
  entry: Entry;
  className?: string;
}) {
  return (
    <img
      className={"cover " + className}
      src={entry.eyecatch || "/images/field-notes.svg"}
      alt={entry.imageAlt || entry.title}
    />
  );
}
function Tags({ entry }: { entry: Entry }) {
  return (
    <div className="tech">
      {entry.techStack.map((t) => (
        <span key={t}>{t}</span>
      ))}
    </div>
  );
}
export default function Site(props: {
  path: string[];
  demo: boolean;
  localWrite: boolean;
}) {
  return props.demo ? <Workspace {...props} /> : <Connected {...props} />;
}
function Connected(props: {
  path: string[];
  demo: boolean;
  localWrite: boolean;
}) {
  const { isLoaded, isSignedIn } = useAuth();
  return <Workspace {...props} authReady={isLoaded} signedIn={!!isSignedIn} />;
}
function Workspace({
  path,
  demo,
  localWrite,
  signedIn,
  authReady = true,
}: {
  path: string[];
  demo: boolean;
  localWrite: boolean;
  signedIn?: boolean;
  authReady?: boolean;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>(demo ? seed : []);
  const [groups, setGroups] = useState<GroupProfile[]>(GROUP_SEEDS);
  const [newsItems, setNewsItems] = useState<Record<string, any>[]>([]);
  const [member, setMember] = useState<Member | null>(null);
  const [memberLoading, setMemberLoading] = useState(!demo);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!demo);
  const request: RequestFn = useCallback(
    async (url, options = {}) => {
      const res = await fetch("/api/" + url, {
        ...options,
        headers: {
          ...(options.body instanceof FormData
            ? {}
            : { "Content-Type": "application/json" }),
          ...options.headers,
        },
      });
      const data = await res.json();
      if (!res.ok)
        throw Object.assign(
          new Error(
            data.message ||
              (data.error === "authentication_failed"
                ? "ログイン状態または秘密の暗号を確認してください。"
                : data.error) ||
              "通信に失敗しました。時間をおいて再試行してください。",
          ),
          { fields: data.fields, status: res.status },
        );
      return data;
    },
    [],
  );
  const refresh = useCallback(async () => {
    try {
      const result = await request("public");
      setEntries(result.entries);
      setGroups(result.groups || GROUP_SEEDS);
      setNewsItems(result.news || []);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [request]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    let cancelled = false;
    if (demo || !authReady) {
      setMemberLoading(!demo);
      return () => {
        cancelled = true;
      };
    }
    if (!signedIn) {
      setMember(null);
      setMemberLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setMemberLoading(true);
    void request("me")
      .then((d) => {
        if (!cancelled) setMember(d.member);
      })
      .catch(() => {
        if (!cancelled) setMember(null);
      })
      .finally(() => {
        if (!cancelled) setMemberLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, demo, request, signedIn]);
  const section = path[0] || "home";
  const privatePage = ["studio", "admin"].includes(section);
  const portalReady = demo || (authReady && !memberLoading);
  const published = entries.filter((e) => e.status === "published");
  async function enterAdminDemo() {
    try {
      const result = await request("demo-session", { method: "POST", body: JSON.stringify({ role: "admin" }) });
      setMember(result.member);
      router.push("/admin");
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <>
      <a className="skip" href="#main">
        本文へ移動
      </a>
      <div className="site-header"><header className="header wrap">
        <Link className="brand" href="/" aria-label="DataDreamers トップページ">
          <Mark />
          <span>
            DataDreamers<small>学生の制作と、活動の記録</small>
          </span>
        </Link>
        <nav aria-label="メインナビゲーション">
          <Link
            aria-current={section === "works" ? "page" : undefined}
            href="/works"
          >
            成果物
          </Link>
          <Link aria-current={section === "group" || section === "groups" ? "page" : undefined} href="/group">グループ</Link>
          <Link
            aria-current={section === "articles" ? "page" : undefined}
            href="/articles"
          >
            活動記事
          </Link>
          <Link
            aria-current={section === "about" ? "page" : undefined}
            href="/about"
          >
            私たちについて
          </Link>
          <Link
            href="/for-new-dreamers"
            aria-current={section === "for-new-dreamers" ? "page" : undefined}
          >
            新入生の方へ
          </Link>
          <Link
            href="/news"
            aria-current={section === "news" ? "page" : undefined}
          >
            お知らせ
          </Link>
          <Link
            href="/contact"
            aria-current={section === "contact" ? "page" : undefined}
          >
            お問い合わせ
          </Link>
        </nav>
        <Link
          className="studio-link"
          href={!portalReady ? "/studio" : member ? "/studio" : "/login"}
        >
          {!portalReady || member ? "投稿スタジオ" : "メンバーログイン"} <span>↗</span>
        </Link>
        {!demo && authReady && signedIn && <UserButton />}
      </header></div>
      <main id="main" className={"wrap " + (privatePage ? "workspace" : "")}>
        {demo && (
          <div className="sample-note">
            <span className="dot" /> サンプルデータで表示しています{" "}
            <span className="sample-extra">
              — 実際の活動・制作実績ではありません
            </span>
          </div>
        )}
        {error && (
          <div role="alert" className="notice error">
            {error} <button onClick={() => void refresh()}>再試行</button>
          </div>
        )}
        {loading ? (
          <div className="page-loading" aria-busy="true" />
        ) : section === "home" ? (
          <Home entries={published} />
        ) : section === "group" || section === "groups" ? (
          <GroupPages groups={groups} entries={published} path={path[1]} />
        ) : section === "news" ? (
          <NewsPage items={newsItems} />
        ) : ["about", "for-new-dreamers", "contact"].includes(section) ? (
          <OfficialPage key={section} page={section} />
        ) : section === "works" || section === "articles" ? (
          path[1] ? (
            <Detail
              entry={published.find(
                (e) => e.kind === section && e.slug === path[1],
              )}
            />
          ) : (
            <Listing
              kind={section}
              entries={published.filter((e) => e.kind === section)}
            />
          )
        ) : (section === "login" || section === "register") && !demo && !authReady ? (
          <div className="page-loading" aria-busy="true" />
        ) : section === "login" || section === "register" ? (
          <div className="member-auth">
            <div className="member-auth-intro">
              <div className="eyebrow">DataDreamers メンバー専用</div>
              <h1>
                {section === "login"
                  ? "制作の続きを、ここから。"
                  : "DataDreamersに参加する"}
              </h1>
              <p>記事や作品を投稿し、制作の過程を残しましょう。</p>
              {section === "register" && !signedIn && !demo && (
                <ol className="registration-steps">
                  <li>学校メール・パスワードを登録</li>
                  <li>メールの確認コードで本人確認</li>
                  <li>投稿スタジオでログイン時と同じ秘密の暗号を入力</li>
                </ol>
              )}
            </div>
            <div className="member-auth-panel">
              {demo ? (
                <>
                  <div className="auth-note">
                    {localWrite
                      ? "ローカル動作確認用です。実際のアカウント登録・公開は行いません。"
                      : "認証サービスの接続準備中です。"}
                  </div>
                  {localWrite && (
                    <div className="auth-actions">
                      <button className="button primary" onClick={() => void enterAdminDemo()}>管理者として試す</button>
                    </div>
                  )}
                </>
              ) : section === "login" ? (
                signedIn ? (
                  <div className="auth-note">
                    すでにログインしています。秘密の暗号を確認するには投稿スタジオへ進んでください。
                    <p><Link className="button primary" href="/studio">投稿スタジオへ →</Link></p>
                  </div>
                ) : (
                  <AuthenticationLogin />
                )
              ) : signedIn ? (
                <div className="auth-note">
                  すでにログインしています。投稿スタジオへ進んでください。
                  <p><Link className="button primary" href="/studio">投稿スタジオへ →</Link></p>
                </div>
              ) : (
                <AuthenticationSignup />
              )}
              <p className="member-auth-switch">
                <Link href={section === "login" ? "/register" : "/login"}>
                  {section === "login" ? "新規登録はこちら" : "ログインへ戻る"} →
                </Link>
              </p>
            </div>
          </div>
        ) : privatePage ? (
          <>
            {!portalReady ? (
              <div className="page-loading" aria-busy="true" />
            ) : !member ? (
              <JoinOrLogin
                signedIn={signedIn}
                request={request}
                onJoin={setMember}
              />
            ) : section === "admin" && member.role !== "admin" ? (
              <section className="auth-page">
                <h1>管理者権限が必要です</h1>
                <Link href="/studio">投稿スタジオへ戻る →</Link>
              </section>
            ) : (
              <>
                <div className="workspace-nav">
                  <Link
                    href="/studio"
                    aria-current={section === "studio" ? "page" : undefined}
                  >
                    投稿スタジオ
                  </Link>
                  {member.role === "admin" && (
                    <Link href="/admin" aria-current={section === "admin" ? "page" : undefined}>
                      管理画面
                    </Link>
                  )}
                  <span>
                    {member.name} ·{" "}
                    {member.role === "admin" ? "管理者" : "編集者"}
                  </span>
                  {demo && (
                    <button
                      onClick={async () => {
                        await request("demo-session", { method: "DELETE" });
                        setMember(null);
                        router.push("/");
                      }}
                    >
                      ログアウト
                    </button>
                  )}
                </div>
                { section === "studio" && path[1] === "groups" ? (
                  <GroupManager request={request} />
                ) : section === "studio" && path[1] === "new" && path[2] === "news" ? (
                  <NewsEditor request={request} />
                ) : section === "studio" && path[1] === "edit" && path[2] === "news" ? (
                  <NewsEditor key={path[3]} request={request} id={path[3]} />
                ) : path[1] === "new" || path[1] === "edit" ? (
                  <Editor
                    key={path.join("/")}
                    kind={path[2] === "articles" ? "articles" : "works"}
                    id={path[1] === "edit" ? path[3] : undefined}
                    member={member}
                    request={request}
                    demo={demo}
                    refresh={refresh}
                    groups={groups}
                  />
                ) : (
                  <Studio
                    member={member}
                    request={request}
                    key={section + ":" + member.role}
                    admin={section === "admin"}
                    demo={demo}
                    refresh={refresh}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <div className="empty">
            <h1>ページが見つかりません。</h1>
            <Link href="/">トップページへ →</Link>
          </div>
        )}
      </main>
      <div className="site-footer"><footer className="footer wrap">
        <div className="footer-top">
          <Link className="brand footer-brand" href="/"><Mark />Data Dreamers</Link>
          <nav className="footer-links" aria-label="フッターナビゲーション">
            <div><Link href="/about">About</Link><Link href="/about">私たちについて</Link><Link href="/group">グループ紹介</Link><Link href="/works">成果物</Link></div>
            <div><Link href="/articles">Activities</Link><Link href="/articles">活動記事</Link><Link href="/studio">投稿スタジオ</Link></div>
            <div><Link href="/for-new-dreamers">New Students</Link><Link href="/news">お知らせ</Link><Link href="/contact">お問い合わせ</Link><Link href="/login">メンバーログイン</Link></div>
          </nav>
        </div>
        <nav className="footer-social" aria-label="Data Dreamers 外部リンク">
          <a href="https://x.com/projectdd2023" target="_blank" rel="noopener noreferrer" aria-label="X（旧Twitter）">
            <SocialIcon type="x" /><span className="footer-social-label">X</span>
          </a>
          <a href="https://www.youtube.com/@DataDreamers-rs6fy" target="_blank" rel="noopener noreferrer" aria-label="YouTube">
            <SocialIcon type="youtube" /><span className="footer-social-label">YouTube</span>
          </a>
          <a href="https://forms.gle/mkyGNmE4JDkCaBQs8" target="_blank" rel="noopener noreferrer" aria-label="お問い合わせフォーム">
            <SocialIcon type="form" /><span className="footer-social-label">Form</span>
          </a>
          <a href="https://qiita.com/DataDreamers" target="_blank" rel="noopener noreferrer" aria-label="Qiita DataDreamers">
            <SocialIcon type="qiita" /><span className="footer-social-label">Qiita</span>
          </a>
        </nav>
        <div className="footer-bottom">© {new Date().getFullYear()} Data Dreamers. All Rights Reserved.</div>
      </footer></div>
    </>
  );
}
function Home({ entries }: { entries: Entry[] }) {
  const works = entries.filter((e) => e.kind === "works");
  const articles = entries.filter((e) => e.kind === "articles");
  const featured = works[0];
  return (
    <>
      <OfficialIntro />
      <div className="intro">
        <h1>学生がつくったものと、その過程。</h1>
        <p>
          アイデアを動くかたちに。DataDreamersの制作と活動を公開しています。
        </p>
      </div>
      <div className="front-grid">
        <section className="featured">
          <div className="section-line">
            <h2>いま、つくっているもの</h2>
            <span>制作物ピックアップ</span>
          </div>
          {featured ? (
            <>
              <Link className="featured-image" href={"/works/" + featured.slug}>
                <Cover entry={featured} />
                <span className="image-link">作品を見てみる {arrow}</span>
              </Link>
              <div className="feature-caption">
                <div>
                  <div className="eyebrow">
                    {featured.category}{" "}
                    <span>／ {date(featured.publishedAt)}</span>
                  </div>
                  <Link href={"/works/" + featured.slug}>
                    <h2>{featured.title}</h2>
                  </Link>
                  <p>{featured.description}</p>
                  <Tags entry={featured} />
                </div>
                <Link
                  className="round-arrow"
                  href={"/works/" + featured.slug}
                  aria-label={featured.title + "の詳細"}
                >
                  ↗
                </Link>
              </div>
            </>
          ) : (
            <p className="empty">公開された作品は、こちらに掲載します。</p>
          )}
        </section>
        <aside className="recent">
          <div className="section-line">
            <h2>最近の活動</h2>
            <Link href="/articles" aria-label="活動記事をすべて見る">
              すべて見る ↗
            </Link>
          </div>
          {articles.slice(0, 3).map((e, i) => (
            <Link
              className={"recent-item " + (i === 0 ? "lead-article" : "")}
              key={e.id}
              href={"/articles/" + e.slug}
            >
              {i === 0 && <Cover entry={e} />}
              <div className="meta">
                {date(e.publishedAt)}
                <span>{e.category}</span>
              </div>
              <h3>{e.title}</h3>
              {i === 0 && <p>{e.description}</p>}
              <span className="read-arrow">↗</span>
            </Link>
          ))}
          <div className="small-about">
            <span className="dot" />
            <p>
              授業の先を、つくって学ぶ。
              <br />
              学生ITコミュニティ、DataDreamers。
            </p>
            <Link href="/about">私たちについて ↗</Link>
          </div>
        </aside>
      </div>
      {works.length > 1 && (
        <section className="more-works">
          <div className="section-line">
            <h2>ほかにも、こんな作品</h2>
            <Link href="/works">成果物をすべて見る ↗</Link>
          </div>
          <div className="work-grid">
            {works.slice(1, 3).map((e) => (
              <WorkItem key={e.id} entry={e} />
            ))}
          </div>
        </section>
      )}
      <section className="bottom-about">
        <span className="eyebrow">DataDreamersについて</span>
        <h2>
          「つくってみたい」を、
          <br />
          ひとりで終わらせない。
        </h2>
        <div>
          <p>
            Webアプリ、ゲーム、身近な課題を解決するツール。
            <br />
            それぞれの興味を持ち寄って、手を動かす学生チームです。
            <br />
            完成した作品だけでなく、試行錯誤も残していきます。
          </p>
          <Link href="/about">私たちの活動を知る ↗</Link>
        </div>
      </section>
    </>
  );
}
function WorkItem({ entry: e }: { entry: Entry }) {
  return (
    <article className="work-item">
      <Link href={"/works/" + e.slug}>
        <Cover entry={e} />
      </Link>
      <div className="eyebrow">
        {e.category}
        <span>{date(e.publishedAt)}</span>
      </div>
      <Link href={"/works/" + e.slug}>
        <h2>
          {e.title}
          <span>↗</span>
        </h2>
      </Link>
      <p>{e.description}</p>
      <Tags entry={e} />
      <p className="author">制作：{e.authorName}</p>
      {e.groupName && <p className="author">グループ：{e.groupName}</p>}
    </article>
  );
}
function Listing({ kind, entries }: { kind: Kind; entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("すべて");
  const [limit, setLimit] = useState(6);
  const filtered = entries.filter(
    (e) =>
      (category === "すべて" || e.category === category) &&
      [e.title, e.description, ...e.techStack]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="page-heading">
        <div className="eyebrow">
          DataDreamersの{kind === "works" ? "制作物" : "記録"}
        </div>
        <h1>{kind === "works" ? "つくったもの。" : "つくる日々の、記録。"}</h1>
        <p>
          {kind === "works"
            ? "アプリも、ゲームも、小さな実験も。気になる作品を、実際に触ってみてください。"
            : "うまくいったことも、つまずいたことも。学生メンバーの活動を綴ります。"}
        </p>
      </div>
      <div className="filter-bar">
        <div className="filter-tabs" aria-label="カテゴリで絞り込み">
          {["すべて", ...new Set(entries.map((e) => e.category))].map((c) => (
            <button
              key={c}
              aria-pressed={c === category}
              onClick={() => {
                setCategory(c);
                setLimit(6);
              }}
            >
              {c}
            </button>
          ))}
        </div>
        <label className="search">
          <span aria-hidden="true">⌕</span>
          <input
            aria-label={kind === "works" ? "作品・技術を検索" : "記事を検索"}
            placeholder={kind === "works" ? "作品・技術を検索" : "記事を検索"}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(6);
            }}
          />
        </label>
      </div>
      {filtered.length === 0 ? (
        <p className="empty">
          該当する{kind === "works" ? "成果物" : "記事"}
          がありません。検索条件を変えてみてください。
        </p>
      ) : kind === "works" ? (
        <div className="work-grid listing">
          {filtered.slice(0, limit).map((e) => (
            <WorkItem key={e.id} entry={e} />
          ))}
        </div>
      ) : (
        <div className="article-list">
          {filtered.slice(0, limit).map((e, i) => (
            <article
              key={e.id}
              className={i === 0 ? "article-row first" : "article-row"}
            >
              <Link href={"/articles/" + e.slug}>
                <Cover entry={e} />
              </Link>
              <div>
                <div className="meta">
                  {date(e.publishedAt)}
                  <span>{e.category}</span>
                </div>
                <Link href={"/articles/" + e.slug}>
                  <h2>{e.title} ↗</h2>
                </Link>
                <p>{e.description}</p>
                <span className="author">{e.authorName}</span>
              </div>
            </article>
          ))}
        </div>
      )}
      {limit < filtered.length && (
        <button
          className="button load-more"
          onClick={() => setLimit((l) => l + 6)}
        >
          もっと見る ↓
        </button>
      )}
    </>
  );
}
function Detail({
  entry: e,
  preview = false,
}: {
  entry?: Entry;
  preview?: boolean;
}) {
  if (!e)
    return (
      <div className="empty">
        <h1>投稿が見つかりません。</h1>
        <p>非公開になったか、URLが変更された可能性があります。</p>
        <Link href="/">トップページに戻る →</Link>
      </div>
    );
  return (
    <article className={"detail " + (e.kind === "articles" ? "reading" : "")}>
      <div className="breadcrumb">
        {!preview && (
          <Link href={"/" + e.kind}>
            {e.kind === "works" ? "成果物" : "活動記事"}一覧
          </Link>
        )}
        <span>／ {e.category}</span>
        {preview && <strong>公開前のプレビュー</strong>}
      </div>
      <div className="detail-heading">
        <div className="meta">
          {date(e.publishedAt)}
          <span>{e.category}</span>
        </div>
        <h1>{e.title || "タイトル未入力"}</h1>
        <p>{e.description}</p>
        <p className="author">
          {e.kind === "works" ? "制作" : "文"}：{e.authorName}
        </p>
        {e.groupName && <p className="author">グループ：{e.groupName}</p>}
      </div>
      <Cover entry={e} />
      {e.kind === "works" && (
        <div className="detail-meta">
          <Tags entry={e} />
          <span>バックエンド：{e.backendType}</span>
          {e.repositoryUrl && (
            <a href={e.repositoryUrl} target="_blank" rel="noopener noreferrer">
              GitHub ↗
            </a>
          )}
          {e.demoVideoUrl && (
            <a href={e.demoVideoUrl} target="_blank" rel="noopener noreferrer">
              デモ動画 ↗
            </a>
          )}
        </div>
      )}
      <div className="prose">
        <RichBody content={e.content} />
      </div>
      {e.kind === "works" && e.appUrl && <Launch entry={e} />}
    </article>
  );
}
function Launch({ entry: e }: { entry: Entry }) {
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [frameHeight, setFrameHeight] = useState(560);
  const [frameZoom, setFrameZoom] = useState(100);
  const [frameFullscreen, setFrameFullscreen] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(
      () =>
        setMessage(
          "画面が表示されない場合、埋め込み制限またはアプリ停止の可能性があります。別のタブでお試しください。",
        ),
      10000,
    );
    return () => clearTimeout(timer);
  }, [active]);
  return (
    <section className="launch">
      <div className="section-line">
        <h2>実際に、触ってみる。</h2>
        <span>
          {e.backendType === "ローカル限定"
            ? "ローカル環境が必要です"
            : "作品の実験台"}
        </span>
      </div>
      <p>外部アプリの稼働状況によっては、表示に時間がかかることがあります。</p>
      <div className="actions">
        {canEmbed(e) && (
          <button
            className="button primary"
            onClick={() => {
              setActive(!active);
              setMessage("");
            }}
          >
            {active ? "画面を閉じる ×" : "このページで開く ↗"}
          </button>
        )}
        <a
          className="button"
          href={e.appUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          別のタブで開く ↗
        </a>
      </div>
      {active && (
        <>
          <div className="embed-controls" aria-label="起動画面の表示設定">
            <label className="embed-slider">表示領域 <input type="range" min="360" max="1200" step="10" value={frameHeight} onChange={event=>setFrameHeight(Number(event.target.value))} aria-label="表示領域の高さ"/><output>{frameHeight}px</output></label>
            <span className="embed-divider" aria-hidden="true" />
            <label className="embed-slider">拡大率 <input type="range" min="50" max="150" step="1" value={frameZoom} onChange={event=>setFrameZoom(Number(event.target.value))} aria-label="ゲーム画面の拡大率"/><output>{frameZoom}%</output></label>
            <button
              type="button"
              className="fullscreen-button"
              onClick={async () => {
                const frame =
                  document.querySelector<HTMLIFrameElement>(".launch iframe");
                if (!frame) return;
                if (document.fullscreenElement) await document.exitFullscreen();
                else await frame.requestFullscreen();
                setFrameFullscreen(!document.fullscreenElement);
              }}
            >
              {frameFullscreen ? "全画面を閉じる" : "全画面で表示"} ⛶
            </button>
          </div>
          <p role="status" className="hint">
            {message}
          </p>
          <iframe
            src={e.appUrl}
            title={e.title + "の実行画面"}
            sandbox={canEmbed(e)
              ? "allow-scripts allow-forms allow-popups allow-downloads allow-same-origin"
              : "allow-scripts allow-forms allow-popups"}
            allowFullScreen
            referrerPolicy="no-referrer"
            style={{ height: `${frameHeight}px`, width: `${10000 / frameZoom}%`, transform: `scale(${frameZoom / 100})`, transformOrigin: "top left" }}
            onLoad={() =>
              setMessage(
                "画面が表示されない場合は、別のタブで開いてください。表示サイズ・拡大率を調整できます。",
              )
            }
            onError={() =>
              setMessage("読み込みに失敗しました。別のタブでお試しください。")
            }
          />
        </>
      )}
    </section>
  );
}
function JoinOrLogin({
  signedIn,
  request,
  onJoin,
}: {
  signedIn?: boolean;
  request: RequestFn;
  onJoin: (m: Member) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="auth-page">
      <h1>{signedIn ? "秘密の暗号を確認" : "メンバーログイン"}</h1>
      {signedIn ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await request("invite/verify", {
                method: "POST",
                body: JSON.stringify({ code }),
              });
              const result = await request("me");
              setCode("");
              onJoin(result.member);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            学校メールの確認後、ログイン時と同じ秘密の暗号を入力してください。
          </p>
          <label>
            秘密の暗号
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoComplete="off"
            />
          </label>
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "確認中…" : "参加して投稿スタジオへ →"}
          </button>
        </form>
      ) : (
        <>
          <p>投稿・編集には、DataDreamersのメンバー認証が必要です。</p>
          <Link className="button primary" href="/login">
            ログインする →
          </Link>
          <p>
            <Link href="/register">初めての方は新規登録 ↗</Link>
          </p>
        </>
      )}
    </section>
  );
}
function AccountModeration({ request }: { request: RequestFn }) {
  const [id, setId] = useState("");
  const [target, setTarget] = useState<{ email: string; banned: boolean } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function moderate(operation: "preview" | "apply") {
    const userId = id.trim();
    if (operation === "apply" && (!target || target.banned ||
        !window.confirm(`${target.email} のアカウントを利用停止しますか？`))) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await request("admin/moderation", {
        method: "POST",
        body: JSON.stringify({ id: userId, operation, confirmedId: operation === "apply" ? userId : undefined }),
      });
      if (operation === "preview") setTarget(result);
      else {
        setTarget(null);
        setId("");
        setMessage("アカウントを利用停止しました。");
      }
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={(event) => { event.preventDefault(); void moderate("preview"); }}>
      <h2>編集者アカウントの利用停止</h2>
      <p>ユーザーIDと権限はClerk DashboardのUsersで確認できます。</p>
      <label>
        ClerkのユーザーID
        <input required value={id} placeholder="user_..." disabled={busy} onChange={(event) => {
          setId(event.target.value);
          setTarget(null);
          setMessage("");
        }} />
      </label>
      <div className="actions">
        <button type="submit" disabled={busy}>対象を確認</button>
        {target && !target.banned && (
          <button type="button" disabled={busy} onClick={() => void moderate("apply")}>利用停止</button>
        )}
      </div>
      {target && <p role="status">{target.email} · {target.banned ? "利用停止済み" : "編集者"}</p>}
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function Studio({
  member,
  request,
  admin,
  demo,
  refresh,
}: {
  member: Member;
  request: RequestFn;
  admin: boolean;
  demo: boolean;
  refresh: () => Promise<void>;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [newsItems, setNewsItems] = useState<Record<string, any>[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("posts");
  const load = useCallback(
    () =>
      Promise.all([request(admin ? "admin" : "mine"), request("news")])
        .then(([d, news]) => {
          setEntries(d.entries);
          setMembers(d.members || []);
          setNewsItems(news.news || []);
        })
        .catch((e) => setMessage(e.message)),
    [request, admin],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function unpublish(e: Entry) {
    if (
      !confirm(
        `「${e.title}」を非公開にしますか？公開サイトから閲覧できなくなります。`,
      )
    )
      return;
    setBusy(true);
    try {
      await request(e.kind + "/" + e.id, {
        method: "PATCH",
        body: JSON.stringify({
          entry: { ...e, status: "draft" },
          requestId: crypto.randomUUID(),
          expectedVersion: e.version,
        }),
      });
      setMessage("非公開にしました。");
      await load();
      await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function deleteEntry(e: Entry) {
    if (!confirm(`「${e.title}」を完全に削除しますか？この操作は戻せません。`)) return;
    setBusy(true);
    try { await request(`${e.kind}/${e.id}`, { method: "DELETE" }); setMessage("投稿を削除しました。"); await load(); await refresh(); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="studio-heading">
        <div>
          <div className="eyebrow">
            {admin ? "DataDreamers 管理者" : "制作と活動を公開する"}
          </div>
          <h1>{admin ? "投稿とメンバーの管理" : "投稿スタジオ"}</h1>
        </div>
        <div className="actions">
          <Link className="button" href="/studio/new/articles">
            ＋ 新しい記事を書く
          </Link>
          <Link className="button" href="/studio/new/news">＋ お知らせを投稿</Link>
          <Link className="button" href="/studio/groups">グループ紹介を編集</Link>
          <Link className="button" href="/studio/new/works">
            ＋ 成果物を投稿する
          </Link>
        </div>
      </div>
      {admin && (
        <div className="filter-tabs">
          <button
            aria-pressed={tab === "posts"}
            onClick={() => setTab("posts")}
          >
            投稿管理
          </button>
          <button
            aria-pressed={tab === "members"}
            onClick={() => setTab("members")}
          >
            権限管理
          </button>
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {admin && tab === "members" ? (
        demo ? <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>メンバー</th>
                <th>権限</th>
                <th>変更</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.role}</td>
                  <td>
                    {m.id === member.id ? (
                      "自分の権限は変更できません"
                    ) : (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          const role = m.role === "admin" ? "editor" : "admin";
                          if (!confirm(`${m.name}を${role}に変更しますか？`))
                            return;
                          setBusy(true);
                          try {
                            await request("members/" + m.id, {
                              method: "PATCH",
                              body: JSON.stringify({ role }),
                            });
                            await load();
                            setMessage("権限を更新しました。");
                          } catch (e) {
                            setMessage((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {m.role === "admin" ? "投稿者に変更" : "管理者に変更"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div> : <AccountModeration request={request} />
      ) : (
        <>
          <div className="filter-bar">
            <div className="filter-tabs">
              {[
                ["all", "すべて"],
                ["published", "公開中"],
                ["draft", "下書き・非公開"],
              ].map(([v, label]) => (
                <button
                  key={v}
                  aria-pressed={filter === v}
                  onClick={() => setFilter(v)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="table-search"
              aria-label="投稿を検索"
              placeholder="タイトルを検索"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {(["works", "articles"] as Kind[]).map((kind) => (
            <section className="studio-table" key={kind}>
              <h2>
                すべての
                {kind === "works" ? "成果物" : "記事"}
              </h2>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>タイトル</th>
                      {admin && <th>投稿者</th>}
                      <th>公開状態</th>
                      <th>公開日</th>
                      <th>更新日</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries
                      .filter(
                        (e) =>
                          e.kind === kind &&
                          (filter === "all" || e.status === filter) &&
                          e.title.includes(query),
                      )
                      .map((e) => (
                        <tr key={e.id}>
                          <td>
                            {e.status === "published" ? (
                              <Link href={"/" + kind + "/" + e.slug}>
                                {e.title || "無題"}
                              </Link>
                            ) : (
                              e.title || "無題"
                            )}
                          </td>
                          {admin && <td>{e.authorName}</td>}
                          <td>
                            <span className={"status " + e.status}>
                              {e.status === "published"
                                ? "● 公開中"
                                : "○ 下書き・非公開"}
                            </span>
                          </td>
                          <td>{date(e.publishedAt)}</td>
                          <td>{date(e.updatedAt)}</td>
                          <td>
                            <div className="table-actions">
                              <Link href={"/studio/edit/" + kind + "/" + e.id}>
                                編集 ↗
                              </Link>
                              {admin && e.status === "published" && (
                                <button
                                  disabled={busy}
                                  onClick={() => void unpublish(e)}
                                >
                                  非公開
                                </button>
                              )}
                              {admin && <button disabled={busy} onClick={() => void deleteEntry(e)}>削除</button>}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {!entries.some(
                  (e) =>
                    e.kind === kind &&
                    (filter === "all" || e.status === filter) &&
                    e.title.includes(query),
                ) && (
                  <p className="empty">
                    該当する{kind === "works" ? "成果物" : "記事"}はありません。
                  </p>
                )}
              </div>
            </section>
          ))}
          <section className="studio-table">
            <h2>お知らせ</h2>
            <div className="table-scroll">
              <table>
                <thead><tr><th>タイトル</th><th>リンク</th><th>公開日</th><th>操作</th></tr></thead>
                <tbody>
                  {newsItems.filter((item) => String(item.title || "").includes(query)).map((item) => (
                    <tr key={`news-${item.id}`}>
                      <td>{item.title}</td>
                      <td><a href={item.link} target="_blank" rel="noopener noreferrer">リンクを開く ↗</a></td>
                      <td>{date(item.createdAt)}</td>
                      <td>{item.id && <Link href={`/studio/edit/news/${item.id}`}>編集 ↗</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!newsItems.some((item) => String(item.title || "").includes(query)) && <p className="empty">お知らせはありません。</p>}
            </div>
          </section>
        </>
      )}
    </>
  );
}
function RichTextEditor({
  value,
  onChange,
  onUploadImage,
}: {
  value: string;
  onChange: (html: string) => void;
  onUploadImage: (file: File) => Promise<string | undefined>;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const selectedImage = useRef<HTMLImageElement | null>(null);
  const [imageWidth, setImageWidth] = useState(50);
  const [imageSelected, setImageSelected] = useState(false);
  const html = /<(p|h[1-5]|figure|img|ul|ol|blockquote|strong|em|br)\b/i.test(value)
    ? value
    : String(marked.parse(value || "", { async: false }));

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== html)
      editorRef.current.innerHTML = html;
  }, [html]);

  function rememberSelection() {
    const selection = window.getSelection();
    if (selection?.rangeCount && editorRef.current?.contains(selection.anchorNode))
      savedRange.current = selection.getRangeAt(0).cloneRange();
  }
  function restoreSelection() {
    editorRef.current?.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  }
  function command(name: string, arg?: string) {
    restoreSelection();
    document.execCommand(name, false, arg);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
    rememberSelection();
  }
  function resizeImage(percent: number) {
    const image = selectedImage.current;
    const editor = editorRef.current;
    if (!image || !editor) return;
    const width = Math.max(80, Math.round(editor.clientWidth * percent / 100));
    const naturalWidth = image.naturalWidth || Number(image.getAttribute("width")) || width;
    const naturalHeight = image.naturalHeight || Number(image.getAttribute("height")) || Math.round(width * .65);
    const scaledWidth = Math.min(width, naturalWidth);
    image.setAttribute("width", String(scaledWidth));
    image.setAttribute("height", String(Math.round(scaledWidth * naturalHeight / naturalWidth)));
    image.style.width = `${scaledWidth}px`;
    image.style.height = "auto";
    setImageWidth(percent);
    onChange(editor.innerHTML);
  }
  async function insertImage(file?: File) {
    if (!file) return;
    const url = await onUploadImage(file);
    if (!url) return;
    restoreSelection();
    document.execCommand("insertHTML", false, `<figure style="text-align: left;"><img src="${url}" alt="" width="640" height="400"></figure><p><br></p>`);
    if (editorRef.current) {
      const image = editorRef.current.querySelectorAll("img").item(editorRef.current.querySelectorAll("img").length - 1);
      if (image) {
        image.onload = () => {
          const ratio = image.naturalHeight / image.naturalWidth || .65;
          const width = Math.min(image.naturalWidth || 640, 800);
          image.setAttribute("width", String(width));
          image.setAttribute("height", String(Math.round(width * ratio)));
          onChange(editorRef.current?.innerHTML || "");
        };
        selectedImage.current = image;
        setImageSelected(true);
      }
      onChange(editorRef.current.innerHTML);
    }
  }
  function alignImage(alignment: "left" | "center" | "right") {
    const image = selectedImage.current;
    const figure = image?.closest("figure");
    if (figure && editorRef.current) {
      figure.style.textAlign = alignment;
      onChange(editorRef.current.innerHTML);
    }
  }

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="本文の書式">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => command("formatBlock", "<p>")}>本文</button>
        <button type="button" aria-label="太字" onMouseDown={(e) => e.preventDefault()} onClick={() => command("bold")}><strong>B</strong></button>
        <button type="button" aria-label="斜体" onMouseDown={(e) => e.preventDefault()} onClick={() => command("italic")}><em>I</em></button>
        <button type="button" aria-label="下線" onMouseDown={(e) => e.preventDefault()} onClick={() => command("underline")}><u>U</u></button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => command("formatBlock", "<h2>")}>見出し</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => command("insertUnorderedList")}>箇条書き</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { const url = window.prompt("リンク先URL"); if (url) command("createLink", url); }}>リンク</button>
        <label className="rich-image-button" onMouseDown={rememberSelection}>
          画像を挿入
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void insertImage(e.target.files?.[0]); e.currentTarget.value = ""; }} />
        </label>
      </div>
      {imageSelected && (
        <div className="rich-image-tools" aria-label="画像の配置とサイズ">
          <span>選択中の画像</span>
          <button type="button" onClick={() => alignImage("left")}>左</button>
          <button type="button" onClick={() => alignImage("center")}>中央</button>
          <button type="button" onClick={() => alignImage("right")}>右</button>
          <label>幅 {imageWidth}%<input type="range" min="20" max="100" value={imageWidth} onChange={(e) => resizeImage(Number(e.target.value))} /></label>
          <button type="button" onClick={() => { selectedImage.current = null; setImageSelected(false); }}>選択解除</button>
        </div>
      )}
      <div
        ref={editorRef}
        className="rich-editable"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="本文"
        aria-multiline="true"
        onInput={(e) => { onChange(e.currentTarget.innerHTML); rememberSelection(); }}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onClick={(e) => {
          const image = (e.target as HTMLElement).closest("img") as HTMLImageElement | null;
          selectedImage.current = image;
          setImageSelected(!!image);
          if (image && editorRef.current) {
            const rect = editorRef.current.getBoundingClientRect();
            setImageWidth(Math.max(20, Math.min(100, Math.round(image.getBoundingClientRect().width / rect.width * 100))));
          }
          rememberSelection();
        }}
        onBlur={(e) => onChange(e.currentTarget.innerHTML)}
      />
    </div>
  );
}

function Editor({
  kind,
  id,
  member,
  request,
  demo,
  refresh,
  groups,
}: {
  kind: Kind;
  id?: string;
  member: Member;
  request: RequestFn;
  demo: boolean;
  refresh: () => Promise<void>;
  groups: GroupProfile[];
}) {
  const [entry, setEntry] = useState<Entry>({
    ...emptyEntry(kind),
    authorName: member.name,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [saved, setSaved] = useState(false);
  const [section, setSection] = useState("basic");
  const [requestId, setRequestId] = useState("");
  type EditorStep = {
    id: "basic" | "content" | "tech" | "settings";
    label: string;
    fields: (keyof Entry)[];
  };
  const editorSteps: EditorStep[] = [
    {
      id: "basic",
      label: "基本情報",
      fields: ["title", "slug", "description", "authorName", "groupName"],
    },
    {
      id: "content",
      label: "紹介内容",
      fields: ["eyecatch", "imageAlt", "content"],
    },
    ...(kind === "works"
      ? [
          {
            id: "tech" as const,
            label: "技術情報",
            fields: [
              "techStack",
              "backendType",
              "repositoryUrl",
              "demoVideoUrl",
            ] as (keyof Entry)[],
          },
          {
            id: "settings" as const,
            label: "公開設定",
            fields: ["appUrl", "displayMode"] as (keyof Entry)[],
          },
        ]
      : []),
  ];
  const publishPreview = { ...entry, status: "published" as const };
  const publishErrors = validateEntry(publishPreview, true, demo);
  const requiredKeys: (keyof Entry)[] = [
    "title",
    "slug",
    "description",
    "authorName",
    "content",
    "eyecatch",
    "imageAlt",
    ...(kind === "works"
      ? (["techStack", "appUrl"] as (keyof Entry)[])
      : []),
  ];
  const hasValue = (key: keyof Entry) => {
    const value = entry[key];
    return Array.isArray(value)
      ? value.some((item) => String(item).trim())
      : typeof value === "string"
        ? value.trim().length > 0
        : Boolean(value);
  };
  const completedRequired = requiredKeys.filter(
    (key) => hasValue(key) && !publishErrors[key],
  ).length;
  const progressPercent = Math.round(
    (completedRequired / requiredKeys.length) * 100,
  );
  const requiredFieldsComplete = Object.keys(publishErrors).length === 0;
  const currentStepIndex = editorSteps.findIndex((step) => step.id === section);
  const currentStep = currentStepIndex >= 0 ? editorSteps[currentStepIndex] : null;
  const nextStep = currentStepIndex >= 0 ? editorSteps[currentStepIndex + 1] : undefined;
  useEffect(() => {
    setMessage("");
    setErrors({});
    setSaved(false);
    setLoaded(!id);
    if (!id) {
      setEntry({ ...emptyEntry(kind), authorName: member.name });
      return;
    }
    void request(kind + "/" + id)
      .then((d) => {
        setEntry({ ...d.entry, groupName: d.entry.groupName || "" });
        setLoaded(true);
      })
      .catch((e) => {
        setMessage(e.message);
        setLoaded(true);
      });
  }, [id, kind, member.name, request]);
  useEffect(() => {
    if (!saved) {
      const warn = (e: BeforeUnloadEvent) => {
        if (entry.title || entry.content) e.preventDefault();
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
  }, [entry, saved]);
  function change(key: keyof Entry, value: any) {
    setEntry((e) => ({ ...e, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
    setSaved(false);
    setRequestId("");
    setMessage("");
  }
  async function upload(file: File | undefined, inline = false) {
    if (!file) return;
    const error = imageError(file);
    if (error) {
      setErrors((e) => ({ ...e, [inline ? "content" : "eyecatch"]: error }));
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const result = await request("media", { method: "POST", body: data });
      if (inline)
        change(
          "content",
          entry.content + `\n\n![画像の説明を入力](${result.url})\n`,
        );
      else change("eyecatch", result.url);
    } catch (e) {
      setErrors((v) => ({
        ...v,
        [inline ? "content" : "eyecatch"]: (e as Error).message,
      }));
    } finally {
      setBusy(false);
    }
  }
  async function uploadInlineImage(file: File) {
    const error = imageError(file);
    if (error) {
      setErrors((current) => ({ ...current, content: error }));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await request("media", { method: "POST", body: form });
      return result.url as string;
    } catch (error) {
      setErrors((current) => ({ ...current, content: (error as Error).message }));
      return;
    } finally {
      setBusy(false);
    }
  }
  async function save(publish: boolean) {
    const next = {
      ...entry,
      status: publish ? ("published" as const) : ("draft" as const),
    };
    const fields = validateEntry(next, publish, demo);
    setErrors(fields);
    if (Object.keys(fields).length) {
      setSection("all");
      setMessage("入力内容を確認してください。該当欄に理由を表示しています。");
      return;
    }
    setBusy(true);
    const rid = requestId || crypto.randomUUID();
    setRequestId(rid);
    try {
      const result = await request(kind + (entry.id ? "/" + entry.id : ""), {
        method: entry.id ? "PATCH" : "POST",
        body: JSON.stringify({
          entry: next,
          expectedVersion: entry.version,
          requestId: rid,
        }),
      });
      setEntry(result.entry);
      setSaved(true);
      setRequestId("");
      setMessage(publish ? "公開しました。" : "下書きを保存しました。");
      await refresh();
    } catch (e) {
      const err = e as Error & { fields?: Record<string, string> };
      setMessage(err.message);
      if (err.fields) {
        setErrors(err.fields);
        setSection("all");
      }
    } finally {
      setBusy(false);
    }
  }
  function goNext() {
    if (!currentStep) return;
    const currentErrors = Object.fromEntries(
      Object.entries(publishErrors).filter(([key]) =>
        currentStep.fields.includes(key as keyof Entry),
      ),
    );
    if (Object.keys(currentErrors).length) {
      setErrors((current) => ({ ...current, ...currentErrors }));
      setMessage("この項目の必須欄を確認してください。");
      return;
    }
    if (nextStep) {
      setSection(nextStep.id);
      window.requestAnimationFrame(() => {
        document.querySelector(".editor-body")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }
  const field = (
    key: keyof Entry,
    label: string,
    required = false,
    max?: number,
    type = "text",
  ) => (
    <label className="field" key={key} htmlFor={"field-" + key}>
      <span>
        {label}
        {required && <small>必須</small>}
        {max && (
          <em>
            {String(entry[key]).length} / {max}
          </em>
        )}
      </span>
      {type === "textarea" ? (
        <textarea
          id={"field-" + key}
          value={String(entry[key])}
          rows={key === "content" ? 16 : 3}
          maxLength={max}
          onChange={(e) => change(key, e.target.value)}
          aria-invalid={!!errors[key]}
          aria-describedby={"help-" + key}
        />
      ) : (
        <input
          id={"field-" + key}
          value={String(entry[key])}
          type={type}
          maxLength={max}
          onChange={(e) => change(key, e.target.value)}
          aria-invalid={!!errors[key]}
          aria-describedby={"help-" + key}
        />
      )}
      <span id={"help-" + key} className={errors[key] ? "field-error" : "hint"}>
        {errors[key] ||
          (key === "slug"
            ? "半角小文字・数字・ハイフン。公開ページのURLに使います。"
            : key === "appUrl"
              ? "https:// から始まる公開URL"
              : "")}
      </span>
    </label>
  );
  if (!loaded)
    return (
      message ? (
        <p role="alert" className="notice error">{message}</p>
      ) : (
        <div className="page-loading" aria-busy="true" />
      )
    );
  return (
    <>
      <div className="studio-heading">
        <div>
          <Link className="back-link" href="/studio">
            ← 投稿一覧
          </Link>
          <h1>
            {kind === "works" ? "成果物" : "記事"}を{entry.id ? "編集" : "投稿"}
          </h1>
        </div>
        <span className={"status " + entry.status}>
          {entry.status === "published" ? "● 公開中" : "○ 下書き"}
        </span>
      </div>
      <p className="editor-intro">
        {kind === "works"
          ? "つくったものと、その工夫を伝えましょう。"
          : "活動で気づいたこと、学んだことを記録しましょう。"}
      </p>
      <div className="editor-layout">
        <aside className="editor-sections">
          <div className="editor-progress-mini" aria-live="polite">
            <span>入力進捗</span>
            <strong>{progressPercent}%</strong>
            <span>{completedRequired}/{requiredKeys.length}</span>
          </div>
          <div className="editor-progress-line" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          {editorSteps.map((step) => {
            const complete = step.fields.every(
              (key) => !publishErrors[key] && (!requiredKeys.includes(key) || hasValue(key)),
            );
            const hasError = step.fields.some((key) => publishErrors[key]);
            return (
            <button
              key={step.id}
              aria-pressed={section === step.id}
              onClick={() => setSection(step.id)}
            >
              <span
                className="editor-step-status"
                aria-label={complete ? "入力済み" : hasError ? "要確認" : "未入力"}
              >
                {complete ? "✓" : hasError ? "!" : "○"}
              </span>
              <span>{step.label}</span>
              <span>→</span>
            </button>
            );
          })}
          <button
            aria-pressed={section === "all"}
            onClick={() => setSection("all")}
          >
            <span className="editor-step-status" aria-hidden="true">＋</span>
            <span>すべて表示</span>
            <span>→</span>
          </button>
        </aside>
        <div className="editor-body">
          <fieldset disabled={busy}>
            {(section === "basic" || section === "all") && (
              <section>
                <h2>基本情報</h2>
                {field(
                  "title",
                  kind === "works" ? "作品名" : "タイトル",
                  true,
                  120,
                )}
                {field("slug", "slug", true, 100)}
                {field("description", "短い概要", true, 240, "textarea")}
                {field(
                  "authorName",
                  kind === "works" ? "制作者名" : "投稿者名",
                  true,
                  80,
                )}
                {field("category", "カテゴリ", false, 40)}
                <label className="field" htmlFor="field-groupName"><span>グループ名</span><select id="field-groupName" value={entry.groupName || ""} onChange={(event) => change("groupName", event.target.value)}><option value="">選択してください</option>{groups.map((group) => <option key={group.slug} value={group.name}>{group.name}</option>)}{entry.groupName && !groups.some((group) => group.name === entry.groupName) && <option value={entry.groupName}>{entry.groupName}</option>}</select><span className="hint">グループ紹介ページと記事・成果物を自動で関連付けます。</span></label>
              </section>
            )}
            {(section === "content" || section === "all") && (
              <section>
                <h2>紹介内容</h2>
                <div className="field">
                  <label htmlFor="eyecatch">
                    アイキャッチ <small>必須</small>
                  </label>
                  <input
                    id="eyecatch"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void upload(e.target.files?.[0])}
                  />
                  <p className="hint">
                    JPG / PNG / WebP、5MB以下。1枚ずつアップロードします。
                  </p>
                  {entry.eyecatch && (
                    <img
                      className="upload-preview"
                      src={entry.eyecatch}
                      alt={entry.imageAlt || "アップロードした画像"}
                    />
                  )}
                  <p className="field-error">{errors.eyecatch}</p>
                  {demo && !entry.eyecatch && (
                    <button
                      className="text-button"
                      onClick={() =>
                        change("eyecatch", "/images/field-notes.svg")
                      }
                    >
                      サンプル画像を使う
                    </button>
                  )}
                </div>
                {field("imageAlt", "画像の説明（代替テキスト）", true, 160)}
                <label className="field rich-content-field">
                  <span>本文 <small>必須</small><em>{entry.content.length} / 100000</em></span>
                  <RichTextEditor
                    value={entry.content}
                    onChange={(html) => change("content", html)}
                    onUploadImage={uploadInlineImage}
                  />
                  {errors.content && <span className="field-error">{errors.content}</span>}
                </label>
              </section>
            )}
            {kind === "works" && (section === "tech" || section === "all") && (
              <section>
                <h2>技術情報</h2>
                <label className="field">
                  <span>
                    使用技術 <small>必須</small>
                  </span>
                  <input
                    value={entry.techStack.join(", ")}
                    onChange={(e) =>
                      change(
                        "techStack",
                        e.target.value.split(",").map((v) => v.trim()),
                      )
                    }
                  />
                  <span className={errors.techStack ? "field-error" : "hint"}>
                    {errors.techStack ||
                      "カンマ区切りで最大10件。例：Next.js, TypeScript"}
                  </span>
                </label>
                <label className="field">
                  <span>バックエンド種別</span>
                  <select
                    value={entry.backendType}
                    onChange={(e) => change("backendType", e.target.value)}
                  >
                    {[
                      "なし",
                      "必要時だけ動作",
                      "常時起動",
                      "外部API",
                      "ローカル限定",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {field(
                  "repositoryUrl",
                  "GitHubなどのソースコードURL",
                  false,
                  2000,
                  "url",
                )}
                {field("demoVideoUrl", "デモ動画URL", false, 2000, "url")}
              </section>
            )}
            {kind === "works" && (section === "settings" || section === "all") && (
              <section>
                <h2>公開設定</h2>
                {field("appUrl", "公開アプリURL", true, 2000, "url")}
                <label className="field">
                  <span>作品の表示方法</span>
                  <select
                    value={entry.displayMode}
                    onChange={(e) => change("displayMode", e.target.value)}
                  >
                    <option value="linkOnly">別のタブで開く</option>
                    <option value="iframe">ページ内で起動 ＋ 別タブ</option>
                  </select>
                  {errors.displayMode && <span className="field-error">{errors.displayMode}</span>}
                </label>
              </section>
            )}
          </fieldset>
          <div className="editor-actions">
            <button
              className="button"
              disabled={busy}
              onClick={() => void save(false)}
            >
              下書き保存
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => setPreview(!preview)}
            >
              {preview ? "プレビューを閉じる" : "プレビュー"}
            </button>
            {(section !== "all" || requiredFieldsComplete) && (
              <button
                className="button primary"
                disabled={busy || (!nextStep && !requiredFieldsComplete)}
                onClick={() => {
                  if (nextStep) {
                    goNext();
                  } else if (requiredFieldsComplete) {
                    void save(true);
                  }
                }}
              >
                {nextStep
                  ? "次へ →"
                  : requiredFieldsComplete
                    ? busy
                      ? "処理中…"
                      : "公開する ↗"
                    : "必須項目を入力"}
              </button>
            )}
          </div>
          {message && (
            <div
              role="status"
              className={"notice " + (saved ? "success" : "error")}
            >
              {message}
              {saved && entry.status === "published" && (
                <Link href={"/" + kind + "/" + entry.slug}>
                  {" "}
                  公開ページを見る ↗
                </Link>
              )}
              {!saved && message.includes("ログイン") && (
                <Link href="/login" target="_blank">
                  {" "}
                  別タブで再ログイン ↗
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      {preview && (
        <div className="preview-panel">
          <Detail entry={entry} preview />
        </div>
      )}
    </>
  );
}
