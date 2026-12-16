"use client";

import { useEffect, useState } from "react";
import { Desk, type Account, request } from "@/components/station/Desk";
import "@/components/station/desk.css";

export default function Studio() {
  const [user, setUser] = useState<Account | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const register = mode === "register";
  useEffect(() => {
    let active = true;
    fetch("/api/studio/me", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return;
        if (!r.ok) throw Error();
        const account = await r.json();
        if (active) setUser(account);
      })
      .catch(() => {
        if (active) setMessage("Chưa kết nối được máy chủ biên tập.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="desk" data-auth={!user}>
      <header className="desk-bar">
        <a href="/#walk">
          <span aria-hidden>←</span> Về trạm
        </a>
        <span className="desk-mark">
          <i /> AIE STUDIO
        </span>
        <a href="/blog">
          Thư viện <span aria-hidden>↗</span>
        </a>
      </header>
      {user ? (
        <Desk
          account={user}
          leave={() => {
            setMode("login");
            setMessage("");
            setUser(null);
          }}
        />
      ) : (
        <div className="desk-gate">
          <form
            className="desk-paper"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const data = Object.fromEntries(new FormData(e.currentTarget));
              setBusy(true);
              setMessage("");
              try {
                await request("account/" + mode, data);
                setUser(await request<Account>("me"));
              } catch (error) {
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Không thể đăng nhập.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="desk-tag">05 &nbsp; / &nbsp; Phòng tác giả</div>
            <h1>{register ? "Tạo tài khoản" : "Đăng nhập"}</h1>
            <p>
              {register
                ? "Viết bài và gửi bản thảo cho ban biên tập."
                : "Tiếp tục viết tại bàn làm việc của bạn."}
            </p>
            <fieldset disabled={busy} key={mode}>
              <label>
                Tên tài khoản
                <input
                  name="username"
                  required
                  pattern="[a-z0-9_]{3,32}"
                  title="3 đến 32 chữ thường a-z, số hoặc dấu gạch dưới"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </label>
              <label>
                Mật khẩu
                <input
                  type="password"
                  name="password"
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                />
              </label>
              {register && (
                <p className="desk-tip">
                  Tên gồm 3–32 chữ a–z, số hoặc dấu gạch dưới. Mật khẩu từ 12 ký
                  tự.
                </p>
              )}
              <p role="status" className="desk-notice">
                {busy ? "Đang kết nối…" : message}
              </p>
              <button className="desk-primary">
                {register ? "Tạo tài khoản" : "Đăng nhập"}{" "}
                <span aria-hidden>→</span>
              </button>
              <button
                type="button"
                className="desk-switch"
                onClick={() => {
                  setMode(register ? "login" : "register");
                  setMessage("");
                }}
              >
                {register ? "Đã có tài khoản? Đăng nhập" : "Tạo tài khoản"}
              </button>
            </fieldset>
          </form>
        </div>
      )}
    </main>
  );
}
