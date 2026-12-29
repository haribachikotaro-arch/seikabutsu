import Link from "next/link";
export default function NotFound() {
  return (
    <main className="wrap empty">
      <h1>お探しのページは見つかりませんでした。</h1>
      <Link href="/">トップページへ戻る →</Link>
    </main>
  );
}
