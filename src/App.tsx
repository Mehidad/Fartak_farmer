import { useState } from "react";
import AppShell from "@/components/app/AppShell";
import AppHeader from "@/components/app/AppHeader";
import HomePage from "@/components/home/HomePage";
import DrawerMenu from "@/components/home/DrawerMenu";
import RequestFormPage from "@/components/request/RequestFormPage";
import RequestStatusPage from "@/components/request/RequestStatusPage";
import RequestSuccessPage from "@/components/request/RequestSuccessPage";
import { trackingCode as mockTrackingCode } from "@/data/mock";

/* ────────────────────────────────────────────────────────────────
   App — جریان تک‌درخواستی کشاورز

   page چهار مقدار می‌تواند داشته باشد:
   - "home"             ← داشبورد (مغز تصمیم: ادامه / پیگیری / ثبت)
   - "request-form"     ← فرم درخواست تولید (ادامهٔ پیش‌نویس یا ثبت)
   - "request-status"   ← پیگیری درخواست (کد رهگیری + تایم‌لاین مراحل)
   - "request-success"  ← ثبت موفق درخواست (کد رهگیری)

   قانون تک‌درخواستی: هر کشاورز فقط یک درخواست فعال دارد.
     درخواست ندارد → خانه دکمهٔ «ثبت» → فرم پیش‌نویس تازه می‌سازد
     پیش‌نویس دارد → خانه دکمهٔ «ادامهٔ درخواست» → همان پیش‌نویس
     ثبت‌شده دارد → خانه دکمهٔ «پیگیری» → صفحهٔ پیگیری؛ فرم هم اگر
       مستقیم باز شود قفل می‌شود (درخواست جدید ممنوع تا اعلام نتیجه)
   لغو (cancel) از صفحهٔ پیگیری مسیر را برای درخواست جدید باز می‌کند.

   صفحات «زمان‌بندی بازدید» و «شرایط همکاری» فعلاً از چرخه خارج‌اند:
   دیتایشان mock است و API بازدید/مراحل بعدی هنوز در بک‌اند ساخته
   نشده (فایل‌ها در components/visit و components/coop باقی‌اند تا
   با ساخته‌شدن API دوباره وصل شوند).
   ──────────────────────────────────────────────────────────────── */

/* اسم صفحه‌ها یک‌جا این‌جا تعریف شده تا غلط تایپی ممکن نباشد */
type PageName = "home" | "request-form" | "request-status" | "request-success";

export default function App() {
  /* state منوی کشویی (برای همهٔ صفحه‌ها مشترک است) */
  const [menuOpen, setMenuOpen] = useState(false);
  /* کدام صفحه دیده شود؟ پیش‌فرض: خانه */
  const [page, setPage] = useState<PageName>("home");

  /* کد رهگیری واقعیِ بک‌اند (SR-...)؛ بعد از ثبت موفق فرم پر می‌شود.
     مقدار اولیه همان mock است تا صفحهٔ موفقیت هرگز خالی نباشد */
  const [trackingCode, setTrackingCode] = useState<string>(mockTrackingCode);

  /* گام ۱۱ — نتیجهٔ مچ‌کردن خودکار کارشناس؛ بعد از ثبت موفق پر می‌شود.
     null یعنی فعلاً کارشناسی تخصیص نیافته (ادمین دستی اقدام می‌کند) */
  const [assignedExpertId, setAssignedExpertId] = useState<string | null>(null);

  /* اگر روی «ادامهٔ یک پیش‌نویس مشخص» کلیک شده باشد، id همان پیش‌نویس
     اینجا می‌نشیند تا فرم دقیقاً همان را باز کند.
     (id اسنووفلِیک بک‌اند رشته است تا رقم‌های آخر گرد نشوند) */
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);

  /* باز کردن فرم؛ draftId اختیاری — دکمه‌های خانه بدون ورودی صدا
     می‌زنند تا MouseEvent react به‌عنوان id لو نرود */
  const openRequestForm = (draftId?: string | null) => {
    setMenuOpen(false); // اگر منو باز بود، ببند
    setEditingDraftId(draftId ?? null);
    setPage("request-form");
  };

  /* صفحهٔ «پیگیری درخواست» — از منو، کارت سبز خانه و بعد از ثبت موفق */
  const openRequestStatus = () => {
    setMenuOpen(false);
    setEditingDraftId(null);
    setPage("request-status");
  };

  /* بازگشت به خانه (دکمه‌های «بازگشت به خانه») */
  const openHome = () => {
    setMenuOpen(false);
    setEditingDraftId(null);
    setPage("home");
  };

  /* بعد از ثبت موفق فرم: صفحهٔ «ثبت موفق» با کد رهگیری واقعی + وضعیت کارشناس */
  const openRequestSuccess = (code: string, assignedExpertUserId: string | null) => {
    setTrackingCode(code);
    setAssignedExpertId(assignedExpertUserId);
    setMenuOpen(false);
    setPage("request-success");
  };

  /* کلیک روی آیتم‌های منو */
  const handleMenuSelect = (title: string) => {
    if (title === "درخواست‌ها") {
      openRequestStatus();
    } else if (title === "صفحه اصلی") {
      openHome();
    } else {
      setMenuOpen(false);
    }
  };

  return (
    <AppShell>
      {/* هدر مشترک: لوگو راست + اعلان و منو چپ */}
      <AppHeader onMenuClick={() => setMenuOpen(true)} />

      {page === "home" ? (
        /* ─── صفحهٔ خانه (وضعیت واقعی کشاورز از بک‌اند) ─── */
        <HomePage onOpenForm={openRequestForm} onOpenTracking={openRequestStatus} />
      ) : page === "request-form" ? (
        /* ─── صفحهٔ فرم درخواست تولید ───
            key باعث می‌شود با تغییر draftId کامپوننت از نو mount شود؛
            اگر درخواست ثبت‌شدهٔ فعال باشد فرم خودش قفل می‌شود؛
            بعد از ثبت موفق: صفحهٔ «ثبت موفق درخواست» */
        <RequestFormPage
          key={editingDraftId ?? "new"}
          draftId={editingDraftId}
          onBack={openHome}
          onOpenTracking={openRequestStatus}
          onSubmitted={openRequestSuccess}
        />
      ) : page === "request-status" ? (
        /* ─── صفحهٔ پیگیری درخواست ───
            کد رهگیری + وضعیت + تایم‌لاین مراحل؛ حالت خالی آن
            (بعد از لغو یا وقتی فقط پیش‌نویس هست) دکمهٔ فرم دارد */
        <RequestStatusPage
          onBack={openHome}
          onOpenForm={() => openRequestForm(null)}
        />
      ) : (
        /* ─── صفحهٔ ثبت موفق درخواست ───
            کد رهگیری واقعی بک‌اند؛ دکمهٔ سبز می‌برد به پیگیری درخواست
            و دکمهٔ سفید به خانه */
        <RequestSuccessPage
          trackingCode={trackingCode}
          assignedExpertUserId={assignedExpertId}
          onBack={openHome}
          onNext={openRequestStatus}
        />
      )}

      {/* منوی کشویی مشترک؛ همیشه در صفحه است، فقط با open جابه‌جا می‌شود */}
      <DrawerMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSelectItem={handleMenuSelect}
      />
    </AppShell>
  );
}
