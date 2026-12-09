import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // همین‌جا به Vite می‌گوییم «@/» یعنی پوشه src
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  /* گام ۹ — پورت ثابت ۵۱۷۴ برای اپ کشاورز:
     لیست CORS بک‌اند (PANEL_ORIGINS / AddCors) برای هر پنل یک پورت
     دارد — ادمین ۳۰۰۱، کارشناس ۵۱۷۳ و کشاورز ۵۱۷۴. strictPort یعنی
     اگر پورت اشغال بود، Vite بی‌صدا به ۵۱۷۵ نرود (که CORS خاموش
     نشود)؛ بلکه با خطا متوقف شود. */
  server: {
    port: 5174,
    strictPort: true,
  },
});
