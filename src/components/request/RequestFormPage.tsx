import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Bug,
  Check,
  ChevronDown,
  Droplets,
  FlaskConical,
  Leaf,
  Loader2,
  Plus,
  Sprout,
  Tractor,
  TriangleAlert,
  Truck,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import {
  ApiError,
  createSupplyRequest,
  findOpenDraft,
  getFarmerSummary,
  getLookups,
  getSupplyRequest,
  getWheatVarieties,
  saveDraft,
  submitExisting,
  type FarmerSummary,
  type LookupOption,
  type SupplyRequestDetail,
  type SupplyRequestPayload,
  type Variety,
} from "@/lib/supply";

/* ══════════════════════════════════════════════════════════════
   RequestFormPage — گام ۱۰ (اتصال فرم درخواست نهاده به بک‌اند)

   چرخهٔ فرم طبق بریف بک‌اند:
   ۱) mount → به‌صورت موازی: summary + ۶ دامنهٔ lookup + رقم‌ها +
      جست‌وجوی پیش‌نویس باز؛ اگر پیش‌نویس بود detail آن پر می‌شود
      وگرنه POST {isDraft:true} و گرفتن id
   ۲) هر تغییر فیلد → ۱.۵ ثانیه debounce → PUT draft با بدنهٔ کامل
      + شاخص «در حال ذخیره / ذخیره شد»
   ۳) دکمهٔ «ثبت درخواست و ادامه» تا برقرار بودن اعتبارسنجی غیرفعال
      است؛ با id → PUT draft + POST submit، بدون id → POST یک‌جا
   ۴) بعد از موفقیت، App با trackingCode واقعی صفحهٔ موفقیت را باز
      می‌کند
   ۵) draftId اختیاری: اگر از صفحهٔ «درخواست‌های من» روی یک پیش‌نویس
      مشخص کلیک شده باشد، همان پیش‌نویس باز می‌شود (نه تازه‌ترین)
   ══════════════════════════════════════════════════════════════ */

/* همهٔ فیلدهای قابل ویرایش فرم؛ id های کامبو به‌صورت رشتهٔ «"" | "9101"»
   نگه داشته می‌شوند تا با value خود <select> مستقیم جور باشند */
type FormState = {
  // کارت ۲ — زمین و کشت
  totalArea: string;
  wheatArea: string;
  ownershipId: string;
  varietyId: string; // "" یعنی «هنوز انتخاب نکردم» → در payload null
  landAddress: string;
  // کارت ۳ — منابع مزرعه
  soilTest: string;
  waterSource: string;
  waterAccess: string;
  irrigation: string;
  // کارت ۴ — نیازها و نکات
  needs: number[];
  note: string;
};

const EMPTY_FORM: FormState = {
  totalArea: "",
  wheatArea: "",
  ownershipId: "",
  varietyId: "",
  landAddress: "",
  soilTest: "",
  waterSource: "",
  waterAccess: "",
  irrigation: "",
  needs: [],
  note: "",
};

/* دامنه‌های lookup — دقیقاً مطابق بریف بک‌اند */
const DOMAINS = {
  ownership: "land_ownership",
  soil: "soil_test_status",
  waterSource: "water_source",
  waterAccess: "water_access",
  irrigation: "irrigation_type",
  needs: "supply_need_type",
} as const;

const MAX_NEEDS = 8; // سقف انتخاب نیازها
const AUTOSAVE_DELAY_MS = 1500; // debounce ذخیرهٔ خودکار

/* ─── آیکون هر نیاز بر اساس کد lookup؛ ناشناخته‌ها برگ سبز ─── */
const NEED_ICONS: Record<string, LucideIcon> = {
  fertilizer: FlaskConical, // کود
  seed: Sprout, // بذر
  pesticide: Bug, // سم و آفت‌کش
  water: Droplets, // آب
  machinery: Tractor, // ماشین‌آلات
  labor: Users, // نیروی انسانی
  transport: Truck, // حمل‌ونقل
  storage: Warehouse, // انبارش
};
const NEED_FALLBACK_ICON = Leaf;

/* ─── «۱۲٫۵» یا "12.5" یا «۱۲.۵» → 12.5؛ نامعتبر → null ───
   ارقام فارسی/عربی و ممیز فارسی همه پشتیبانی می‌شوند */
export function parseFaNumber(raw: string): number | null {
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/* بدنهٔ کامل payload از وضعیت فعلی فرم — جدول نگاشت بریف */
function buildPayload(
  form: FormState,
  summary: FarmerSummary | null,
): SupplyRequestPayload {
  return {
    farmerFullName: summary?.fullName ?? null,
    nationalId: summary?.nationalId ?? null,
    mobile: summary?.phone ?? null,
    // فعلاً endpoint فهرست مناطق وجود ندارد → همیشه null (طبق بریف)
    regionId: null,
    totalAreaHectares: parseFaNumber(form.totalArea) ?? 0,
    wheatAreaHectares: parseFaNumber(form.wheatArea) ?? 0,
    landOwnershipLookupId: form.ownershipId ? Number(form.ownershipId) : null,
    varietyId: form.varietyId ? Number(form.varietyId) : null,
    landAddress: form.landAddress.trim() || null,
    soilTestStatusLookupId: form.soilTest ? Number(form.soilTest) : null,
    waterSourceLookupId: form.waterSource ? Number(form.waterSource) : null,
    waterAccessLookupId: form.waterAccess ? Number(form.waterAccess) : null,
    irrigationTypeLookupId: form.irrigation ? Number(form.irrigation) : null,
    needLookupIds: form.needs,
    extraNote: form.note.trim() || null,
  };
}

/* جزئیات پیش‌نویسِ خوانده‌شده از بک → وضعیت فرم (ویرایش مجدد) */
function detailToForm(d: SupplyRequestDetail): FormState {
  return {
    totalArea: d.totalAreaHectares ? String(d.totalAreaHectares) : "",
    wheatArea: d.wheatAreaHectares ? String(d.wheatAreaHectares) : "",
    ownershipId: d.landOwnershipLookupId ? String(d.landOwnershipLookupId) : "",
    varietyId: d.varietyId ? String(d.varietyId) : "",
    landAddress: d.landAddress ?? "",
    soilTest: d.soilTestStatusLookupId ? String(d.soilTestStatusLookupId) : "",
    waterSource: d.waterSourceLookupId ? String(d.waterSourceLookupId) : "",
    waterAccess: d.waterAccessLookupId ? String(d.waterAccessLookupId) : "",
    irrigation: d.irrigationTypeLookupId ? String(d.irrigationTypeLookupId) : "",
    needs: d.needs.map((n) => n.lookupId),
    note: d.extraNote ?? "",
  };
}

/* مرتب‌سازی کامبوها بر اساس sortOrder سرور */
function sortLookups(list: LookupOption[]): LookupOption[] {
  return [...list].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

/* کلاس‌های مشترک ورودی‌ها — یک‌بار تعریف، همه‌جا استفاده */
const inputClass =
  "h-11 w-full rounded-xl border border-input bg-white px-3 text-sm " +
  "outline-none transition-colors placeholder:text-muted-foreground/60 " +
  "focus:border-forest-500 focus:ring-2 focus:ring-forest-100";
const labelClass = "text-xs font-bold text-muted-foreground";
/* بخش ۱ فقط‌خواندنی است (اسنپ‌شات کشاورز از بک) */
const readonlyClass = inputClass + " bg-muted/60 text-foreground/80";

/* ─── سربرگ هر کارت: بج سبز شماره‌دار + تیتر سبز + توضیح کوچک ─── */
function FormSection({
  num,
  title,
  desc,
  children,
}: {
  num: string;
  title: string;
  desc: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-white p-4">
      <div className="flex items-start gap-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-forest-600 text-sm font-extrabold text-white">
          {num}
        </span>
        <div>
          <h3 className="text-sm font-extrabold text-forest-800">{title}</h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{desc}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

/* ─── فیلد کشویی (select) با فلش سفارشی ───
   options دوتایی {value,label} تا id عددی بک‌اند نگه داشته شود؛
   placeholder اگر داده شود یک گزینهٔ خالی اول لیست می‌نشیند */
function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={labelClass}>{label}</span>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass + " appearance-none"}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </label>
  );
}

/* ─── یک ردیف قابل انتخاب از نیازها ───
   انتخاب‌شده = سبز روشن؛ با رسیدن به سقف ۸، بقیهٔ ردیف‌ها disable */
function ItemRow({
  icon: Icon,
  title,
  selected,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled && !selected}
      className={
        "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-right transition-colors " +
        (selected
          ? "border-forest-300 bg-forest-50 text-forest-800"
          : disabled
            ? "cursor-not-allowed border-border bg-white text-foreground/35"
            : "border-border bg-white text-foreground/75 hover:bg-muted/60")
      }
    >
      {/* آیکون اول است تا در RTL سمت راست بیفتد */}
      <Icon
        size={17}
        strokeWidth={2.2}
        className={selected ? "text-forest-700" : "text-muted-foreground"}
      />
      <span className="text-sm font-bold">{title}</span>
      {selected && <Check size={15} strokeWidth={2.6} className="mr-auto text-forest-700" />}
    </button>
  );
}

/* ═══════════════════ خود صفحهٔ فرم ═══════════════════ */
type RequestFormPageProps = {
  onBack: () => void;
  /* بعد از ثبت موفق: App با کد رهگیری واقعیِ بک‌اند صفحهٔ موفقیت را باز می‌کند */
  onSubmitted: (trackingCode: string) => void;
  /* اختیاری — id یک پیش‌نویس مشخص برای ادامهٔ ویرایش از «درخواست‌های من»؛
     بدون آن: تازه‌ترین پیش‌نویس باز ادامه می‌یابد یا پیش‌نویس تازه ساخته می‌شود */
  draftId?: number | null;
};

export default function RequestFormPage({
  onBack,
  onSubmitted,
  draftId = null,
}: RequestFormPageProps) {
  /* ── فاز لود اولیه: loading → ready | loadError ── */
  const [phase, setPhase] = useState<"loading" | "ready" | "loadError">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  /* ── داده‌های بک‌اند ── */
  const [summary, setSummary] = useState<FarmerSummary | null>(null);
  const [ownership, setOwnership] = useState<LookupOption[]>([]);
  const [soilTests, setSoilTests] = useState<LookupOption[]>([]);
  const [waterSources, setWaterSources] = useState<LookupOption[]>([]);
  const [waterAccesses, setWaterAccesses] = useState<LookupOption[]>([]);
  const [irrigations, setIrrigations] = useState<LookupOption[]>([]);
  const [needOptions, setNeedOptions] = useState<LookupOption[]>([]);
  const [varieties, setVarieties] = useState<Variety[]>([]);
  const [requestId, setRequestId] = useState<number | null>(null);

  /* ── وضعیت فرم و ذخیره‌سازی ── */
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saveState, setSaveState] = useState<
    "none" | "saving" | "saved" | "error"
  >("none");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* رفرش‌های داخل async ها همیشه آخرین مقدار را ببینند */
  const formRef = useRef(form);
  formRef.current = form;
  const requestIdRef = useRef(requestId);
  requestIdRef.current = requestId;
  const summaryRef = useRef(summary);
  summaryRef.current = summary;

  /* اولین setForm بعد از prefill نباید autosave بزند */
  const suppressSave = useRef(true);

  /* ── ذخیرهٔ پیش‌نویس (خودکار و دستی) ── */
  const doSaveDraft = async (manual: boolean) => {
    const id = requestIdRef.current;
    if (!id) return;
    setSaveState("saving");
    try {
      await saveDraft(id, buildPayload(formRef.current, summaryRef.current));
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      /* خطای ذخیرهٔ خودکار کاربر را بن‌بست نمی‌کند؛ فقط شاخص قرمز می‌شود.
         خطای ذخیرهٔ دستی پیام واضح می‌گیرد */
      if (manual) {
        setError(
          err instanceof ApiError
            ? err.message
            : "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.",
        );
      }
    }
  };

  /* ── لود اولیه: همهٔ درخواست‌ها به‌صورت موازی ── */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [summaryRes, ownershipRes, soilRes, waterSourceRes,
          waterAccessRes, irrigationRes, needsRes, varietiesRes, draft] =
          await Promise.all([
            getFarmerSummary(),
            getLookups(DOMAINS.ownership),
            getLookups(DOMAINS.soil),
            getLookups(DOMAINS.waterSource),
            getLookups(DOMAINS.waterAccess),
            getLookups(DOMAINS.irrigation),
            getLookups(DOMAINS.needs),
            getWheatVarieties(),
            /* نداشتن پیش‌نویس خطا نیست؛ اگر با draftId مشخص آمده‌ایم
               اصلاً دنبال تازه‌ترین پیش‌نویس نمی‌گردیم */
            draftId != null
              ? Promise.resolve(null)
              : findOpenDraft().catch(() => null),
          ]);
        if (!alive) return;

        setSummary(summaryRes);
        setOwnership(sortLookups(ownershipRes));
        setSoilTests(sortLookups(soilRes));
        setWaterSources(sortLookups(waterSourceRes));
        setWaterAccesses(sortLookups(waterAccessRes));
        setIrrigations(sortLookups(irrigationRes));
        setNeedOptions(sortLookups(needsRes));
        setVarieties(varietiesRes);

        if (draftId != null) {
          /* ادامهٔ یک پیش‌نویس مشخص از صفحهٔ «درخواست‌های من» */
          const detail = await getSupplyRequest(draftId);
          if (!alive) return;
          setRequestId(detail.id);
          setForm(detailToForm(detail));
        } else if (draft) {
          /* ادامهٔ پیش‌نویس موجود: detail را می‌خوانیم و فرم را پر می‌کنیم */
          const detail = await getSupplyRequest(draft.id);
          if (!alive) return;
          setRequestId(detail.id);
          setForm(detailToForm(detail));
        } else {
          /* شروع فرم خالی: یک پیش‌نویس تازه می‌سازیم تا id داشته باشیم */
          const created = await createSupplyRequest(true);
          if (!alive) return;
          setRequestId(created.id);
        }

        suppressSave.current = true; // prefill نباید ذخیره شود
        setPhase("ready");
      } catch (err) {
        if (!alive) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.",
        );
        setPhase("loadError");
      }
    })();
    return () => {
      alive = false;
    };
  }, [draftId]);

  /* ── ذخیرهٔ خودکار با debounce: هر تغییر فرم → ۱.۵ ثانیه بعد PUT ── */
  useEffect(() => {
    if (phase !== "ready" || !requestId) return;
    if (suppressSave.current) {
      suppressSave.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void doSaveDraft(false);
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, phase, requestId]);

  /* ── تغییر یک فیلد متنی/کشویی ── */
  const updateForm = (patch: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setSaveState("saving"); // بلافاصله شاخص «در حال ذخیره» می‌شود
  };

  /* ── کلیک روی نیازها: تیک زدن/برداشتن با سقف ۸ ──
     حتماً functional update — اگر دو کلیک پشت‌سرهم در یک تیک
     برسند، خواندن form از closure باعث گم‌شدن یکی از انتخاب‌ها می‌شد */
  const toggleNeed = (id: number) => {
    setForm((prev) => {
      const has = prev.needs.includes(id);
      if (!has && prev.needs.length >= MAX_NEEDS) return prev; // سقف انتخاب
      return {
        ...prev,
        needs: has ? prev.needs.filter((n) => n !== id) : [...prev.needs, id],
      };
    });
    setSaveState("saving"); // بلافاصله شاخص «در حال ذخیره» می‌شود
  };

  /* ── اعتبارسنجی سمت کلاینت برای فعال‌شدن دکمهٔ ثبت (بریف §۵) ── */
  const total = parseFaNumber(form.totalArea);
  const wheat = parseFaNumber(form.wheatArea);
  const canSubmit = useMemo(
    () =>
      total !== null && total > 0 &&
      wheat !== null && wheat > 0 && wheat <= total &&
      form.landAddress.trim().length > 0 &&
      form.ownershipId !== "" &&
      form.soilTest !== "" &&
      form.waterSource !== "" &&
      form.waterAccess !== "" &&
      form.irrigation !== "" &&
      form.needs.length >= 1,
    [total, wheat, form],
  );

  /* ── ثبت نهایی: دو مسیر (با پیش‌نویس / بدون پیش‌نویس) ── */
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      let code: string;
      if (requestIdRef.current) {
        /* آخرین وضعیت فرم حتماً ذخیره شود، بعد ثبت نهایی پیش‌نویس */
        await saveDraft(
          requestIdRef.current,
          buildPayload(formRef.current, summaryRef.current),
        );
        const result = await submitExisting(requestIdRef.current);
        code = result.trackingCode;
      } else {
        /* بدون id: ثبت و submit همه‌چیز در یک call */
        const result = await createSupplyRequest(
          false,
          buildPayload(formRef.current, summaryRef.current),
        );
        code = result.trackingCode;
      }
      onSubmitted(code); // رفتن به صفحهٔ «ثبت موفق» با کد رهگیری واقعی
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message); // message فارسی بک‌اند — مستقیم نمایش
      } else {
        setError(
          "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.",
        );
      }
      setSubmitting(false);
    }
  };

  /* ── گزینه‌های کامبوها ── */
  const ownershipOptions = useMemo(
    () => ownership.map((o) => ({ value: String(o.id), label: o.title })),
    [ownership],
  );
  const varietyOptions = useMemo(
    () => [
      /* «هنوز انتخاب نکردم» = ارسال null طبق بریف */
      { value: "", label: "هنوز انتخاب نکردم" },
      ...varieties.map((v) => ({ value: String(v.id), label: v.title })),
    ],
    [varieties],
  );
  const lookupToOptions = (list: LookupOption[]) =>
    list.map((o) => ({ value: String(o.id), label: o.title }));

  /* ── فاز لود اولیه: اسپینر / خطا ── */
  if (phase !== "ready") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
        {phase === "loading" ? (
          <>
            <Loader2 size={30} className="animate-spin text-forest-600" />
            <p className="text-sm text-muted-foreground">
              در حال دریافت اطلاعات فرم…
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
              onClick={() => window.location.reload()}
              className="mt-1 h-10 rounded-xl bg-forest-800 px-6 text-xs font-extrabold text-white"
            >
              تلاش دوباره
            </button>
          </>
        )}
      </main>
    );
  }

  /* متن‌های بخش ۱ (فقط‌خواندنی) — از me/summary؛ اگر پروفایل ناقص باشد «ثبت نشده» */
  const ro = (v: string | null | undefined) =>
    v && v.trim() ? v : "ثبت نشده";
  const regionText = summary
    ? [summary.regionName, summary.village].filter(Boolean).join(" — ")
    : "";

  return (
    <main className="flex-1 overflow-y-auto">
      {/* ─── بنر کرم‌رنگ بالای فرم ─── */}
      <div className="mx-4 mt-4 rounded-2xl bg-gold-50 px-4 py-3">
        <div className="flex items-center justify-between">
          {/* در RTL اولین فرزند سمت راست می‌افتد: «مرحله ۲ از ۴» */}
          <span className="text-[11px] text-muted-foreground">
            مرحله ۲ از ۴
          </span>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 text-xs font-extrabold text-forest-700 transition-colors hover:text-forest-900"
          >
            <Plus size={13} strokeWidth={2.6} />
            بازگشت به لیست
          </button>
        </div>
        <h2 className="mt-1.5 text-lg font-extrabold text-forest-800">
          فرم درخواست نهاده
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          لطفاً برای تکمیل ثبت و پیگیری سفارشات، اطلاعات زیر را کامل کنید
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 px-4 pb-6 pt-4"
      >
        {/* کارت ۱ — اسنپ‌شات کشاورز (از بک‌اند پر می‌شود؛ فقط‌خواندنی) */}
        <FormSection
          num="۱"
          title="اطلاعات کشاورز"
          desc="این بخش از پروفایل شما پر شده است"
        >
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>نام و نام خانوادگی</span>
            <input
              type="text"
              readOnly
              value={ro(summary?.fullName)}
              className={readonlyClass}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>کد ملی</span>
            <input
              type="text"
              dir="ltr"
              readOnly
              value={ro(summary?.nationalId)}
              className={readonlyClass + " text-right"}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>شماره تماس</span>
            <input
              type="text"
              dir="ltr"
              readOnly
              value={ro(summary?.phone)}
              className={readonlyClass + " text-right"}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>منطقه / روستا</span>
            <input
              type="text"
              readOnly
              value={regionText || "ثبت نشده"}
              className={readonlyClass}
            />
          </label>
        </FormSection>

        {/* کارت ۲ — زمین و کشت */}
        <FormSection
          num="۲"
          title="مشخصات زمین و کشت"
          desc="مساحت، مالکیت، رقم و نشانی مزرعه"
        >
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>مساحت کل زمین به هکتار</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="مثلا 12.5"
              value={form.totalArea}
              onChange={(e) => updateForm({ totalArea: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>سطح زیر کشت گندم</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="مثلا 10"
              value={form.wheatArea}
              onChange={(e) => updateForm({ wheatArea: e.target.value })}
              className={inputClass}
            />
          </label>
          <SelectField
            label="مالکیت زمین"
            value={form.ownershipId}
            onChange={(v) => updateForm({ ownershipId: v })}
            options={ownershipOptions}
            placeholder="انتخاب کنید"
          />
          <SelectField
            label="رقم گندم"
            value={form.varietyId}
            onChange={(v) => updateForm({ varietyId: v })}
            options={varietyOptions}
          />
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>نشانی دقیق مزرعه</span>
            <textarea
              rows={2}
              placeholder="استان، شهرستان، روستا و مشخصات قطعه"
              value={form.landAddress}
              onChange={(e) => updateForm({ landAddress: e.target.value })}
              className={
                "w-full rounded-xl border border-input bg-white px-3 py-2.5 text-sm " +
                "outline-none transition-colors placeholder:text-muted-foreground/60 " +
                "focus:border-forest-500 focus:ring-2 focus:ring-forest-100 " +
                "resize-none"
              }
            />
          </label>
        </FormSection>

        {/* کارت ۳ — منابع مزرعه */}
        <FormSection
          num="۳"
          title="وضعیت منابع مزرعه"
          desc="خاک، آب و روش آبیاری"
        >
          <SelectField
            label="وضعیت آزمون خاک"
            value={form.soilTest}
            onChange={(v) => updateForm({ soilTest: v })}
            options={lookupToOptions(soilTests)}
            placeholder="انتخاب کنید"
          />
          <SelectField
            label="منبع آب"
            value={form.waterSource}
            onChange={(v) => updateForm({ waterSource: v })}
            options={lookupToOptions(waterSources)}
            placeholder="انتخاب کنید"
          />
          <SelectField
            label="کیفیت دسترسی به آب"
            value={form.waterAccess}
            onChange={(v) => updateForm({ waterAccess: v })}
            options={lookupToOptions(waterAccesses)}
            placeholder="انتخاب کنید"
          />
          <SelectField
            label="روش آبیاری"
            value={form.irrigation}
            onChange={(v) => updateForm({ irrigation: v })}
            options={lookupToOptions(irrigations)}
            placeholder="انتخاب کنید"
          />
        </FormSection>

        {/* کارت ۴ — نیازها + نکات تکمیلی */}
        <FormSection
          num="۴"
          title="به چه کمکی از فرتاک نیاز دارید؟"
          desc={`امکان انتخاب چند مورد وجود دارد (حداکثر ${MAX_NEEDS} مورد)`}
        >
          {needOptions.map((option) => {
            const selected = form.needs.includes(option.id);
            const disabled = form.needs.length >= MAX_NEEDS;
            const Icon = NEED_ICONS[option.code] ?? NEED_FALLBACK_ICON;
            return (
              <ItemRow
                key={option.id}
                icon={Icon}
                title={option.title}
                selected={selected}
                disabled={disabled}
                onClick={() => toggleNeed(option.id)}
              />
            );
          })}

          {/* نکات تکمیلی — داخل همین کارت */}
          <div className="mt-2 flex flex-col gap-1.5">
            <span className={labelClass}>نکات تکمیلی</span>
            <textarea
              rows={3}
              placeholder="مثلاً: نیاز فوری به کود و بذر قبل از فصل کشت پاییزه"
              value={form.note}
              onChange={(e) => updateForm({ note: e.target.value })}
              className={
                "w-full rounded-xl border border-input bg-white px-3 py-2.5 text-sm " +
                "outline-none transition-colors placeholder:text-muted-foreground/60 " +
                "focus:border-forest-500 focus:ring-2 focus:ring-forest-100 " +
                "resize-none"
              }
            />
          </div>
        </FormSection>

        {/* ─── شاخص ذخیرهٔ پیش‌نویس ─── */}
        <div
          className="flex items-center justify-start gap-1.5 px-1 text-[11px] text-muted-foreground"
          aria-live="polite"
        >
          {saveState === "saving" && (
            <>
              <Loader2 size={12} className="animate-spin text-forest-600" />
              در حال ذخیرهٔ پیش‌نویس…
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check size={13} className="text-forest-600" strokeWidth={2.6} />
              پیش‌نویس ذخیره شد
            </>
          )}
          {saveState === "error" && (
            <>
              <TriangleAlert size={12} className="text-red-500" />
              ذخیرهٔ پیش‌نویس ناموفق بود؛ با تغییر بعدی دوباره تلاش می‌کنیم
            </>
          )}
        </div>

        {/* ─── بنر خطا (400/403/شبکه) — پیام فارسی بک‌اند ─── */}
        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
            <TriangleAlert size={15} className="mt-0.5 shrink-0 text-red-500" />
            <span className="text-xs font-bold leading-5 text-red-700">
              {error}
            </span>
          </div>
        )}

        {/* ─── دکمه‌های پایانی — سبز (ثبت) + سفید (پیش‌نویس) ─── */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className={
              "flex h-12 items-center justify-center gap-2 rounded-2xl text-[13px] font-extrabold text-white transition-transform duration-150 active:scale-[0.98] " +
              (canSubmit && !submitting
                ? "bg-forest-800 hover:bg-forest-900"
                : "cursor-not-allowed bg-forest-800/40")
            }
          >
            {submitting ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Plus size={17} strokeWidth={2.6} />
            )}
            {submitting ? "در حال ثبت…" : "ثبت درخواست و ادامه"}
          </button>
          <button
            type="button"
            onClick={() => void doSaveDraft(true)}
            className="h-12 rounded-2xl border border-border bg-white text-[13px] font-extrabold text-forest-900 transition-colors hover:bg-muted"
          >
            ذخیره در پیش‌نویس
          </button>
        </div>
      </form>
    </main>
  );
}
