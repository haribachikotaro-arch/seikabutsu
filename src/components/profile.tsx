"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from "react";
import { useClerk } from "@clerk/nextjs";
import type { Member } from "@/lib/model";
import {
  DISPLAY_NAME_MAX,
  PROFILE_IMAGE_MAX_BYTES,
  PROFILE_IMAGE_TYPES,
  displayNameError,
} from "@/lib/profile";

type RequestFn = (url: string, options?: RequestInit) => Promise<any>;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type AccountAvatar = { sessionId: string; member: Member | null };
const AccountAvatarContext = createContext<{
  avatar: AccountAvatar | null;
  remember: (avatar: AccountAvatar) => void;
} | null>(null);

export function AccountAvatarProvider({ children }: { children: ReactNode }) {
  const [avatar, remember] = useState<AccountAvatar | null>(null);
  return (
    <AccountAvatarContext.Provider value={{ avatar, remember }}>
      {children}
    </AccountAvatarContext.Provider>
  );
}

export function Avatar({
  member,
  size = 32,
}: {
  member: Member | null;
  size?: number;
}) {
  return member?.imageUrl ? (
    <img
      className="avatar"
      src={member.imageUrl}
      alt=""
      width={size}
      height={size}
    />
  ) : (
    <DefaultAvatar size={size} />
  );
}

/** Default avatar: a white person silhouette on a grey circle. */
function DefaultAvatar({ size }: { size: number }) {
  return (
    <svg
      className="avatar"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="default-avatar-clip">
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="50" fill="#c2c2c2" />
      <g clipPath="url(#default-avatar-clip)" fill="#fff">
        <ellipse cx="50" cy="35" rx="16.5" ry="16.5" />
        <path d="M24 110 C24 70 34 56 50 56 C66 56 76 70 76 110 Z" />
      </g>
    </svg>
  );
}

/**
 * Replaces Clerk's <UserButton>. That menu shows the full school email and links to
 * Clerk's account page, where members could add other emails, link accounts or delete
 * the account. This menu only offers our own profile page and sign-out.
 */
export function AccountMenu({
  member,
  onOpen,
  sessionId,
  loading,
}: {
  member: Member | null;
  onOpen: () => void;
  sessionId?: string | null;
  loading: boolean;
}) {
  const { signOut } = useClerk();
  const { avatar, remember } = useContext(AccountAvatarContext) ?? {};
  useEffect(() => {
    if (sessionId && !loading) remember?.({ sessionId, member });
  }, [sessionId, loading, member, remember]);
  const displayedMember =
    member ?? (loading && avatar?.sessionId === sessionId ? avatar?.member ?? null : null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        triggerRef.current?.focus();
        setOpen(false);
      } else if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="account-menu" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-label="アカウントメニュー"
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
      >
        {loading && !displayedMember ? (
          <span aria-hidden="true" className="account-avatar-pending" />
        ) : (
          <Avatar member={displayedMember} />
        )}
      </button>
      {open && (
        <div className="account-popover">
          <div className="account-panel-inner wrap">
          <div className="account-summary">
            <Avatar member={member} size={48} />
            <div>
              <strong>{member?.name || "ログイン中"}</strong>
              <span>
                {member
                  ? member.role === "admin"
                    ? "管理者"
                    : "編集者"
                  : "メンバーコードの確認が必要です"}
              </span>
            </div>
          </div>
          {member && (
            <Link
              href="/studio/profile"
              onClick={() => setOpen(false)}
            >
              プロフィール設定
            </Link>
          )}
          <button
            type="button"
            onClick={() => void signOut({ redirectUrl: "/" })}
          >
            ログアウト
          </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProfileSettings({
  member,
  request,
  demo,
  onChange,
}: {
  member: Member;
  request: RequestFn;
  demo: boolean;
  onChange: (member: Member) => void;
}) {
  const [name, setName] = useState(member.name === "メンバー" ? "" : member.name);
  const [nameError, setNameError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [imageReady, setImageReady] = useState(false);
  const [aspect, setAspect] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const previewRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; resize: boolean }>());
  const width = Math.max(1, aspect) * zoom;
  const height = Math.max(1, 1 / aspect) * zoom;
  const horizontalTravel = Math.abs(1 - width);
  const verticalTravel = Math.abs(1 - height);
  const left = (1 - width) / 2 + horizontalTravel * (x / 100 - 0.5);
  const top = (1 - height) / 2 + verticalTravel * (y / 100 - 0.5);

  useEffect(() => {
    if (imageUrl.startsWith("blob:")) return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  function openCrop(url: string) {
    if (url === imageUrl) return;
    setMessage("");
    setImageReady(false);
    setZoom(1);
    setX(50);
    setY(50);
    setAspect(1);
    setImageUrl(url);
  }

  function startDrag(event: PointerEvent<HTMLElement>, resize = false) {
    const active = pointers.current;
    if (event.button !== 0 || !imageReady || busy || active.size >= 2) return;
    if (active.size && (resize || [...active.values()].some((point) => point.resize))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    active.set(event.pointerId, { x: event.clientX, y: event.clientY, resize });
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const active = pointers.current;
    const previous = active.get(event.pointerId);
    const size = previewRef.current?.clientWidth;
    if (!previous || !size) return;
    const next = { ...previous, x: event.clientX, y: event.clientY };
    active.set(event.pointerId, next);
    if (active.size === 2) {
      const other = [...active.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) return;
      const distance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const nextDistance = Math.hypot(next.x - other.x, next.y - other.y);
      if (distance > 0 && nextDistance > 0)
        setZoom((value) => clamp(value * nextDistance / distance, 0.5, 4));
      return;
    }
    const dx = (next.x - previous.x) / size;
    const dy = (next.y - previous.y) / size;
    if (previous.resize) {
      setZoom((value) => clamp(value + dx + dy, 0.5, 4));
      return;
    }
    if (horizontalTravel > 0) setX((value) => clamp(value + 100 * dx / horizontalTravel, 0, 100));
    if (verticalTravel > 0) setY((value) => clamp(value + 100 * dy / verticalTravel, 0, 100));
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    pointers.current.delete(event.pointerId);
  }

  async function run(action: () => Promise<any>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      const result = await action();
      if (result?.member) onChange(result.member);
      setMessage(done);
    } catch (e) {
      const err = e as Error & { fields?: Record<string, string> };
      if (err.fields?.displayName) setNameError(err.fields.displayName);
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  function saveName(event: FormEvent) {
    event.preventDefault();
    const error = displayNameError(name);
    setNameError(error || "");
    if (error) return;
    void run(
      () =>
        request("profile", {
          method: "PATCH",
          body: JSON.stringify({ displayName: name }),
        }),
      "ユーザー名を保存しました。",
    );
  }

  function selectImage(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!PROFILE_IMAGE_TYPES.includes(file.type))
      return setMessage("JPG / PNG / WebP の画像を選んでください。");
    if (file.size > PROFILE_IMAGE_MAX_BYTES)
      return setMessage("画像は2MB以下にしてください。");
    openCrop(URL.createObjectURL(file));
  }

  function saveImage() {
    const image = imageRef.current;
    if (!image?.naturalWidth || !imageReady || busy) return;
    void run(
      async () => {
        const canvas = document.createElement("canvas");
        const size = 512;
        canvas.width = canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("画像を調整できませんでした。");
        context.drawImage(image, left * size, top * size, width * size, height * size);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        if (!blob || blob.size > PROFILE_IMAGE_MAX_BYTES)
          throw new Error("画像を保存できませんでした。別の画像を選んでください。");
        const form = new FormData();
        form.append("file", blob, "profile.png");
        const result = await request("profile", { method: "POST", body: form });
        setImageUrl("");
        return result;
      },
      "プロフィール画像を更新しました。",
    );
  }

  if (demo)
    return (
      <section className="profile-settings">
        <h1>プロフィール設定</h1>
        <p className="notice">
          デモ表示中はプロフィールを変更できません。Clerkを設定した環境でお試しください。
        </p>
      </section>
    );

  return (
    <section className="profile-settings">
      <h1>プロフィール設定</h1>
      <p className="hint">
        ユーザー名と画像は、サイト内のプロフィール表示と、これから作る投稿に反映されます。
      </p>
      <fieldset disabled={busy}>
        <div className="profile-image-row">
          <Avatar member={member} size={88} />
          <div>
            <h2>プロフィール画像</h2>
            <p className="hint">JPG、PNG、WebP（2MBまで）</p>
            <div className="actions">
              <button type="button" className="button" onClick={() => fileRef.current?.click()}>
                画像を選ぶ
              </button>
              <input
                ref={fileRef}
                type="file"
                accept={PROFILE_IMAGE_TYPES.join(",")}
                hidden
                onChange={(e) => selectImage(e.target.files?.[0])}
              />
              {member.imageUrl && (
                <button type="button" className="button" onClick={() => openCrop(member.imageUrl || "")}>
                  画像を調整
                </button>
              )}
              {member.imageUrl && (
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    void run(
                      () => request("profile", { method: "DELETE" }),
                      "プロフィール画像を削除しました。",
                    )
                  }
                >
                  画像を削除
                </button>
              )}
            </div>
          </div>
        </div>
        {imageUrl && (
          <section className="profile-crop" aria-label="プロフィール画像の調整">
            <div
              className="profile-crop-frame"
              onPointerDown={(event) => startDrag(event)}
              onPointerMove={moveDrag}
              onLostPointerCapture={endDrag}
            >
            <div className="profile-crop-preview" ref={previewRef}>
              <img
                ref={imageRef}
                src={imageUrl}
                crossOrigin={imageUrl.startsWith("blob:") ? undefined : "anonymous"}
                draggable={false}
                alt="円形の仕上がりプレビュー"
                style={{ width: `${width * 100}%`, height: `${height * 100}%`, left: `${left * 100}%`, top: `${top * 100}%` }}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  setAspect(image.naturalWidth / image.naturalHeight);
                  setImageReady(true);
                }}
                onError={() => {
                  setImageUrl("");
                  setMessage("画像を読み込めませんでした。");
                }}
              />
            </div>
            <span
              className="profile-crop-resize"
              aria-hidden="true"
              onPointerDown={(event) => {
                event.stopPropagation();
                startDrag(event, true);
              }}
            >⤡</span>
            </div>
            <div className="profile-crop-controls">
              <p className="hint">画像をドラッグして位置を調整できます。2本指で広げたり縮めたりするか、右下のつまみをドラッグして拡大・縮小できます。</p>
              <label htmlFor="profile-image-zoom">拡大率</label>
              <input id="profile-image-zoom" type="range" min="0.5" max="4" step="0.01" value={zoom} onChange={(event) => setZoom(event.currentTarget.valueAsNumber)} />
              <label>左右の位置 <input type="range" min="0" max="100" step="0.1" value={x} onChange={(event) => setX(event.currentTarget.valueAsNumber)} /></label>
              <label>上下の位置 <input type="range" min="0" max="100" step="0.1" value={y} onChange={(event) => setY(event.currentTarget.valueAsNumber)} /></label>
              <div className="actions">
                <button type="button" className="button" onClick={() => setImageUrl("")}>キャンセル</button>
                <button type="button" className="button primary" onClick={saveImage} disabled={!imageReady}>画像を保存</button>
              </div>
            </div>
          </section>
        )}
        <form className="profile-name" onSubmit={saveName}>
          <label className="field" htmlFor="profile-name">
            <span>
              ユーザー名 <small>必須</small>
              <em>
                {[...name].length} / {DISPLAY_NAME_MAX}
              </em>
            </span>
            <input
              id="profile-name"
              value={name}
              maxLength={DISPLAY_NAME_MAX * 2}
              onChange={(e) => {
                setName(e.target.value);
                setNameError("");
              }}
              aria-invalid={!!nameError}
              aria-describedby="profile-name-help"
              autoComplete="nickname"
            />
            <span
              id="profile-name-help"
              className={nameError ? "field-error" : "hint"}
            >
              {nameError ||
                "サイトに表示する名前です。本名でなくてもかまいません。メールアドレスやURL、運営と間違えやすい名前は使えません。"}
            </span>
          </label>
          <button className="button primary">
            {busy ? "保存中…" : "ユーザー名を保存"}
          </button>
        </form>
      </fieldset>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
