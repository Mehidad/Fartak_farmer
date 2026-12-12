import { useState } from "react";
import AppShell from "@/components/app/AppShell";
import AppHeader from "@/components/app/AppHeader";
import WelcomeSection from "@/components/app/WelcomeSection";
import DrawerMenu from "@/components/home/DrawerMenu";
import StageChecklist from "@/components/home/StageChecklist";
import QuickActions from "@/components/home/QuickActions";
import RequestFormPage from "@/components/request/RequestFormPage";
import RequestListPage from "@/components/request/RequestListPage";
import RequestSuccessPage from "@/components/request/RequestSuccessPage";
import VisitSchedulePage from "@/components/visit/VisitSchedulePage";
import CooperationPage from "@/components/coop/CooperationPage";
import { trackingCode as mockTrackingCode } from "@/data/mock";

/* ────────────────────────────────────────────────────────────────
   App — گام ۸ (+ صفحهٔ چهارم: ثبت موفق درخواست)

   page شش مقدار می‌تواند داشته باشد:
   - "home"             ← داشبورد
   - "request-list"     ← درخواست‌های من (گام ۱۰ — فهرست واقعی بک‌اند)
   - "request-form"     ← فرم درخواست تولید (گام ۵ + اتصال گام ۱۰)
   - "request-success"  ← ثبت موفق درخواست (گام ۸)
   - "visit-schedule"   ← زمان‌بندی بازدید مزرعه (گام ۶)
   - "cooperation"      ← تکمیل شرایط همکاری (گام ۷)

   چرخهٔ کامل درخواست:
   لیست/فرم ← ثبت موفق (کد رهگیری) ← زمان‌بندی بازدید ← همکاری
   ──────────────────────────────────────────────────────────────── */

/* اسم صفحه‌ها یک‌جا این‌جا تعریف شده تا غلط تایپی ممکن نباشد */
type PageName =
  | "home"
  | "request-list"
  | "request-form"
  | "request-success"
  | "visit-schedule"
  | "cooperation";

export default function App() {
  /* state منوی کشویی (برای همهٔ صفحه‌ها مشترک است) */
  const [menuOpen, setMenuOpen] = useState(false);
  /* کدام صفحه دیده شود؟ پیش‌فرض: خانه */
  const [page, setPage] = useState<PageName>("home");

  /* گام ۱۰ — کد رهگیری واقعیِ بک‌اند (SR-...)؛ بعد از ثبت موفق فرم
     پر می‌شود. مقدار اولیه همان mock است تا صفحهٔ موفقیت هرگز خالی نباشد */
  const [trackingCode, setTrackingCode] = useState<string>(mockTrackingCode);

  /* گام ۱۰ — اگر از «درخواست‌های من» روی یک پیش‌نویس کلیک شده باشد،
     id همان پیش‌نویس اینجا می‌نشیند تا فرم دقیقاً همان را باز کند */
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);

  /* این تابع را به دکمه‌هایی می‌دهیم که فرم درخواست را باز می‌کنند.
     ورودی draftId اختیاری است — ولی دکمه‌های خانه بدون ورودی صدا
     می‌زنند تا MouseEvent react به‌عنوان id لو نرود */
  const openRequestForm = (draftId?: number | null) => {
    setMenuOpen(false); // اگر منو باز بود، ببند
    setEditingDraftId(draftId ?? null);
    setPage("request-form");
  };

  /* صفحهٔ «درخواست‌های من» — از منوی کشویی و دکمه‌های «بازگشت به لیست» */
  const openRequestList = () => {
    setMenuOpen(false);
    setEditingDraftId(null);
    setPage("request-list");
  };

  /* گام ۶: باز کردن صفحهٔ زمان‌بندی بازدید (از منو و بعد از صفحهٔ موفقیت) */
  const openVisitSchedule = () => {
    setMenuOpen(false);
    setPage("visit-schedule");
  };

  /* گام ۸ + ۱۰: بعد از ثبت موفق فرم، با کد رهگیری «واقعی» بک‌اند
     می‌رویم صفحهٔ «ثبت موفق» و همان کد را نشان می‌دهیم */
  const openRequestSuccess = (code: string) => {
    setTrackingCode(code);
    setMenuOpen(false);
    setPage("request-success");
  };

  /* کلیک روی آیتم‌های منو؛ «درخواست‌ها» به فهرست واقعی بک‌اند می‌رود */
  const handleMenuSelect = (title: string) => {
    if (title === "درخواست‌ها") {
      openRequestList();
    } else {
      setMenuOpen(false);
    }
  };

  return (
    <AppShell>
      {/* هدر مشترک: لوگو راست + اعلان و منو چپ */}
      <AppHeader onMenuClick={() => setMenuOpen(true)} />

      {page === "home" ? (
        /* ─── صفحهٔ خانه ─── */
        <main className="flex-1 overflow-y-auto">
          <div className="flex flex-col gap-4 pb-6">
            <WelcomeSection onNewRequest={() => openRequestForm(null)} />
            <StageChecklist />
            <QuickActions onNewRequest={() => openRequestForm(null)} />
          </div>
        </main>
      ) : page === "request-list" ? (
        /* ─── صفحهٔ درخواست‌های من (گام ۱۰ — فهرست واقعی بک‌اند) ─── */
        <RequestListPage
          onBack={() => setPage("home")}
          onOpenDraft={(id) => openRequestForm(id)}
          onCreate={() => openRequestForm(null)}
        />
      ) : page === "request-form" ? (
        /* ─── صفحهٔ فرم درخواست تولید ───
            key باعث می‌شود با تغییر draftId کامپوننت از نو mount شود؛
            بعد از ثبت موفق: صفحهٔ «ثبت موفق درخواست» (گام ۸) */
        <RequestFormPage
          key={String(editingDraftId)}
          draftId={editingDraftId}
          onBack={openRequestList}
          onSubmitted={openRequestSuccess}
        />
      ) : page === "request-success" ? (
        /* ─── صفحهٔ ثبت موفق درخواست ───
            کد رهگیری واقعی بک‌اند + مراحل بعدی؛ دکمهٔ سبز می‌برد به
            زمان‌بندی بازدید و دکمهٔ سفید به خانه */
        <RequestSuccessPage
          trackingCode={trackingCode}
          onBack={() => setPage("home")}
          onBackList={openRequestList}
          onNext={openVisitSchedule}
        />
      ) : page === "visit-schedule" ? (
        /* ─── صفحهٔ زمان‌بندی بازدید مزرعه ───
            بعد از تایید زمان: به‌جای برگشتن به خانه، می‌رویم
            صفحهٔ «تکمیل شرایط همکاری» (گام ۷) */
        <VisitSchedulePage onConfirmed={() => setPage("cooperation")} />
      ) : (
        /* ─── صفحهٔ تکمیل شرایط همکاری ───
            دکمهٔ «مشاهدهٔ درخواست» برمی‌گرداند به صفحهٔ بازدید */
        <CooperationPage onViewRequest={() => setPage("visit-schedule")} />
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