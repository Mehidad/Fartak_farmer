import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Pencil,
  Plus,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import {
  ApiError,
  cancelSupplyRequest,
  getMyRequests,
  type MyRequestItem,
  type MyRequestsPage,
  type RequestStatus,
} from "@/lib/supply";

/* ══════════════════════════════════════════════════════════════
   RequestListPage — «درخواست‌های من» (گام ۱۰ — ادامهٔ اتصال به بک‌اند)

   endpoint ها (طبق بریف بک‌اند):
     GET  /api/supply-requests/my?pageNumber&pageSize  فهرست صفحه‌بندی‌شده
     POST /api/supply-requests/{id}/cancel             لغو درخواست

   قابلیت‌ها:
   - بج وضعیت بر اساس statusCode: draft (طلایی) / submitted (سبز) /
     canceled (خاکستری) — متنِ بج statusTitle خودِ بک‌اند است
   - صفحه‌بندی قبلی/بعدی با pageSize=10
   - پیش‌نویس → دکمهٔ «ادامهٔ ویرایش» فرم را با همان id باز می‌کند
   - لغو: دیالوگ تأیید → POST cancel → رفرش همین صفحه؛ پیام فارسی
     400 بک‌اند (اگر لغو رد شود) مستقیم داخل دیالوگ نمایش داده می‌شود
   ══════════════════════════════════════════════════════════════ */

const PAGE_SIZE = 10;
const NETWORK_ERROR =
  "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.";

/* رنگ بج هر وضعیت — متن از statusTitle بک‌اند می‌آید */
const STATUS_CLS: Record<RequestStatus, string> = {
  draft: "bg-gold-100 text-gold-600",
  submitted: "bg-forest-100 text-forest-700",
  canceled: "bg-muted text-muted-foreground",
};

/* ─── اعداد و تاریخ فارسی ─── */
const faNum = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
const faArea = (n: number) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(n);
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

/* ─── یک کارت درخواست ─── */
function RequestCard({
  item,
  onOpenDraft,
  onCancel,
}: {
  item: MyRequestItem;
  onOpenDraft: (id: string) => void;
  onCancel: (item: MyRequestItem) => void;
}) {
  return (
    <article className="rounded-2xl border border-border bg-white p-4">
      {/* کد رهگیری (لاتین، dir=ltr تا SR-... به‌هم نریزد) + بج وضعیت */}
      <div className="flex items-center justify-between gap-2">
        <span
          dir="ltr"
          className="text-[13px] font-extrabold tracking-wide text-forest-900"
        >
          {item.trackingCode}
        </span>
        <span
          className={
            "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold " +
            STATUS_CLS[item.statusCode]
          }
        >
          <span className="size-1.5 rounded-full bg-current" />
          {item.statusTitle}
        </span>
      </div>

      {/* نیازهای انتخاب‌شده به‌صورت چیپ */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {item.needTitles.length > 0 ? (
          item.needTitles.map((title) => (
            <span
              key={title}
              className="rounded-lg bg-muted px-2 py-1 text-[11px] text-muted-foreground"
            >
              {title}
            </span>
          ))
        ) : (
          <span className="text-[11px] text-muted-foreground">
            بدون انتخاب نیاز
          </span>
        )}
      </div>

      {/* مساحت‌ها + تاریخ ثبت */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
        <span>
          مساحت کل {faArea(item.totalAreaHectares)} هکتار • گندم{" "}
          {faArea(item.wheatAreaHectares)} هکتار
        </span>
        <span>ثبت: {faDate(item.createdAtUtc)}</span>
      </div>

      {/* اکشن‌ها فقط برای پیش‌نویس (ویرایش + لغو) و ثبت‌شده (لغو) */}
      {(item.statusCode === "draft" ||
        item.statusCode === "submitted") && (
        <div className="mt-3 flex gap-2">
          {item.statusCode === "draft" && (
            <button
              type="button"
              onClick={() => onOpenDraft(item.id)}
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-forest-200 bg-forest-50 text-xs font-extrabold text-forest-800 transition-colors hover:bg-forest-100"
            >
              <Pencil size={13} />
              ادامهٔ ویرایش
            </button>
          )}
          <button
            type="button"
            onClick={() => onCancel(item)}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white text-xs font-extrabold text-red-600 transition-colors hover:bg-red-50"
          >
            <XCircle size={13} />
            لغو درخواست
          </button>
        </div>
      )}
    </article>
  );
}

/* ═══════════════════ خود صفحه ═══════════════════ */
type RequestListPageProps = {
  onBack: () => void; // بازگشت به خانه
  onOpenDraft: (id: string) => void; // ادامهٔ ویرایش یک پیش‌نویس (id رشته‌ای اسنووفلِیک)
  onCreate: () => void; // ثبت درخواست جدید (حالت خالی)
};

export default function RequestListPage({
  onBack,
  onOpenDraft,
  onCreate,
}: RequestListPageProps) {
  const [phase, setPhase] = useState<"loading" | "ready" | "loadError">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<MyRequestsPage | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  /* تغییر tick بعد از لغو، لود مجدد همین صفحه را forcing می‌کند */
  const [tick, setTick] = useState(0);

  /* دیالوگ لغو + وضعیت در-flight آن */
  const [pendingCancel, setPendingCancel] = useState<MyRequestItem | null>(
    null,
  );
  const [canceling, setCanceling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /* ── لود فهرست (اولین بار، جابه‌جایی صفحه و بعد از لغو) ── */
  useEffect(() => {
    let alive = true;
    setPhase("loading");
    (async () => {
      try {
        const res = await getMyRequests(pageNumber, PAGE_SIZE);
        if (!alive) return;
        /* بعد از لغو آخرین آیتمِ یک صفحه، صفحهٔ خالی می‌شود → یکی عقب */
        if (res.items.length === 0 && pageNumber > 1) {
          setPageNumber(pageNumber - 1);
          return;
        }
        setData(res);
        setPhase("ready");
      } catch (err) {
        if (!alive) return;
        setLoadError(
          err instanceof ApiError ? err.message : NETWORK_ERROR,
        );
        setPhase("loadError");
      }
    })();
    return () => {
      alive = false;
    };
  }, [pageNumber, tick]);

  /* ── تأیید لغو در دیالوگ ── */
  const confirmCancel = async () => {
    if (!pendingCancel || canceling) return;
    setCanceling(true);
    setActionError(null);
    try {
      await cancelSupplyRequest(pendingCancel.id);
      setPendingCancel(null);
      setTick((t) => t + 1); // رفرش فهرست
    } catch (err) {
      /* مثلاً بک‌اند لغو در وضعیت فعلی را رد کرده — پیام فارسی خودش */
      setActionError(
        err instanceof ApiError ? err.message : NETWORK_ERROR,
      );
    } finally {
      setCanceling(false);
    }
  };

  const totalPages = data
    ? Math.max(1, Math.ceil(data.totalCount / (data.pageSize || PAGE_SIZE)))
    : 1;

  /* ── فاز لود / خطا ── */
  if (phase !== "ready") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
        {phase === "loading" ? (
          <>
            <Loader2 size={30} className="animate-spin text-forest-600" />
            <p className="text-sm text-muted-foreground">
              در حال دریافت درخواست‌ها…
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
            همهٔ درخواست‌های نهادهٔ شما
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
          درخواست‌های من
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          وضعیت درخواست‌ها را ببینید، پیش‌نویس‌ها را ادامه دهید یا درخواست
          جدید ثبت کنید
        </p>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-6 pt-4">
        {data && data.totalCount > 0 ? (
          <>
            {/* ─── شمارنده + صفحه‌بندی ─── */}
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] text-muted-foreground">
                مجموع: {faNum(data.totalCount)} درخواست
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pageNumber <= 1}
                    onClick={() => setPageNumber((p) => p - 1)}
                    className="flex h-8 items-center gap-1 rounded-lg border border-border bg-white px-2.5 text-[11px] font-extrabold text-forest-800 transition-colors hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronRight size={13} />
                    قبلی
                  </button>
                  <span className="text-[11px] text-muted-foreground">
                    صفحهٔ {faNum(pageNumber)} از {faNum(totalPages)}
                  </span>
                  <button
                    type="button"
                    disabled={pageNumber >= totalPages}
                    onClick={() => setPageNumber((p) => p + 1)}
                    className="flex h-8 items-center gap-1 rounded-lg border border-border bg-white px-2.5 text-[11px] font-extrabold text-forest-800 transition-colors hover:bg-muted disabled:opacity-40"
                  >
                    بعدی
                    <ChevronLeft size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* ─── کارت‌ها ─── */}
            {data.items.map((item) => (
              <RequestCard
                key={item.id}
                item={item}
                onOpenDraft={onOpenDraft}
                onCancel={setPendingCancel}
              />
            ))}
          </>
        ) : (
          /* ─── حالت خالی ─── */
          <div className="flex flex-col items-center gap-3 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-gold-50">
              <FileText size={24} className="text-gold-600" />
            </span>
            <p className="text-sm font-extrabold text-forest-900">
              هنوز درخواستی ثبت نکرده‌اید
            </p>
            <p className="max-w-[260px] text-[11px] leading-5 text-muted-foreground">
              با ثبت درخواست نهاده، کارشناسان فرتاک مسیر کشت شما را همراهی
              می‌کنند
            </p>
            <button
              type="button"
              onClick={onCreate}
              className="mt-2 flex h-11 items-center gap-2 rounded-2xl bg-forest-800 px-6 text-[13px] font-extrabold text-white transition-colors hover:bg-forest-900"
            >
              <Plus size={16} strokeWidth={2.6} />
              ثبت درخواست جدید
            </button>
          </div>
        )}
      </div>

      {/* ─── دیالوگ تأیید لغو ─── */}
      {pendingCancel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6"
          onClick={() => !canceling && setPendingCancel(null)}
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
                  {pendingCancel.trackingCode}
                </span>{" "}
                لغو می‌شود و دیگر قابل ادامهٔ ویرایش نیست.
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
                onClick={() => setPendingCancel(null)}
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
