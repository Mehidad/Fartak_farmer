import path from "node:path";
import { defineConfig, loadEnv, type ConfigEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/* ══════════════════════════════════════════════════════════════
   پروکسی توسعه (رفع مشکل «ارتباط با سرور برقرار نشد»)

   در لوکال، اپ کشاورز روی http://localhost:5174 سرو می‌شود ولی
   بک‌اند روی https://localhost:7063 است. فراخوانی مستقیم از مرورگر
   یا به‌خاطر CORS رد می‌شود (پلی‌فلایت OPTIONS) یا به‌خاطر
   سرتیفیکیت self-signed بک‌اند — در هر دو حالت درخواست هیچ‌وقت به
   ASP.NET نمی‌رسد (در Network مرورگر: 0 B transferred).

   راه‌حل استاندارد Vite: اپ فقط همان origin خودش (/api) را صدا
   می‌زند و خودِ Vite درخواست را به بک‌اند می‌رساند:
     - هیچ CORSی در کار نیست (same-origin)
     - سرتیفیکیت self-signed فقط در لایهٔ Node نادیده گرفته می‌شود
       (secure:false) و مرورگر دیگر هیچ‌وقت آن را نمی‌بیند
     - آدرس بک‌اند از همان VITE_API_BASE فایل .env.local خوانده
       می‌شود؛ تغییر آدرس بک‌اند = فقط عوض کردن همان فایل + ری‌استارت

   در build تولیدی (command === "build") هیچ پروکسی‌ای در کار نیست
   و مقدار VITE_API_BASE عیناً داخل باندل می‌ماند.
   ══════════════════════════════════════════════════════════════ */

export default defineConfig(({ mode, command }: ConfigEnv) => {
  const env = loadEnv(mode, process.cwd(), "");
  /* اگر env نبود، همان آدرس پیش‌فرض بک‌اند */
  const rawApiBase = env.VITE_API_BASE || "https://localhost:7063/api";

  /* فقط origin مطلق (https://localhost:7063) مبنای پروکسی می‌شود؛
     اگر VITE_API_BASE خودش نسبی باشد (/api) یعنی هم‌origin — پروکسی لازم نیست */
  const originMatch = /^(https?:\/\/[^/]+)/i.exec(rawApiBase);
  const apiOrigin = originMatch?.[1];
  const proxyActive = command === "serve" && apiOrigin != null;

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      // همین‌جا به Vite می‌گوییم «@/» یعنی پوشه src
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    /* گام ۹ — پورت ثابت ۵۱۷۴ برای اپ کشاورز + گام ۱۰ — پروکسی /api */
    server: {
      port: 5174,
      strictPort: true,
      ...(proxyActive && apiOrigin
        ? {
            proxy: {
              "/api": {
                target: apiOrigin,
                changeOrigin: true,
                secure: false, // سرتیفیکیت self-signed بک‌اند در لوکال
              },
            },
          }
        : {}),
    },
    /* در dev مقدار VITE_API_BASE به «/api» بازنویسی می‌شود تا
       authFetch به origin خود اپ (یعنی پروکسی) برود؛ در build
       مقدار اصلی env عیناً باندل می‌شود */
    ...(proxyActive
      ? {
          define: {
            "import.meta.env.VITE_API_BASE": JSON.stringify("/api"),
          },
        }
      : {}),
  };
});
