import { useEffect, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import {
  ApiError,
  getFarmerRequestState,
  getFarmerSummary,
  getSupplyRequest,
  type FarmerRequestState,
  type FarmerSummary,
} from "@/lib/supply";
import WelcomeSection from "@/components/app/WelcomeSection";
import StageChecklist from "./StageChecklist";
import QuickActions from "./QuickActions";

/* ══════════════════════════════════════════════════════════════
   HomePage — صفحهٔ خانه؛ مغزِ «جریان تک‌درخواستی» کشاورز

   هنگام mount دو endpoint موجود بک‌اند به‌صورت موازی صدا زده می‌شود:
     GET /api/farmers/me/summary      ← تلفن / کد ملی / پروفایل (مرحلهٔ ۱ و ۲)
     GET /api/supply-requests/my      ← وضعیت تک‌درخواستی (مرحلهٔ ۳ و ۴)
   یعنی endpoint تازه‌ای از بک‌اند لازم نیست؛ همین دو کافی است.

   سه حالت ممکن (در هر لحظه فقط یک درخواست فعال وجود دارد):
     tracking → درخواست ثبت‌شدهٔ فعال دارد → دکمهٔ «پیگیری درخواست»؛
                درخواست جدید قفل است (فرم هم مستقلاً همین را چک می‌کند)
     draft    → پیش‌نویس نیمه‌کاره دارد   → دکمهٔ «ادامهٔ درخواست» و
                باز شدن همان پیش‌نویس (نت قطع شده / ول شده مشکلی نیست)
     new      → هیچ درخواست فعالی ندارد  → دکمهٔ «ثبت درخواست نهاده»

   نگاشت ۴ مرحلهٔ چک‌لیست بر اساس فیلدهای موجود قرارداد:
     ۱) ثبت شماره تلفن            → summary.phone پر باشد
     ۲) اطلاعات شخصی و کد ملی     → summary.hasProfile و nationalId پر باشد
     ۳) مشخصات زمین و کشت         → در یکی از درخواست‌ها مساحت ثبت شده باشد
     ۴) انتخاب نهاده‌های موردنیاز  → درخواست «ثبت‌شده» (submitted) موجود باشد
   «مرحلهٔ جاری» = اولین مرحلهٔ ناتمام (۱..۴).
   ══════════════════════════════════════════════════════════════ */

const NETWORK_ERROR =
  "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.";

type HomePageProps = {
  /* باز کردن فرم؛ با id پیش‌نویس (ادامه) یا بدون id (تازه) */
  onOpenForm: (draftId?: string | null) => void;
  /* رفتن به صفحهٔ «پیگیری درخواست» وقتی درخواست ثبت‌شده فعال است */
  onOpenTracking: () => void;
};

export default function HomePage({ onOpenForm, onOpenTracking }: HomePageProps) {
  const [phase, setPhase] = useState<"loading" | "ready" | "loadError">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summary, setSummary] = useState<FarmerSummary | null>(null);
  const [state, setState] = useState<FarmerRequestState | null>(null);
  /* آیا اطلاعات هویتی (نام + کد ملی + موبایل) ثبت شده؟ — از پروفایل
     یا از بدنهٔ خود درخواست فعال (کارت ۱ فرم حالا قابل ویرایش است و
     مقدارش داخل پیش‌نویس/درخواست ذخیره می‌شود) */
  const [identityDone, setIdentityDone] = useState(false);
  /* تغییر tick دوباره لود می‌کند (دکمهٔ «تلاش دوباره») */
  const [tick, setTick] = useState(0);

  /* ── لود اولیه: summary + وضعیت تک‌درخواستی، موازی ── */
  useEffect(() => {
    let alive = true;
    setPhase("loading");
    (async () => {
      try {
        const [summaryRes, requestState] = await Promise.all([
          getFarmerSummary(),
          getFarmerRequestState(),
        ]);
        if (!alive) return;
        setSummary(summaryRes);
        setState(requestState);

        /* مرحلهٔ ۲ چک‌لیست: اگر پروفایل کامل بود همان کافی است؛ وگرنه
           بدنهٔ درخواست فعال را می‌خوانیم — چون هویتی که کشاورز در
           کارت ۱ فرم ثبت می‌کند داخل خود درخواست ذخیره می‌شود.
           خواندنِ ناموفقِ detail مرحلهٔ ۲ را خراب نمی‌کند */
        const profileDone = Boolean(
          summaryRes.hasProfile &&
            summaryRes.nationalId &&
            summaryRes.nationalId.trim(),
        );
        const activeReq = requestState.activeSubmitted ?? requestState.openDraft;
        if (profileDone || !activeReq) {
          setIdentityDone(profileDone);
        } else {
          const detail = await getSupplyRequest(activeReq.id).catch(() => null);
          if (!alive) return;
          setIdentityDone(
            Boolean(
              detail &&
                detail.farmerFullName?.trim() &&
                detail.nationalId?.trim() &&
                detail.mobile?.trim(),
            ),
          );
        }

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

  if (phase !== "ready" || !state || !summary) {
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

  /* ── حالت جاری کشاورز: فقط یکی از این سه ── */
  const mode =
    state.activeSubmitted !== null
      ? "tracking"
      : state.openDraft !== null
        ? "draft"
        : "new";
  const draft = state.openDraft;

  /* ── محاسبهٔ مراحل از دیتای واقعی ── */
  const checklist = [
    {
      label: "ثبت شماره تلفن",
      done: Boolean(summary.phone && summary.phone.trim()),
    },
    {
      label: "اطلاعات شخصی و کد ملی",
      done: identityDone,
    },
    {
      label: "مشخصات زمین و کشت",
      done: state.all.some((r) => r.totalAreaHectares > 0),
    },
    {
      label: "انتخاب نهاده های مورد نیاز",
      done: state.all.some((r) => r.statusCode === "submitted"),
    },
  ];

  const firstIncomplete = checklist.findIndex((item) => !item.done);
  const currentStage =
    firstIncomplete === -1 ? checklist.length : firstIncomplete + 1;

  /* ── کارت سبز + کارت میان‌بر، بسته به حالت ── */
  const cta =
    mode === "tracking"
      ? {
          label: "پیگیری درخواست",
          cardTitle: "درخواست شما در جریان است",
          cardDesc:
            "درخواست شما ثبت و برای بررسی به کارشناسان فرتاک ارسال شد؛ وضعیت و مرحلهٔ بعدی را در پیگیری ببینید.",
          action: onOpenTracking,
          hint: "وضعیت درخواست و مراحل بعدی",
        }
      : mode === "draft"
        ? {
            label: "ادامهٔ درخواست نهاده گندم",
            cardTitle: "درخواست شما نیمه‌کاره است",
            cardDesc:
              "اطلاعاتی که قبلاً وارد کردید به‌صورت خودکار ذخیره شده؛ با زدن دکمهٔ زیر از همان‌جا ادامه دهید.",
            action: () => onOpenForm(draft?.id ?? null),
            hint: "ادامهٔ پیش‌نویس ذخیره‌شده",
          }
        : {
            label: "ثبت درخواست نهاده گندم",
            cardTitle: "فرم درخواست نهاده گندم",
            cardDesc:
              "مساحت و موقعیت زمین، وضعیت خاک و آب و نیازهایی مثل بذر و کود و خدمات را مشخص کنید.",
            action: () => onOpenForm(null),
            hint: "ثبت مساحت، خاک و نیازها",
          };

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="flex flex-col gap-4 pb-6">
        <WelcomeSection
          stage={currentStage}
          ctaLabel={cta.label}
          cardTitle={cta.cardTitle}
          cardDesc={cta.cardDesc}
          onPrimary={cta.action}
        />
        <StageChecklist items={checklist} />
        <QuickActions
          primary={{ title: cta.label, hint: cta.hint, onClick: cta.action }}
        />
      </div>
    </main>
  );
}
