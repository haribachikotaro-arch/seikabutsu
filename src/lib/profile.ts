// Validation for member-editable profile fields (display name and avatar).

export const DISPLAY_NAME_MAX = 30;
export const PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const PROFILE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Names that could be mistaken for staff or the organisation itself.
const RESERVED_NAMES = [
  "admin",
  "administrator",
  "datadreamers",
  "datadreamer",
  "管理者",
  "運営",
  "公式",
  "事務局",
  "system",
  "clerk",
];

export function normalizeDisplayName(value: unknown) {
  if (typeof value !== "string") return "";
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

export function displayNameError(value: unknown): string | null {
  const name = normalizeDisplayName(value);
  if (!name) return "ユーザー名を入力してください。";
  if ([...name].length > DISPLAY_NAME_MAX)
    return `ユーザー名は${DISPLAY_NAME_MAX}文字以内で入力してください。`;
  // Control, zero-width and bidi-override characters can be used to disguise names.
  if (/[\p{Cc}\p{Cf}]/u.test(name))
    return "ユーザー名に使えない文字が含まれています。";
  // Brackets are also refused by validateEntry: they are microCMS filter syntax.
  if (/[<>"'`\\[\]]/.test(name) || /https?:|www\.|@/i.test(name))
    return "ユーザー名に記号・URL・メールアドレスは使えません。";
  const compact = name.toLowerCase().replace(/[\s._-]/g, "");
  if (RESERVED_NAMES.some((reserved) => compact.includes(reserved)))
    return "運営や管理者と紛らわしい名前は使えません。";
  return null;
}

/** Read a stored display name, ignoring anything that would fail validation now. */
export function storedDisplayName(metadata: Record<string, unknown> | null | undefined) {
  const value = metadata?.displayName;
  return displayNameError(value) ? "" : normalizeDisplayName(value);
}

/** Check the declared type, size and the file's magic bytes. */
export async function profileImageError(file: unknown): Promise<string | null> {
  if (!(file instanceof Blob) || file.size === 0) return "画像を選んでください。";
  if (!PROFILE_IMAGE_TYPES.includes(file.type))
    return "JPG / PNG / WebP の画像を選んでください。";
  if (file.size > PROFILE_IMAGE_MAX_BYTES)
    return "画像は2MB以下にしてください。";
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng =
    head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isWebp =
    String.fromCharCode(...head.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...head.slice(8, 12)) === "WEBP";
  const matches =
    (file.type === "image/jpeg" && isJpeg) ||
    (file.type === "image/png" && isPng) ||
    (file.type === "image/webp" && isWebp);
  return matches ? null : "画像ファイルの中身が形式と一致しません。";
}
