import { cmsText } from "../src/lib/microcms-fields";
import type { D1Database } from "@cloudflare/workers-types";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import {
  emptyEntry,
  validateEntry,
  hasForbiddenReferenceChars,
  imageError,
  publicUrl,
  type Entry,
  type Member,
  type Kind,
} from "../src/lib/model";
import {
  GROUP_SEEDS,
  canonicalGroupName,
  groupNameAliases,
  isNewsEntry,
  slugifyGroup,
  type GroupProfile,
} from "../src/lib/group-data";
export interface Env {
  DB: D1Database;
  // Not committed in wrangler.jsonc: set it in `.dev.vars` locally and with
  // `wrangler secret put SITE_ORIGIN` in production. Missing means fail closed.
  SITE_ORIGIN?: string;
  WORKER_SHARED_SECRET: string;
  MICROCMS_SERVICE: string;
  MICROCMS_API_KEY: string;
  MICROCMS_MANAGEMENT_API_KEY?: string;
  EMBED_ORIGINS?: string;
}
const NEXT_SERVER_HEADER = "1";
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const digest = async (s: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
export function safeHtml(markdown: string) {
  const source = /<(p|h[1-5]|figure|img|ul|ol|blockquote|strong|em|br)\b/i.test(
    markdown,
  )
    ? markdown
    : marked.parse(markdown, { async: false });
  return sanitizeHtml(source, {
    allowedTags: [
      "p",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "strong",
      "em",
      "u",
      "s",
      "ul",
      "ol",
      "li",
      "a",
      "img",
      "figure",
      "figcaption",
      "blockquote",
      "pre",
      "code",
      "br",
      "hr",
    ],
    allowedAttributes: {
      a: ["href", "title", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      figure: ["style"],
    },
    allowedStyles: { figure: { textAlign: [/^(left|center|right)$/] } },
    allowedSchemes: ["https"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag: string, attrs: Record<string, string>): sanitizeHtml.Tag => ({
        tagName: "a",
        attribs: publicUrl(attrs.href || "")
          ? { href: attrs.href, rel: "noopener noreferrer" }
          : {},
      }),
    },
  });
}
async function rate(env: Env, key: string, max = 30) {
  const bucket = Math.floor(Date.now() / 60000);
  const r = await env.DB.prepare(
    "INSERT INTO rate_limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count",
  )
    .bind(key + ":" + bucket, (bucket + 1) * 60000)
    .first<{ count: number }>();
  if (!r || r.count > max)
    throw new ApiError(
      429,
      "操作回数が上限に達しました。1分ほど待ってから再試行してください。",
    );
  await env.DB.prepare("DELETE FROM rate_limits WHERE expires < ?")
    .bind(Date.now() - 60000)
    .run();
}
const sha256 = async (s: string) =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
  );
type TimingSafeSubtle = SubtleCrypto & {
  // Cloudflare Workers extension; absent in Node (tests) and browsers.
  timingSafeEqual?: (
    a: ArrayBuffer | ArrayBufferView,
    b: ArrayBuffer | ArrayBufferView,
  ) => boolean;
};
/**
 * Constant-time comparison of a received credential with the expected one.
 * Both sides are hashed first so the compared buffers always have the same
 * length and the timing does not reveal the secret's length or prefix.
 */
export async function secretMatches(received: string | null, expected: string) {
  const [a, b] = await Promise.all([sha256(received ?? ""), sha256(expected)]);
  const subtle = crypto.subtle as TimingSafeSubtle;
  if (typeof subtle.timingSafeEqual === "function")
    return subtle.timingSafeEqual(a, b);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
/** SITE_ORIGIN must be an exact http(s) origin, e.g. https://example.org. */
export function workerSiteOrigin(env: Pick<Env, "SITE_ORIGIN">) {
  const value = env.SITE_ORIGIN;
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin === value ? value : null;
  } catch {
    return null;
  }
}
async function assertNextServer(req: Request, env: Env) {
  const sharedSecret = env.WORKER_SHARED_SECRET;
  if (
    !sharedSecret ||
    req.headers.get("X-Next-Server") !== NEXT_SERVER_HEADER ||
    !(await secretMatches(
      req.headers.get("Authorization"),
      `Bearer ${sharedSecret}`,
    ))
  )
    throw new ApiError(401, "Next.js server authentication is required.");
}
async function identity(req: Request, env: Env) {
  await assertNextServer(req, env);
  const userId = req.headers.get("X-User-Id");
  if (!userId)
    throw new ApiError(401, "Next.js user authentication is required.");
  const role = req.headers.get("X-User-Role");
  const memberRole: Member["role"] | null =
    role === "admin" || role === "editor" ? role : null;
  const encodedName = req.headers.get("X-User-Name-Encoded");
  return {
    id: userId,
    name: encodedName
      ? decodeURIComponent(encodedName)
      : req.headers.get("X-User-Name") || userId,
    role: memberRole,
    inviteVerified: req.headers.get("X-User-Invite-Verified") === "true",
  };
}
async function cms(env: Env, path: string, options: RequestInit = {}) {
  const res = await fetch(
    `https://${env.MICROCMS_SERVICE}.microcms.io/api/v1/${path}`,
    {
      ...options,
      headers: {
        "X-MICROCMS-API-KEY": env.MICROCMS_API_KEY,
        "Content-Type": "application/json",
        ...options.headers,
      },
    },
  );
  if (!res.ok)
    throw new ApiError(
      502,
      "CMSへの保存・取得に失敗しました。入力を保持したまま再試行してください。",
    );
  const responseText = await res.text();
  return responseText ? (JSON.parse(responseText) as any) : null;
}

function groupMemberCounts(raw: Record<string, any>, fallback?: GroupProfile) {
  let value: unknown = raw.member;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      /* legacy plain text */
    }
  }
  return [0, 1, 2, 3].map((index) => {
    const grade = index + 1;
    const keys = [
      `grade${grade}`,
      String(grade),
      `${grade}年生`,
      `members-grade-${grade}`,
      `membersGrade${grade}`,
    ];
    const source =
      value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : null;
    const candidate = Array.isArray(value)
      ? value[index]
      : keys.map((key) => source?.[key]).find((item) => item !== undefined);
    const legacy = keys
      .map((key) => raw[key])
      .find((item) => item !== undefined);
    const number = Number(
      candidate ?? legacy ?? fallback?.membersByGrade[index] ?? 0,
    );
    return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
  });
}

function decodeGroup(
  raw: Record<string, any>,
  fallback?: GroupProfile,
): GroupProfile {
  const name = cmsText(raw.group) || cmsText(raw.name) || fallback?.name || "";
  return {
    id: String(raw.id || fallback?.id || ""),
    name: canonicalGroupName(name),
    slug: String(raw.slug || fallback?.slug || slugifyGroup(name)),
    catchphrase: String(
      raw["brief-introduction"] ||
        raw.catchphrase ||
        raw.oneLine ||
        fallback?.catchphrase ||
        "",
    ),
    image:
      cmsText(raw.introduction) || cmsText(raw.image) || fallback?.image || "",
    overview: String(raw.overview || fallback?.overview || ""),
    activities: String(raw.activities || fallback?.activities || ""),
    membersByGrade: groupMemberCounts(raw, fallback),
  };
}

async function cmsCollection(env: Env, endpoint: "group" | "groups") {
  const rows: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 100) {
    const result = await cms(env, `${endpoint}?limit=100&offset=${offset}`);
    rows.push(...(result?.contents || []));
    if (rows.length >= (result?.totalCount || 0) || !result?.contents?.length)
      break;
  }
  return rows;
}

async function cmsGroupsRaw(env: Env) {
  return {
    endpoint: "group" as const,
    rows: await cmsCollection(env, "group"),
  };
}

async function cmsGroups(env: Env) {
  const { rows } = await cmsGroupsRaw(env);
  return GROUP_SEEDS.map((fallback) => {
    const row = rows.find((item) =>
      groupNameAliases(fallback.name).includes(
        canonicalGroupName(cmsText(item.group) || cmsText(item.name)),
      ),
    );
    return decodeGroup(row || {}, fallback);
  });
}

function groupPayload(input: Record<string, unknown>, fallback?: GroupProfile) {
  const name = String(input.name ?? input.group ?? fallback?.name ?? "").trim();
  if (!name || name.length > 80)
    throw new ApiError(422, "グループ名を80文字以内で入力してください。");
  const values = Array.isArray(input.membersByGrade)
    ? input.membersByGrade
    : fallback?.membersByGrade || [0, 0, 0, 0];
  const counts = [0, 1, 2, 3].map((index) => Number(values[index] || 0));
  if (
    counts.some((value) => !Number.isInteger(value) || value < 0 || value > 999)
  )
    throw new ApiError(422, "学年別人数は0〜999の整数で入力してください。");
  const image = String(input.image ?? fallback?.image ?? "").trim();
  const slug = String(input.slug ?? fallback?.slug ?? slugifyGroup(name))
    .trim()
    .toLowerCase();
  const catchphrase = String(
    input.catchphrase ?? fallback?.catchphrase ?? "",
  ).slice(0, 160);
  const overview = String(input.overview ?? fallback?.overview ?? "").slice(
    0,
    10000,
  );
  const activities = String(
    input.activities ?? fallback?.activities ?? "",
  ).slice(0, 10000);
  return {
    group: name,
    slug,
    "brief-introduction": catchphrase,
    introduction: image,
    overview,
    activities,
    member: JSON.stringify({
      grade1: counts[0],
      grade2: counts[1],
      grade3: counts[2],
      grade4: counts[3],
    }),
  };
}

async function cmsNews(env: Env) {
  const rows: Record<string, any>[] = [];
  for (let offset = 0; ; offset += 100) {
    const result = await cms(
      env,
      `articles?limit=100&offset=${offset}&orders=-publishedAt`,
    );
    rows.push(...(result?.contents || []));
    if (rows.length >= (result?.totalCount || 0) || !result?.contents?.length)
      break;
  }
  return rows
    .filter((item) => cmsText(item.news).trim())
    .map((item) => ({
      id: item.id,
      title: item.title || cmsText(item.news),
      text: item.title || cmsText(item.news),
      link: cmsText(item.news),
      createdAt: item.publishedAt || item.createdAt || "",
    }));
}

async function cmsReferenceId(
  env: Env,
  endpoint: "members" | "categories",
  name: string,
) {
  const [field, label] =
    endpoint === "members"
      ? (["authorName", "投稿者名"] as const)
      : (["category", "カテゴリ"] as const);
  const normalized = String(name ?? "").trim();
  if (!normalized)
    throw new ApiError(422, `${label}を入力してください。`, {
      [field]: `${label}を入力してください。`,
    });
  // The name is interpolated into a microCMS filter expression, whose
  // operators are written in brackets.
  if (hasForbiddenReferenceChars(normalized))
    throw new ApiError(422, `${label}に「[」「]」や制御文字は使えません。`, {
      [field]: `${label}に「[」「]」や制御文字は使えません。`,
    });
  const query = new URLSearchParams({
    filters: `name[equals]${normalized}`,
    limit: "100",
  });
  const existing = await cms(env, `${endpoint}?${query.toString()}`);
  const found = (existing?.contents || []).find(
    (item: Record<string, unknown>) => item.name === normalized,
  );
  if (found?.id) return String(found.id);
  const created = await cms(env, endpoint, {
    method: "POST",
    body: JSON.stringify({ name: normalized }),
  });
  if (!created?.id)
    throw new ApiError(502, `${endpoint} の作成応答にIDがありません。`);
  return String(created.id);
}

async function cmsPublish(env: Env, kind: "articles" | "works", id: string) {
  const key = env.MICROCMS_MANAGEMENT_API_KEY || env.MICROCMS_API_KEY;
  const response = await fetch(
    `https://${env.MICROCMS_SERVICE}.microcms-management.io/api/v1/contents/${kind}/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      headers: {
        "X-MICROCMS-API-KEY": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: ["PUBLISH"] }),
    },
  );
  if (!response.ok)
    throw new ApiError(
      502,
      "CMSの公開状態を変更できませんでした。管理APIキーの権限を確認してください。",
    );
}
function decode(raw: any, kind: Kind): Entry {
  const memberName =
    typeof raw.member === "object"
      ? raw.member?.name
      : typeof raw.member === "string"
        ? raw.member
        : "";
  const categoryName =
    typeof raw.category === "object"
      ? raw.category?.name
      : typeof raw.category === "string"
        ? raw.category
        : "";
  const groupValue = raw.groups ?? raw.group;
  const groupName = cmsText(groupValue);
  const technology =
    typeof raw.technology === "string"
      ? raw.technology
          .split(/[,、]/)
          .map((item: string) => item.trim())
          .filter(Boolean)
      : typeof raw.techStack === "string"
        ? (() => {
            try {
              return JSON.parse(raw.techStack);
            } catch {
              return raw.techStack
                .split(/[,、]/)
                .map((item: string) => item.trim())
                .filter(Boolean);
            }
          })()
        : raw.techStack || [];
  return {
    ...emptyEntry(kind),
    ...raw,
    kind,
    title: raw.title || "",
    slug: raw.slug || raw.id,
    description: raw.overview || raw.description || "",
    content: raw.body || raw.content || raw.markdown || "",
    eyecatch:
      typeof raw.eyecatch === "string" ? raw.eyecatch : raw.eyecatch?.url || "",
    authorName: memberName || raw.authorName || "DataDreamers",
    category:
      categoryName ||
      raw.categoryName ||
      (kind === "works" ? "Webアプリ" : "活動記録"),
    groupName,
    techStack: technology,
    appUrl: raw["public-url"] || raw.appUrl || "",
    repositoryUrl: raw["source-url"] || raw.repositoryUrl || "",
    demoVideoUrl: raw.movie || raw.demoVideoUrl || "",
    backendType: Array.isArray(raw["backend-type"])
      ? raw["backend-type"][0] || "なし"
      : raw["backend-type"] || raw.backendType || "なし",
    displayMode:
      raw.display === "ページ内で起動 ＋ 別タブ" ||
      raw.display === "iframe" ||
      (Array.isArray(raw.display) &&
        raw.display[0] === "ページ内で起動 ＋ 別タブ")
        ? "iframe"
        : "linkOnly",
    status: raw.visibility || (raw.publishedAt ? "published" : "draft"),
    updatedAt: raw.updatedAt || raw.modifiedAt || new Date().toISOString(),
    publishedAt: raw.publishedAt || raw.firstPublishedAt || "",
    version: Number(raw.version || 1),
  };
}

async function cmsEntryPayload(env: Env, entry: Entry) {
  const payload: Record<string, unknown> = {
    title: entry.title,
    slug: entry.slug,
    overview: entry.description,
    body: safeHtml(entry.content),
  };
  if (entry.eyecatch) payload.eyecatch = entry.eyecatch;
  const [memberId, categoryId] = await Promise.all([
    cmsReferenceId(env, "members", entry.authorName),
    cmsReferenceId(env, "categories", entry.category),
  ]);
  payload.member = memberId;
  payload.category = categoryId;
  payload.groups = entry.groupName?.trim()
    ? canonicalGroupName(entry.groupName.trim())
    : "";
  if (entry.kind === "works") {
    payload.technology = entry.techStack.join(", ");
    payload["public-url"] = entry.appUrl;
    payload["source-url"] = entry.repositoryUrl;
    payload.movie = entry.demoVideoUrl;
    payload["backend-type"] = entry.backendType ? [entry.backendType] : [];
    payload.display = [
      entry.displayMode === "iframe"
        ? "ページ内で起動 ＋ 別タブ"
        : "別のタブで開く",
    ];
  }
  return payload;
}
async function getEntry(
  env: Env,
  kind: Kind,
  id: string,
  publishedOnly = false,
) {
  const raw = await cms(
    env,
    `${kind}/${encodeURIComponent(id)}${publishedOnly ? "" : "?status=published,draft"}`,
  );
  return decode(raw, kind);
}
async function listEntries(
  env: Env,
  where: string,
  values: unknown[] = [],
  publishedOnly = false,
) {
  const result = await env.DB.prepare(
    `SELECT id,kind FROM posts WHERE ${where} ORDER BY updated DESC LIMIT 100`,
  )
    .bind(...values)
    .all<{ id: string; kind: Kind }>();
  return await Promise.all(
    result.results.map((r) => getEntry(env, r.kind, r.id, publishedOnly)),
  );
}
async function embedOrigins(env: Env) {
  const saved = await env.DB.prepare(
    "SELECT value FROM site_settings WHERE key='embed_origins'",
  ).first<string>("value");
  if (saved !== null) return JSON.parse(saved) as string[];
  return (env.EMBED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}
function isGroupPart(value: string | undefined) {
  return value === "group" || value === "groups";
}
async function dispatch(req: Request, env: Env) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/");
  const route = parts.join("/");
  if (req.method === "GET" && parts[0] === "public") {
    const entries = await listEntries(
      env,
      "status='published' AND version>0",
      [],
      true,
    );
    const visible = entries.filter((e) => e.status === "published");
    if (parts[2]) {
      const entry = visible.find(
        (e) => e.kind === parts[1] && e.slug === parts[2],
      );
      if (!entry) throw new ApiError(404, "投稿が見つかりません。");
      return json({ entry });
    }
    const [groups, news] = await Promise.all([
      cmsGroups(env).catch(() => GROUP_SEEDS),
      cmsNews(env).catch(() => []),
    ]);
    return json({
      entries: parts[1] ? visible.filter((e) => e.kind === parts[1]) : visible,
      allowlist: await embedOrigins(env),
      groups,
      news,
    });
  }
  const user = await identity(req, env);
  if (isGroupPart(parts[0]) && req.method === "GET") {
    const groups = await cmsGroups(env);
    if (parts[1]) {
      const group = groups.find(
        (item) => item.id === parts[1] || item.slug === parts[1],
      );
      if (!group) throw new ApiError(404, "グループが見つかりません。");
      return json({ group });
    }
    return json({ groups });
  }
  if (parts[0] === "news" && req.method === "GET") {
    return json({ news: await cmsNews(env) });
  }
  if (!user.role || !user.inviteVerified) {
    throw new ApiError(
      403,
      "投稿権限がありません。参加コードを確認してください。",
    );
  }
  const member: Member = { id: user.id, name: user.name, role: user.role };
  await rate(env, user.id + ":" + parts[0], route === "join" ? 5 : 30);
  if (
    (route === "me" && req.method === "GET") ||
    (route === "join" && req.method === "POST")
  )
    return json({ member });
  if (
    (["admin", "members", "allowlist"].includes(parts[0]) ||
      req.method === "DELETE" ||
      (req.method !== "GET" &&
        (parts[0] === "news" || isGroupPart(parts[0])))) &&
    member.role !== "admin"
  ) {
    throw new ApiError(403, "管理者権限が必要です。");
  }
  if (route === "allowlist" && req.method === "PATCH") {
    const { origins } = (await req.json()) as { origins?: unknown };
    if (
      !Array.isArray(origins) ||
      origins.some(
        (origin) =>
          typeof origin !== "string" ||
          !publicUrl(origin) ||
          new URL(origin).origin !== origin,
      )
    )
      throw new ApiError(422, "HTTPSのオリジンを入力してください。");
    const allowlist = [...new Set<string>(origins)];
    await env.DB.prepare(
      "INSERT INTO site_settings(key,value) VALUES('embed_origins',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    )
      .bind(JSON.stringify(allowlist))
      .run();
    return json({ allowlist });
  }
  if (isGroupPart(parts[0]) && ["POST", "PATCH"].includes(req.method)) {
    const collection = await cmsGroupsRaw(env);
    const existing = parts[1]
      ? collection.rows
          .map((item) => decodeGroup(item))
          .find((item) => item.id === parts[1] || item.slug === parts[1])
      : undefined;
    if (parts[1] && !existing)
      throw new ApiError(404, "グループが見つかりません。");
    const input = (await req.json()) as Record<string, unknown>;
    const payload = groupPayload(
      (input.group as Record<string, unknown>) || input,
      existing,
    );
    const result = existing
      ? await cms(
          env,
          `${collection.endpoint}/${encodeURIComponent(existing.id)}`,
          { method: "PATCH", body: JSON.stringify(payload) },
        )
      : await cms(env, collection.endpoint, {
          method: "POST",
          body: JSON.stringify(payload),
        });
    return json({ group: decodeGroup({ ...payload, ...result }, existing) });
  }
  if (
    (route === "news" && req.method === "POST") ||
    (parts[0] === "news" && parts.length === 2 && req.method === "PATCH")
  ) {
    const input = (await req.json()) as { title?: unknown; link?: unknown };
    const title = String(input.title || "").trim();
    const link = String(input.link || "").trim();
    if (!title || title.length > 120)
      throw new ApiError(
        422,
        "お知らせのタイトルを120文字以内で入力してください。",
      );
    try {
      const parsed = new URL(link);
      if (parsed.protocol !== "https:") throw new Error();
    } catch {
      throw new ApiError(422, "https:// から始まるリンクを入力してください。");
    }
    if (req.method === "PATCH") {
      const endpoint = `articles/${encodeURIComponent(parts[1])}`;
      const existing = await cms(env, endpoint);
      if (!cmsText(existing.news).trim())
        throw new ApiError(404, "お知らせが見つかりません。");
      await cms(env, endpoint, {
        method: "PATCH",
        body: JSON.stringify({ title, news: link }),
      });
      return json({ ok: true });
    }
    const safeLink = link.replace(
      /[&<>\"]/g,
      (character) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[
          character
        ] || character,
    );
    const [memberId, categoryId] = await Promise.all([
      cmsReferenceId(env, "members", member.name),
      cmsReferenceId(env, "categories", "お知らせ"),
    ]);
    const result = await cms(env, "articles", {
      method: "POST",
      body: JSON.stringify({
        title,
        slug: `news-${Date.now().toString(36)}`,
        overview: title,
        body: `<p><a href="${safeLink}" target="_blank" rel="noopener noreferrer">${safeLink}</a></p>`,
        news: link,
        member: memberId,
        category: categoryId,
      }),
    });
    if (!result?.id)
      throw new ApiError(502, "お知らせの保存結果を取得できませんでした。");
    await cmsPublish(env, "articles", String(result.id));
    return json(
      {
        news: {
          id: result.id,
          title,
          text: title,
          link,
          createdAt: new Date().toISOString(),
        },
      },
      201,
    );
  }
  if (route === "mine" && req.method === "GET")
    return json({
      entries:
        member.role === "admin"
          ? await listEntries(env, "version>0")
          : (
              await listEntries(env, "version>0 AND owner=?", [member.id])
            ).filter((entry) => !isNewsEntry(entry)),
    });
  if (route === "admin" && req.method === "GET") {
    return json({
      entries: await listEntries(env, "version>0"),
      allowlist: await embedOrigins(env),
    });
  }
  if (parts[0] === "members" && req.method === "PATCH") {
    throw new ApiError(405, "アカウントの権限はClerkで管理してください。");
  }
  if (route === "media" && req.method === "POST") {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new ApiError(422, "画像を選んでください。");
    const error = imageError(file);
    if (error) throw new ApiError(422, error);
    const b = new Uint8Array(await file.arrayBuffer());
    const valid =
      file.type === "image/jpeg"
        ? b[0] === 255 && b[1] === 216 && b[2] === 255
        : file.type === "image/png"
          ? b.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10"
          : String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
            String.fromCharCode(...b.slice(8, 12)) === "WEBP";
    if (!valid) throw new ApiError(422, "画像の形式と内容が一致しません。");
    const payload = new FormData();
    payload.append("file", file);
    const res = await fetch(
      `https://${env.MICROCMS_SERVICE}.microcms-management.io/api/v1/media`,
      {
        method: "POST",
        headers: { "X-MICROCMS-API-KEY": env.MICROCMS_API_KEY },
        body: payload,
      },
    );
    if (!res.ok)
      throw new ApiError(
        502,
        "画像を保存できませんでした。再試行してください。",
      );
    return json(await res.json());
  }
  if (!["works", "articles"].includes(parts[0]))
    throw new ApiError(404, "APIが見つかりません。");
  const kind = parts[0] as Kind;
  const id = parts[1];
  const index = id
    ? await env.DB.prepare("SELECT * FROM posts WHERE id=? AND kind=?")
        .bind(id, kind)
        .first<{
          id: string;
          owner: string;
          version: number;
          status: string;
          lock_id: string | null;
        }>()
    : null;
  if (id && !index) throw new ApiError(404, "投稿が見つかりません。");
  if (id && member.role !== "admin") {
    if (index?.owner !== member.id)
      throw new ApiError(403, "この投稿を編集する権限がありません。");
    const existing = await getEntry(env, kind, id);
    if (isNewsEntry(existing))
      throw new ApiError(403, "管理者権限が必要です。");
  }
  if (req.method === "DELETE" && id) {
    await cms(env, `${kind}/${encodeURIComponent(id)}`, { method: "DELETE" });
    await env.DB.batch([
      env.DB.prepare("DELETE FROM posts WHERE id=? AND kind=?").bind(id, kind),
      env.DB.prepare("DELETE FROM slugs WHERE post_id=? AND kind=?").bind(
        id,
        kind,
      ),
      env.DB.prepare("DELETE FROM requests WHERE post_id=?").bind(id),
    ]);
    return json({ ok: true });
  }
  if (req.method === "GET" && id)
    return json({ entry: await getEntry(env, kind, id) });
  if (
    !["POST", "PATCH"].includes(req.method) ||
    (req.method === "PATCH" && !id) ||
    (req.method === "POST" && id)
  )
    throw new ApiError(405, "許可されていない操作です。");
  const input = (await req.json()) as {
    entry: Entry;
    requestId: string;
    expectedVersion: number;
  };
  const entry = { ...input.entry, kind };
  if (!["draft", "published"].includes(entry.status))
    throw new ApiError(422, "公開状態が不正です。");
  if (member.role !== "admin" && isNewsEntry(entry))
    throw new ApiError(403, "管理者権限が必要です。");
  const fields = validateEntry(entry, entry.status === "published");
  if (Object.keys(fields).length)
    throw new ApiError(422, "入力内容を確認してください。", fields);
  if (
    entry.eyecatch &&
    !entry.eyecatch.startsWith("https://images.microcms-assets.io/")
  )
    throw new ApiError(422, "アップロードした画像を指定してください。", {
      eyecatch: "microCMSへ画像をアップロードしてください。",
    });

  if (!/^[a-f0-9-]{36}$/.test(input.requestId))
    throw new ApiError(422, "requestIdが不正です。");
  const key = member.id + ":" + input.requestId;
  const hash = await digest(
    JSON.stringify({ entry, version: input.expectedVersion, id }),
  );
  const cached = await env.DB.prepare("SELECT * FROM requests WHERE key=?")
    .bind(key)
    .first<{
      hash: string;
      state: string;
      response: string;
      post_id: string;
    }>();
  if (cached) {
    if (cached.hash !== hash)
      throw new ApiError(409, "同じリクエストIDで内容が変更されています。");
    if (cached.state === "done")
      return json({ entry: JSON.parse(cached.response) });
    throw new ApiError(
      409,
      "前の保存結果を確認中です。入力を保持して管理者に確認してください。",
    );
  }
  if (index && (index.version !== input.expectedVersion || index.lock_id))
    throw new ApiError(
      409,
      "他の更新があります。入力をコピーし、再読込してから変更を確認してください。",
    );
  const allowed =
    entry.displayMode === "iframe" &&
    publicUrl(entry.appUrl) &&
    (await embedOrigins(env)).includes(new URL(entry.appUrl).origin);
  const postId = id || crypto.randomUUID();
  // Retain previous slug reservations so concurrent edits cannot claim the same URL.
  await env.DB.prepare(
    "INSERT INTO slugs(kind,slug,post_id) VALUES(?,?,?) ON CONFLICT(kind,slug) DO NOTHING",
  )
    .bind(kind, entry.slug || postId, postId)
    .run();
  const reservation = await env.DB.prepare(
    "SELECT post_id FROM slugs WHERE kind=? AND slug=?",
  )
    .bind(kind, entry.slug || postId)
    .first<{ post_id: string }>();
  if (reservation?.post_id !== postId)
    throw new ApiError(409, "このslugは使われています。", {
      slug: "別のslugを入力してください。",
    });
  const duplicate = await env.DB.prepare(
    "SELECT id FROM posts WHERE kind=? AND slug=? AND id<>?",
  )
    .bind(kind, entry.slug || postId, postId)
    .first();
  if (duplicate)
    throw new ApiError(409, "このslugは使われています。", {
      slug: "別のslugを入力してください。",
    });
  // Reserve slug and edit version atomically before the external CMS call. Pending requests
  // remain locked on an ambiguous upstream failure; operators reconcile them, never blind-retry.
  try {
    if (index) {
      const result = await env.DB.prepare(
        "UPDATE posts SET lock_id=? WHERE id=? AND version=? AND lock_id IS NULL RETURNING id",
      )
        .bind(key, postId, input.expectedVersion)
        .first();
      if (!result)
        throw new ApiError(409, "他の更新があります。再読込してください。");
      await env.DB.prepare(
        "INSERT INTO requests(key,hash,post_id,created) VALUES(?,?,?,?)",
      )
        .bind(key, hash, postId, Date.now())
        .run();
    } else
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO posts(id,kind,slug,owner,updated,lock_id) VALUES(?,?,?,?,?,?)",
        ).bind(
          postId,
          kind,
          entry.slug || postId,
          member.id,
          new Date().toISOString(),
          key,
        ),
        env.DB.prepare(
          "INSERT INTO requests(key,hash,post_id,created) VALUES(?,?,?,?)",
        ).bind(key, hash, postId, Date.now()),
      ]);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      409,
      "同じslugまたはリクエストで保存処理中です。内容を確認してください。",
      { slug: "別のslugか、保存処理の完了を確認してください。" },
    );
  }
  const previous = index ? await getEntry(env, kind, postId) : null;
  const now = new Date().toISOString();
  const next: Entry = {
    ...entry,
    id: postId,
    clerkUserId: index?.owner || member.id,
    createdAt: previous?.createdAt || now,
    updatedAt: now,
    publishedAt:
      entry.status === "published"
        ? previous?.publishedAt || now
        : previous?.publishedAt || "",
    version: (index?.version || 0) + 1,
    embedStatus: allowed ? "allowed" : "linkOnly",
  };
  // Keep the native microCMS schema at the boundary. D1 stores the local
  // publication/version index, while microCMS stores the content fields.
  const body = await cmsEntryPayload(env, next);
  await cms(env, `${kind}/${postId}`, {
    method: index ? "PATCH" : "PUT",
    body: JSON.stringify(body),
  });
  if (next.status === "published") await cmsPublish(env, kind, postId);
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE posts SET slug=?,version=?,status=?,updated=?,lock_id=NULL WHERE id=? AND lock_id=?",
    ).bind(next.slug || postId, next.version, next.status, now, postId, key),
    env.DB.prepare(
      "UPDATE requests SET state='done',response=? WHERE key=?",
    ).bind(JSON.stringify(next), key),
  ]);
  return json({ entry: next });
}
const worker = {
  async fetch(req: Request, env: Env) {
    // Fail closed rather than trusting a missing or malformed origin (e.g. a
    // deploy that silently shipped a localhost value).
    const siteOrigin = workerSiteOrigin(env);
    if (!siteOrigin)
      return json(
        { message: "WorkerのSITE_ORIGINが設定されていません。" },
        500,
      );
    const origin = req.headers.get("Origin");
    if (origin && origin !== siteOrigin)
      return json({ message: "利用元が一致しません。" }, 403);
    if (!["GET", "OPTIONS"].includes(req.method) && origin !== siteOrigin)
      return json({ message: "利用元が必要です。" }, 403);
    try {
      await assertNextServer(req, env);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 401;
      return json(
        {
          message:
            "WorkerはNext.jsサーバーからのリクエストだけを受け付けます。",
        },
        status,
      );
    }
    const headers = {
      "Access-Control-Allow-Origin": siteOrigin,
      Vary: "Origin",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers":
        "Authorization,Content-Type,X-Next-Server,X-User-Id,X-User-Name,X-User-Role,X-User-Invite-Verified",
      "X-Content-Type-Options": "nosniff",
    };
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    let response: Response;
    try {
      if (Number(req.headers.get("Content-Length") || 0) > 6 * 1024 * 1024)
        throw new ApiError(413, "送信データが大きすぎます。");
      response = await dispatch(req, env);
    } catch (e) {
      response =
        e instanceof ApiError
          ? json({ message: e.message, fields: e.fields }, e.status)
          : json(
              {
                message:
                  "処理に失敗しました。入力内容を保持して再試行してください。",
              },
              500,
            );
    }
    for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
    return response;
  },
};
export default worker;
