const { createHash } = require("node:crypto");
const { loadEnvFile } = require("node:process");

loadEnvFile(".env.local");
const base = process.env.MICROCMS_WORKER_URL?.replace(/\/$/, "");
const token = process.env.MICROCMS_WORKER_TOKEN;
if (!base || !token) throw new Error("CMS Worker configuration is missing.");

const plans = {
  "ai-platform": ["青木 理央", "予測モデルの評価", "least-squares-regression", "欠損値補完・画像分類・特徴量比較・異常検知・再現可能な実験・分類しきい値・推論時間・データ分割・モデル解釈・誤分類分析"],
  "ai-product": ["森川 紬", "利用者が迷わない画面設計", "function-builder", "学習カード・読書記録・質問整理・献立検索・授業メモ・アンケート集計・用語検索・予定整理・課題チェック・持ち物リスト"],
  administration: ["三浦 航", "地域の公開データの活用", "graphing-lines", "公共施設クイズ・避難所の地図・バス時刻比較・人口推移・図書館利用・公園マップ・ごみ収集案内・歩行ルート・地域イベント・施設の混雑比較"],
  finance: ["佐伯 凛", "仮想データを使った金融の学習", "plinko-probability", "家計分類・積立比較・複利の可視化・予算調整・価格変動・支出予測・分散の比較・売上推移・資金繰り表・感度分析"],
  sports: ["川瀬 直", "練習記録の比較と可視化", "projectile-motion", "シュート軌道・走行ペース・練習時間・試合記録・心拍の推移・サーブ集計・フォーメーション・反応時間・ラップ比較・練習メニュー"],
  competition: ["藤野 葵", "仮説検証と発表資料づくり", "area-model-multiplication", "課題の分解・評価指標・提出ログ・誤差の比較・発表タイマー・審査表・実験の優先順位・チーム進捗・ベースライン・振り返り"],
};

async function request(path, method = "GET", body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(body instanceof FormData || !body ? {} : { "Content-Type": "application/json" }),
    },
    body: body instanceof FormData || !body ? body : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 400)}`);
  return res.json();
}

const cms = (path, method, body) => request("/api/v1/" + path, method, body);

async function image(file) {
  const hash = createHash("md5").update(file).digest("hex");
  const url = `https://upload.wikimedia.org/wikipedia/commons/${hash[0]}/${hash.slice(0, 2)}/${encodeURIComponent(file)}`;
  const response = await fetch(url, { headers: { "User-Agent": "DataDreamers demo import (Wikimedia CC0 images)" }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Wikimedia image: ${response.status}`);
  const form = new FormData();
  form.append("file", await response.blob(), file);
  const media = await request("/management/api/v1/media", "POST", form);
  if (!media.url) throw new Error("CMS returned no media URL.");
  return { url: media.url, source: `https://commons.wikimedia.org/wiki/File:${file}` };
}

async function run() {
  const [groups, categories, members] = await Promise.all([
    cms("group?limit=100"), cms("categories?limit=100"), cms("members?limit=100"),
  ]);
  if (groups.contents.length !== Object.keys(plans).length || !categories.contents.length) {
    throw new Error("Unexpected CMS groups or categories.");
  }
  const photos = await Promise.all([
    image("Analytics_2016-02-26_at_10.19.24_AM.jpg"),
    image("Football_players_on_field_(Unsplash).jpg"),
  ]);
  let saved = 0;
  for (const group of groups.contents) {
    const [name, focus, sim, topics] = plans[group.slug];
    const groupName = group.group[0];
    const memberName = `${name}（デモ）`;
    const member = members.contents.find((item) => item.name === memberName)
      || await cms("members", "POST", { name: memberName });
    const photo = photos[group.slug === "sports" ? 1 : 0];
    const appUrl = `https://phet.colorado.edu/sims/html/${sim}/latest/${sim}_en.html`;
    const topicList = topics.split("・");
    const summary = `${groupName}のデモ紹介です。${focus}をテーマに、公開情報や架空のデータを使って、課題の整理から試作、検証、発表までを練習します。`;
    const activities = `${topicList.slice(0, 3).join("、")}などを題材に、小さな試作品を作ります。検証では前提条件と結果を記録し、利用する場面や改善点を共有します。`;
    for (const [index, topic] of topicList.entries()) {
      for (const kind of ["works", "articles"]) {
        const slug = `demo-${group.slug}-${kind}-${index + 1}`;
        const work = kind === "works";
        const payload = {
          title: `【デモ】${topic}${work ? "の試作" : "の活動記録"}`,
          slug,
          overview: `${groupName}が${topic}を題材にした架空の${work ? "成果物" : "活動記録"}です。`,
          body: `<p>${focus}の一環として、${topic}について扱うデモです。入力条件を決め、結果がどう変わるかを比較します。</p><p>${work ? "公開リンクは操作例として紹介するPhETの外部教材です。" : "次回は条件を変えた場合の結果も記録し、比較表にまとめます。"}</p><p><a href="${photo.source}">画像出典：Wikimedia Commons（CC0）</a></p>`,
          eyecatch: photo.url,
          groups: [groupName],
          member: member.id,
          category: categories.contents[index % categories.contents.length].id,
          ...(work ? { "public-url": appUrl, display: ["ページ内で起動 ＋ 別タブ"] } : {}),
        };
        const result = await cms(`${kind}?filters=${encodeURIComponent("slug[equals]" + slug)}&limit=1`);
        const existing = result.contents[0];
        if (existing) await cms(`${kind}/${existing.id}`, "PATCH", payload);
        else await cms(kind, "POST", payload);
        saved++;
      }
    }
    await cms(`group/${group.id}`, "PATCH", {
      overview: `<p>${summary}</p>`,
      activities: `<p>${activities}</p>`,
    });
    console.log(`${groupName}: saved ${saved} posts so far; group updated`);
  }
}

run().catch((error) => { console.error(error.message); process.exitCode = 1; });
