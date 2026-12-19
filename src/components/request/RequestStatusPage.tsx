import { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  FileText,
  Loader2,
  MapPin,
  Plus,
  TriangleAlert,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  ApiError,
  cancelSupplyRequest,
  getFarmerRequestState,
  getSupplyRequest,
  type MyRequestItem,
  type SupplyRequestDetail,
} from "@/lib/supply";
import { FarmLocationMiniMap } from "./FarmLocationPicker";

/* ══════════════════════════════════════════════════════════════
   RequestStatusPage — «پیگیری درخواست» (جایگزین لیست گیج‌کننده)

   قانون تک‌درخواستی: کشاورز یک درخواست فعال دارد؛ این صفحه همان
   را نشان می‌دهد:
     - درخواست ثبت‌شدهٔ فعال → کد رهگیری + بج وضعیت + تایم‌لاین
       مراحل + امکان لغو (POST cancel با دیالوگ تأیید)
     - فقط پیش‌نویس باز      → حالت خالی با دکمهٔ «ادامهٔ درخواست»
     - هیچ درخواست فعالی    → حالت خالی با دکمهٔ «ثبت درخواست نهاده»

   نکتهٔ مهم دربارهٔ تایم‌لاین: بک‌اند فعلاً فقط statusCode
   (draft/submitted/canceled) را می‌دهد و endpoint مرحله‌به‌مرحله
   (بررسی کارشناس، زمان بازدید، نتیجهٔ نهایی) ندارد؛ پس مراحل ۲ به
   بعد را از وضعیت «submitted» استنتاج می‌کنیم (مرحلهٔ ۱ انجام شده،
   الان منتظر بررسی کارشناس). وقتی endpoint پیگیری ساخته شد
   (نیاز شمارهٔ ۲ و ۳ لیست «API های موردنیاز بک‌اند»)، فقط تابع
   buildSteps عوض می‌شود و بقیهٔ صفحه دست‌نخورده می‌ماند.
   ══════════════════════════════════════════════════════════════ */

const NETWORK_ERROR =
  "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.";

/* رنگ بج وضعیت — متن از statusTitle خود بک‌اند می‌آید */
const STATUS_CLS: Record<string, string> = {
  draft: "bg-gold-100 text-gold-600",
  submitted: "bg-forest-100 text-forest-700",
  /* گام ۱۱ — وضعیت جدید «تخصیص‌یافته به کارشناس» */
  assigned: "bg-forest-100 text-forest-700",
  canceled: "bg-muted text-muted-foreground",
};

/* تاریخ و عدد فارسی */
const faArea = (n: number) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(n);
/* تاریخ+ساعت به وقت تهران (قرارداد بریف: yyyy/MM/dd HH:mm؛ تقویم شمسی) */
const faDateTime = (iso: string) => {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Tehran",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
};
const faDate = (iso: string) => {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

/* ─── یک مرحله از تایم‌لاین پیگیری ─── */
type StepState = "done" | "current" | "pending";
type Step = { title: string; desc: string; state: StepState };

/* استنتاج مراحل از همان چیزی که بک‌اند فعلاً می‌دهد (statusCode)؛
   گام ۱۱: وضعیت «assigned» یعنی کارشناس معرفی شده — مرحلهٔ بررسی
   تمام‌شده حساب می‌شود و هماهنگی بازدید «در جریان» می‌شود */
function buildSteps(request: MyRequestItem): Step[] {
  const assigned = request.statusCode === "assigned";
  const submitted = request.statusCode === "submitted" || assigned;
  return [
    {
      title: "ثبت درخواست",
      desc: request.submittedAtUtc
        ? `ثبت شد — ${faDate(request.submittedAtUtc)}`
        : "با موفقیت انجام شد",
      state: submitted ? "done" : "pending",
    },
    assigned
      ? {
          title: "معرفی کارشناس",
          desc: "کارشناس شما معرفی شد؛ مشخصات او در پایین همین صفحه",
          state: "done",
        }
      : {
          title: "بررسی توسط کارشناس فرتاک",
          desc: "کارشناسان اطلاعات و مشخصات زمین شما را بررسی می‌کنند",
          state: submitted ? "current" : "pending",
        },
    {
      title: "هماهنگی زمان بازدید مزرعه",
      desc: "پس از تایید کارشناس، زمان بازدید در همین پنل اعلام می‌شود",
      state: assigned ? "current" : "pending",
    },
    {
      title: "اعلام نتیجه و تامین نهاده‌ها",
      desc: "از طریق پیامک و همین پنل کشاورز",
      state: "pending",
    },
  ];
}

/* ─── ردیف تایم‌لاین: ستون دایره + خط اتصال + متن ─── */
function StepRow({
  step,
  isLast,
}: {
  step: Step;
  isLast: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex flex-col items-center">
        {step.state === "done" ? (
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-forest-600">
            <Check size={13} strokeWidth={3} className="text-white" />
          </span>
        ) : step.state === "current" ? (
          /* مرحلهٔ جاری: حلقهٔ طلایی با نقطهٔ سبز داخلش */
          <span className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-gold-500 bg-white">
            <span className="size-2 rounded-full bg-forest-600" />
          </span>
        ) : (
          <span className="size-6 shrink-0 rounded-full border-2 border-border bg-white" />
        )}
        {!isLast && <span className="h-9 w-px bg-border" />}
      </div>

      <div className={isLast ? "" : "pb-4"}>
        <div className="flex items-center gap-2">
          <p
            className={
              "text-[13px] font-extrabold " +
              (step.state === "pending"
                ? "text-muted-foreground"
                : "text-forest-950")
            }
          >
            {step.title}
          </p>
          {step.state === "current" && (
            <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-extrabold text-gold-600">
              در جریان
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
          {step.desc}
        </p>
      </div>
    </div>
  );
}

/* ═══════════════════ خود صفحه ═══════════════════ */
type RequestStatusPageProps = {
  onBack: () => void; // بازگشت به خانه
  /* حالت خالی / بعد از لغو: رفتن به فرم (ادامهٔ پیش‌نویس یا ثبت تازه) */
  onOpenForm: () => void;
};

export default function RequestStatusPage({
  onBack,
  onOpenForm,
}: RequestStatusPageProps) {
  const [phase, setPhase] = useState<"loading" | "ready" | "loadError">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [active, setActive] = useState<MyRequestItem | null>(null);
  const [draftExists, setDraftExists] = useState(false);
  /* گام ۱۱ — جزئیات کامل درخواست فعال (تخصص‌ها، مکان، کارشناس)؛
     اگر fetch آن شکست شد صفحه بدون این بخش‌ها هم درست کار می‌کند */
  const [detail, setDetail] = useState<SupplyRequestDetail | null>(null);
  /* تغییر tick بعد از لغو، لود مجدد را forcing می‌کند */
  const [tick, setTick] = useState(0);

  /* دیالوگ لغو + وضعیت در-flight آن */
  const [confirming, setConfirming] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /* ── لود درخواست فعال ── */
  useEffect(() => {
    let alive = true;
    setPhase("loading");
    (async () => {
      try {
        const state = await getFarmerRequestState();
        if (!alive) return;
        setActive(state.activeSubmitted);
        setDraftExists(state.openDraft !== null);
        setPhase("ready");
        /* جزئیات کامل درخواست فعال — جدا از phase اصلی تا شکستش کل
           صفحه را نبندد (بریف بند ۵ و ۷: null ها بدون کرش نمایش داده شوند) */
        if (state.activeSubmitted) {
          getSupplyRequest(state.activeSubmitted.id)
            .then((d) => {
              if (alive) setDetail(d);
            })
            .catch(() => {
              if (alive) setDetail(null);
            });
        } else {
          setDetail(null);
        }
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

  /* ── تأیید لغو ── */
  const confirmCancel = async () => {
    if (!active || canceling) return;
    setCanceling(true);
    setActionError(null);
    try {
      await cancelSupplyRequest(active.id);
      setConfirming(false);
      setActive(null); // صفحه همان‌جا به حالت خالی می‌رود
      setDetail(null); // جزئیات درخواست لغوشده هم پاک شود
      setTick((t) => t + 1);
    } catch (err) {
      /* مثلاً بک‌اند لغو در وضعیت فعلی را رد کرده — پیام فارسی خودش */
      setActionError(err instanceof ApiError ? err.message : NETWORK_ERROR);
    } finally {
      setCanceling(false);
    }
  };

  /* ── فاز لود / خطا ── */
  if (phase !== "ready") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
        {phase === "loading" ? (
          <>
            <Loader2 size={30} className="animate-spin text-forest-600" />
            <p className="text-sm text-muted-foreground">
              در حال دریافت وضعیت درخواست…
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

  return (
    <main className="flex-1 overflow-y-auto">
      {/* ─── بنر کرم بالای صفحه — همان الگوی بقیهٔ صفحات ─── */}
      <div className="mx-4 mt-4 rounded-2xl bg-gold-50 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">
            وضعیت درخواست نهادهٔ شما
          </span>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 text-xs font-extrabold text-forest-700 transition-colors hover:text-forest-900"
          >
            {/* در RTL «برگشت» یعنی فلش رو به راست */}
            <ChevronRight size={13} strokeWidth={2.6} />
            بازگشت به خانه
          </button>
        </div>
        <h2 className="mt-1.5 text-lg font-extrabold text-forest-800">
          پیگیری درخواست
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          مرحلهٔ فعلی درخواست و گام‌های بعدی را همین‌جا دنبال کنید
        </p>
      </div>

      {active ? (
        /* ═══════ درخواست ثبت‌شدهٔ فعال ═══════ */
        <div className="flex flex-col gap-4 px-4 pb-6 pt-4">
          {/* کارت کد رهگیری + بج وضعیت */}
          <section className="rounded-2xl border border-border bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-muted-foreground">
                  کد رهگیری درخواست
                </p>
                <p
                  dir="ltr"
                  className="mt-1 text-lg font-extrabold tracking-wide text-forest-900"
                >
                  {active.trackingCode}
                </p>
              </div>
              <span
                className={
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold " +
                  (STATUS_CLS[active.statusCode] ?? STATUS_CLS.submitted)
                }
              >
                <span className="size-1.5 rounded-full bg-current" />
                {active.statusTitle}
              </span>
            </div>

            {/* خلاصهٔ درخواست: مساحت + نیازها */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>
                مساحت کل {faArea(active.totalAreaHectares)} هکتار • گندم{" "}
                {faArea(active.wheatAreaHectares)} هکتار
              </span>
            </div>
            {active.needTitles.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {active.needTitles.map((title) => (
                  <span
                    key={title}
                    className="rounded-lg bg-muted px-2 py-1 text-[11px] text-muted-foreground"
                  >
                    {title}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* تایم‌لاین مراحل */}
          <section className="rounded-2xl border border-border bg-white p-4">
            <h3 className="text-sm font-extrabold text-forest-900">
              مراحل درخواست شما
            </h3>
            <div className="mt-4 flex flex-col">
              {buildSteps(active).map((step, i, arr) => (
                <StepRow key={step.title} step={step} isLast={i === arr.length - 1} />
              ))}
            </div>
          </section>

          {/* ═══ گام ۱۱ — کارت کارشناس تخصیص‌یافته ═══
              assignmentScore عمداً نمایش داده نمی‌شود (داخلی) */}
          {detail?.assignedExpertFullName ? (
            <section className="rounded-2xl border border-forest-200 bg-forest-50 p-4">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-forest-600 text-base font-extrabold text-white">
                  {detail.assignedExpertFullName.trim().charAt(0)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-forest-950">
                      {detail.assignedExpertFullName}
                    </p>
                    {detail.assignmentSourceCode === "manual" && (
                      <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[10px] font-extrabold text-gold-600">
                        تخصیص دستی
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    کارشناس تخصیص‌یافته
                    {detail.assignedAtUtc
                      ? ` — ${faDateTime(detail.assignedAtUtc)}`
                      : ""}
                  </p>
                </div>
                <UserCheck size={18} className="shrink-0 text-forest-700" />
              </div>
              {detail.assignmentNote && (
                <div className="mt-3 rounded-xl border border-border bg-white px-3.5 py-3">
                  <p className="text-[11px] font-extrabold text-forest-800">
                    یادداشت کارشناس
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                    {detail.assignmentNote}
                  </p>
                </div>
              )}
            </section>
          ) : active.statusCode === "assigned" ? (
            /* وضعیت assigned ولی نام هنوز در دسترس نیست — بدون کرش */
            <div className="flex items-start gap-3 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-4">
              <UserCheck
                size={18}
                className="mt-0.5 shrink-0 text-forest-700"
              />
              <div>
                <p className="text-sm font-extrabold text-forest-800">
                  کارشناس شما معرفی شد
                </p>
                <p className="mt-1 text-[11px] leading-5 text-forest-700/90">
                  مشخصات کامل کارشناس به‌زودی در همین بخش نمایش داده می‌شود.
                </p>
              </div>
            </div>
          ) : null}

          {/* ═══ گام ۱۱ — تخصص‌های موردنیاز ═══ */}
          {detail?.specializations && detail.specializations.length > 0 && (
            <section className="rounded-2xl border border-border bg-white p-4">
              <h3 className="text-sm font-extrabold text-forest-900">
                تخصص‌های موردنیاز
              </h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {detail.specializations.map((spec) => (
                  <span
                    key={String(spec.lookupId)}
                    className="rounded-lg bg-forest-50 px-2.5 py-1.5 text-[11px] font-bold text-forest-800"
                  >
                    {spec.title}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* ═══ گام ۱۱ — مکان مزرعه (نقشهٔ کوچک + مختصات) ═══ */}
          {detail?.latitude != null && detail?.longitude != null && (
            <section className="rounded-2xl border border-border bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-forest-900">
                  مکان مزرعه
                </h3>
                <span
                  dir="ltr"
                  className="flex items-center gap-1 rounded-lg bg-muted px-2 py-1 text-[10px] font-bold text-muted-foreground"
                >
                  <MapPin size={11} />
                  {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                </span>
              </div>
              <div className="mt-3">
                <FarmLocationMiniMap
                  lat={detail.latitude}
                  lon={detail.longitude}
                />
              </div>
              {detail.landAddress && (
                <p className="mt-2.5 text-[11px] leading-5 text-muted-foreground">
                  نشانی ثبت‌شده: {detail.landAddress}
                </p>
              )}
            </section>
          )}

          {/* جعبهٔ اطلاع‌رسانی گام بعدی */}
          <div className="flex items-start gap-3 rounded-2xl bg-gold-50 px-4 py-4">
            <TriangleAlert
              size={18}
              className="mt-0.5 shrink-0 text-gold-600"
            />
            <div>
              <p className="text-sm font-extrabold text-gold-600">گام بعدی</p>
              <p className="mt-1 text-[11px] leading-5 text-gold-600/90">
                بعد از تایید کارشناس، زمان‌بندی بازدید مزرعه در همین پنل
                نمایش داده می‌شود؛ نتیجه از طریق پیامک هم اعلام می‌گردد.
              </p>
            </div>
          </div>

          {/* لغو درخواست — اقدام دوم؛ بک‌اند پیام فارسی 400 را خودش می‌دهد */}
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setConfirming(true);
            }}
            className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white text-xs font-extrabold text-red-600 transition-colors hover:bg-red-50"
          >
            <XCircle size={15} />
            لغو درخواست
          </button>
        </div>
      ) : (
        /* ═══════ حالت خالی — درخواست فعال ثبت‌شده‌ای نیست ═══════ */
        <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-gold-50">
            <FileText size={24} className="text-gold-600" />
          </span>
          <p className="text-sm font-extrabold text-forest-900">
            {draftExists
              ? "درخواست نیمه‌کاره دارید"
              : "درخواست ثبت‌شده‌ای برای پیگیری ندارید"}
          </p>
          <p className="max-w-[260px] text-[11px] leading-5 text-muted-foreground">
            {draftExists
              ? "اطلاعات قبلی شما ذخیره شده است؛ می‌توانید از همان‌جا ادامه دهید."
              : "با ثبت درخواست نهاده، کارشناسان فرتاک مسیر کشت شما را همراهی می‌کنند."}
          </p>
          <button
            type="button"
            onClick={onOpenForm}
            className="mt-2 flex h-11 items-center gap-2 rounded-2xl bg-forest-800 px-6 text-[13px] font-extrabold text-white transition-colors hover:bg-forest-900"
          >
            <Plus size={16} strokeWidth={2.6} />
            {draftExists ? "ادامهٔ درخواست نیمه‌کاره" : "ثبت درخواست نهاده"}
          </button>
        </div>
      )}

      {/* ─── دیالوگ تأیید لغو ─── */}
      {confirming && active && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6"
          onClick={() => !canceling && setConfirming(false)}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <span className="grid size-12 place-items-center rounded-full bg-red-50">
                <XCircle size={22} className="text-red-500" />
              </span>
              <h3 className="mt-3 text-sm font-extrabold text-forest-950">
                این درخواست لغو شود؟
              </h3>
              <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
                درخواست{" "}
                <span
                  dir="ltr"
                  className="font-extrabold text-forest-900"
                >
                  {active.trackingCode}
                </span>{" "}
                لغو می‌شود و دیگر قابل پیگیری نیست.
              </p>
            </div>

            {actionError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2">
                <TriangleAlert
                  size={13}
                  className="mt-0.5 shrink-0 text-red-500"
                />
                <span className="text-[11px] font-bold leading-5 text-red-700">
                  {actionError}
                </span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void confirmCancel()}
                disabled={canceling}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 text-xs font-extrabold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {canceling && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                بله، لغو کن
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={canceling}
                className="h-11 rounded-xl border border-border bg-white text-xs font-extrabold text-forest-900 transition-colors hover:bg-muted disabled:opacity-60"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
