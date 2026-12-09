/* ══════════════════════════════════════════════════════════════
   api.ts — گام ۹ (اتصال احراز هویت سایت اصلی فرتاک)

   قانون طلایی اپ: هیچ fetch مستقیمی به بک‌اند زده نشود؛ همهٔ
   درخواست‌ها از authFetch بروند. این تابع:
     ۱) توکن را از سشن می‌گیرد و هدر Authorization می‌بندد
     ۲) اگر جواب ۴۰۱ بود (توکن ۱۵ دقیقه‌ای منقضی شده): یک بار از
        طریق سایت اصلی refresh می‌کند و همان درخواست را retry
        می‌کند — کاربر هیچ چیزی نمی‌بیند
     ۳) اگر refresh هم نشد: سشن پاک و کاربر به صفحهٔ لاگین سایت
        اصلی فرستاده می‌شود (return = همین آدرس؛ بعد از لاگین
        دقیقاً به همین صفحه برمی‌گردد)

   نکتهٔ CORS: endpoint ریفرش فقط با هدر Content-Type صدا زده
   می‌شود — هدر اضافه (مثل Authorization) باعث می‌شود preflight
   (OPTIONS) رد شود.

   نکتهٔ هم‌زمانی: اگر چند درخواست هم‌زمان ۴۰۱ گرفتند، فقط «یک»
   refresh برای همه اجرا شود (متغیر refreshing).
   ══════════════════════════════════════════════════════════════ */

import {
  clearSession,
  loadSession,
  saveSession,
  type Session,
} from "./session";
import { API_BASE, MAIN_SITE_URL } from "./config";

/* سشن دیگر قابل نجات نیست → برو به صفحهٔ لاگین سایت اصلی؛
   بعد از لاگین با توکن تازه دقیقاً به همین آدرس برمی‌گردیم */
export function redirectToAuth() {
  clearSession();
  const back = encodeURIComponent(window.location.href);
  window.location.href = `${MAIN_SITE_URL}/auth?return=${back}`;
}

/* خروج سمت کلاینت: پاک کردن localStorage + رفتن به سایت اصلی.
   (endpoint revoke سمت بک‌اند فعلاً وجود ندارد) */
export function logout() {
  clearSession();
  window.location.href = MAIN_SITE_URL;
}

/* اگر چند درخواست هم‌زمان 401 گرفتند، فقط «یک» refresh برای همه اجرا شود */
let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const s = loadSession();
  if (!s?.refreshToken) return false;

  try {
    // فقط Content-Type — هدر اضافه preflight را می‌شکند (بخش ۲-۲ قرارداد)
    const res = await fetch(`${MAIN_SITE_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: s.refreshToken }),
    });

    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; accessToken?: string; refreshToken?: string }
      | null;

    if (!res.ok || !data?.ok || !data.accessToken) return false;

    const next: Session = {
      ...s,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken ?? s.refreshToken,
    };
    saveSession(next);
    return true;
  } catch {
    return false;
  }
}

function refreshTokens(): Promise<boolean> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/* همه‌ی درخواست‌های API باید با این تابع انجام شود، نه fetch خام */
export async function authFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const s = loadSession();
  if (!s) {
    redirectToAuth();
    throw new Error("NO_SESSION");
  }

  const url = path.startsWith("http") ? path : `${API_BASE}${path}`;
  const run = (token: string) =>
    fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });

  let res = await run(s.accessToken);

  // 401 یعنی access token (۱۵ دقیقه‌ای) منقضی شده → refresh و یک بار retry
  if (res.status === 401) {
    const ok = await refreshTokens();
    if (!ok) {
      redirectToAuth();
      throw new Error("SESSION_EXPIRED");
    }
    const fresh = loadSession();
    if (!fresh) {
      redirectToAuth();
      throw new Error("NO_SESSION");
    }
    /* فقط یک retry؛ اگر باز 401 شد همان را به caller برگردان —
       حلقهٔ 401→refresh ممنوع */
    res = await run(fresh.accessToken);
  }

  return res;
}
