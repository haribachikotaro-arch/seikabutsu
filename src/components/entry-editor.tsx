"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { marked } from "marked";
import type { GroupProfile } from "@/lib/group-data";
import { RICH_HTML_PATTERN, sanitizeRichHtml } from "@/lib/rich-html";
import {
  emptyEntry,
  imageError,
  validateEntry,
  type Entry,
  type Kind,
  type Member,
} from "@/lib/model";

type RequestFn = (path: string, options?: RequestInit) => Promise<any>;

/** Collapsed range at a viewport point (drop target), across browsers. */
function rangeAtPoint(x: number, y: number): Range | null {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const position = document.caretPositionFromPoint?.(x, y);
  if (!position) return null;
  const range = document.createRange();
  range.setStart(position.offsetNode, position.offset);
  range.collapse(true);
  return range;
}

function RichTextEditor({
  value,
  onChange,
  onUploadImage,
}: {
  value: string;
  onChange: (html: string) => void;
  onUploadImage: (file: File) => Promise<string | undefined>;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const selectedImage = useRef<HTMLImageElement | null>(null);
  const [imageWidth, setImageWidth] = useState(50);
  const [imageSelected, setImageSelected] = useState(false);
  const draggingInside = useRef(false);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    // HTML the editor itself just emitted is already in the DOM; leave it
    // alone so the caret and selection survive typing.
    if (value === editor.innerHTML && RICH_HTML_PATTERN.test(value)) return;
    // Stored bodies are not trusted (Worker mode does not re-sanitize on
    // read), so everything assigned to innerHTML goes through the same
    // allowlist the server applies on save.
    const html = sanitizeRichHtml(
      RICH_HTML_PATTERN.test(value)
        ? value
        : String(marked.parse(value || "", { async: false })),
    );
    if (editor.innerHTML !== html) editor.innerHTML = html;
  }, [value]);

  /** Inserts external HTML (paste/drop) at the caret after sanitizing it. */
  function insertSanitizedHtml(markup: string) {
    document.execCommand("insertHTML", false, sanitizeRichHtml(markup));
    if (editorRef.current) onChange(editorRef.current.innerHTML);
    rememberSelection();
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (
      selection?.rangeCount &&
      editorRef.current?.contains(selection.anchorNode)
    )
      savedRange.current = selection.getRangeAt(0).cloneRange();
  }
  function restoreSelection() {
    editorRef.current?.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  }
  function command(name: string, arg?: string) {
    restoreSelection();
    document.execCommand(name, false, arg);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
    rememberSelection();
  }
  function resizeImage(percent: number) {
    const image = selectedImage.current;
    const editor = editorRef.current;
    if (!image || !editor) return;
    const width = Math.max(
      80,
      Math.round((editor.clientWidth * percent) / 100),
    );
    const naturalWidth =
      image.naturalWidth || Number(image.getAttribute("width")) || width;
    const naturalHeight =
      image.naturalHeight ||
      Number(image.getAttribute("height")) ||
      Math.round(width * 0.65);
    const scaledWidth = Math.min(width, naturalWidth);
    image.setAttribute("width", String(scaledWidth));
    image.setAttribute(
      "height",
      String(Math.round((scaledWidth * naturalHeight) / naturalWidth)),
    );
    image.style.width = `${scaledWidth}px`;
    image.style.height = "auto";
    setImageWidth(percent);
    onChange(editor.innerHTML);
  }
  async function insertImage(file?: File) {
    if (!file) return;
    const url = await onUploadImage(file);
    if (!url) return;
    restoreSelection();
    const src = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    document.execCommand(
      "insertHTML",
      false,
      sanitizeRichHtml(
        `<figure style="text-align: left;"><img src="${src}" alt="" width="640" height="400"></figure><p><br></p>`,
      ),
    );
    if (editorRef.current) {
      const image = editorRef.current
        .querySelectorAll("img")
        .item(editorRef.current.querySelectorAll("img").length - 1);
      if (image) {
        image.onload = () => {
          const ratio = image.naturalHeight / image.naturalWidth || 0.65;
          const width = Math.min(image.naturalWidth || 640, 800);
          image.setAttribute("width", String(width));
          image.setAttribute("height", String(Math.round(width * ratio)));
          onChange(editorRef.current?.innerHTML || "");
        };
        selectedImage.current = image;
        setImageSelected(true);
      }
      onChange(editorRef.current.innerHTML);
    }
  }
  function alignImage(alignment: "left" | "center" | "right") {
    const image = selectedImage.current;
    const figure = image?.closest("figure");
    if (figure && editorRef.current) {
      figure.style.textAlign = alignment;
      onChange(editorRef.current.innerHTML);
    }
  }

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="本文の書式">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("formatBlock", "<p>")}
        >
          本文
        </button>
        <button
          type="button"
          aria-label="太字"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("bold")}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          aria-label="斜体"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("italic")}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          aria-label="下線"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("underline")}
        >
          <u>U</u>
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("formatBlock", "<h2>")}
        >
          見出し
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command("insertUnorderedList")}
        >
          箇条書き
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const url = window.prompt("リンク先URL");
            if (url) command("createLink", url);
          }}
        >
          リンク
        </button>
        <label className="rich-image-button" onMouseDown={rememberSelection}>
          画像を挿入
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void insertImage(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {imageSelected && (
        <div className="rich-image-tools" aria-label="画像の配置とサイズ">
          <span>選択中の画像</span>
          <button type="button" onClick={() => alignImage("left")}>
            左
          </button>
          <button type="button" onClick={() => alignImage("center")}>
            中央
          </button>
          <button type="button" onClick={() => alignImage("right")}>
            右
          </button>
          <label>
            幅 {imageWidth}%
            <input
              type="range"
              min="20"
              max="100"
              value={imageWidth}
              onChange={(e) => resizeImage(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              selectedImage.current = null;
              setImageSelected(false);
            }}
          >
            選択解除
          </button>
        </div>
      )}
      <div
        ref={editorRef}
        className="rich-editable"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="本文"
        aria-multiline="true"
        onInput={(e) => {
          onChange(e.currentTarget.innerHTML);
          rememberSelection();
        }}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData("text/html");
          if (!pasted) return; // plain text is inserted as text by the browser
          e.preventDefault();
          insertSanitizedHtml(pasted);
        }}
        onDragStart={() => {
          draggingInside.current = true;
        }}
        onDragEnd={() => {
          draggingInside.current = false;
        }}
        onDrop={(e) => {
          // Moving content within the editor keeps the browser's behavior;
          // HTML dragged in from elsewhere is sanitized like a paste.
          if (draggingInside.current) return;
          const dropped = e.dataTransfer.getData("text/html");
          if (!dropped) return;
          e.preventDefault();
          const range = rangeAtPoint(e.clientX, e.clientY);
          const selection = window.getSelection();
          if (range && selection) {
            selection.removeAllRanges();
            selection.addRange(range);
          }
          insertSanitizedHtml(dropped);
        }}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onClick={(e) => {
          const image = (e.target as HTMLElement).closest(
            "img",
          ) as HTMLImageElement | null;
          selectedImage.current = image;
          setImageSelected(!!image);
          if (image && editorRef.current) {
            const rect = editorRef.current.getBoundingClientRect();
            setImageWidth(
              Math.max(
                20,
                Math.min(
                  100,
                  Math.round(
                    (image.getBoundingClientRect().width / rect.width) * 100,
                  ),
                ),
              ),
            );
          }
          rememberSelection();
        }}
        onBlur={(e) => onChange(e.currentTarget.innerHTML)}
      />
    </div>
  );
}

export default function EntryEditor({
  kind,
  id,
  member,
  request,
  demo,
  refresh,
  groups,
  renderPreview,
}: {
  kind: Kind;
  id?: string;
  member: Member;
  request: RequestFn;
  demo: boolean;
  refresh: () => Promise<void>;
  groups: GroupProfile[];
  renderPreview: (entry: Entry) => ReactNode;
}) {
  const [entry, setEntry] = useState<Entry>({
    ...emptyEntry(kind),
    authorName: member.name,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [saved, setSaved] = useState(false);
  const [section, setSection] = useState("basic");
  const [requestId, setRequestId] = useState("");
  type EditorStep = {
    id: "basic" | "content" | "tech" | "settings";
    label: string;
    fields: (keyof Entry)[];
  };
  const editorSteps: EditorStep[] = [
    {
      id: "basic",
      label: "基本情報",
      fields: ["title", "slug", "description", "authorName", "groupName"],
    },
    {
      id: "content",
      label: "紹介内容",
      fields: ["eyecatch", "imageAlt", "content"],
    },
    ...(kind === "works"
      ? [
          {
            id: "tech" as const,
            label: "技術情報",
            fields: [
              "techStack",
              "backendType",
              "repositoryUrl",
              "demoVideoUrl",
            ] as (keyof Entry)[],
          },
          {
            id: "settings" as const,
            label: "公開設定",
            fields: ["appUrl", "displayMode"] as (keyof Entry)[],
          },
        ]
      : []),
  ];
  const publishPreview = { ...entry, status: "published" as const };
  const publishErrors = validateEntry(publishPreview, true, demo);
  const requiredKeys: (keyof Entry)[] = [
    "title",
    "slug",
    "description",
    "authorName",
    "content",
    "eyecatch",
    "imageAlt",
    ...(kind === "works" ? (["techStack", "appUrl"] as (keyof Entry)[]) : []),
  ];
  const hasValue = (key: keyof Entry) => {
    const value = entry[key];
    return Array.isArray(value)
      ? value.some((item) => String(item).trim())
      : typeof value === "string"
        ? value.trim().length > 0
        : Boolean(value);
  };
  const completedRequired = requiredKeys.filter(
    (key) => hasValue(key) && !publishErrors[key],
  ).length;
  const progressPercent = Math.round(
    (completedRequired / requiredKeys.length) * 100,
  );
  const requiredFieldsComplete = Object.keys(publishErrors).length === 0;
  const currentStepIndex = editorSteps.findIndex((step) => step.id === section);
  const currentStep =
    currentStepIndex >= 0 ? editorSteps[currentStepIndex] : null;
  const nextStep =
    currentStepIndex >= 0 ? editorSteps[currentStepIndex + 1] : undefined;
  useEffect(() => {
    setMessage("");
    setErrors({});
    setSaved(false);
    setLoaded(!id);
    if (!id) {
      setEntry({ ...emptyEntry(kind), authorName: member.name });
      return;
    }
    void request(kind + "/" + id)
      .then((d) => {
        setEntry({ ...d.entry, groupName: d.entry.groupName || "" });
        setLoaded(true);
      })
      .catch((e) => {
        setMessage(e.message);
        setLoaded(true);
      });
  }, [id, kind, member.name, request]);
  useEffect(() => {
    if (!saved) {
      const warn = (e: BeforeUnloadEvent) => {
        if (entry.title || entry.content) e.preventDefault();
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
  }, [entry, saved]);
  function change(key: keyof Entry, value: any) {
    setEntry((e) => ({ ...e, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
    setSaved(false);
    setRequestId("");
    setMessage("");
  }
  async function upload(file: File | undefined, inline = false) {
    if (!file) return;
    const error = imageError(file);
    if (error) {
      setErrors((e) => ({ ...e, [inline ? "content" : "eyecatch"]: error }));
      return;
    }
    setBusy(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const result = await request("media", { method: "POST", body: data });
      if (inline)
        change(
          "content",
          entry.content + `\n\n![画像の説明を入力](${result.url})\n`,
        );
      else change("eyecatch", result.url);
    } catch (e) {
      setErrors((v) => ({
        ...v,
        [inline ? "content" : "eyecatch"]: (e as Error).message,
      }));
    } finally {
      setBusy(false);
    }
  }
  async function uploadInlineImage(file: File) {
    const error = imageError(file);
    if (error) {
      setErrors((current) => ({ ...current, content: error }));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await request("media", { method: "POST", body: form });
      return result.url as string;
    } catch (error) {
      setErrors((current) => ({
        ...current,
        content: (error as Error).message,
      }));
      return;
    } finally {
      setBusy(false);
    }
  }
  async function save(publish: boolean, auto = false) {
    const next = {
      ...entry,
      status: publish ? ("published" as const) : ("draft" as const),
    };
    const fields = validateEntry(next, publish, demo);
    // Auto-save on "次へ" is best effort: skip quietly when the draft can't be saved yet.
    if (auto && Object.keys(fields).length) return;
    setErrors(fields);
    if (Object.keys(fields).length) {
      setSection("all");
      setMessage("入力内容を確認してください。該当欄に理由を表示しています。");
      return;
    }
    setBusy(true);
    const rid = requestId || crypto.randomUUID();
    setRequestId(rid);
    try {
      const result = await request(kind + (entry.id ? "/" + entry.id : ""), {
        method: entry.id ? "PATCH" : "POST",
        body: JSON.stringify({
          entry: next,
          expectedVersion: entry.version,
          requestId: rid,
        }),
      });
      setEntry(result.entry);
      setSaved(true);
      setRequestId("");
      setMessage(
        publish
          ? "公開しました。"
          : auto
            ? "下書きを自動保存しました。"
            : "下書きを保存しました。",
      );
      await refresh();
    } catch (e) {
      const err = e as Error & { fields?: Record<string, string> };
      setMessage(err.message);
      if (err.fields) {
        setErrors(err.fields);
        setSection("all");
      }
    } finally {
      setBusy(false);
    }
  }
  function goNext() {
    if (!currentStep) return;
    const currentErrors = Object.fromEntries(
      Object.entries(publishErrors).filter(([key]) =>
        currentStep.fields.includes(key as keyof Entry),
      ),
    );
    if (Object.keys(currentErrors).length) {
      setErrors((current) => ({ ...current, ...currentErrors }));
      setMessage("この項目の必須欄を確認してください。");
      return;
    }
    if (nextStep) {
      // Auto-save as a draft, but never unpublish a published entry or resave unchanged data.
      if (entry.status !== "published" && !(saved && entry.id))
        void save(false, true);
      setSection(nextStep.id);
      window.requestAnimationFrame(() => {
        document.querySelector(".editor-body")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }
  const field = (
    key: keyof Entry,
    label: string,
    required = false,
    max?: number,
    type = "text",
  ) => (
    <label className="field" key={key} htmlFor={"field-" + key}>
      <span>
        {label}
        {required && <small>必須</small>}
        {max && (
          <em>
            {String(entry[key]).length} / {max}
          </em>
        )}
      </span>
      {type === "textarea" ? (
        <textarea
          id={"field-" + key}
          value={String(entry[key])}
          rows={key === "content" ? 16 : 3}
          maxLength={max}
          onChange={(e) => change(key, e.target.value)}
          aria-invalid={!!errors[key]}
          aria-describedby={"help-" + key}
        />
      ) : (
        <input
          id={"field-" + key}
          value={String(entry[key])}
          type={type}
          maxLength={max}
          onChange={(e) => change(key, e.target.value)}
          aria-invalid={!!errors[key]}
          aria-describedby={"help-" + key}
        />
      )}
      <span id={"help-" + key} className={errors[key] ? "field-error" : "hint"}>
        {errors[key] ||
          (key === "slug"
            ? `公開ページのURLの末尾になる文字列です。半角の英小文字・数字・ハイフン（-）だけ使えます。例：my-first-app → /${kind}/my-first-app`
            : key === "appUrl"
              ? "https:// から始まる公開URL"
              : "")}
      </span>
    </label>
  );
  if (!loaded)
    return message ? (
      <p role="alert" className="notice error">
        {message}
      </p>
    ) : (
      <div className="page-loading" aria-busy="true" />
    );
  return (
    <>
      <div className="studio-heading">
        <div>
          <Link className="back-link" href="/studio">
            ← 投稿一覧
          </Link>
          <h1>
            {kind === "works" ? "成果物" : "記事"}を{entry.id ? "編集" : "投稿"}
          </h1>
        </div>
        <span className={"status " + entry.status}>
          {entry.status === "published" ? "● 公開中" : "○ 下書き"}
        </span>
      </div>
      <p className="editor-intro">
        {kind === "works"
          ? "つくったものと、その工夫を伝えましょう。"
          : "活動で気づいたこと、学んだことを記録しましょう。"}
      </p>
      <div className="editor-layout">
        <aside className="editor-sections">
          <div className="editor-progress-mini" aria-live="polite">
            <span>入力進捗</span>
            <strong>{progressPercent}%</strong>
            <span>
              {completedRequired}/{requiredKeys.length}
            </span>
          </div>
          <div className="editor-progress-line" aria-hidden="true">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          {editorSteps.map((step) => {
            const complete = step.fields.every(
              (key) =>
                !publishErrors[key] &&
                (!requiredKeys.includes(key) || hasValue(key)),
            );
            const hasError = step.fields.some((key) => publishErrors[key]);
            return (
              <button
                key={step.id}
                aria-pressed={section === step.id}
                onClick={() => setSection(step.id)}
              >
                <span
                  className="editor-step-status"
                  aria-label={
                    complete ? "入力済み" : hasError ? "要確認" : "未入力"
                  }
                >
                  {complete ? "✓" : hasError ? "!" : "○"}
                </span>
                <span>{step.label}</span>
                <span>→</span>
              </button>
            );
          })}
          <button
            aria-pressed={section === "all"}
            onClick={() => setSection("all")}
          >
            <span className="editor-step-status" aria-hidden="true">
              ＋
            </span>
            <span>すべて表示</span>
            <span>→</span>
          </button>
        </aside>
        <div className="editor-body">
          <fieldset disabled={busy}>
            {(section === "basic" || section === "all") && (
              <section>
                <h2>基本情報</h2>
                {field(
                  "title",
                  kind === "works" ? "作品名" : "タイトル",
                  true,
                  120,
                )}
                {field("slug", "URLスラッグ", true, 100)}
                {field("description", "短い概要", true, 240, "textarea")}
                <div className="field">
                  <span>{kind === "works" ? "制作者名" : "投稿者名"}</span>
                  <input
                    id="field-authorName"
                    value={entry.authorName}
                    readOnly
                    aria-readonly="true"
                    aria-describedby="help-authorName"
                  />
                  <span id="help-authorName" className="hint">
                    {!entry.id || entry.clerkUserId === member.id ? (
                      <>
                        プロフィールのユーザー名が自動で入ります。変更は
                        <Link href="/studio/profile">プロフィール設定</Link>
                        から行えます。
                      </>
                    ) : (
                      "他のメンバーの投稿のため、投稿者名は変更されません。"
                    )}
                  </span>
                </div>
                {field("category", "カテゴリ", false, 40)}
                <label className="field" htmlFor="field-groupName">
                  <span>グループ名</span>
                  <select
                    id="field-groupName"
                    value={entry.groupName || ""}
                    onChange={(event) =>
                      change("groupName", event.target.value)
                    }
                  >
                    <option value="">選択してください</option>
                    {groups.map((group) => (
                      <option key={group.slug} value={group.name}>
                        {group.name}
                      </option>
                    ))}
                    {entry.groupName &&
                      !groups.some(
                        (group) => group.name === entry.groupName,
                      ) && (
                        <option value={entry.groupName}>
                          {entry.groupName}
                        </option>
                      )}
                  </select>
                  <span className="hint">
                    グループ紹介ページと記事・成果物を自動で関連付けます。
                  </span>
                </label>
              </section>
            )}
            {(section === "content" || section === "all") && (
              <section>
                <h2>紹介内容</h2>
                <div className="field">
                  <label htmlFor="eyecatch">
                    サムネイル <small>必須</small>
                  </label>
                  <input
                    id="eyecatch"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void upload(e.target.files?.[0])}
                  />
                  <p className="hint">
                    JPG / PNG / WebP、5MB以下。1枚ずつアップロードします。
                  </p>
                  {entry.eyecatch && (
                    <img
                      className="upload-preview"
                      src={entry.eyecatch}
                      alt={entry.imageAlt || "アップロードした画像"}
                    />
                  )}
                  <p className="field-error">{errors.eyecatch}</p>
                  {demo && !entry.eyecatch && (
                    <button
                      className="text-button"
                      onClick={() =>
                        change("eyecatch", "/images/field-notes.svg")
                      }
                    >
                      サンプル画像を使う
                    </button>
                  )}
                </div>
                {field("imageAlt", "画像の説明（代替テキスト）", true, 160)}
                <label className="field rich-content-field">
                  <span>
                    本文 <small>必須</small>
                    <em>{entry.content.length} / 100000</em>
                  </span>
                  <RichTextEditor
                    value={entry.content}
                    onChange={(html) => change("content", html)}
                    onUploadImage={uploadInlineImage}
                  />
                  {errors.content && (
                    <span className="field-error">{errors.content}</span>
                  )}
                </label>
              </section>
            )}
            {kind === "works" && (section === "tech" || section === "all") && (
              <section>
                <h2>技術情報</h2>
                <label className="field">
                  <span>
                    使用技術 <small>必須</small>
                  </span>
                  <input
                    value={entry.techStack.join(", ")}
                    onChange={(e) =>
                      change(
                        "techStack",
                        e.target.value.split(",").map((v) => v.trim()),
                      )
                    }
                  />
                  <span className={errors.techStack ? "field-error" : "hint"}>
                    {errors.techStack ||
                      "カンマ区切りで最大10件。例：Next.js, TypeScript"}
                  </span>
                </label>
                <label className="field">
                  <span>バックエンド種別</span>
                  <select
                    value={entry.backendType}
                    onChange={(e) => change("backendType", e.target.value)}
                  >
                    {[
                      "なし",
                      "必要時だけ動作",
                      "常時起動",
                      "外部API",
                      "ローカル限定",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {field(
                  "repositoryUrl",
                  "GitHubなどのソースコードURL",
                  false,
                  2000,
                  "url",
                )}
                {field("demoVideoUrl", "デモ動画URL", false, 2000, "url")}
              </section>
            )}
            {kind === "works" &&
              (section === "settings" || section === "all") && (
                <section>
                  <h2>公開設定</h2>
                  {field("appUrl", "公開アプリURL", true, 2000, "url")}
                  <label className="field">
                    <span>作品の表示方法</span>
                    <select
                      value={entry.displayMode}
                      onChange={(e) => change("displayMode", e.target.value)}
                    >
                      <option value="linkOnly">別のタブで開く</option>
                      <option value="iframe">ページ内で起動 ＋ 別タブ</option>
                    </select>
                    {errors.displayMode && (
                      <span className="field-error">{errors.displayMode}</span>
                    )}
                  </label>
                </section>
              )}
          </fieldset>
          <div className="editor-actions">
            <button
              className="button"
              disabled={busy}
              onClick={() => void save(false)}
            >
              下書き保存
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => setPreview(!preview)}
            >
              {preview ? "プレビューを閉じる" : "プレビュー"}
            </button>
            {(section !== "all" || requiredFieldsComplete) && (
              <button
                className="button primary"
                disabled={busy || (!nextStep && !requiredFieldsComplete)}
                onClick={() => {
                  if (nextStep) {
                    goNext();
                  } else if (requiredFieldsComplete) {
                    void save(true);
                  }
                }}
              >
                {nextStep
                  ? "次へ →"
                  : requiredFieldsComplete
                    ? busy
                      ? "処理中…"
                      : "公開する ↗"
                    : "必須項目を入力"}
              </button>
            )}
          </div>
          {message && (
            <div
              role="status"
              className={"notice " + (saved ? "success" : "error")}
            >
              {message}
              {saved && entry.status === "published" && (
                <Link href={"/" + kind + "/" + entry.slug}>
                  {" "}
                  公開ページを見る ↗
                </Link>
              )}
              {!saved && message.includes("ログイン") && (
                <Link href="/login" target="_blank">
                  {" "}
                  別タブで再ログイン ↗
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      {preview && <div className="preview-panel">{renderPreview(entry)}</div>}
    </>
  );
}
