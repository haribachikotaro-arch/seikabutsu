import test from "node:test";
import assert from "node:assert/strict";
import {
  publicUrl,
  validateEntry,
  imageError,
  emptyEntry,
  hasForbiddenReferenceChars,
} from "../src/lib/model";
import { seed } from "../src/lib/seed";
import {
  hasNewsLink,
  isNewsEntry,
  isNewsGroupName,
} from "../src/lib/group-data";
import worker, {
  safeHtml,
  secretMatches,
  workerSiteOrigin,
  type Env,
} from "../worker/index";
import {
  displayNameError,
  normalizeDisplayName,
  profileImageError,
} from "../src/lib/profile";
test("public URLs reject internal addresses, alternate numeric forms, credentials, and dangerous schemes", () => {
  for (const url of [
    "http://example.org",
    "javascript:alert(1)",
    "data:text/html,hi",
    "file:///etc/passwd",
    "https://localhost",
    "https://127.0.0.1",
    "https://2130706433",
    "https://0x7f000001",
    "https://192.168.1.4",
    "https://[::1]",
    "https://[::ffff:127.0.0.1]",
    "https://app.internal",
    "https://user:pass@public.org",
    "https://app.localhost",
    "https://foo.local",
    "https://public.org:8080",
  ])
    assert.equal(publicUrl(url), false, url);
  assert.equal(publicUrl("https://my-app.pages.dev/path?test=yes"), true);
});
test("required fields, length, slug, image description, and technology limits", () => {
  assert.ok(validateEntry(emptyEntry("works")).title);
  assert.equal(Object.keys(validateEntry(seed[0], true, true)).length, 0);
  const e = {
    ...seed[0],
    title: "x".repeat(121),
    slug: "Upper_Case",
    imageAlt: "",
    techStack: Array(11).fill("React"),
  };
  const errors = validateEntry(e, true, true);
  for (const key of ["title", "slug", "imageAlt", "techStack"])
    assert.ok(errors[key]);
  assert.equal(
    Object.keys(validateEntry(emptyEntry("articles"), false)).length,
    0,
  );
});
test("images enforce MIME and 5MB boundary", () => {
  assert.equal(imageError({ size: 5242880, type: "image/png" }), "");
  assert.ok(imageError({ size: 5242881, type: "image/png" }));
  assert.ok(imageError({ size: 100, type: "image/svg+xml" }));
});
test("HTML preserves authoring elements but removes script, iframe, events and unsafe links", () => {
  const markdownHtml = safeHtml("## 見出し\n\n**太字**\n\n- 項目");
  assert.match(markdownHtml, /<h2>/);
  assert.match(markdownHtml, /<strong>/);
  assert.match(markdownHtml, /<li>/);
  const html = safeHtml(
    '<script>alert(1)</script><iframe src="https://evil.org"></iframe><img src="https://images.example.org/a.png" onerror="alert(1)"><a href="javascript:alert(1)">悪いリンク</a>',
  );
  assert.doesNotMatch(html, /<script|<iframe|onerror|javascript:/);
});
test("announcement group guard normalizes padded and width variants", () => {
  for (const value of [
    "お知らせ",
    "お知らせ ",
    " お知らせ\t",
    "\u3000お知らせ\u3000",
    "\u00a0お知らせ",
    ["お知らせ "],
  ])
    assert.equal(isNewsGroupName(value), true, JSON.stringify(value));
  for (const value of ["", null, undefined, 0, "AI基盤", "お知らせ班"])
    assert.equal(isNewsGroupName(value), false, String(value));
  for (const value of ["https://example.org/news", " x ", 1, true, {}])
    assert.equal(hasNewsLink(value), true, JSON.stringify(value));
  for (const value of ["", "  ", "\u3000", null, undefined, 0, false])
    assert.equal(hasNewsLink(value), false, JSON.stringify(value));
  assert.equal(isNewsEntry({ news: " ", groupName: "AI基盤" }), false);
  assert.equal(isNewsEntry({ news: "", groupName: "お知らせ " }), true);
  assert.equal(isNewsEntry({ news: " https://example.org/a " }), true);
  assert.equal(isNewsEntry(seed[0]), false);
});
test("author and category names cannot alter microCMS filters", () => {
  for (const value of [
    "name[equals]x",
    "a[or]b",
    "x]",
    "[",
    "tab\there",
    "new\nline",
    "\u0000",
    "\u007f",
    "\u0085",
  ])
    assert.equal(
      hasForbiddenReferenceChars(value),
      true,
      JSON.stringify(value),
    );
  for (const value of ["Webアプリ", "DataDreamers 制作メンバー", "C++ (WASM)"])
    assert.equal(hasForbiddenReferenceChars(value), false, value);
  const base = seed[0];
  for (const key of ["authorName", "category"] as const)
    for (const publish of [true, false])
      assert.ok(
        validateEntry({ ...base, [key]: "x[or]y" }, publish, true)[key],
        `${key} publish=${publish}`,
      );
  assert.ok(
    validateEntry({ ...base, authorName: "制作\u0007メンバー" }, true, true)
      .authorName,
  );
  // Category: a string of at most 40 characters, required when publishing.
  assert.ok(
    validateEntry({ ...base, category: "x".repeat(41) }, true, true).category,
  );
  assert.equal(
    validateEntry({ ...base, category: "x".repeat(40) }, true, true).category,
    undefined,
  );
  assert.ok(validateEntry({ ...base, category: "  " }, true, true).category);
  assert.equal(
    validateEntry({ ...base, category: "" }, false, true).category,
    undefined,
  );
  assert.ok(
    validateEntry({ ...base, category: 1 as unknown as string }, false, true)
      .category,
  );
  for (const entry of seed)
    assert.deepEqual(validateEntry(entry, true, true), {}, entry.id);
});
const workerEnv = (overrides: Partial<Env> = {}) =>
  ({
    DB: {} as Env["DB"],
    SITE_ORIGIN: "https://site.example.org",
    WORKER_SHARED_SECRET: "test-only-shared-secret",
    MICROCMS_SERVICE: "test-service",
    MICROCMS_API_KEY: "test-key",
    ...overrides,
  }) as Env;
test("Worker SITE_ORIGIN must be an exact http(s) origin", async () => {
  for (const value of ["https://site.example.org", "http://localhost:3001"])
    assert.equal(workerSiteOrigin({ SITE_ORIGIN: value }), value);
  for (const value of [
    undefined,
    "",
    "https://site.example.org/",
    "https://site.example.org/path",
    " https://site.example.org",
    "https://SITE.example.org",
    "ftp://site.example.org",
    "javascript:alert(1)",
    "site.example.org",
  ]) {
    assert.equal(workerSiteOrigin({ SITE_ORIGIN: value }), null, String(value));
    const response = await worker.fetch(
      new Request("https://worker.example.org/api/public"),
      workerEnv({ SITE_ORIGIN: value }),
    );
    assert.equal(response.status, 500, String(value));
    assert.deepEqual(await response.json(), {
      message: "WorkerのSITE_ORIGINが設定されていません。",
    });
  }
});
test("Worker requires the shared secret, compared via fixed-length digests", async () => {
  assert.equal(await secretMatches("Bearer s3cret", "Bearer s3cret"), true);
  assert.equal(await secretMatches("Bearer s3cre", "Bearer s3cret"), false);
  assert.equal(await secretMatches("Bearer s3cretX", "Bearer s3cret"), false);
  assert.equal(await secretMatches(null, "Bearer s3cret"), false);
  const env = workerEnv();
  const preflight = (headers: Record<string, string>) =>
    worker.fetch(
      new Request("https://worker.example.org/api/public", {
        method: "OPTIONS",
        headers: { Origin: "https://site.example.org", ...headers },
      }),
      env,
    );
  const authorization = `Bearer ${env.WORKER_SHARED_SECRET}`;
  assert.equal((await preflight({ "X-Next-Server": "1" })).status, 401);
  assert.equal(
    (
      await preflight({
        "X-Next-Server": "1",
        Authorization: `${authorization}x`,
      })
    ).status,
    401,
  );
  assert.equal((await preflight({ Authorization: authorization })).status, 401);
  const ok = await preflight({
    "X-Next-Server": "1",
    Authorization: authorization,
  });
  assert.equal(ok.status, 204);
  assert.equal(
    ok.headers.get("Access-Control-Allow-Origin"),
    "https://site.example.org",
  );
  const foreign = await preflight({
    Origin: "https://evil.example.org",
    "X-Next-Server": "1",
    Authorization: authorization,
  });
  assert.equal(foreign.status, 403);
});

test("profile display names reject impersonation, contact details and hidden characters", async () => {
  assert.equal(displayNameError("みふぃ"), null);
  assert.equal(displayNameError("Taro Yamada"), null);
  assert.equal(normalizeDisplayName("  ＴＡＲＯ   山田 "), "TARO 山田");
  for (const bad of [
    "",
    "a".repeat(31),
    "DataDreamers運営",
    "管理者です",
    "A d m i n",
    "student@st.example.ac.jp",
    "https://evil.example",
    "<script>",
    "名前[or]",
    "名前\u202e",
    "ゼロ\u200b幅",
  ])
    assert.ok(displayNameError(bad), bad);
  const png = new Blob(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    { type: "image/png" },
  );
  assert.equal(await profileImageError(png), null);
  const fakePng = new Blob(["<svg onload=alert(1)>"], { type: "image/png" });
  assert.ok(await profileImageError(fakePng));
  const svg = new Blob(["<svg/>"], { type: "image/svg+xml" });
  assert.ok(await profileImageError(svg));
});
