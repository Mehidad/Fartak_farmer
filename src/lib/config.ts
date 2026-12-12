/* ══════════════════════════════════════════════════════════════
   config.ts — گام ۹ (اتصال احراز هویت سایت اصلی فرتاک)

   دو آدرس مهم اپ از env خوانده می‌شوند؛ اگر فایل .env.local نبود،
   همین مقادیر پیش‌فرض استفاده می‌شوند:

   - VITE_MAIN_SITE_URL  ← سایت اصلی (Next.js)؛ لاگین/OTP و
     endpoint ریفرش توکن آن‌جاست و بعد از خروج هم به‌آن برمی‌گردیم.
   - VITE_API_BASE       ← بک‌اند مشترک ASP.NET Core؛ همهٔ
     درخواست‌های API اپ با authFetch به این آدرس می‌رود.

   نکته: این مقادیر در زمان build داخل کد باندل می‌شوند؛ تغییرشان
   یعنی یک build دوباره.
   ══════════════════════════════════════════════════════════════ */

export const MAIN_SITE_URL =
  (import.meta.env.VITE_MAIN_SITE_URL as string | undefined) ??
  "http://localhost:3000";

/* در dev مقدار VITE_API_BASE را vite.config.ts به «/api» بازنویسی
   می‌کند (پروکسی — بدون CORS و بدون مشکل سرتیفیکیت)؛ مقدار واقعی
   بک‌اند از .env.local خوانده و داخل پروکسی استفاده می‌شود.
   در build تولیدی مقدار env عیناً باندل می‌شود؛ پیش‌فرض «/api» یعنی
   استقرار هم‌origin پشت دامنهٔ واحد. */
export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? "/api";
