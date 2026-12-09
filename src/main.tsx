import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { swallowHandoff } from "./lib/session";
import { MAIN_SITE_URL } from "./lib/config";

/* ══════════════════════════════════════════════════════════════
   نقطه ورود اپ (Entry Point) — گام ۹: گارد ورود

   قبل از رندر هر کامپوننتی، هندآف سایت اصلی را می‌بلعیم:
   - اگر URL حاوی #at=...&rt=... بود → parse، ذخیره در localStorage
     و پاک‌کردن hash (دقیقاً یک بار؛ F5 هم دیگر آن را نمی‌بیند)
   - اگر سشن نداریم (کاربر لاگین نکرده) → قبل از هر رندری به
     صفحهٔ لاگین سایت اصلی می‌رویم با return=آدرس فعلی؛ بعد از
     لاگین سایت اصلی با توکن تازه دقیقاً به همین آدرس برمی‌گرداند.
   ══════════════════════════════════════════════════════════════ */

const session = swallowHandoff();

if (!session) {
  // لاگین نیست → برو به سایت اصلی؛ بعد از لاگین به همین آدرس برمی‌گردد
  const back = encodeURIComponent(window.location.href);
  window.location.replace(`${MAIN_SITE_URL}/auth?return=${back}`);
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
