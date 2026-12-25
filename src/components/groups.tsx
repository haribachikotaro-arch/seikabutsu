"use client";

import Link from "next/link";
import Pagination from "./pagination";
import { useEffect, useRef, useState } from "react";
import type { Entry } from "@/lib/model";
import { GROUP_SEEDS, type GroupProfile } from "@/lib/group-data";
import existingNews from "@/lib/official-news.json";
import { sanitizeRichHtml } from "@/lib/rich-html";

function GroupText({ content }: { content: string }) {
  return /<\/?[a-z][^>]*>/i.test(content) ? (
    <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(content) }} />
  ) : (
    <p>{content}</p>
  );
}

type RequestFn = (path: string, options?: RequestInit) => Promise<any>;

const groupSectionItems = [
  ["overview", "グループ概要"],
  ["activities", "活動内容"],
  ["members", "メンバー"],
  ["posts", "活動記事・成果物"],
] as const;

function GroupSideNav({ groupName }: { groupName: string }) {
  const [activeSection, setActiveSection] = useState("overview");
  const activeSectionRef = useRef("overview");

  useEffect(() => {
    activeSectionRef.current = "overview";
    setActiveSection("overview");
    const updateActiveSection = () => {
      const sections = groupSectionItems
        .map(([id]) => document.getElementById(id))
        .filter((section): section is HTMLElement => Boolean(section));
      if (!sections.length) return;

      const scrollTop =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body.scrollTop;
      const marker = scrollTop + Math.min(240, window.innerHeight * 0.32);
      let current = sections[0];
      for (const section of sections) {
        const top = section.getBoundingClientRect().top + scrollTop;
        if (top <= marker) current = section;
        else break;
      }
      document
        .querySelectorAll<HTMLElement>(".group-side-nav a[data-group-section]")
        .forEach((link) => {
          if (link.dataset.groupSection === current.id)
            link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      if (current.id !== activeSectionRef.current) {
        activeSectionRef.current = current.id;
        setActiveSection(current.id);
      }
    };

    window.addEventListener("scroll", updateActiveSection, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", updateActiveSection, { passive: true });
    const interval = window.setInterval(updateActiveSection, 200);
    updateActiveSection();
    return () => {
      window.removeEventListener("scroll", updateActiveSection, true);
      window.removeEventListener("resize", updateActiveSection);
      window.clearInterval(interval);
    };
  }, [groupName]);

  return (
    <aside className="group-side-nav">
      <nav aria-label={`${groupName}のページ内メニュー`}>
        <strong>{groupName}</strong>
        {groupSectionItems.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            data-group-section={id}
            aria-current={activeSection === id ? "location" : undefined}
          >
            <span aria-hidden="true">↓</span>
            {label}
          </a>
        ))}
      </nav>
    </aside>
  );
}

function GroupPosts({ entries }: { entries: Entry[] }) {
  const pointerSelection = useRef(false);
  const [kind, setKind] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const categories = [...new Set(entries.flatMap((entry) => [entry.category, ...entry.techStack]).filter(Boolean))];
  const results = entries.filter((entry) =>
    (!kind || entry.kind === kind) && (!category || entry.category === category || entry.techStack.includes(category)),
  ).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const pages = Math.ceil(results.length / 10);
  const current = Math.min(page, Math.max(1, pages));

  return (
    <>
      <div className="group-post-filters">
        <label>種類
          <select
            value={kind}
            onPointerDown={() => { pointerSelection.current = true; }}
            onKeyDown={() => { pointerSelection.current = false; }}
            onChange={(event) => {
              setKind(event.target.value);
              setPage(1);
              if (pointerSelection.current) event.currentTarget.blur();
            }}
          >
            <option value="">すべて</option>
            <option value="articles">活動記事</option>
            <option value="works">成果物</option>
          </select>
        </label>
        <label>カテゴリ
          <select
            value={category}
            onPointerDown={() => { pointerSelection.current = true; }}
            onKeyDown={() => { pointerSelection.current = false; }}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
              if (pointerSelection.current) event.currentTarget.blur();
            }}
          >
            <option value="">すべて</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {results.length ? (
        <div className="group-post-grid">
          {results.slice((current - 1) * 10, current * 10).map((entry) => (
            <Link className="group-post-card" key={entry.kind + entry.id} href={`/${entry.kind}/${entry.slug}`}>
              <img src={entry.eyecatch || "/images/field-notes.svg"} alt="" loading="lazy" />
              <span>{entry.kind === "works" ? "成果物" : "活動記事"} {entry.category}</span>
              {entry.publishedAt && <time dateTime={entry.publishedAt}>{new Date(entry.publishedAt).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}</time>}
              <strong>{entry.title}</strong>
              <small>{entry.description}</small>
            </Link>
          ))}
        </div>
      ) : <p>該当する投稿はありません。</p>}
      <Pagination page={current} pages={pages} onChange={setPage} />
    </>
  );
}

export function GroupPages({
  groups,
  entries,
  path,
}: {
  groups: GroupProfile[];
  entries: Entry[];
  path?: string;
}) {
  const group = groups.find((item) => item.slug === path || item.id === path);
  if (!path) return <GroupDirectory groups={groups} />;
  if (!group)
    return (
      <div className="empty">
        <h1>グループが見つかりません</h1>
        <Link href="/group">グループ一覧へ →</Link>
      </div>
    );
  const related = entries.filter((entry) => entry.groupName === group.name);
  const memberTotal = group.membersByGrade.reduce(
    (sum, count) => sum + count,
    0,
  );
  return (
    <article className="group-detail">
      <div className="group-detail-grid">
        <GroupSideNav groupName={group.name} />
        <div className="group-detail-main">
          <div className="group-breadcrumb">
            <Link href="/group">グループ一覧</Link>
            <span>/</span>
            {group.name}
          </div>
          <header className="group-hero">
            <img
              src={group.image || "/images/official/skill.png"}
              alt={group.name}
            />
            <div>
              <h1>{group.name}</h1>
              <p>{group.catchphrase}</p>
            </div>
          </header>
          <section id="overview" className="group-section">
            <h2>グループ概要</h2>
            <GroupText content={group.overview} />
          </section>
          <section id="activities" className="group-section">
            <h2>現在の活動</h2>
            <GroupText content={group.activities} />
          </section>
          <section id="members" className="group-section">
            <h2>メンバー</h2>
            <p className="group-member-total">
              合計 <strong>{memberTotal}</strong> 名
            </p>
            <div className="grade-grid">
              {group.membersByGrade.map((count, index) => (
                <div key={index}>
                  <span>{index < 4 ? `${index + 1}年生` : `院生${index - 3}年`}</span>
                  <strong>{count}</strong>
                  <small>名</small>
                </div>
              ))}
            </div>
          </section>
          <section id="posts" className="group-section">
            <h2>このグループの活動記事・成果物</h2>
            <GroupPosts key={group.slug} entries={related} />
          </section>
        </div>
      </div>
    </article>
  );
}

function GroupDirectory({ groups }: { groups: GroupProfile[] }) {
  return (
    <section className="groups-directory">
      <div className="group-directory-intro">
        <h1>グループ紹介</h1>
        <p>関心のあるテーマから、DataDreamersの活動を見つけてください。</p>
      </div>
      <div className="group-directory-grid">
        {groups.map((group) => (
          <Link
            className="group-directory-card"
            key={group.slug}
            href={`/group/${group.slug}`}
          >
            <div className="group-card-image">
              <img
                src={group.image || "/images/official/skill.png"}
                alt=""
                loading="lazy"
              />
              <span>↗</span>
            </div>
            <div>
              <h2>{group.name}</h2>
              <p>{group.catchphrase}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function GroupManager({ request }: { request: RequestFn }) {
  const [groups, setGroups] = useState<GroupProfile[]>(GROUP_SEEDS);
  const [selected, setSelected] = useState<GroupProfile>(GROUP_SEEDS[0]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void request("group")
      .then((data) => {
        if (data.groups?.length) {
          setGroups(data.groups);
          setSelected(data.groups[0]);
        }
      })
      .catch((error) => setMessage(error.message));
  }, [request]);
  function update(key: keyof GroupProfile, value: string | number[]) {
    setSelected((current) => ({ ...current, [key]: value }));
  }
  async function upload(file?: File) {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    try {
      const data = await request("media", { method: "POST", body: form });
      update("image", data.url);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const data = await request(
        `group${selected.id ? `/${selected.id}` : ""}`,
        {
          method: selected.id ? "PATCH" : "POST",
          body: JSON.stringify({ group: selected }),
        },
      );
      const saved = data.group as GroupProfile;
      setGroups((items) => [
        ...items.filter((item) => item.slug !== saved.slug),
        saved,
      ]);
      setSelected(saved);
      setMessage("グループ紹介を保存しました。");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function registerInitialGroups() {
    setBusy(true);
    setMessage("");
    try {
      const current = [...groups];
      for (const item of current.filter((group) => !group.id)) {
        const data = await request("group", {
          method: "POST",
          body: JSON.stringify({ group: item }),
        });
        const saved = data.group as GroupProfile;
        const index = current.findIndex((group) => group.slug === item.slug);
        if (index >= 0) current[index] = saved;
      }
      setGroups(current);
      setSelected(
        current.find((group) => group.slug === selected.slug) || current[0],
      );
      setMessage("初期6グループをCMSに登録しました。");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="group-manager">
      <div className="studio-heading">
        <div>
          <h1>グループ紹介の編集</h1>
        </div>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {groups.some((group) => !group.id) && (
        <div className="notice group-register-note">
          <p>
            初期6グループをCMSの「group」APIに登録できます。紹介フィールドを設定してから実行してください。
          </p>
          <button
            className="button"
            disabled={busy}
            onClick={() => void registerInitialGroups()}
          >
            初期6グループをCMSに登録
          </button>
        </div>
      )}
      <label className="field">
        <span>編集するグループ</span>
        <select
          value={selected.slug}
          onChange={(event) =>
            setSelected(
              groups.find((group) => group.slug === event.target.value) ||
                GROUP_SEEDS[0],
            )
          }
        >
          {groups.map((group) => (
            <option key={group.slug} value={group.slug}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>グループ名</span>
        <input
          value={selected.name}
          onChange={(event) => update("name", event.target.value)}
        />
      </label>
      <label className="field">
        <span>ページID（英数字・ハイフン）</span>
        <input
          value={selected.slug}
          onChange={(event) => update("slug", event.target.value)}
        />
      </label>
      <label className="field">
        <span>一言紹介</span>
        <input
          value={selected.catchphrase}
          onChange={(event) => update("catchphrase", event.target.value)}
        />
      </label>
      <label className="field">
        <span>紹介画像</span>
        <input
          type="file"
          accept="image/*"
          onChange={(event) => void upload(event.target.files?.[0])}
        />
        {selected.image && (
          <img
            className="group-manager-image"
            src={selected.image}
            alt="現在の紹介画像"
          />
        )}
      </label>
      <label className="field">
        <span>グループ概要</span>
        <textarea
          rows={4}
          value={selected.overview}
          onChange={(event) => update("overview", event.target.value)}
        />
      </label>
      <label className="field">
        <span>現在の活動</span>
        <textarea
          rows={5}
          value={selected.activities}
          onChange={(event) => update("activities", event.target.value)}
        />
      </label>
      <fieldset className="grade-editor">
        <legend>学年別メンバー数</legend>
        {selected.membersByGrade.map((count, index) => (
          <label key={index}>
            {index + 1}年生
            <input
              type="number"
              min="0"
              max="999"
              value={count}
              onChange={(event) =>
                update(
                  "membersByGrade",
                  selected.membersByGrade.map((value, i) =>
                    i === index ? Number(event.target.value) : value,
                  ),
                )
              }
            />
          </label>
        ))}
      </fieldset>
      <button
        className="button primary"
        disabled={busy}
        onClick={() => void save()}
      >
        {busy ? "保存中…" : "紹介内容を保存"}
      </button>
    </section>
  );
}

export function NewsPage({ items }: { items: Record<string, any>[] }) {
  const cmsItems: {
    link: string;
    text: string;
    key: string;
    createdAt?: string;
  }[] = items.map((item) => ({
    ...item,
    link: String(item.link || ""),
    text: item.title || item.text || item.link || "",
    key: item.id || item.link || "",
  }));
  const known = new Set(cmsItems.map((item) => item.link));
  const archive: typeof cmsItems = (
    existingNews as { url: string; text: string }[]
  )
    .filter((item) => !known.has(item.url))
    .map((item) => ({ link: item.url, text: item.text, key: item.url }));
  const news = [...cmsItems, ...archive];
  return (
    <section className="cms-news-page">
      <h1>お知らせ</h1>
      <p>DataDreamersからのお知らせです。</p>
      {news.length ? (
        <div>
          {news.map((item) => (
            <a
              className="official-news"
              key={item.key}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                {item.createdAt
                  ? new Date(item.createdAt).toLocaleDateString("ja-JP")
                  : ""}
              </span>
              <strong>{item.text}</strong>
              <span>↗</span>
            </a>
          ))}
        </div>
      ) : (
        <p className="empty">現在、お知らせはありません。</p>
      )}
    </section>
  );
}

export function NewsEditor({
  request,
  id,
}: {
  request: RequestFn;
  id?: string;
}) {
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    void request(`articles/${id}`)
      .then((data) => {
        setTitle(data.entry?.title || "");
        setLink(data.entry?.news || "");
      })
      .catch((error) => setMessage((error as Error).message));
  }, [id, request]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (id) {
        await request(`news/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ title, link }),
        });
      } else {
        await request("news", {
          method: "POST",
          body: JSON.stringify({ title, link }),
        });
      }
      if (!id) {
        setTitle("");
        setLink("");
      }
      setMessage(id ? "お知らせを更新しました。" : "お知らせを投稿しました。");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="news-editor" onSubmit={(event) => void submit(event)}>
      <div className="studio-heading">
        <div>
          <h1>お知らせを{id ? "編集" : "投稿"}</h1>
        </div>
      </div>
      <label className="field">
        <span>お知らせのタイトル</span>
        <input
          type="text"
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="お知らせのタイトル"
        />
      </label>
      <label className="field">
        <span>お知らせのリンク</span>
        <input
          type="url"
          required
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="https://example.com/news"
        />
      </label>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <button
        className="button primary"
        disabled={busy || !title.trim() || !link.trim()}
      >
        {busy ? "保存中…" : id ? "お知らせを更新" : "お知らせを投稿"}
      </button>
    </form>
  );
}
