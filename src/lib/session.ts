/* ══════════════════════════════════════════════════════════════
   session.ts — گام ۹ (اتصال احراز هویت سایت اصلی فرتاک)

   وظیفهٔ این فایل: نگهداری سشن کاربر (توکن‌ها) در localStorage.

   قرارداد با بقیهٔ اپ‌های فرتاک (ادمین، کارشناس، کشاورز):
   توکن‌ها فقط و فقط در localStorage با کلید «fartak.auth» ذخیره
   می‌شوند — کوکی یا متغیر global ممنوع.

   هندآف سایت اصلی: بعد از لاگین، سایت اصلی مرورگر را به اپ ما
   redirect می‌کند با این شکل:

     http://localhost:5174/#at=<accessToken>&rt=<refreshToken>&role=Farmer&name=<نام>

   توکن‌ها در URL hash هستند (نه query) تا به سرور ارسال نشوند.
   این hash فقط «یک بار» معنا دارد: همان اولِ لود parse و ذخیره
   می‌شود و فوراً از URL پاک می‌شود تا با F5 دوباره parse نشود.
   ══════════════════════════════════════════════════════════════ */

export type Session = {
  accessToken: string;
  refreshToken: string;
  role: string | null;
  fullName: string | null;
  userId: number | string | null;
  accessTokenExpiresAtUtc: string | null;
};

const KEY = "fartak.auth"; // کلید دقیقاً همین باشد — مشترک بین همه اپ‌های فرتاک

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

/* تاریخ انقضا را از داخل خود JWT می‌خوانیم (claim «exp») */
function accessTokenExpIso(at: string): string | null {
  try {
    const b64 = at.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return payload.exp ? new Date(payload.exp * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

/* هندآف سایت اصلی را می‌بلعد: parse می‌کند، ذخیره می‌کند و hash
   را از URL پاک می‌کند. باید قبل از رندر اولین کامپوننت صدا زده
   شود (در main.tsx). */
export function swallowHandoff(): Session | null {
  const hash = window.location.hash; // "#at=...&rt=...&role=...&name=..."
  if (hash && hash.length > 1) {
    const p = new URLSearchParams(hash.slice(1));
    const at = p.get("at");
    const rt = p.get("rt");

    if (at && rt) {
      saveSession({
        accessToken: at,
        refreshToken: rt,
        role: p.get("role"),
        fullName: p.get("name"),
        userId: null,
        accessTokenExpiresAtUtc: accessTokenExpIso(at),
      });
    }

    /* پاک کردن فوری hash تا توکن در address bar و history نماند */
    history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
  }

  return loadSession();
}
