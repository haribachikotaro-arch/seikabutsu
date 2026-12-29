"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import news from "@/lib/official-news.json";

const projectSlides =
  "https://drive.google.com/file/d/11moy5-WnWHEq0mUqgF-tkDH-xygziOya/preview";
export function OfficialHero({
  title,
  image,
  subtitle,
}: {
  title: string;
  image: string;
  subtitle: string;
}) {
  return (
    <div className="official-hero">
      <img src={"/images/official/" + image} alt="Data Dreamersの活動風景" />
      <div>
        <p>{subtitle}</p>
        <h1>{title}</h1>
      </div>
    </div>
  );
}
const homePhotos = [
  "azure-openai-hackathon.jpg",
  "students-working-on-project.jpg",
  "taking-notes-and-working-on-laptop.jpg",
];

function HomeHero() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    function syncRotation() {
      window.clearInterval(timer);
      if (!motion.matches && !document.hidden) {
        timer = window.setInterval(() => {
          setActive((index) => (index + 1) % homePhotos.length);
        }, 5500);
      }
    }
    syncRotation();
    motion.addEventListener("change", syncRotation);
    document.addEventListener("visibilitychange", syncRotation);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener("change", syncRotation);
      document.removeEventListener("visibilitychange", syncRotation);
    };
  }, []);

  return (
    <section className="official-hero home-hero">
      {homePhotos.map((photo, index) => (
        <Image
          key={photo}
          className={active === index ? "is-current" : undefined}
          src={`/images/official/${photo}`}
          alt=""
          fill
          sizes="100vw"
          loading={index === 0 ? "eager" : undefined}
          fetchPriority={index === 0 ? "high" : "low"}
        />
      ))}
      <div className="home-hero-copy">
        <p>AIとデータ分析を学ぶ学生チーム</p>
        <h1>Data Dreamers</h1>
        <p className="home-hero-description">
          金沢工業大学 夢考房の学生チームです。
          <br />
          データ分析を学び、課題に挑戦しています。
        </p>
        <div className="home-hero-actions">
          <Link className="button" href="#home-projects">学生の作品を見る <span aria-hidden="true">↓</span></Link>
          <Link className="button" href="/for-new-dreamers">参加方法を見る <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </section>
  );
}

export function OfficialIntro() {
  return (
    <>
      <HomeHero />
      <div className="official-intro">
        <h2>Data Science &amp; Analytics Community</h2>
        <p>
          金沢工業大学 夢考房で、データ分析を学びながら身近な課題に取り組んでいます。
        </p>
        <div className="actions">
          <Link className="button" href="/about">
            私たちについて
          </Link>
          <Link className="button" href="/for-new-dreamers">
            新入生の方へ
          </Link>
          <Link className="button" href="/news">
            お知らせ
          </Link>
          <Link className="button" href="/contact">
            お問い合わせ
          </Link>
        </div>
        <a className="official-intro-resource" href={projectSlides} target="_blank" rel="noopener noreferrer">
          プロジェクトの紹介資料を見る ↗
        </a>
        <div className="official-intro-guides">
          <section>
            <h3>活動内容</h3>
            <p>勉強会やハンズオンで分析の基礎を学び、コンペや実データを使った課題に取り組みます。</p>
            <Link href="/about#activities">主な活動を見る →</Link>
          </section>
          <section>
            <h3>初めて参加する方へ</h3>
            <p>活動で学べることや参加までの流れを紹介しています。見学や説明会についても、お気軽にお問い合わせください。</p>
            <Link href="/for-new-dreamers#schedule">説明会・参加案内を見る →</Link>
          </section>
        </div>
      </div>
    </>
  );
}
export default function OfficialPage({ page }: { page: string }) {
  const root = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState("");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const sections = Array.from(
        root.current?.querySelectorAll<HTMLElement>(".official-section[id]") ||
          [],
      );
      if (!sections.length) return;
      // Match the group pages: the section that has reached the reading line is active.
      const scrollTop =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body.scrollTop;
      const readingLine = scrollTop + Math.min(240, window.innerHeight * 0.32);
      let current = sections[0];
      for (const section of sections) {
        const top = section.getBoundingClientRect().top + scrollTop;
        if (top <= readingLine) current = section;
        else break;
      }
      if (
        scrollTop + window.innerHeight >=
        document.documentElement.scrollHeight - 2
      ) {
        current = sections[sections.length - 1];
      }
      root.current
        ?.querySelectorAll<HTMLAnchorElement>("[data-official-section]")
        .forEach((link) => {
          if (link.dataset.officialSection === current.id)
            link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      setActiveSection((previous) =>
        previous === current.id ? previous : current.id,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(schedule)
        : null;
    if (root.current) resize?.observe(root.current);
    window.addEventListener("scroll", schedule, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", schedule);
    const interval = window.setInterval(schedule, 200);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      window.clearInterval(interval);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [page]);
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (items) =>
        items.forEach((item) => {
          if (item.isIntersecting) {
            item.target.classList.add("revealed");
            observer.unobserve(item.target);
          }
        }),
      { threshold: 0.12 },
    );
    el.querySelectorAll(".official-section").forEach((item) => {
      item.classList.add("reveal-ready");
      observer.observe(item);
    });
    return () => observer.disconnect();
  }, [page]);
  const about = page === "about",
    students = page === "for-new-dreamers",
    updates = page === "news";
  const contents = about
    ? [
        ["data-dreamers", "Data Dreamersとは"],
        ["mission", "私たちの使命"],
        ["activities", "活動内容"],
        ["daily-activities", "日々の活動"],
      ]
    : students
      ? [
          ["skills", "身につくスキル"],
          ["schedule", "説明会スケジュール"],
          ["getting-started", "参加から活動まで"],
        ]
      : [];
  return (
    <article className="official-page" ref={root} key={page}>
      <OfficialHero
        title={
          about
            ? "Data Dreamersについて"
            : students
              ? "新入生の方へ"
              : updates
                ? "お知らせ"
                : "お問い合わせ"
        }
        subtitle={
          about
            ? "ABOUT"
            : students
              ? "FOR NEW DREAMERS"
              : updates
                ? "NEWS"
                : "CONTACT"
        }
        image={
          about
            ? "challenge-lab-02.webp"
            : students
              ? "students-working-on-project.jpg"
              : updates
                ? "writing-stationery.jpg"
                : "taking-notes-and-working-on-laptop.jpg"
        }
      />
      <div className={contents.length ? "official-layout" : undefined}>
        {contents.length > 0 && (
          <aside className="official-sidebar">
            <nav aria-label="ページ内目次">
              <p className="official-sidebar-title">
                {about ? "私たちについて" : "新入生の方へ"}
              </p>
              <ul>
                {contents.map(([id, label]) => (
                  <li key={id}>
                    <a
                      data-official-section={id}
                      href={"#" + id}
                      aria-current={
                        activeSection === id ? "location" : undefined
                      }
                    >
                      <span aria-hidden="true">↓</span>
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
              <Link className="official-sidebar-contact" href="/contact">
                見学・参加のご相談 <span aria-hidden="true">↗</span>
              </Link>
            </nav>
          </aside>
        )}
        <div className="official-content">
          {about && (
            <>
              <section className="official-section" id="data-dreamers">
                <h2>Data Dreamersとは</h2>
                <p>
                  正式名称は「金沢工業大学 夢考房 AI・データサイエンスプロジェクト Data Dreamers」です。2023年5月に発足した、夢考房所属の課外活動団体です。AIやデータ分析を学びながら、実際の課題に取り組んでいます。
                </p>
              </section>
              <section className="official-section" id="mission">
                <h2>私たちの使命</h2>
                <p>
                  技術を学び、実データを使って課題解決に取り組むことを大切にしています。
                </p>
              </section>
              <section className="official-section" id="activities">
                <h2>活動内容</h2>
                <p>
                  勉強会や実習で分析の基礎を学び、コンペや外部プログラムで試しています。
                </p>
                {[
                  [
                    "competition.png",
                    "コンペティション",
                    "チームでSIGNATEやKaggleなどのデータ分析コンペに参加します。",
                  ],
                  [
                    "manabi-dx.png",
                    "育成プログラム",
                    "経済産業省のマナビDXクエストや、東京大学松尾研究室のGCIに参加しています。",
                  ],
                  [
                    "azure-openai-hackathon.jpg",
                    "ハッカソン・外部イベント",
                    "グループの枠を越えてメンバーが集まり、ハッカソンなどのイベントに参加します。",
                  ],
                ].map(([img, title, text]) => (
                  <div className="official-activity" key={img}>
                    <img
                      loading="lazy"
                      src={"/images/official/" + img}
                      alt={title}
                    />
                    <div>
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </div>
                  </div>
                ))}
              </section>
              <section className="official-section" id="daily-activities">
                <h2>日々の活動</h2>
                <dl>
                  <dt>対面のコアタイム</dt>
                  <dd>
                    毎週月曜・木曜の17:00〜19:00に活動しています。チームごとに、別の時間にも集まることがあります。
                  </dd>
                  <dt>場所・見学</dt>
                  <dd>
                    学内の教室で活動しています。場所はDiscordでお知らせします。見学や参加を希望する方は、事前にご連絡ください。
                  </dd>
                </dl>
                <Link className="button" href="/contact">
                  見学について問い合わせる ↗
                </Link>
              </section>
            </>
          )}
          {students && (
            <>
              <section className="official-section" id="skills">
                <h2>身につくスキル</h2>
                <p>
                  Pythonやデータ分析の基礎から始め、プロジェクトの中で実践します。コンペやハッカソンにも参加できます。
                </p>
                <img
                  className="skill-image"
                  loading="lazy"
                  src="/images/official/skill.png"
                  alt="データサイエンティストに求められるスキル"
                />
                <dl>
                  <dt>データ分析</dt>
                  <dd>Python / Pandas / NumPy / Matplotlib / Polars</dd>
                  <dt>機械学習</dt>
                  <dd>scikit-learn / PyTorch / TensorFlow</dd>
                  <dt>BI・環境構築</dt>
                  <dd>Tableau / Docker</dd>
                </dl>
              </section>
              <section className="official-section" id="schedule">
                <h2>説明会スケジュール</h2>
                <p className="source-note">
                  開催日程は年度によって変わります。最新の日程はお問い合わせください。
                </p>

                <ul>
                  <li>4月9日 17:00〜19:00 — 独自説明会／23号館218室</li>
                  <li>
                    4月24日 17:15〜18:45 —
                    情報工学系プロジェクト説明会／23号館1階コラボレーションスタジオ
                  </li>
                  <li>4月27日 17:00〜19:00 — 仮加入説明会／23号館330室</li>
                </ul>
              </section>
              <section className="official-section" id="getting-started">
                <h2>参加から活動まで</h2>
                <ol>
                  <li>
                    <a
                      href="https://forms.gle/1FjWcv7Zh9aH5AYH7"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      参加仮登録フォーム ↗
                    </a>
                  </li>
                  <li>オリエンテーションで活動とスケジュールを確認</li>
                  <li>新入生教育でPython・分析の基礎を学習</li>
                  <li>希望に応じたグループで実データの分析へ</li>
                </ol>
                <p>
                  授業などで日程が合わない場合は、事前にご相談ください。
                </p>
                <p>
                  これまでの募集では、仮加入後に全3回の研修を行い、希望アンケートをもとに所属グループを決めていました。
                </p>
              </section>
            </>
          )}
          {updates && (
            <section className="official-section">
              <h2>メディア掲載情報</h2>
              {news.map((n) => (
                <a
                  className="official-news"
                  href={n.url}
                  key={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {n.text} ↗
                </a>
              ))}
              <Link className="button" href="/articles">
                メンバーの活動記事も読む →
              </Link>
            </section>
          )}
          {!about && !students && !updates && (
            <section className="official-section">
              <h2>参加や見学について</h2>
              <p>
                参加や見学についてのご相談は、フォームからご連絡ください。
              </p>
              <a
                className="button primary"
                href="https://forms.gle/mkyGNmE4JDkCaBQs8"
                target="_blank"
                rel="noopener noreferrer"
              >
                お問い合わせフォーム ↗
              </a>
            </section>
          )}
          <p className="source-note">
            掲載情報・画像：
            <a href={"https://data-dreamers.vercel.app/" + page}>
              Data Dreamers公式サイト
            </a>
            （2026年10月1日確認）
          </p>
        </div>
      </div>
    </article>
  );
}
