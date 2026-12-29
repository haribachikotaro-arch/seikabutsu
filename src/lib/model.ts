export type Kind = "works" | "articles";
export type Role = "editor" | "admin";
export type Entry = {
  id: string;
  kind: Kind;
  title: string;
  slug: string;
  description: string;
  content: string;
  eyecatch: string;
  imageAlt: string;
  authorName: string;
  clerkUserId: string;
  category: string;
  groupName?: string;
  news?: string;
  techStack: string[];
  appUrl: string;
  repositoryUrl: string;
  demoVideoUrl: string;
  backendType: string;
  displayMode: "iframe" | "linkOnly";
  embedStatus: "allowed" | "linkOnly";
  status: "published" | "draft";
  createdAt: string;
  updatedAt: string;
  publishedAt: string;
  version: number;
};
export type Member = {
  id: string;
  name: string;
  role: Role;
  imageUrl?: string;
};
export const emptyEntry = (kind: Kind): Entry => ({
  id: "",
  kind,
  title: "",
  slug: "",
  description: "",
  content: "",
  eyecatch: "",
  imageAlt: "",
  authorName: "",
  clerkUserId: "",
  category: kind === "works" ? "Webアプリ" : "活動記録",
  groupName: "",
  news: "",
  techStack: [],
  appUrl: "",
  repositoryUrl: "",
  demoVideoUrl: "",
  backendType: "なし",
  displayMode: "linkOnly",
  embedStatus: "linkOnly",
  status: "draft",
  createdAt: "",
  updatedAt: "",
  publishedAt: "",
  version: 0,
});
export function publicUrl(value: string): boolean {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase().replace(/\.$/, "");
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      (u.port && u.port !== "443")
    )
      return false;
    if (
      !h.includes(".") ||
      h.includes(":") ||
      /^\[/.test(h) ||
      /^\d+\.\d+\.\d+\.\d+$/.test(h)
    )
      return false;
    return (
      !/(^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(h) &&
      !h.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}
export function isDemoUrl(value: string) {
  return /^\/demos\/[a-z0-9/_-]+(?:\.html)?$/i.test(value);
}

/**
 * Author and category names are looked up with microCMS `filters`, whose
 * syntax uses brackets (`[equals]`, `[and]`, `[or]`). Reject brackets and
 * control characters so a name cannot alter the filter expression.
 */
export function hasForbiddenReferenceChars(value: string) {
  return /[[\]\p{Cc}]/u.test(value);
}

export function validateEntry(
  data: Entry,
  publish = true,
  demo = false,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [key, max, label] of [
    ["title", 120, "タイトル"],
    ["slug", 100, "URLスラッグ"],
    ["description", 240, "概要"],
    ["authorName", 80, "投稿者名"],
    ["category", 40, "カテゴリ"],
  ] as const) {
    const value = data[key];
    if (
      typeof value !== "string" ||
      (publish && !value.trim()) ||
      value.length > max
    )
      errors[key] =
        `${label}は${publish ? "1" : "0"}〜${max}文字で入力してください。`;
  }
  for (const [key, label] of [
    ["authorName", "投稿者名"],
    ["category", "カテゴリ"],
  ] as const) {
    const value = data[key];
    if (typeof value === "string" && hasForbiddenReferenceChars(value))
      errors[key] = `${label}に「[」「]」や制御文字は使えません。`;
  }
  if (data.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug))
    errors.slug = "URLスラッグには半角英小文字・数字・ハイフンのみ使えます。";
  if (publish && !data.content?.trim())
    errors.content = "本文を入力してください。";
  if (data.content?.length > 100000)
    errors.content = "本文は100,000文字以内で入力してください。";
  if (
    (data.groupName != null && typeof data.groupName !== "string") ||
    (data.groupName?.length || 0) > 80
  )
    errors.groupName = "グループ名は80文字以下で入力してください。";
  if (publish && !data.eyecatch)
    errors.eyecatch = "サムネイル画像を選んでください。";
  if (
    data.eyecatch &&
    !(demo && data.eyecatch.startsWith("/")) &&
    !publicUrl(data.eyecatch)
  )
    errors.eyecatch = "有効な画像URLを指定してください。";
  if (publish && !data.imageAlt?.trim())
    errors.imageAlt = "画像の内容を入力してください。";
  if (!["works", "articles"].includes(data.kind))
    errors.kind = "投稿種別が不正です。";
  if (data.kind === "works") {
    if (data.appUrl) {
      try {
        if (/(^|\.)github\.com$/i.test(new URL(data.appUrl).hostname))
          errors.appUrl =
            "GitHubのファイル一覧URLではなく、GitHub Pagesで公開されたURLを入力してください（例：https://haribachikotaro-arch.github.io/tetorisu/）。";
      } catch {
        /* the general URL validation below provides the field error */
      }
    }
    if (
      (publish || data.appUrl) &&
      !publicUrl(data.appUrl) &&
      !(demo && isDemoUrl(data.appUrl))
    )
      errors.appUrl =
        "公開先のHTTPS URLを入力してください。ローカル・内部IPは使えません。";
    if (
      !Array.isArray(data.techStack) ||
      data.techStack.length > 10 ||
      (publish && !data.techStack.length) ||
      data.techStack.some(
        (t) => typeof t !== "string" || !t.trim() || t.length > 40,
      )
    )
      errors.techStack = "技術名をカンマ区切りで入力してください（最大10件、1件40文字まで）。";
    if (!["iframe", "linkOnly"].includes(data.displayMode))
      errors.displayMode = "表示方法を選んでください。";
    if (
      ![
        "なし",
        "必要時だけ動作",
        "常時起動",
        "外部API",
        "ローカル限定",
      ].includes(data.backendType)
    )
      errors.backendType = "バックエンド種別を選んでください。";
  }
  for (const key of ["repositoryUrl", "demoVideoUrl"] as const)
    if (data[key] && !publicUrl(data[key]))
      errors[key] = "有効なHTTPS URLを入力してください。";
  return errors;
}
export function imageError(file: { size: number; type: string }) {
  return file.size > 5 * 1024 * 1024
    ? "画像は5MB以下にしてください。"
    : !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      ? "JPG・PNG・WebPの画像を選んでください。"
      : "";
}
