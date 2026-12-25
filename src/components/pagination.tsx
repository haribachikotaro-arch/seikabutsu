"use client";

export default function Pagination({ page, pages, onChange }: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  const start = Math.max(1, Math.min(page - 4, pages - 9));
  return (
    <nav className="post-pagination" aria-label="投稿一覧のページ">
      <button type="button" aria-label="最初のページ" disabled={page === 1} onClick={() => onChange(1)}>«</button>
      <button type="button" aria-label="前のページ" disabled={page === 1} onClick={() => onChange(page - 1)}>‹</button>
      {Array.from({ length: Math.min(10, pages) }, (_, index) => start + index).map((number) => (
        <button type="button" key={number} aria-current={number === page ? "page" : undefined} onClick={() => onChange(number)}>{number}</button>
      ))}
      <button type="button" aria-label="次のページ" disabled={page === pages} onClick={() => onChange(page + 1)}>›</button>
      <button type="button" aria-label="最後のページ" disabled={page === pages} onClick={() => onChange(pages)}>»</button>
    </nav>
  );
}
