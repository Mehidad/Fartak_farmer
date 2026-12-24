import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Droplets,
  FileText,
  FlaskConical,
  Leaf,
  Loader2,
  Pencil,
  Plus,
  Sprout,
  Tractor,
  TriangleAlert,
  Truck,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  ApiError,
  createSupplyRequest,
  getFarmerRequestState,
  getFarmerSummary,
  getLookups,
  getSupplyRequest,
  getWheatVarieties,
  saveDraft,
  submitExisting,
  updateFarmerProfile,
  type FarmerSummary,
  type LookupOption,
  type SupplyRequestDetail,
  type SupplyRequestPayload,
  type Variety,
} from "@/lib/supply";
import FarmLocationPicker, {
  FARM_LOCATION_ERROR_TEXT,
  validateFarmLocation,
} from "./FarmLocationPicker";

/* ══════════════════════════════════════════════════════════════
   RequestFormPage — فرم درخواست نهاده (جریان تک‌درخواستی)

   چرخهٔ فرم:
   ۱) mount → به‌صورت موازی: summary + ۶ دامنهٔ lookup + رقم‌ها +
      وضعیت تک‌درخواستی کشاورز (getFarmerRequestState):
        - درخواست ثبت‌شدهٔ فعال → phase=blocked (درخواست جدید ممنوع)
        - پیش‌نویس باز        → ادامهٔ همان (id + فرم از detail)
        - هیچ‌کدام            → POST {isDraft:true} پیش‌نویس تازه
   ۲) هر تغییر فیلد → ۱.۵ ثانیه debounce → PUT draft با بدنهٔ کامل +
      شاخص «در حال ذخیره / ذخیره شد» یعنی وسطِ پر کردن ول کند یا نت
      قطع شود، بعداً ادامه می‌دهد
   ۳) اطلاعات هویتی دیگر در payload درخواست نیست (بریف تازهٔ بک‌اند):
      کارت ۱ فقط‌خواندنی از GET farmers/me/summary خوانده می‌شود و با
      دیالوگ «ویرایش مشخصات هویتی» از PUT farmers/me/profile به‌روز
      می‌شود؛ موبایل شمارهٔ ورود است و قابل تغییر نیست
   ۴) دکمهٔ «ثبت درخواست و ادامه» تا کامل بودن پروفایل هویتی (نام +
      کد ملی معتبر) و اعتبارسنجی بقیهٔ کارت‌ها غیرفعال است؛
      با id → PUT draft + POST submit، بدون id → POST یک‌جا
   ۵) بعد از موفقیت، App با trackingCode واقعی صفحهٔ موفقیت را باز
      می‌کند
   ۶) گام ۱۲ — قرارداد تازهٔ بک‌اند: isDraft صریح (true پیش‌نویس /
      false ثبت نهایی)، specializationLookupIds و lookupId های تکی
      «عدد»، نگاشت خودکار نیاز←تخصص (بذر/کود/سم/سوخت) و نمایش عین
      پیام خام خطای API

   ══════════════════════════════════════════════════════════════ */

/* همهٔ فیلدهای قابل ویرایش فرم؛ id های کامبو به‌صورت رشتهٔ «"" | "9101"»
   نگه داشته می‌شوند تا با value خود <select> مستقیم جور باشند */
type FormState = {
  /* کارت ۱ — اطلاعات هویتی در فرم و payload نیست؛ فقط‌خواندنی از
     پروفایل + دیالوگ ویرایش مشخصات (ProfileEditDialog پایین) */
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
  needs: string[];
  note: string;
  // کارت ۵ — تخصص موردنیاز (مچ‌کردن کارشناس؛ اجباری، حداکثر ۵، بدون تکرار)
  specializations: string[];
  // کارت ۶ — مکان مزرعه (اختیاری) — متن خام دو ورودی؛ خالی بودن هر دو یعنی ثبت نشده
  latitude: string;
  longitude: string;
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
  specializations: [],
  latitude: "",
  longitude: "",
};

/* دامنه‌های lookup — دقیقاً مطابق بریف بک‌اند */
const DOMAINS = {
  ownership: "land_ownership",
  soil: "soil_test_status",
  waterSource: "water_source",
  waterAccess: "water_access",
  irrigation: "irrigation_type",
  needs: "supply_need_type",
  specialization: "expert_specialization", // گام ۱۱ — تخصص موردنیاز کارشناس
} as const;

const MAX_NEEDS = 8; // سقف انتخاب نیازها
const MAX_SPECIALIZATIONS = 5; // سقف انتخاب تخصص — بریف گام ۱۱ (TooManySpecializations)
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

/* ─── آیکون هر تخصص بر اساس کد lookup (گام ۱۱)؛ ناشناخته‌ها آیکون کارشناس ───
   کد فقط برای انتخاب آیکون استفاده می‌شود؛ هرگز id را hardcode نمی‌کنیم */
const SPEC_ICONS: Record<string, LucideIcon> = {
  pest_disease_control: Bug, // آفات و بیماری‌های گیاهی
  soil_fertilizer: FlaskConical, // خاک و تغذیه (کود)
  irrigation: Droplets, // آبیاری
  agronomy: Sprout, // زراعت
};
const SPEC_FALLBACK_ICON = Users;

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

/* ─── ارقام فارسی/عربی → لاتین؛ برای کد ملی و موبایل لازم است ─── */
function normalizeDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/* کد ملی ۱۰ رقم با رقم کنترل معتبر — همان قاعدهٔ بک‌اند؛ اگر فرانت
   همین را چک کند کاربر پیام آنی می‌گیرد، نه ۴۰۰ بعد از ارسال.
   ده رقم یکسان هم طبق استاندارد نامعتبر است */
export function nationalIdOk(raw: string): boolean {
  const v = normalizeDigits(raw).trim();
  if (!/^\d{10}$/.test(v) || /^(\d)\1{9}$/.test(v)) return false;
  const sum = [...v.slice(0, 9)].reduce(
    (acc, d, i) => acc + Number(d) * (10 - i),
    0,
  );
  const rem = sum % 11;
  return rem < 2 ? Number(v[9]) === rem : Number(v[9]) === 11 - rem;
}

/* ─── گام ۱۲ — نگاشت رسمی نیاز ← تخصص (بریف تازهٔ بک‌اند) ───
   «بذر» → 11005 (بذر و رقم)؛ «کود» → 11002؛ «سم و آفت‌کش» → 11001 یا
   11009؛ «سوخت» → 11006. انتخاب باید با نیاز واقعی کشاورز هم‌معنا
   باشد. id ها فقط وقتی استفاده می‌شوند که واقعاً در فهرست lookups
   حاضر باشند؛ در غیر این صورت تطبیق عنوانی انجام می‌شود */
const NEED_CODE_TO_SPEC_IDS: Record<string, number[]> = {
  seed: [11005],
  fertilizer: [11002],
  pesticide: [11001, 11009],
  fuel: [11006],
};

/* تطبیق عنوانی پشتیبان — وقتی کد نیاز ناشناخته است یا هیچ‌کدام از
   id های اعلامی در فهرست تخصص‌ها حاضر نیست */
const NEED_SPEC_TITLE_RULES: { needRe: RegExp; specRe: RegExp }[] = [
  { needRe: /بذر/, specRe: /بذر/ },
  { needRe: /کود|تغذیه/, specRe: /کود|تغذیه/ },
  { needRe: /سم|آفت|محافظت/, specRe: /سم|آفت|محافظت/ },
  { needRe: /سوخت/, specRe: /سوخت/ },
];

/* تخصص پیشنهادی برای یک نیاز — اول مسیر رسمی (کد نیاز → id اعلامی
   بک‌اند، به شرط حضور در فهرست) و بعد مسیر عنوانی */
function mappedSpecIdForNeed(
  needId: string,
  needList: LookupOption[],
  specList: LookupOption[],
): string | null {
  const need = needList.find((n) => String(n.id) === needId);
  if (!need) return null;
  const official = NEED_CODE_TO_SPEC_IDS[need.code];
  if (official) {
    const hit = official.find((v) =>
      specList.some((s) => String(s.id) === String(v)),
    );
    if (hit != null) return String(hit);
  }
  const rule = NEED_SPEC_TITLE_RULES.find((r) => r.needRe.test(need.title));
  if (rule) {
    const hit = specList.find((s) => rule.specRe.test(s.title));
    if (hit) return String(hit.id);
  }
  return null;
}

/* هم‌گام‌سازی تخصص‌ها با نیازها (گام ۱۲):
   - تخصص‌های «دستی» (کلیک مستقیم کاربر یا برگشته از پیش‌نویس) همیشه
     می‌مانند؛
   - تخصص پیشنهادی هر نیاز انتخاب‌شده اضافه می‌شود (سقف ۵) و با حذفِ
     نیاز، پیشنهادِ آن هم برداشته می‌شود؛
   - تخصصی که کاربر خودش حذف کرده (veto) دیگر خودکار برنمی‌گردد */
function syncSpecsWithNeeds(
  needs: string[],
  prevSpecs: string[],
  manual: ReadonlySet<string>,
  veto: ReadonlySet<string>,
  needList: LookupOption[],
  specList: LookupOption[],
): string[] {
  const auto: string[] = [];
  for (const needId of needs) {
    const specId = mappedSpecIdForNeed(needId, needList, specList);
    if (specId && !veto.has(specId) && !auto.includes(specId))
      auto.push(specId);
  }
  const next: string[] = [];
  for (const s of prevSpecs) {
    if (manual.has(s) || auto.includes(s)) next.push(s);
  }
  for (const a of auto) {
    if (next.length >= MAX_SPECIALIZATIONS) break;
    if (!next.includes(a)) next.push(a);
  }
  return next.slice(0, MAX_SPECIALIZATIONS);
}

/* بدنهٔ کامل payload از وضعیت فعلی فرم — گام ۱۲ عین «نمونهٔ payload
   درست» بک‌اند: lookupId های تکی و specializationLookupIds «عدد»،
   needLookupIds رشته؛ هویتی در payload نیست و مختصات نامعتبر هرگز
   ارسال نمی‌شود */
function buildPayload(form: FormState): SupplyRequestPayload {
  const location = validateFarmLocation(form.latitude, form.longitude);
  const numOrNull = (v: string): number | null => {
    if (v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    totalAreaHectares: parseFaNumber(form.totalArea) ?? 0,
    wheatAreaHectares: parseFaNumber(form.wheatArea) ?? 0,
    landOwnershipLookupId: numOrNull(form.ownershipId),
    varietyId: numOrNull(form.varietyId),
    landAddress: form.landAddress.trim() || null,
    soilTestStatusLookupId: numOrNull(form.soilTest),
    waterSourceLookupId: numOrNull(form.waterSource),
    waterAccessLookupId: numOrNull(form.waterAccess),
    irrigationTypeLookupId: numOrNull(form.irrigation),
    needLookupIds: form.needs,
    extraNote: form.note.trim() || null,
    specializationLookupIds: form.specializations
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n)),
    latitude: location.coords?.lat ?? null,
    longitude: location.coords?.lon ?? null,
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
    needs: d.needs.map((n) => String(n.lookupId)),
    note: d.extraNote ?? "",
    /* گام ۱۱ — تخصص‌ها و مختصات از جزئیات پیش‌نویس برمی‌گردند */
    specializations: (d.specializations ?? []).map((s) => String(s.lookupId)),
    latitude: d.latitude != null ? String(d.latitude) : "",
    longitude: d.longitude != null ? String(d.longitude) : "",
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

/* ─── فیلد فقط‌خواندنی کارت ۱ — مقدار از پروفایل کشاورز می‌آید ─── */
function IdentityField({
  label,
  value,
  ltr,
  hint,
}: {
  label: string;
  value: string;
  ltr?: boolean;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={labelClass}>{label}</span>
      <input
        type="text"
        readOnly
        dir={ltr ? "ltr" : undefined}
        value={value}
        className={readonlyClass + (ltr ? " text-right" : "")}
      />
      {hint && (
        <span className="text-[10px] leading-4 text-muted-foreground">
          {hint}
        </span>
      )}
    </label>
  );
}

/* ─── دیالوگ ویرایش مشخصات هویتی — PUT /farmers/me/profile ───
   موبایل نمایش داده می‌شود ولی قابل ویرایش نیست (شمارهٔ ورود است).
   فقط فیلدهایی که فرانت می‌تواند از summary پیش‌پر کند ارسال
   می‌شوند؛ فیلدهای regionId/address از قابلیت PUT فعلاً دست‌نخورده
   می‌مانند چون منبعی برای پیش‌پر کردنشان نداریم و طبق قرارداد مقدار
   تهی یعنی «پاک شدن» — ارسال تهیِ ناخواسته یعنی از بین بردن داده */
function ProfileEditDialog({
  summary,
  onClose,
  onSaved,
}: {
  summary: FarmerSummary;
  onClose: () => void;
  onSaved: (updated: FarmerSummary) => void;
}) {
  const [fullName, setFullName] = useState(summary.fullName ?? "");
  const [nationalId, setNationalId] = useState(summary.nationalId ?? "");
  const [village, setVillage] = useState(summary.village ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fullNameError =
    fullName.trim() === "" ? "نام و نام خانوادگی را وارد کنید" : null;
  const nationalIdError =
    nationalId.trim() === "" || nationalIdOk(nationalId)
      ? null
      : "کد ملی باید ۱۰ رقم با رقم کنترل معتبر باشد";

  const canSave = !saving && !fullNameError && !nationalIdError;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateFarmerProfile({
        fullName: fullName.trim(),
        nationalId: normalizeDigits(nationalId).trim(),
        village: village.trim(), // تهی = پاک شدن روستا (طبق قرارداد)
      });
      onSaved(updated); // پاسخ، همان summary به‌روز است
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "ارتباط با سرور برقرار نشد؛ لطفاً اتصال اینترنت را بررسی کنید.",
      );
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={saving ? undefined : onClose}
    >
      <div
        className="w-full max-w-[420px] rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-forest-800">
            ویرایش مشخصات هویتی
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="بستن"
            className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
          >
            <X size={16} />
          </button>
        </div>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          این مشخصات متعلق به حساب شماست و در همهٔ درخواست‌ها استفاده می‌شود
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>نام و نام خانوادگی</span>
            <input
              type="text"
              placeholder="مثلا علی محمدی"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass}
            />
            {fullNameError && (
              <span className="text-[11px] font-bold text-red-600">
                {fullNameError}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>کد ملی</span>
            <input
              type="text"
              dir="ltr"
              inputMode="numeric"
              placeholder="۱۰ رقم"
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              className={inputClass + " text-right"}
            />
            {nationalIdError && (
              <span className="text-[11px] font-bold text-red-600">
                {nationalIdError}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>روستا</span>
            <input
              type="text"
              placeholder="مثلا دهنو"
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              className={inputClass}
            />
            <span className="text-[10px] leading-4 text-muted-foreground">
              خالی گذاشتن یعنی پاک شدن روستا
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>شمارهٔ موبایل</span>
            <input
              type="text"
              readOnly
              dir="ltr"
              value={summary.phone || "—"}
              className={readonlyClass + " text-right"}
            />
            <span className="text-[10px] leading-4 text-muted-foreground">
              شمارهٔ موبایل، شمارهٔ ورود شماست و قابل تغییر نیست
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>منطقه</span>
            <input
              type="text"
              readOnly
              value={summary.regionName || "ثبت نشده"}
              className={readonlyClass}
            />
            <span className="text-[10px] leading-4 text-muted-foreground">
              ویرایش منطقه فعلاً در دسترس نیست
            </span>
          </label>
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
            <TriangleAlert size={15} className="mt-0.5 shrink-0 text-red-500" />
            <span className="text-xs font-bold leading-5 text-red-700">
              {error}
            </span>
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!canSave}
            className={
              "flex h-12 items-center justify-center gap-2 rounded-2xl text-[13px] font-extrabold text-white transition-transform duration-150 active:scale-[0.98] " +
              (canSave
                ? "bg-forest-800 hover:bg-forest-900"
                : "cursor-not-allowed bg-forest-800/40")
            }
          >
            {saving && <Loader2 size={16} className="animate-spin" />}
            {saving ? "در حال ذخیره…" : "ذخیره"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-12 rounded-2xl border border-border bg-white text-[13px] font-extrabold text-forest-900 transition-colors hover:bg-muted"
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════ خود صفحهٔ فرم ═══════════════════ */
type RequestFormPageProps = {
  onBack: () => void;
  /* بعد از ثبت موفق: App با کد رهگیری واقعیِ بک‌اند صفحهٔ موفقیت را باز
     می‌کند؛ گام ۱۱: assignedExpertUserId هم پاس می‌شود (null = بدون کارشناس) */
  onSubmitted: (
    trackingCode: string,
    assignedExpertUserId: string | null,
  ) => void;
  /* صفحهٔ «پیگیری درخواست» — وقتی درخواست فعال دیگری وجود دارد نشان داده می‌شود */
  onOpenTracking: () => void;
  /* اختیاری — id یک پیش‌نویس مشخص؛ بدون آن: تازه‌ترین پیش‌نویس باز ادامه
     می‌یابد، و اگر درخواست ثبت‌شدهٔ فعال وجود داشته باشد فرم قفل می‌شود */
  draftId?: string | null;
};

/* اطلاعات کارت قفلِ فرم — وقتی درخواست فعال دیگری سر راه است */
type BlockedInfo = {
  trackingCode: string;
  statusTitle: string | null;
  submitted: boolean;
};

export default function RequestFormPage({
  onBack,
  onSubmitted,
  onOpenTracking,
  draftId = null,
}: RequestFormPageProps) {
  /* ── فاز لود اولیه: loading → ready | blocked | loadError ──
     blocked یعنی «درخواست فعال دیگری داری و فرم باز نمی‌شود» */
  const [phase, setPhase] = useState<
    "loading" | "ready" | "blocked" | "loadError"
  >("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [blockInfo, setBlockInfo] = useState<BlockedInfo | null>(null);

  /* ── داده‌های بک‌اند ── */
  const [summary, setSummary] = useState<FarmerSummary | null>(null);
  const [ownership, setOwnership] = useState<LookupOption[]>([]);
  const [soilTests, setSoilTests] = useState<LookupOption[]>([]);
  const [waterSources, setWaterSources] = useState<LookupOption[]>([]);
  const [waterAccesses, setWaterAccesses] = useState<LookupOption[]>([]);
  const [irrigations, setIrrigations] = useState<LookupOption[]>([]);
  const [needOptions, setNeedOptions] = useState<LookupOption[]>([]);
  /* چیپ‌های «تخصص موردنیاز» — از lookups?domain=expert_specialization */
  const [specOptions, setSpecOptions] = useState<LookupOption[]>([]);
  const [varieties, setVarieties] = useState<Variety[]>([]);
  const [requestId, setRequestId] = useState<string | null>(null);
  /* دیالوگ ویرایش مشخصات هویتی (کارت ۱) */
  const [profileOpen, setProfileOpen] = useState(false);

  /* ── وضعیت فرم و ذخیره‌سازی ── */
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saveState, setSaveState] = useState<
    "none" | "saving" | "saved" | "error"
  >("none");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* گام ۱۱ — رفتار خطاها: هایلایت بخش‌ها + قفل فقط‌خواندنی */
  const [specHighlight, setSpecHighlight] = useState(false);
  const [locationHighlight, setLocationHighlight] = useState(false);
  /* گام ۱۲ — عین پیام خام API زیر بخش خطاخورده (به‌جای متن ساختهٔ فرم) */
  const [specErrorNote, setSpecErrorNote] = useState<string | null>(null);
  const [locationErrorNote, setLocationErrorNote] = useState<string | null>(null);
  /* AlreadySubmitted → فرم فقط‌خواندنی می‌شود (fieldset disabled) */
  const [locked, setLocked] = useState(false);
  /* گام ۱۲ — تخصص‌های «دستی»: کلیک مستقیم کاربر یا برگشته از پیش‌نویس؛
     این‌ها با تغییر نیازها حذف نمی‌شوند. veto: تخصصی که کاربر خودش حذف
     کرده و نباید دوباره به‌صورت خودکار انتخاب شود */
  const manualSpecsRef = useRef<Set<string>>(new Set());
  const vetoSpecsRef = useRef<Set<string>>(new Set());
  const specRef = useRef<HTMLDivElement | null>(null);
  const locationRef = useRef<HTMLDivElement | null>(null);

  /* رفرش‌های داخل async ها همیشه آخرین مقدار را ببینند */
  const formRef = useRef(form);
  formRef.current = form;
  const requestIdRef = useRef(requestId);
  requestIdRef.current = requestId;

  /* اولین setForm بعد از prefill نباید autosave بزند */
  const suppressSave = useRef(true);

  /* ── ذخیرهٔ پیش‌نویس (خودکار و دستی) ── */
  const doSaveDraft = async (manual: boolean) => {
    const id = requestIdRef.current;
    if (!id) return;
    setSaveState("saving");
    try {
      await saveDraft(id, buildPayload(formRef.current));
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
          waterAccessRes, irrigationRes, needsRes, specRes, varietiesRes, state] =
          await Promise.all([
            getFarmerSummary(),
            getLookups(DOMAINS.ownership),
            getLookups(DOMAINS.soil),
            getLookups(DOMAINS.waterSource),
            getLookups(DOMAINS.waterAccess),
            getLookups(DOMAINS.irrigation),
            getLookups(DOMAINS.needs),
            getLookups(DOMAINS.specialization),
            getWheatVarieties(),
            /* اگر با draftId مشخص آمده‌ایم، وضعیت عمومی لازم نیست؛
               در غیر این صورت وضعیت «تک‌درخواستی» کشاورز را می‌گیریم */
            draftId != null
              ? Promise.resolve(null)
              : getFarmerRequestState().catch(() => null),
          ]);
        if (!alive) return;

        setSummary(summaryRes);
        setOwnership(sortLookups(ownershipRes));
        setSoilTests(sortLookups(soilRes));
        setWaterSources(sortLookups(waterSourceRes));
        setWaterAccesses(sortLookups(waterAccessRes));
        setIrrigations(sortLookups(irrigationRes));
        setNeedOptions(sortLookups(needsRes));
        setSpecOptions(sortLookups(specRes));
        setVarieties(varietiesRes);

        if (draftId != null) {
          /* ادامهٔ یک پیش‌نویس مشخص — اگر بین‌راه ثبت/لغو شده باشد
             دیگر قابل ویرایش نیست و صفحه قفل می‌شود */
          const detail = await getSupplyRequest(draftId);
          if (!alive) return;
          if (detail.statusCode !== "draft") {
            setBlockInfo({
              trackingCode: detail.trackingCode,
              statusTitle: null,
              submitted:
                detail.statusCode === "submitted" ||
                detail.statusCode === "assigned",
            });
            setPhase("blocked");
            return;
          }
          setRequestId(detail.id);
          const restored = detailToForm(detail);
          /* برگشتی‌های پیش‌نویس «دستی» حساب می‌شوند تا با تغییر
             نیازها حذف نشوند (گام ۱۲) */
          manualSpecsRef.current = new Set(restored.specializations);
          vetoSpecsRef.current = new Set();
          setForm(restored);
        } else if (state?.activeSubmitted) {
          /* قانون تک‌درخواستی: درخواست ثبت‌شدهٔ فعال دارید →
             درخواست جدید ممنوع؛ فقط پیگیری */
          setBlockInfo({
            trackingCode: state.activeSubmitted.trackingCode,
            statusTitle: state.activeSubmitted.statusTitle,
            submitted: true,
          });
          setPhase("blocked");
          return;
        } else if (state?.openDraft) {
          /* ادامهٔ پیش‌نویس نیمه‌کاره — همان درخواستِ خودش */
          const detail = await getSupplyRequest(state.openDraft.id);
          if (!alive) return;
          if (detail.statusCode !== "draft") {
            setBlockInfo({
              trackingCode: detail.trackingCode,
              statusTitle: null,
              submitted:
                detail.statusCode === "submitted" ||
                detail.statusCode === "assigned",
            });
            setPhase("blocked");
            return;
          }
          setRequestId(detail.id);
          const restored = detailToForm(detail);
          /* برگشتی‌های پیش‌نویس «دستی» حساب می‌شوند تا با تغییر
             نیازها حذف نشوند (گام ۱۲) */
          manualSpecsRef.current = new Set(restored.specializations);
          vetoSpecsRef.current = new Set();
          setForm(restored);
        } else {
          /* هیچ درخواست فعالی نیست: پیش‌نویس تازه می‌سازیم تا id داشته باشیم */
          const created = await createSupplyRequest(true);
          if (!alive) return;
          setRequestId(created.id);
          manualSpecsRef.current = new Set();
          vetoSpecsRef.current = new Set();
          setForm(EMPTY_FORM);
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
    if (phase !== "ready" || !requestId || locked) return;
    if (suppressSave.current) {
      suppressSave.current = false;
      return;
    }
    const t = window.setTimeout(() => {
      void doSaveDraft(false);
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, phase, requestId, locked]);

  /* ── تغییر یک فیلد متنی/کشویی ── */
  const updateForm = (patch: Partial<FormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setSaveState("saving"); // بلافاصله شاخص «در حال ذخیره» می‌شود
  };

  /* ── کلیک روی نیازها: تیک زدن/برداشتن با سقف ۸ ──
     حتماً functional update — اگر دو کلیک پشت‌سرهم در یک تیک
     برسند، خواندن form از closure باعث گم‌شدن یکی از انتخاب‌ها می‌شد */
  const toggleNeed = (id: string) => {
    setForm((prev) => {
      const has = prev.needs.includes(id);
      if (!has && prev.needs.length >= MAX_NEEDS) return prev; // سقف انتخاب
      const nextNeeds = has
        ? prev.needs.filter((n) => n !== id)
        : [...prev.needs, id];
      /* گام ۱۲ — تخصص‌ها هم‌معنا با نیازها می‌مانند: پیشنهادهای خودکار
         اضافه/حذف می‌شوند؛ انتخاب‌های دستی کاربر دست‌نخورده می‌مانند */
      const nextSpecs = syncSpecsWithNeeds(
        nextNeeds,
        prev.specializations,
        manualSpecsRef.current,
        vetoSpecsRef.current,
        needOptions,
        specOptions,
      );
      return { ...prev, needs: nextNeeds, specializations: nextSpecs };
    });
    setSaveState("saving"); // بلافاصله شاخص «در حال ذخیره» می‌شود
  };
  /* ── کلیک روی چیپ‌های تخصص موردنیاز — سقف ۵ و بدون تکرار (گام ۱۱) ──
     DuplicateSpecialization/TooManySpecializations با این دو شرط
     سمت کلاینت رخ نمی‌دهد (بریف بند ۶).
     گام ۱۲: انتخاب/حذفِ دستی ثبت می‌شود تا هم‌گام‌سازی با نیازها
     انتخابِ صریح کاربر را پاک نکند */
  const toggleSpec = (id: string) => {
    setSpecHighlight(false); // هایلایت خطای قبلی با اولین تغییر پاک می‌شود
    setSpecErrorNote(null);
    setForm((prev) => {
      const has = prev.specializations.includes(id); // تکرار ممنوع
      if (!has) {
        if (prev.specializations.length >= MAX_SPECIALIZATIONS)
          return prev; // سقف ۵ انتخاب
        /* انتخاب دستی کاربر — با تغییر نیازها حذف نمی‌شود */
        manualSpecsRef.current.add(id);
        vetoSpecsRef.current.delete(id);
        return {
          ...prev,
          specializations: [...prev.specializations, id],
        };
      }
      /* حذف دستی — دیگر به‌صورت خودکار برنمی‌گردد */
      manualSpecsRef.current.delete(id);
      vetoSpecsRef.current.add(id);
      return {
        ...prev,
        specializations: prev.specializations.filter((s) => s !== id),
      };
    });
    setSaveState("saving");
  };
  /* ── تغییر مختصات مزرعه از پیکر (نقشه/GPS/تایپ) ── */
  const handleLocationChange = (patch: {
    latitude?: string;
    longitude?: string;
  }) => {
    setLocationHighlight(false);
    setLocationErrorNote(null);
    updateForm(patch);
  };
  /* ── رفرش فهرست تخصص‌ها — برای خطای InvalidSpecialization:
     ممکن است lookup ها سمت بک‌اند تغییر کرده باشند؛ فهرست تازه
     می‌آید و انتخاب‌های نامعتبر هرس می‌شوند ── */
  const refreshSpecializations = async () => {
    try {
      const list = sortLookups(await getLookups(DOMAINS.specialization));
      setSpecOptions(list);
      setForm((prev) => {
        const valid = new Set(list.map((o) => String(o.id)));
        const next = prev.specializations.filter((id) => valid.has(id));
        return next.length === prev.specializations.length
          ? prev
          : { ...prev, specializations: next };
      });
    } catch {
      /* رفرش ناموفق — پیام اصلی بک‌اند همان بالا نمایش داده شده */
    }
  };

  /* ── اسکرول نرم به بخش خطاخورده ── */
  const scrollToSection = (ref: RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  /* ── اعتبارسنجی مکان مزرعه (اختیاری؛ یا هر دو پر یا هر دو خالی) ──
     گام ۱۱: خطاهای IncompleteLocation/InvalidLatitude/InvalidLongitude
     همین‌جا سمت کلاینت گرفتنه می‌شوند و متن فارسی زیر فیلدها می‌نشیند */
  const locationCheck = validateFarmLocation(form.latitude, form.longitude);
  const locationErrorText = locationCheck.errorCode
    ? FARM_LOCATION_ERROR_TEXT[locationCheck.errorCode]
    : null;

  /* ── اعتبارسنجی سمت کلاینت برای فعال‌شدن دکمهٔ ثبت ──
     پروفایل هویتی هم باید کامل باشد (نام + کد ملی) — چون هویت دیگر
     در payload درخواست نیست و فقط از پروفایل می‌آید.
     گام ۱۱: حداقل یک تخصص موردنیاز الزامی است (EmptySpecializations) */
  const total = parseFaNumber(form.totalArea);
  const wheat = parseFaNumber(form.wheatArea);
  const identityValid = Boolean(
    summary?.hasProfile &&
      summary?.fullName?.trim() &&
      summary?.nationalId?.trim(),
  );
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
      form.needs.length >= 1 &&
      form.specializations.length >= 1 &&
      form.specializations.length <= MAX_SPECIALIZATIONS &&
      locationCheck.errorCode === null &&
      identityValid,
    [total, wheat, form, identityValid, locationCheck],
  );

  /* ── ثبت نهایی: دو مسیر (با پیش‌نویس / بدون پیش‌نویس) ──
     گام ۱۱: پاسخ هر دو مسیر assignedExpertUserId دارد (null یعنی هنوز
     کارشناسی تخصیص نیافته) — به صفحهٔ موفقیت پاس داده می‌شود */
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit || submitting || locked) return;
    setSubmitting(true);
    setError(null);
    try {
      let code: string;
      let assignedExpertUserId: string | null = null;
      if (requestIdRef.current) {
        /* آخرین وضعیت فرم حتماً ذخیره شود، بعد ثبت نهایی پیش‌نویس */
        await saveDraft(
          requestIdRef.current,
          buildPayload(formRef.current),
        );
        const result = await submitExisting(requestIdRef.current);
        code = result.trackingCode;
        assignedExpertUserId = result.assignedExpertUserId ?? null;
      } else {
        /* بدون id: ثبت و submit همه‌چیز در یک call */
        const result = await createSupplyRequest(
          false,
          buildPayload(formRef.current),
        );
        code = result.trackingCode;
        assignedExpertUserId = result.assignedExpertUserId ?? null;
      }
      /* رفتن به صفحهٔ «ثبت موفق» با کد رهگیری واقعی + نتیجهٔ مچ‌کردن */
      onSubmitted(code, assignedExpertUserId);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message); // message فارسی بک‌اند — مستقیم نمایش
        /* ── گام ۱۱ بند ۶ — سوییچ روی code برای رفتار UI ── */
        switch (err.code) {
          case "SupplyRequest.EmptySpecializations":
          case "SupplyRequest.TooManySpecializations":
          case "SupplyRequest.DuplicateSpecialization":
            setSpecErrorNote(err.message); // عین پیام خام بک‌اند (گام ۱۲)
            setSpecHighlight(true);
            scrollToSection(specRef);
            break;
          case "SupplyRequest.InvalidSpecialization":
            /* فهرست lookup ها ممکن است سمت بک‌اند عوض شده باشد — رفرش */
            void refreshSpecializations();
            setSpecErrorNote(err.message); // عین پیام خام بک‌اند (گام ۱۲)
            setSpecHighlight(true);
            scrollToSection(specRef);
            break;
          case "SupplyRequest.IncompleteLocation":
          case "SupplyRequest.InvalidLatitude":
          case "SupplyRequest.InvalidLongitude":
            setLocationErrorNote(err.message); // عین پیام خام بک‌اند (گام ۱۲)
            setLocationHighlight(true);
            scrollToSection(locationRef);
            break;
          case "SupplyRequest.AlreadySubmitted":
            setLocked(true); // فرم فقط‌خواندنی می‌شود
            break;
          default:
            /* IncompleteForm / EmptyNeeds → منطق قبلی؛ پیام فارسی بالا نمایش داده شد */
            break;
        }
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

  /* ── فاز لود اولیه: اسپینر / خطا / قفلِ تک‌درخواستی ── */
  if (phase !== "ready") {
    if (phase === "blocked" && blockInfo) {
      /* فرم فقط وقتی قفل می‌شود که درخواست ثبت‌شدهٔ دیگری در جریان است
         یا پیش‌نویسِ مشخص‌شده بین‌راه ثبت/لغو شده — درخواست جدید ممنوع */
      return (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16">
          <span className="grid size-14 place-items-center rounded-full bg-forest-50">
            <FileText size={24} className="text-forest-600" />
          </span>
          <h2 className="text-base font-extrabold text-forest-950">
            درخواست جدید لازم نیست
          </h2>
          <p className="max-w-[300px] text-center text-xs leading-6 text-muted-foreground">
            {blockInfo.submitted
              ? "شما یک درخواست ثبت‌شدهٔ فعال دارید؛ تا بررسی و اعلام نتیجه، ساخت درخواست جدید ممکن نیست."
              : "این درخواست دیگر قابل ویرایش نیست."}
          </p>
          <div className="mt-1 rounded-2xl bg-gold-50 px-5 py-3 text-center">
            <p className="text-[11px] text-muted-foreground">کد رهگیری</p>
            <p
              dir="ltr"
              className="mt-0.5 text-base font-extrabold tracking-wide text-forest-900"
            >
              {blockInfo.trackingCode}
            </p>
            {blockInfo.statusTitle && (
              <p className="mt-1 text-[11px] font-bold text-forest-700">
                وضعیت: {blockInfo.statusTitle}
              </p>
            )}
          </div>
          {blockInfo.submitted && (
            <button
              type="button"
              onClick={onOpenTracking}
              className="mt-2 flex h-12 w-full max-w-[300px] items-center justify-center gap-2 rounded-2xl bg-forest-800 text-[13px] font-extrabold text-white transition-colors hover:bg-forest-900"
            >
              مشاهدهٔ وضعیت درخواست
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="h-11 w-full max-w-[300px] rounded-2xl border border-border bg-white text-[13px] font-extrabold text-forest-900 transition-colors hover:bg-muted"
          >
            بازگشت
          </button>
        </main>
      );
    }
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

  /* کارت ۱ فقط‌خواندنی است و از پروفایل می‌آید؛ کامل نبودن پروفایل
     با بنر داخل کارت + دیالوگ «ویرایش مشخصات هویتی» مدیریت می‌شود */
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
            {/* در RTL «برگشت» یعنی فلش رو به راست */}
            <ChevronRight size={13} strokeWidth={2.6} />
            بازگشت به خانه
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
        {/* کارت ۱ — اطلاعات هویتی (فقط‌خواندنی از پروفایل + دیالوگ ویرایش) */}
        <FormSection
          num="۱"
          title="اطلاعات هویتی"
          desc="از پروفایل شما خوانده می‌شود؛ برای تغییر از دکمهٔ ویرایش استفاده کنید"
        >
          {!identityValid && (
            <div className="flex items-start gap-2 rounded-xl border border-gold-400 bg-gold-50 px-3 py-2.5">
              <TriangleAlert
                size={14}
                className="mt-0.5 shrink-0 text-gold-600"
              />
              <p className="text-[11px] font-bold leading-5 text-gold-600">
                نام و کد ملی شما هنوز کامل ثبت نشده است؛ برای ادامهٔ ثبت
                درخواست، مشخصات هویتی را کامل کنید.
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <IdentityField
              label="نام و نام خانوادگی"
              value={summary?.fullName || "ثبت نشده"}
            />
            <IdentityField
              label="کد ملی"
              value={summary?.nationalId || "ثبت نشده"}
              ltr
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <IdentityField
              label="شمارهٔ موبایل"
              value={summary?.phone || "ثبت نشده"}
              ltr
              hint="شمارهٔ ورود؛ قابل تغییر نیست"
            />
            <IdentityField
              label="منطقه / روستا"
              value={regionText || "ثبت نشده"}
            />
          </div>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-forest-300 bg-forest-50 text-[13px] font-extrabold text-forest-800 transition-colors hover:bg-forest-100"
          >
            <Pencil size={15} strokeWidth={2.4} />
            ویرایش مشخصات هویتی
          </button>
        </FormSection>

        {/* گام ۱۱ — AlreadySubmitted: همهٔ کارت‌های دادهٔ درخواست داخل یک
            fieldset غیرفعال می‌شوند تا فرم فقط‌خواندنی شود؛ کارت ۱ (هویتی)
            بیرون fieldset است چون ویرایشش مستقل از درخواست است.
            display:contents یعنی fieldset در چیدمان فلکس دیده نمی‌شود */}
        <fieldset disabled={locked} className="contents">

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
            const id = String(option.id); // id lookup به‌صورت رشتهٔ استاندارد
            const selected = form.needs.includes(id);
            const disabled = form.needs.length >= MAX_NEEDS;
            const Icon = NEED_ICONS[option.code] ?? NEED_FALLBACK_ICON;
            return (
              <ItemRow
                key={id}
                icon={Icon}
                title={option.title}
                selected={selected}
                disabled={disabled}
                onClick={() => toggleNeed(id)}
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

        {/* کارت ۵ — تخصص موردنیاز (گام ۱۱؛ اجباری برای ثبت نهایی)
            هایلایت طلایی دور کارت با خطاهای Empty/InvalidSpecialization */}
        <div
          ref={specRef}
          className={
            specHighlight ? "rounded-2xl ring-2 ring-gold-400 ring-offset-2" : undefined
          }
        >
        <FormSection
          num="۵"
          title="تخصص موردنیاز"
          desc="برای معرفی کارشناس مناسب، تخصص‌های موردنیاز را انتخاب کنید"
        >
          <p className="text-[11px] leading-5 text-muted-foreground">
            حداقل یک تخصص الزامی است؛ حداکثر {MAX_SPECIALIZATIONS} مورد از
            فهرست زیر (بدون تکرار). تخصص‌های مرتبط با نیازهای انتخابی
            به‌صورت خودکار انتخاب می‌شوند و می‌توانید تغییرشان دهید
          </p>
          {specOptions.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">
              فهرست تخصص‌ها هنوز بارگذاری نشده است؛ چند لحظه صبر کنید یا صفحه
              را دوباره باز کنید.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {specOptions.map((option) => {
                const id = String(option.id);
                const selected = form.specializations.includes(id);
                const atCap =
                  form.specializations.length >= MAX_SPECIALIZATIONS;
                const Icon = SPEC_ICONS[option.code] ?? SPEC_FALLBACK_ICON;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleSpec(id)}
                    disabled={(atCap && !selected) || locked}
                    className={
                      "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors " +
                      (selected
                        ? "border-forest-500 bg-forest-50 text-forest-800"
                        : atCap
                          ? "cursor-not-allowed border-border bg-white text-foreground/35"
                          : "border-border bg-white text-foreground/75 hover:bg-muted/60")
                    }
                  >
                    <Icon
                      size={14}
                      strokeWidth={2.2}
                      className={
                        selected
                          ? "text-forest-700"
                          : "text-muted-foreground"
                      }
                    />
                    {option.title}
                    {selected && (
                      <Check
                        size={14}
                        strokeWidth={2.6}
                        className="text-forest-700"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <p
            className="text-[11px] font-bold text-forest-700"
            aria-live="polite"
          >
            {form.specializations.length > 0
              ? `انتخاب‌شده: ${form.specializations.length} از ${MAX_SPECIALIZATIONS}`
              : "هنوز تخصصی انتخاب نشده است"}
          </p>
          {specErrorNote && (
            /* گام ۱۲ — عین پیام خام API؛ هیچ متن ساخته‌ای اینجا نیست */
            <p className="text-[11px] font-bold leading-5 text-red-600">
              {specErrorNote}
            </p>
          )}
        </FormSection>
        </div>

        {/* کارت ۶ — مکان مزرعه (گام ۱۱؛ اختیاری اما مچ‌کردن را بهتر می‌کند) */}
        <div
          ref={locationRef}
          className={
            locationHighlight
              ? "rounded-2xl ring-2 ring-gold-400 ring-offset-2"
              : undefined
          }
        >
        <FormSection
          num="۶"
          title="مکان مزرعه"
          desc="اختیاری — اما پرکردن آن معرفی کارشناسِ نزدیک‌تر را بهتر می‌کند"
        >
          <FarmLocationPicker
            latRaw={form.latitude}
            lonRaw={form.longitude}
            disabled={locked}
            onChange={handleLocationChange}
          />
          {locationErrorText && (
            <p className="text-[11px] font-bold leading-5 text-red-600">
              {locationErrorText}
            </p>
          )}

          {locationErrorNote && (
            /* گام ۱۲ — عین پیام خام API برای خطاهای مختصات */
            <p className="text-[11px] font-bold leading-5 text-red-600">
              {locationErrorNote}
            </p>
          )}
        </FormSection>
        </div>
        </fieldset>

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

        {/* ─── AlreadySubmitted — فرم فقط‌خواندنی شد (گام ۱۱ بند ۶) ─── */}
        {locked && (
          <div className="flex items-start gap-2 rounded-2xl border border-gold-400 bg-gold-50 px-4 py-3">
            <TriangleAlert
              size={15}
              className="mt-0.5 shrink-0 text-gold-600"
            />
            <div className="flex-1">
              <p className="text-xs font-bold leading-5 text-gold-600">
                این درخواست پیش‌تر ثبت شده است و فقط‌خواندنی است.
              </p>
              <button
                type="button"
                onClick={onOpenTracking}
                className="mt-2 flex h-9 items-center rounded-xl bg-forest-800 px-4 text-[11px] font-extrabold text-white transition-colors hover:bg-forest-900"
              >
                مشاهدهٔ وضعیت درخواست
              </button>
            </div>
          </div>
        )}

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
            disabled={!canSubmit || submitting || locked}
            className={
              "flex h-12 items-center justify-center gap-2 rounded-2xl text-[13px] font-extrabold text-white transition-transform duration-150 active:scale-[0.98] " +
              (canSubmit && !submitting && !locked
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
            disabled={locked}
            className="h-12 rounded-2xl border border-border bg-white text-[13px] font-extrabold text-forest-900 transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            ذخیره در پیش‌نویس
          </button>
        </div>
      </form>

      {/* دیالوگ ویرایش مشخصات هویتی — نتیجه، همان summary به‌روز است */}
      {profileOpen && summary && (
        <ProfileEditDialog
          summary={summary}
          onClose={() => setProfileOpen(false)}
          onSaved={(updated) => {
            setSummary(updated);
            setProfileOpen(false);
          }}
        />
      )}
    </main>
  );
}
