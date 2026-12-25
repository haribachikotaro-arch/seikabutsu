"use client";
import Link from "next/link";
import Pagination from "./pagination";
import OfficialPage, { OfficialIntro } from "./official";
import { GroupManager, GroupPages, NewsEditor, NewsPage } from "./groups";
import AuthenticationLogin from "./authentication-login";
import AuthenticationSignup from "./authentication-signup";
import EntryEditor from "./entry-editor";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { SignIn, useAuth } from "@clerk/nextjs";
import { AccountMenu, ProfileSettings } from "./profile";
import ReactMarkdown from "react-markdown";
import { RICH_HTML_PATTERN, sanitizeRichHtml } from "@/lib/rich-html";
import { seed } from "@/lib/seed";
import { GROUP_SEEDS, type GroupProfile } from "@/lib/group-data";
import {
  type Entry,
  type Member,
  type Kind,
  publicUrl,
  isDemoUrl,
} from "@/lib/model";
import PasswordInput from "./password-input";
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
function RichBody({ content }: { content: string }) {
  if (!RICH_HTML_PATTERN.test(content))
    return <ReactMarkdown>{content}</ReactMarkdown>;
  // Shared allowlist (same as the API and the editor); forces
  // rel="noopener noreferrer" on links and only allows target="_blank".
  const html = sanitizeRichHtml(content);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
function Mark() {
  return (
    <img
      className="mark"
      src="/images/official/icon-removebg.png"
      alt=""
      aria-hidden="true"
    />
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
type PublicContent = {
  entries: Entry[];
  allowlist?: string[];
  groups?: GroupProfile[];
  news?: Record<string, any>[];
};

type SiteProps = {
  path: string[];
  demo: boolean;
  localWrite: boolean;
  initialPublic?: PublicContent;
  initialMember: Member | null;
  initialSessionId: string | null;
};

function withDemoImages(entries: Entry[]) {
  return entries.map((entry) =>
    /^demo-(?:ai-platform|ai-product|administration|finance|sports|competition)-(?:works|articles)-(?:[1-9]|10)$/.test(entry.slug)
      ? { ...entry, eyecatch: `/images/demo/${entry.slug}.webp` }
      : entry,
  );
}

export default function Site(props: SiteProps) {
  return props.demo ? <Workspace {...props} /> : <Connected {...props} />;
}
function Connected(props: SiteProps) {
  const { isLoaded, isSignedIn, sessionId } = useAuth();
  return (
    <Workspace
      {...props}
      authReady={isLoaded}
      signedIn={isLoaded ? isSignedIn : Boolean(props.initialSessionId)}
      sessionId={isLoaded ? sessionId : props.initialSessionId}
    />
  );
}
function Workspace({
  path,
  demo,
  localWrite,
  signedIn,
  sessionId,
  authReady = true,
  initialPublic,
  initialMember,
}: SiteProps & {
  signedIn?: boolean;
  sessionId?: string | null;
  authReady?: boolean;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>(() =>
    initialPublic ? withDemoImages(initialPublic.entries) : demo ? seed : [],
  );
  const [allowlist, setAllowlist] = useState(initialPublic?.allowlist ?? []);
  const [groups, setGroups] = useState(initialPublic?.groups ?? GROUP_SEEDS);
  const [newsItems, setNewsItems] = useState(initialPublic?.news ?? []);
  const [signingIn, setSigningIn] = useState(false);
  const [member, setMember] = useState<Member | null>(initialMember);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<"posts" | "groups" | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const [memberLoading, setMemberLoading] = useState(!demo);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!demo && !initialPublic);
  const request: RequestFn = useCallback(async (url, options = {}) => {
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
  }, []);
  const refresh = useCallback(async () => {
    try {
      const result = await request("public");
      setEntries(withDemoImages(result.entries));
      setAllowlist(result.allowlist || []);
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
    if (!initialPublic) {
      void refresh();
      return;
    }
    setEntries(withDemoImages(initialPublic.entries));
    setAllowlist(initialPublic.allowlist ?? []);
    setGroups(initialPublic.groups ?? GROUP_SEEDS);
    setNewsItems(initialPublic.news ?? []);
    setLoading(false);
  }, [initialPublic, refresh]);
  useEffect(() => {
    let cancelled = false;
    if (demo) {
      // Restore the demo member from the signed demo cookie after navigation or reload.
      void request("me")
        .then((d) => {
          if (!cancelled && d.member) setMember(d.member);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
    if (!authReady || signingIn) {
      setMemberLoading(true);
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
  }, [authReady, demo, request, signedIn, signingIn]);
  const section = path[0] || "home";
  const privatePage = ["studio", "admin"].includes(section);
  const portalReady = demo || (authReady && !memberLoading);
  const hasStudioAccess = demo ? !!member : signedIn === true;
  const showLoginLink = !demo && authReady && signedIn === false;
  const published = entries.filter((e) => e.status === "published");
  async function enterAdminDemo() {
    try {
      const result = await request("demo-session", {
        method: "POST",
        body: JSON.stringify({ role: "admin" }),
      });
      setMember(result.member);
      router.push("/admin");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const headerNavigation = {
    scroll: false,
    onNavigate: () => {
      setMobileMenuOpen(false);
      setOpenMenu(null);
      window.scrollTo({ top: 0, behavior: "instant" });
    },
  };

  return (
    <>
      <a className="skip" href="#main">
        本文へ移動
      </a>
      <div
        className={scrolled ? "site-header is-scrolled" : "site-header"}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && window.matchMedia("(min-width: 901px)").matches) {
            setOpenMenu(null);
          }
        }}
      >
        <header className="header wrap">
          <Link
            {...headerNavigation}
            className="brand"
            href="/"
            aria-label="DataDreamers トップページ"
          >
            <Mark />
            <span>
              DataDreamers<small>学生の制作と、活動の記録</small>
            </span>
          </Link>
          <button
            className={`menu-toggle${mobileMenuOpen ? " is-open" : ""}`}
            type="button"
            aria-label={mobileMenuOpen ? "メニューを閉じる" : "メニューを開く"}
            aria-expanded={mobileMenuOpen}
            aria-controls="site-navigation"
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>
          <div
            className={`header-menu${mobileMenuOpen ? " is-open" : ""}`}
            id="site-navigation"
          >
            <nav aria-label="メインナビゲーション" onKeyDown={(event) => { if (event.key === "Escape" && openMenu) { event.stopPropagation(); event.currentTarget.querySelector<HTMLButtonElement>(".nav-dropdown.is-open .nav-expand")?.focus(); setOpenMenu(null); } }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpenMenu(null); }}>
              <div className={`nav-dropdown${openMenu === "posts" ? " is-open" : ""}`}
                onPointerEnter={(event) => { if (event.pointerType === "mouse" && window.matchMedia("(min-width: 901px)").matches) setOpenMenu("posts"); }}
              >
                <div className="nav-dropdown-heading">
                  <Link {...headerNavigation} href="/articles" aria-current={section === "articles" ? "page" : undefined}>投稿</Link>
                  <button
                    type="button"
                    className="nav-expand"
                    aria-label="投稿メニュー"
                    aria-controls="nav-posts"
                    aria-expanded={openMenu === "posts"}
                    onClick={() => setOpenMenu(openMenu === "posts" ? null : "posts")}
                  >+</button>
                </div>
                <div className="nav-dropdown-menu" id="nav-posts">
                  <div className="nav-panel-heading">
                    <Link {...headerNavigation} href="/articles">投稿 <span className="nav-panel-arrow" aria-hidden="true" /></Link>
                    <button type="button" aria-label="閉じる" onClick={(event) => {
                      event.currentTarget.closest(".nav-dropdown")?.querySelector<HTMLButtonElement>(".nav-expand")?.focus();
                      setOpenMenu(null);
                    }} />
                  </div>
                  <div className="nav-panel-links">
                  <Link
                    {...headerNavigation}
                    aria-current={section === "works" ? "page" : undefined}
                    href="/works"
                  >
                    成果物
                  </Link>
                  <Link
                    {...headerNavigation}
                    aria-current={section === "articles" ? "page" : undefined}
                    href="/articles"
                  >
                    活動記事
                  </Link>
                  <Link
                    {...headerNavigation}
                    aria-current={section === "news" ? "page" : undefined}
                    href="/news"
                  >
                    お知らせ
                  </Link>
                  </div>
                </div>
              </div>
              <div
                className={`nav-dropdown${openMenu === "groups" ? " is-open" : ""}`}
                onPointerEnter={(event) => { if (event.pointerType === "mouse" && window.matchMedia("(min-width: 901px)").matches) setOpenMenu("groups"); }}
              >
                <div className="nav-dropdown-heading">
                  <Link {...headerNavigation} href="/group" aria-current={section === "group" || section === "groups" ? "page" : undefined}>グループ</Link>
                  <button
                    type="button"
                    className="nav-expand"
                    aria-label="グループメニュー"
                    aria-controls="nav-groups"
                    aria-expanded={openMenu === "groups"}
                    onClick={() => setOpenMenu(openMenu === "groups" ? null : "groups")}
                  >+</button>
                </div>
                <div className="nav-dropdown-menu" id="nav-groups">
                  <div className="nav-panel-heading">
                    <Link {...headerNavigation} href="/group">グループ <span className="nav-panel-arrow" aria-hidden="true" /></Link>
                    <button type="button" aria-label="閉じる" onClick={(event) => {
                      event.currentTarget.closest(".nav-dropdown")?.querySelector<HTMLButtonElement>(".nav-expand")?.focus();
                      setOpenMenu(null);
                    }} />
                  </div>
                  <div className="nav-panel-links">
                  {groups.map((group) => (
                    <Link key={group.slug} {...headerNavigation} href={`/group/${group.slug}`}>
                      {group.name}
                    </Link>
                  ))}
                  </div>
                </div>
              </div>
              <Link
                {...headerNavigation}
                aria-current={section === "about" ? "page" : undefined}
                href="/about"
              >
                私たちについて
              </Link>
              <Link
                {...headerNavigation}
                href="/for-new-dreamers"
                aria-current={
                  section === "for-new-dreamers" ? "page" : undefined
                }
              >
                新入生の方へ
              </Link>
              <Link
                {...headerNavigation}
                href="/contact"
                aria-current={section === "contact" ? "page" : undefined}
              >
                お問い合わせ
              </Link>
            </nav>
            {hasStudioAccess && (
              <div className="header-account">
                <Link
                  {...headerNavigation}
                  className="studio-link"
                  href="/studio"
                >
                  投稿スタジオ
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            )}
          </div>
          {!demo && signedIn && (
            <AccountMenu
              member={member}
              sessionId={sessionId}
              loading={memberLoading}
              onOpen={() => {
                setMobileMenuOpen(false);
                setOpenMenu(null);
              }}
            />
          )}
        </header>
      </div>
      {section === "home" && (
        <div className="home-opening" aria-hidden="true">
          <div className="home-opening-brand">
            <Mark />
            <strong>DataDreamers</strong>
          </div>
        </div>
      )}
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
        {section === "home" && <OfficialIntro />}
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
              allowlist={allowlist}
              demo={demo && localWrite}
              entry={published.find(
                (e) => e.kind === section && e.slug === path[1],
              )}
            />
          ) : (
            <Listing
              key={section}
              kind={section}
              entries={published.filter((e) => e.kind === section)}
            />
          )
        ) : (section === "login" || section === "register") &&
          !demo &&
          !authReady && !signingIn ? (
          <div className="page-loading" aria-busy="true" />
        ) : section === "login" || section === "register" ? (
          <div className="member-auth">
            <div className="member-auth-intro">
              <div className="eyebrow">DataDreamers メンバー専用</div>
              <h1>
                {section === "login"
                  ? "メンバーログイン"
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
                      <button
                        className="button primary"
                        onClick={() => void enterAdminDemo()}
                      >
                        管理者として試す
                      </button>
                    </div>
                  )}
                </>
              ) : section === "login" ? (
                signedIn && !signingIn ? (
                  <div className="auth-note">
                    すでにログインしています。秘密の暗号を確認するには投稿スタジオへ進んでください。
                    <p>
                      <Link className="button primary" href="/studio">
                        投稿スタジオへ →
                      </Link>
                    </p>
                  </div>
                ) : (
                  <AuthenticationLogin onPendingChange={setSigningIn} />
                )
              ) : signedIn ? (
                <div className="auth-note">
                  すでにログインしています。投稿スタジオへ進んでください。
                  <p>
                    <Link className="button primary" href="/studio">
                      投稿スタジオへ →
                    </Link>
                  </p>
                </div>
              ) : (
                <AuthenticationSignup />
              )}
              <p className="member-auth-switch">
                <Link href={section === "login" ? "/register" : "/login"}>
                  {section === "login" ? "新規登録はこちら" : "ログインへ戻る"}{" "}
                  →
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
                    aria-current={section === "studio" && path[1] !== "profile" ? "page" : undefined}
                  >
                    投稿スタジオ
                  </Link>
                  {member.role === "admin" && (
                    <Link
                      href="/admin"
                      aria-current={section === "admin" ? "page" : undefined}
                    >
                      管理画面
                    </Link>
                  )}
                  <Link
                    href="/studio/profile"
                    aria-current={
                      section === "studio" && path[1] === "profile"
                        ? "page"
                        : undefined
                    }
                  >
                    プロフィール設定
                  </Link>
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
                {section === "studio" && path[1] === "profile" ? (
                  <ProfileSettings
                    member={member}
                    request={request}
                    demo={demo}
                    onChange={setMember}
                  />
                ) : section === "studio" &&
                  member.role === "admin" &&
                  path[1] === "groups" ? (
                  <GroupManager request={request} />
                ) : section === "studio" &&
                  path[1] === "new" &&
                  path[2] === "news" ? (
                  member.role === "admin" ? (
                    <NewsEditor request={request} />
                  ) : (
                    <p>管理者権限が必要です。</p>
                  )
                ) : section === "studio" &&
                  path[1] === "edit" &&
                  path[2] === "news" ? (
                  member.role === "admin" ? (
                    <NewsEditor key={path[3]} request={request} id={path[3]} />
                  ) : (
                    <p>管理者権限が必要です。</p>
                  )
                ) : path[1] === "new" || path[1] === "edit" ? (
                  <EntryEditor
                    renderPreview={(entry) => (
                      <Detail
                        entry={entry}
                        preview
                        allowlist={allowlist}
                        demo={demo && localWrite}
                      />
                    )}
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
      <div className="site-footer">
        <footer className="footer wrap">
          <div className="footer-top">
            <Link className="brand footer-brand" href="/">
              <Mark />
              Data Dreamers
            </Link>
            <nav className="footer-links" aria-label="フッターナビゲーション">
              <div>
                <Link href="/about">About</Link>
                <Link href="/about">私たちについて</Link>
                <Link href="/group">グループ紹介</Link>
                <Link href="/works">成果物</Link>
              </div>
              <div>
                <Link href="/articles">Activities</Link>
                <Link href="/articles">活動記事</Link>
                {hasStudioAccess && <Link href="/studio">投稿スタジオ</Link>}
              </div>
              <div>
                <Link href="/for-new-dreamers">New Students</Link>
                <Link href="/news">お知らせ</Link>
                <Link href="/contact">お問い合わせ</Link>
                {showLoginLink && (
                  <Link href="/login">
                    メンバーログイン
                  </Link>
                )}
              </div>
            </nav>
          </div>
          <nav className="footer-social" aria-label="Data Dreamers 外部リンク">
            <a
              href="https://x.com/projectdd2023"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="X（旧Twitter）"
            >
              <SocialIcon type="x" />
              <span className="footer-social-label">X</span>
            </a>
            <a
              href="https://www.youtube.com/@DataDreamers-rs6fy"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
            >
              <SocialIcon type="youtube" />
              <span className="footer-social-label">YouTube</span>
            </a>
            <a
              href="https://forms.gle/mkyGNmE4JDkCaBQs8"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="お問い合わせフォーム"
            >
              <SocialIcon type="form" />
              <span className="footer-social-label">Form</span>
            </a>
            <a
              href="https://qiita.com/DataDreamers"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Qiita DataDreamers"
            >
              <SocialIcon type="qiita" />
              <span className="footer-social-label">Qiita</span>
            </a>
          </nav>
          <div className="footer-bottom">
            © {new Date().getFullYear()} Data Dreamers. All Rights Reserved.
          </div>
        </footer>
      </div>
    </>
  );
}
function Home({ entries }: { entries: Entry[] }) {
  const works = entries.filter((e) => e.kind === "works");
  const articles = entries.filter((e) => e.kind === "articles");
  const featured = works[0];
  return (
    <>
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
  const [page, setPage] = useState(1);
  const filtered = entries.filter(
    (e) =>
      (category === "すべて" || e.category === category || e.techStack.includes(category)) &&
      [e.title, e.description, ...e.techStack]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const pages = Math.ceil(filtered.length / 10);
  const current = Math.min(page, Math.max(1, pages));
  const visible = filtered.slice((current - 1) * 10, current * 10);
  return (
    <>
      <div className="page-heading">
        <div className="eyebrow">
          DataDreamersの{kind === "works" ? "制作物" : "記録"}
        </div>
        <h1>{kind === "works" ? "つくったもの。" : "つくる日々の、記録。"}</h1>
        <p>
          {kind === "works"
            ? "メンバーが制作したアプリやゲームを紹介します。"
            : "うまくいったことも、つまずいたことも。学生メンバーの活動を綴ります。"}
        </p>
      </div>
      <div className="filter-bar">
        <div className="filter-tabs" aria-label="カテゴリで絞り込み">
          {["すべて", ...new Set(entries.flatMap((e) => [e.category, ...e.techStack]).filter(Boolean))].map((c) => (
            <button
              key={c}
              aria-pressed={c === category}
              onClick={() => {
                setCategory(c);
                setPage(1);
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
              setPage(1);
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
          {visible.map((e) => (
            <WorkItem key={e.id} entry={e} />
          ))}
        </div>
      ) : (
        <div className="article-list">
          {visible.map((e, i) => (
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
      <Pagination page={current} pages={pages} onChange={setPage} />
    </>
  );
}
function Detail({
  entry: e,
  preview = false,
  allowlist,
  demo,
}: {
  entry?: Entry;
  preview?: boolean;
  allowlist: string[];
  demo: boolean;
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
      {e.kind === "works" && e.appUrl && (
        <Launch entry={e} allowlist={allowlist} demo={demo} />
      )}
    </article>
  );
}
function Launch({
  entry: e,
  allowlist,
  demo,
}: {
  entry: Entry;
  allowlist: string[];
  demo: boolean;
}) {
  const localDemo = demo && isDemoUrl(e.appUrl);
  const external = publicUrl(e.appUrl);
  const canEmbed =
    e.displayMode === "iframe" &&
    (localDemo || (external && allowlist.includes(new URL(e.appUrl).origin)));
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
  if (!external && !localDemo) return null;
  return (
    <section className="launch">
      <div className="section-line">
        <h2>作品を開く</h2>
        {e.backendType === "ローカル限定" && <span>ローカル環境が必要です</span>}
      </div>
      <p>外部アプリの稼働状況によっては、表示に時間がかかることがあります。</p>
      <div className="actions">
        {canEmbed && (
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
      {active && canEmbed && (
        <>
          <div className="embed-controls" aria-label="起動画面の表示設定">
            <label className="embed-slider">
              表示領域{" "}
              <input
                type="range"
                min="360"
                max="1200"
                step="10"
                value={frameHeight}
                onChange={(event) => setFrameHeight(Number(event.target.value))}
                aria-label="表示領域の高さ"
              />
              <output>{frameHeight}px</output>
            </label>
            <span className="embed-divider" aria-hidden="true" />
            <label className="embed-slider">
              拡大率{" "}
              <input
                type="range"
                min="50"
                max="150"
                step="1"
                value={frameZoom}
                onChange={(event) => setFrameZoom(Number(event.target.value))}
                aria-label="ゲーム画面の拡大率"
              />
              <output>{frameZoom}%</output>
            </label>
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
            sandbox={
              localDemo
                ? "allow-scripts allow-forms allow-popups allow-same-origin"
                : "allow-scripts allow-forms allow-popups"
            }
            allowFullScreen
            referrerPolicy="no-referrer"
            style={{
              height: `${frameHeight}px`,
              width: `${10000 / frameZoom}%`,
              transform: `scale(${frameZoom / 100})`,
              transformOrigin: "top left",
            }}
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
            <PasswordInput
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
  const [target, setTarget] = useState<{
    email: string;
    banned: boolean;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function moderate(operation: "preview" | "apply") {
    const userId = id.trim();
    if (
      operation === "apply" &&
      (!target ||
        target.banned ||
        !window.confirm(`${target.email} のアカウントを利用停止しますか？`))
    )
      return;
    setBusy(true);
    setMessage("");
    try {
      const result = await request("admin/moderation", {
        method: "POST",
        body: JSON.stringify({
          id: userId,
          operation,
          confirmedId: operation === "apply" ? userId : undefined,
        }),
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
    <form
      className="auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        void moderate("preview");
      }}
    >
      <h2>編集者アカウントの利用停止</h2>
      <p>ユーザーIDと権限はClerk DashboardのUsersで確認できます。</p>
      <label>
        ClerkのユーザーID
        <input
          required
          value={id}
          placeholder="user_..."
          disabled={busy}
          onChange={(event) => {
            setId(event.target.value);
            setTarget(null);
            setMessage("");
          }}
        />
      </label>
      <div className="actions">
        <button type="submit" disabled={busy}>
          対象を確認
        </button>
        {target && !target.banned && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void moderate("apply")}
          >
            利用停止
          </button>
        )}
      </div>
      {target && (
        <p role="status">
          {target.email} · {target.banned ? "利用停止済み" : "編集者"}
        </p>
      )}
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
  const [embedOrigins, setEmbedOrigins] = useState("");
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
          if (admin) setEmbedOrigins((d.allowlist || []).join("\n"));
        })
        .catch((e) => setMessage(e.message)),
    [request, admin],
  );
  useEffect(() => {
    void load();
  }, [load]);
  // News has no draft state: every saved item is published, so follow the same filter tabs.
  const newsMatches = (item: Record<string, any>) =>
    (filter === "all" || (item.status || "published") === filter) &&
    String(item.title || "").includes(query);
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
    if (!confirm(`「${e.title}」を完全に削除しますか？この操作は戻せません。`))
      return;
    setBusy(true);
    try {
      await request(`${e.kind}/${e.id}`, { method: "DELETE" });
      setMessage("投稿を削除しました。");
      await load();
      await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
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
          {member.role === "admin" && (
            <>
              <Link className="button" href="/studio/new/news">
                ＋ お知らせを投稿
              </Link>
              <Link className="button" href="/studio/groups">
                グループ紹介を編集
              </Link>
            </>
          )}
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
      {admin && member.role === "admin" && (
        <form
          className="allowlist-panel"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              const origins = embedOrigins
                .split(/[,\n]/)
                .map((value) => value.trim().replace(/\/$/, ""))
                .filter(Boolean);
              const result = await request("allowlist", {
                method: "PATCH",
                body: JSON.stringify({ origins }),
              });
              setEmbedOrigins(result.allowlist.join("\n"));
              setMessage("埋め込み許可リストを保存しました。");
            } catch (error) {
              setMessage((error as Error).message);
            }
          }}
        >
          <label htmlFor="embed-origins">
            作品の埋め込みを許可する HTTPS オリジン（1行に1件）
          </label>
          <textarea
            id="embed-origins"
            value={embedOrigins}
            onChange={(event) => setEmbedOrigins(event.target.value)}
          />
          <button className="button" type="submit">
            許可リストを保存
          </button>
        </form>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {admin && tab === "members" ? (
        demo ? (
          <div className="table-scroll">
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
                            const role =
                              m.role === "admin" ? "editor" : "admin";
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
          </div>
        ) : (
          <AccountModeration request={request} />
        )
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
                              {admin && (
                                <button
                                  disabled={busy}
                                  onClick={() => void deleteEntry(e)}
                                >
                                  削除
                                </button>
                              )}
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
                <thead>
                  <tr>
                    <th>タイトル</th>
                    <th>リンク</th>
                    <th>公開日</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {newsItems
                    .filter(newsMatches)
                    .map((item) => (
                      <tr key={`news-${item.id}`}>
                        <td>{item.title}</td>
                        <td>
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            リンクを開く ↗
                          </a>
                        </td>
                        <td>{date(item.createdAt)}</td>
                        <td>
                          {item.id && (
                            <Link href={`/studio/edit/news/${item.id}`}>
                              編集 ↗
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!newsItems.some(newsMatches) && (
                <p className="empty">該当するお知らせはありません。</p>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
