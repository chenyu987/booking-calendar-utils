"use client";

import { useRouter } from "next/navigation";
import { ADMIN_COOKIE, type Admin } from "@/lib/admins";

// 排期总览标题旁边那个「当前身份」。切到谁，新建的单子就记成谁的客人
// （= 这个客人是哪个账号加的，以后找人知道用谁的号）。
//
// 存 cookie，**每台电脑各记各的**（见 lib/admins.ts 的 ADMIN_COOKIE）。
// 跟登录是两回事：登录（lib/adminAuth.ts）管能不能进后台，进来以后**谁登录都能切成任何一个**
// （2026-10-19 用户定的）。没切过就是登录的那个人；换人干活不用退出重登。
//
// 切完 router.refresh()：建单弹窗里「记到谁名下」那句、没选身份时灰掉的「创建」，
// 都是服务端按 cookie 画的
export default function AdminSwitcher({ admins, currentId }: { admins: Admin[]; currentId: string | null }) {
  const router = useRouter();
  const unset = !currentId;

  const current = admins.find((a) => a.id === currentId);
  const name = current?.name ?? "先选你是谁";
  // 胶囊：左边一个首字母圆头像、名字、小箭头（2026-12-05 用户要更有高级感）。
  // 点下去还是原生下拉（透明地铺在整个胶囊上）：手机上弹系统的选择轮，键盘、读屏、测试都照旧认 select
  return (
    <label
      className="ov-admin"
      style={{
        position: "relative",
        // 推到标题行最右边（手机上 lib/adminMobile.ts 用 order 排，那边把它清掉）
        marginLeft: "auto",
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        height: 32,
        boxSizing: "border-box",
        padding: "0 10px 0 4px",
        borderRadius: 16,
        border: `1px solid ${unset ? "var(--warn)" : "var(--border)"}`,
        background: "var(--surface-2)",
        fontSize: 14,
        fontWeight: 500,
        color: unset ? "var(--warn)" : "var(--text)",
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
      title="切到谁，新建的单子就记成谁的客人。每台电脑各记各的"
    >
      <span
        aria-hidden
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: unset ? "var(--surface)" : "var(--day-pick)",
          color: unset ? "var(--warn)" : "var(--on-day-pick)",
          fontSize: 12,
          fontWeight: 700,
        }}
      >
        {unset ? "?" : name.slice(0, 1).toUpperCase()}
      </span>
      <span aria-hidden>{name}</span>
      <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" style={{ color: "var(--text-faint)" }}>
        <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {/* 原来下拉前面写着「当前身份」四个字，2026-12-04 用户让去掉（标题那一行太挤）。
          名字挪到 aria-label 上：读屏和测试（getByLabel("当前身份")）还认得它；鼠标停上去有 title 说明 */}
      <select
        aria-label="当前身份"
        value={currentId ?? ""}
        onChange={(e) => {
          document.cookie = `${ADMIN_COOKIE}=${e.target.value}; path=/; max-age=31536000`;
          router.refresh();
        }}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          opacity: 0,
          cursor: "pointer",
          // 16px：iOS 上字号小于 16 的下拉一点就整页放大
          fontSize: 16,
        }}
      >
        {unset && (
          <option value="" disabled>
            先选你是谁
          </option>
        )}
        {admins.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
}
