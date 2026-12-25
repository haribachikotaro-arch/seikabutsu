const sharp = require("sharp");
require("node:process").loadEnvFile(".env.local");
const base = process.env.MICROCMS_WORKER_URL?.replace(/\/$/, "");
const token = process.env.MICROCMS_WORKER_TOKEN;
if (!base || !token) throw new Error("CMS Worker configuration is missing.");

async function call(path, method = "GET", body) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: { Authorization: "Bearer " + token, ...(body && !form ? { "Content-Type": "application/json" } : {}) },
    body: body && !form ? JSON.stringify(body) : body,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response.json();
}

const details = {
  "ai-platform": ["学習データの分割や評価指標をそろえ、モデルの比較が再現できるようにします。", "同じデータでも前処理やしきい値によって結果が変わるため、誤分類の例と推論時間も記録します。"],
  "ai-product": ["学習や学生生活で迷いやすい操作を見つけ、入力から結果の確認までを短くする画面を試作します。", "検索、記録、通知の画面を小さく作り、初めて触る人が説明なしで使えるかを確認します。"],
  administration: ["地域の公共施設や交通を題材に、公開データを暮らしの中で使いやすい形にまとめます。", "公共施設クイズや地図を試作し、情報の出典、更新日、スマホでの読みやすさを確認します。"],
  finance: ["仮想の家計や売上データから、予算や積立の条件によって数字がどう変わるかを学びます。", "前提条件を画面に明示し、結果を比較できるグラフと簡単な計算ツールを作ります。"],
  sports: ["練習や試合の記録を整理し、選手自身が次の練習に使える見方を考えます。", "シュート軌道や走行ペースを題材に、記録方法の違いが比較に与える影響を検討します。"],
  competition: ["課題の読み解きから試作、発表までを短い期間で進める練習をします。", "評価指標を先に決め、基準となる案と改善案を比較して、検証の経緯を資料に残します。"],
};

async function cover(entry, index, local = false) {
  const hue = (index * 137.5) % 360;
  const bars = Array.from({ length: 13 }, (_, i) => {
    const height = 55 + ((index * 31 + i * i * 17 + i * index) % 340);
    return `<rect x="${475 + i * 48}" y="${575 - height}" width="26" height="${height}" fill="hsl(${(hue + 45 + i * 3) % 360},75%,70%)"/>`;
  }).join("");
  const shape = index % 3 === 0
    ? `<circle cx="830" cy="320" r="${190 + index % 70}" fill="none" stroke="white" stroke-opacity=".24" stroke-width="38"/>`
    : `<path d="M470 580 805 ${90 + index % 65} 1140 580Z" fill="white" fill-opacity=".1"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <rect width="1200" height="675" fill="hsl(${hue},43%,19%)"/>
    <path d="M0 610H1200M410 0V675" stroke="white" stroke-opacity=".25"/>
    ${shape}${bars}
    <text x="58" y="115" fill="white" font-family="sans-serif" font-size="28" letter-spacing="5">DATADREAMERS</text>
    <text x="58" y="360" fill="white" font-family="sans-serif" font-size="138" font-weight="bold">${String(index + 1).padStart(3, "0")}</text>
    <text x="62" y="420" fill="white" font-family="sans-serif" font-size="30" letter-spacing="4">DEMO SERIES</text>
  </svg>`;
  const bytes = await sharp(Buffer.from(svg)).webp({ quality: 87 }).toBuffer();
  if (local) {
    require("node:fs").mkdirSync("public/images/demo", { recursive: true });
    require("node:fs").writeFileSync(`public/images/demo/${entry.slug}.webp`, bytes);
    return;
  }
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "image/webp" }), `${entry.slug}-cover.webp`);
  return call("/management/api/v1/media", "POST", form);
}

async function run() {
  const [groups, works, articles] = await Promise.all(
    ["group", "works", "articles"].map((kind) => call(`/api/v1/${kind}?limit=100`)),
  );
  const rows = [works, articles].flatMap((list, i) => list.contents
    .filter((entry) => entry.slug?.startsWith("demo-"))
    .map((entry) => ({ ...entry, kind: i === 0 ? "works" : "articles" })))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  if (rows.length !== 120 || groups.contents.length !== 6) throw new Error("Unexpected demo data count.");
  if (process.argv.includes("--local-covers")) {
    for (const [index, entry] of rows.entries()) await cover(entry, index, true);
    return;
  }
  for (const [index, group] of groups.contents.entries()) {
    const [overview, activities] = details[group.slug];
    const member = Object.fromEntries([4 + index % 3, 3 + index % 4, 2 + index % 3, 1 + index % 2, index % 2, (index + 1) % 2].map((value, i) => [`grade${i + 1}`, value]));
    await call(`/api/v1/group/${group.id}`, "PATCH", {
      member: JSON.stringify(member),
      overview: `<p>${overview}</p><p>紹介文と人数はデモ用の架空データです。</p>`,
      activities: `<p>${activities}</p><p>作業の最後には、次に調べたいことを短く記録して班内で共有します。</p>`,
    });
  }
  const errors = [];
  for (let start = 0; start < rows.length; start += 6) {
    const results = await Promise.allSettled(rows.slice(start, start + 6).map(async (entry, i) => {
      if (entry.eyecatch?.url?.includes(`${entry.slug}-cover.webp`)) return;
      const media = await cover(entry, start + i);
      if (!media.url) throw new Error(`Missing image URL for ${entry.slug}`);
      await call(`/api/v1/${entry.kind}/${entry.id}`, "PATCH", {
        eyecatch: media.url,
        body: entry.body?.replace(/<p><a[^>]*>画像出典[^<]*<\/a><\/p>/g, "") || "",
      });
    }));
    errors.push(...results.filter((result) => result.status === "rejected").map((result) => result.reason.message));
    console.log(`Processed ${Math.min(start + 6, rows.length)}/${rows.length}`);
  }
  if (errors.length) throw new Error(errors.join("\n"));
}

run().catch((error) => { console.error(error.message); process.exitCode = 1; });
