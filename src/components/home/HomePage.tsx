import { useEffect, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import {
  ApiError,
  compareRequestIds,
  getFarmerSummary,
  getMyRequests,
  type FarmerSummary,
  type MyRequestItem,
} from "@/lib/supply";
import WelcomeSection from "@/components/app/WelcomeSection";
import StageChecklist from "./StageChecklist";
import QuickActions from "./QuickActions";

/* ══════════════════════════════════════════════════════════════
   HomePage — صفحهٔ خانه با «مرحلهٔ واقعی» کشاورز (به‌جای دیتای ساختگی)

   هنگام mount دو endpoint موجود بک‌اند به‌صورت موازی صدا زده می‌شود:
     GET /api/farmers/me/summary    ← تلفن / کد ملی / پروفایل (مرحلهٔ ۱ و ۲)
     GET /api/supply-requests/my    ← درخواست‌ها (مرحلهٔ ۳ و ۴ + پیش‌نویس باز)
   یعنی endpoint تازه‌ای از بک‌اند لازم نیست؛ همین دو کافی است.

   نگاشت ۴ مرحلهٔ چک‌لیست بر اساس فیلدهای موجود قرارداد:
     ۱) ثبت شماره تلفن            → summary.phone پر باشد
     ۲) اطلاعات شخصی و کد ملی     → summary.hasProfile و nationalId پر باشد
     ۳) مشخصات زمین و کشت         → در یکی از درخواست‌ها مساحت ثبت شده باشد
     ۴) انتخاب نهاده‌های موردنیاز  → درخواست «ثبت‌شده» (submitted) موجود باشد

   «مرحلهٔ جاری» = اولین مرحلهٔ ناتمام (۱..۴).
   دکمهٔ اصلی کارت سبز:
     - پیش‌نویس باز موجود است → «ادامهٔ ویرایش درخواست نهاده» و همان
       پیش‌نویس با id دقیقش باز می‌شود
     - همه‌چیز کامل است       → «ثبت درخواست جدید»
     - در غیر این صورت        → «تکمیل فرم درخواست نهاده»
   ══════════════════════════════════════════════════════════════ */

const NETWORK_ERROR =
  "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.";

type HomePageProps = {
  /* کلیک روی دکمه‌های فرم؛ با id پیش‌نویس (ادامه) یا بدون id (تازه) */
  onOpenForm: (draftId?: string | null) => void;
};

export default function HomePage({ onOpenForm }: HomePageProps) {
  const [phase, setPhase] = useState<"loading" | "ready" | "loadError">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summary, setSummary] = useState<FarmerSummary | null>(null);
  const [requests, setRequests] = useState<MyRequestItem[]>([]);
  /* تغییر tick دوباره لود می‌کند (دکمهٔ «تلاش دوباره») */
  const [tick, setTick] = useState(0);

  /* ── لود اولیه: summary + فهرست درخواست‌ها، موازی ── */
  useEffect(() => {
    let alive = true;
    setPhase("loading");
    (async () => {
      try {
        const [summaryRes, pageRes] = await Promise.all([
          getFarmerSummary(),
          getMyRequests(1, 10),
        ]);
        if (!alive) return;
        setSummary(summaryRes);
        setRequests(pageRes.items);
        setPhase("ready");
      } catch (err) {
        if (!alive) return;
        setLoadError(err instanceof ApiError ? err.message : NETWORK_ERROR);
        setPhase("loadError");
      }
    })();
    return () => {
      alive = false;
    };
  }, [tick]);

  if (phase !== "ready") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
        {phase === "loading" ? (
          <>
            <Loader2 size={30} className="animate-spin text-forest-600" />
            <p className="text-sm text-muted-foreground">
              در حال دریافت اطلاعات شما…
            </p>
          </>
        ) : (
          <>
            <span className="grid size-14 place-items-center rounded-full bg-red-50">
              <TriangleAlert size={24} className="text-red-500" />
            </span>
            <p className="max-w-[280px] text-center text-sm text-muted-foreground">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => setTick((t) => t + 1)}
              className="mt-1 h-10 rounded-xl bg-forest-800 px-6 text-xs font-extrabold text-white"
            >
              تلاش دوباره
            </button>
          </>
        )}
      </main>
    );
  }

  /* ── محاسبهٔ مراحل از دیتای واقعی (summary اکنون قطعاً هست) ── */
  const checklist = [
    {
      label: "ثبت شماره تلفن",
      done: Boolean(summary?.phone && summary.phone.trim()),
    },
    {
      label: "اطلاعات شخصی و کد ملی",
      done: Boolean(
        summary?.hasProfile && summary?.nationalId && summary.nationalId.trim(),
      ),
    },
    {
      label: "مشخصات زمین و کشت",
      done: requests.some((r) => r.totalAreaHectares > 0),
    },
    {
      label: "انتخاب نهاده های مورد نیاز",
      done: requests.some((r) => r.statusCode === "submitted"),
    },
  ];

  const doneCount = checklist.filter((item) => item.done).length;
  /* مرحلهٔ جاری = اولین مرحلهٔ ناتمام؛ اگر هر ۴ کامل بود همان ۴ */
  const firstIncomplete = checklist.findIndex((item) => !item.done);
  const currentStage =
    firstIncomplete === -1 ? checklist.length : firstIncomplete + 1;

  /* تازه‌ترین پیش‌نویس باز (id اسنووفلِیک رشته‌ای مقایسه می‌شود) */
  const openDraftId =
    requests
      .filter((r) => r.statusCode === "draft")
      .sort((a, b) => compareRequestIds(b.id, a.id))[0]?.id ?? null;

  const allDone = doneCount === checklist.length;
  const ctaLabel = openDraftId
    ? "ادامهٔ ویرایش درخواست نهاده"
    : allDone
      ? "ثبت درخواست جدید"
      : "تکمیل فرم درخواست نهاده";

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="flex flex-col gap-4 pb-6">
        <WelcomeSection
          stage={currentStage}
          ctaLabel={ctaLabel}
          onNewRequest={() => onOpenForm(openDraftId)}
        />
        <StageChecklist items={checklist} />
        <QuickActions onNewRequest={() => onOpenForm(null)} />
      </div>
    </main>
  );
}
