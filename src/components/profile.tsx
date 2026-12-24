"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useClerk } from "@clerk/nextjs";
import type { Member } from "@/lib/model";
import {
  DISPLAY_NAME_MAX,
  PROFILE_IMAGE_MAX_BYTES,
  PROFILE_IMAGE_TYPES,
  displayNameError,
} from "@/lib/profile";

type RequestFn = (url: string, options?: RequestInit) => Promise<any>;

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
export function AccountMenu({ member }: { member: Member | null }) {
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node))
        setOpen(false);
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
        type="button"
        className="account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="アカウントメニュー"
        onClick={() => setOpen((v) => !v)}
      >
        <Avatar member={member} />
      </button>
      {open && (
        <div className="account-popover" role="menu">
          <div className="account-summary">
            <Avatar member={member} size={40} />
            <div>
              <strong>{member?.name || "ログイン中"}</strong>
              <span>
                {member
                  ? member.role === "admin"
                    ? "管理者"
                    : "編集者"
                  : "秘密の暗号の確認が必要です"}
              </span>
            </div>
          </div>
          {member && (
            <Link
              role="menuitem"
              href="/studio/profile"
              onClick={() => setOpen(false)}
            >
              プロフィール設定
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut({ redirectUrl: "/" })}
          >
            ログアウト
          </button>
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

  function uploadImage(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!PROFILE_IMAGE_TYPES.includes(file.type))
      return setMessage("JPG / PNG / WebP の画像を選んでください。");
    if (file.size > PROFILE_IMAGE_MAX_BYTES)
      return setMessage("画像は2MB以下にしてください。");
    const form = new FormData();
    form.append("file", file);
    void run(
      () => request("profile", { method: "POST", body: form }),
      "プロフィール画像を更新しました。",
    );
  }

  if (demo)
    return (
      <section className="profile-settings">
        <h1>プロフィール設定</h1>
        <p className="notice">
          デモ表示ではプロフィールを変更できません。Clerkを設定した環境で利用してください。
        </p>
      </section>
    );

  return (
    <section className="profile-settings">
      <h1>プロフィール設定</h1>
      <p className="hint">
        ここで設定したユーザー名と画像は、サイト右上のメニューと新しく作る投稿の投稿者名に使われます。
      </p>
      <fieldset disabled={busy}>
        <div className="profile-image-row">
          <Avatar member={member} size={88} />
          <div>
            <h2>プロフィール画像</h2>
            <p className="hint">JPG / PNG / WebP、2MB以下。</p>
            <div className="actions">
              <label className="button">
                画像を選ぶ
                <input
                  ref={fileRef}
                  type="file"
                  accept={PROFILE_IMAGE_TYPES.join(",")}
                  hidden
                  onChange={(e) => uploadImage(e.target.files?.[0])}
                />
              </label>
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
                "サイト上で表示される名前です。本名でなくてもかまいません。メールアドレスやURL、運営と紛らわしい名前は使えません。"}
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
