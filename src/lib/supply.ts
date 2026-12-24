/* ══════════════════════════════════════════════════════════════
   supply.ts — گام ۱۰ (اتصال فرم درخواست نهاده به بک‌اند)

   همهٔ قراردادهای این فایل عیناً از بریف بک‌اند آمده و هیچ حدسی
   در کار نیست. endpoint ها:

     GET    /api/farmers/me/summary          اسنپ‌شات کشاورز (بخش ۱ فرم)
     GET    /api/lookups?domain=...          کامبوهای فرم (۶ دامنه)
     GET    /api/catalog/varieties?cropCode= رقم‌های گندم
     POST   /api/supply-requests             شروع فرم (isDraft:true) یا ثبت یک‌جا (isDraft:false + بدنهٔ کامل)
     PUT    /api/supply-requests/{id}/draft  ذخیرهٔ پیش‌نویس — همیشه با بدنهٔ کامل
     POST   /api/supply-requests/{id}/submit ثبت نهایی پیش‌نویسِ موجود
     GET    /api/supply-requests/my          فهرست درخواست‌های من (صفحه‌بندی)
     GET    /api/supply-requests/{id}        جزئیات برای ویرایش مجدد پیش‌نویس

   قواعد مدیریت خطا (طبق جدول بریف):
     400 → بدنه { code, message, details } — message فارسی است، مستقیم نمایش داده می‌شود
           و code (مثل SupplyRequest.EmptySpecializations) برای رفتار UI نگه داشته می‌شود
     401 → خود authFetch یک بار refresh و retry می‌کند؛ اگر باز 401 آمد پیام مناسب
     403 → نقش Farmer نیست → «دسترسی فقط برای کشاورز»
     500 → گاهی خطای FluentValidation با 500 برمی‌گردد → اگر message فارسی بود همان، وگرنه پیام عمومی

   گام ۱۱ — مچ‌کردن خودکار کارشناس (بریف تازهٔ بک‌اند، شاخهٔ feature/supply-requests):
     - GET /api/lookups?domain=expert_specialization → چیپ‌های «تخصص موردنیاز»
     - POST /supply-requests و PUT /{id}/draft → فیلدهای جدید specializationLookupIds
       (رشته؛ حداکثر ۵) و latitude/longitude (اختیاری؛ یا هر دو پر یا هر دو خالی)
     - پاسخ ثبت → assignedExpertUserId (null یعنی فعلاً کارشناسی تخصیص نیافته)
     - جزئیات → specializations + مختصات + assignedExpertFullName/assignedAtUtc/
       assignmentSourceCode/manual + assignmentNote ؛ وضعیت جدید «assigned»
     - همهٔ id ها رشته هستند؛ lookupId در پاسخ هم ممکن است عدد کوچک یا رشته بیاید —
       همیشه با String() نرمال می‌شود
  گام ۱۲ — قرارداد POST عوض شد (بریف تازهٔ بک‌اند؛ ریشهٔ باگ «هیچ
    کارشناسی یافت نمیشه»):
    - isDraft باید «صریح» در بدنه باشد: true پیش‌نویس، false ثبت نهایی
    - specializationLookupIds «عدد» است (نمونهٔ رسمی: [11005, 11001]) —
      ارسال رشته باعث می‌شد مچ‌کردن هیچ کارشناسی پیدا نکند
    - lookupId های تکی هم عدد هستند (نمونه: landOwnershipLookupId: 9101)
    - needLookupIds همچنان رشته (نمونه: ["9602", "9603"]) و اختیاری —
      جایگزین تخصص نیست
    - نگاشت معنایی نیاز ← تخصص: بذر→11005، کود→11002،
      سم و آفت‌کش→11001 یا 11009، سوخت→11006 (در فرم پیاده شده)
    - ارور خام API ({code, message}) عیناً نمایش داده می‌شود؛ متن نساز

   ══════════════════════════════════════════════════════════════ */

import { authFetch } from "./api";

/* ─────────── نوع‌های داده — عین پاسخ بک‌اند (camelCase) ─────────── */

export type LookupOption = {
  id: number;
  code: string;
  title: string;
  sortOrder: number;
};

export type Variety = { id: number; code: string; title: string };

export type FarmerSummary = {
  hasProfile: boolean;
  fullName: string | null;
  phone: string | null;
  nationalId: string | null;
  regionId: number | null;
  regionName: string | null;
  village: string | null;
};

/* بدنهٔ ثبت/ویرایش — بریف تازهٔ بک‌اند: فیلدهای هویتی (نام، کد ملی،
   موبایل، regionId) دیگر در payload درخواست پذیرفته نمی‌شوند؛ هویت
   فقط از پروفایل کشاورز می‌آید (GET me/summary، PUT me/profile)

   گام ۱۲ — عین «نمونهٔ payload درست» بک‌اند:
     lookupId های تکی و specializationLookupIds «عدد» هستند؛
     needLookupIds رشته می‌ماند؛ isDraft صریح در بدنهٔ POST/PUT */
export type SupplyRequestPayload = {
  totalAreaHectares: number;
  wheatAreaHectares: number;
  landOwnershipLookupId: number | null;
  varietyId: number | null; // «هنوز انتخاب نکردم» = null
  landAddress: string | null;
  soilTestStatusLookupId: number | null;
  waterSourceLookupId: number | null;
  waterAccessLookupId: number | null;
  irrigationTypeLookupId: number | null;
  /* هنوز رشته — عین نمونهٔ رسمی بک‌اند: ["9602", "9603"] */
  needLookupIds: string[];
  extraNote: string | null;
  /* گام ۱۲ — «عدد» (عین نمونهٔ رسمی: [11005, 11001])؛ ارسال رشته
     علت باگ «هیچ کارشناسی یافت نمیشه» بود؛ حداکثر ۵ و بدون تکرار */
  specializationLookupIds: number[];
  /* مکان مزرعه — اختیاری؛ یا هر دو پر یا هر دو null (IncompleteLocation)؛
     decimal با ۶ رقم اعشار (سمت فرانت round می‌کنیم) */
  latitude: number | null;
  longitude: number | null;
};

export type SupplyRequestCreated = {
  /* id های بک‌اند اسنووفلِیک‌اند و در فرانت به‌صورت رشته نگه داشته
     می‌شوند تا رقم‌های آخر در float64 جاوااسکریپت گرد نشوند (پایین را ببینید) */
  id: string;
  trackingCode: string;
  isDraft?: boolean;
  /* گام ۱۱: نتیجهٔ مچ‌کردن خودکار؛ تهی = فعلاً کارشناسی تخصیص نیافته
     (در ساخت پیش‌نویس هم ممکن است نیاید — اختیاری تایپ شده) */
  assignedExpertUserId?: string | null;
};

export type SubmitResult = {
  id: string;
  trackingCode: string;
  submittedAtUtc: string | null;
  assignedExpertUserId: string | null;
};

/* «assigned» = تخصیص‌یافته به کارشناس (وضعیت جدید بریف گام ۱۱) */
export type RequestStatus = "draft" | "submitted" | "assigned" | "canceled";

/* وضعیت‌هایی که یعنی «درخواست ثبت‌شدهٔ فعال در جریان است» */
export const ACTIVE_SUBMITTED_CODES: readonly RequestStatus[] = [
  "submitted",
  "assigned",
];
export const isActiveSubmitted = (code: RequestStatus): boolean =>
  ACTIVE_SUBMITTED_CODES.includes(code);

export type MyRequestItem = {
  id: string;
  trackingCode: string;
  statusLookupId: number;
  statusCode: RequestStatus;
  statusTitle: string;
  totalAreaHectares: number;
  wheatAreaHectares: number;
  needTitles: string[];
  createdAtUtc: string;
  submittedAtUtc: string | null;
};

export type MyRequestsPage = {
  totalCount: number;
  pageNumber: number;
  pageSize: number;
  items: MyRequestItem[];
};

export type SupplyRequestDetail = {
  id: string;
  trackingCode: string;
  statusCode: RequestStatus;
  farmerFullName: string | null;
  nationalId: string | null;
  mobile: string | null;
  regionId: number | null;
  regionName: string | null;
  totalAreaHectares: number;
  wheatAreaHectares: number;
  landOwnershipLookupId: number | null;
  landOwnershipTitle: string | null;
  varietyId: number | null;
  varietyTitle: string | null;
  landAddress: string | null;
  soilTestStatusLookupId: number | null;
  soilTestStatusTitle: string | null;
  waterSourceLookupId: number | null;
  waterSourceTitle: string | null;
  waterAccessLookupId: number | null;
  waterAccessTitle: string | null;
  irrigationTypeLookupId: number | null;
  irrigationTypeTitle: string | null;
  needs: { lookupId: number; code: string; title: string }[];
  extraNote: string | null;
  /* ─── گام ۱۱ — مچ‌کردن کارشناس (همهٔ null ها بدون کرش هندل می‌شوند) ─── */
  /* چیپ‌های «تخصص موردنیاز» — lookupId ممکن است رشته یا عدد بیاید */
  specializations: { lookupId: number | string; code: string; title: string }[] | null;
  latitude: number | null;
  longitude: number | null;
  /* کارت کارشناس تخصیص‌یافته — تهی یعنی هنوز تخصیص نیافته */
  assignedExpertUserId: string | null;
  assignedExpertFullName: string | null;
  assignedAtUtc: string | null;
  /* "auto" یا "manual" — manual یعنی ادمین دستی تخصیص داده */
  assignmentSourceCode: string | null;
  assignmentSourceTitle: string | null;
  /* یادداشت ادمین در تخصیص دستی — برای کشاورز نمایش داده می‌شود */
  assignmentNote: string | null;
  /* امتیاز مچ ۰ تا ۱۰۰ — داخلی؛ عمداً به کشاورز نشان داده نمی‌شود */
  assignmentScore: number | null;
};

/* ─────────── خطای API با پیام فارسی آماده برای نمایش ─────────── */

export class ApiError extends Error {
  status: number;
  /* کد بیزینسی بدنهٔ 400 (مثل SupplyRequest.EmptySpecializations) —
     برای سوییچ رفتار UI استفاده می‌شود؛ پیام فارسی خود Error.message است */
  code: string | null;
  constructor(status: number, message: string, code?: string | null) {
    super(message);
    this.status = status;
    this.code = code ?? null;
  }
}

/* تبدیل پاسخ‌های خطا به پیام قابل نمایش — گام ۱۲: «ارور خام API
   ({code, message}) را عیناً نشان بده؛ خودت متن ارور نساز».
   پس اگر بدنه message داشت همان عیناً (هر status ای)؛ اگر نداشت فقط
   وضعیت HTTP و کد خام — هیچ جمله‌ای ساخته نمی‌شود. code برای
   سوییچ رفتار UI (هایلایت/اسکرول/رفرش) نگه داشته می‌شود */
async function readError(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as
    | { code?: string; message?: string; details?: unknown }
    | null;

  const rawMessage =
    body?.message ||
    (body?.code ? `${body.code} — HTTP ${res.status}` : `HTTP ${res.status}`);

  throw new ApiError(res.status, rawMessage, body?.code ?? null);
}

/* ──────── گارد اسنووفلِیک — مهم‌ترین نکتهٔ این فایل ────────
   id درخواست‌ها در بک‌اند «long» است (اسنووفلِیک ‎۱۹ رقم). جاوااسکریپت
   فقط تا Number.MAX_SAFE_INTEGER (‎۹۰۰۷۱۹۹۲۵۴۷۴۰۹۹۱ ≈ ۱۶ رقم) عدد
   صحیح دقیق دارد؛ JSON.parse یک id عددی ‎۱۹ رقمی را به نزدیک‌ترین
   float گرد می‌کند و رقم‌های آخر عوض می‌شوند؛ مثلاً:
     1581279982175391673  ←  JS می‌بیند:  1581279982175391700
   بعد فرمت همان id گردشده را در URL می‌فرستد و بک‌اند جواب می‌دهد
   «درخواست نهاده با شناسه ... یافت نشد».
   راه‌حل سمت فرانت: قبل از JSON.parse، در «متن خام» پاسخ مقدار عددی
   ‎۱۶ رقم به بالاِ فیلد id را به رشته تبدیل می‌کنیم تا رقم‌ها عیناً
   حفظ شوند. اگر بک‌اند بعداً long را string سریال کند، این regex
   دیگر چیزی عوض نمی‌کند و همه‌چیز همچنان درست می‌ماند. */
function parseApiJson<T>(text: string): T {
  /* هر کلیدی که به «Id» ختم می‌شود (lookupId، assignedExpertUserId، …)
     و مقدار عددی ۱۶ رقم به بالا دارد → رشته می‌شود؛ کلید «id» هم مثل قبل */
  const safe = text
    .replace(/("id"\s*:\s*)(\d{16,})/g, '$1"$2"')
    .replace(/("[A-Za-z]+Id"\s*:\s*)(\d{16,})/g, '$1"$2"');
  return JSON.parse(safe) as T;
}

/* مقایسهٔ دو id اسنووفلِیک به‌صورت رشته‌ای؛ اول طول بعد ترتیب —
   معادل مقایسهٔ عددیِ دقیق بدون از دست رفتن دقت */
export function compareRequestIds(a: string, b: string): number {
  return a.length !== b.length
    ? a.length - b.length
    : a < b
      ? -1
      : a > b
        ? 1
        : 0;
}

/* GET/POST/PUT موفق → JSON؛ ناموفق → ApiError با پیام فارسی */
async function json<T>(res: Response): Promise<T> {
  if (!res.ok) await readError(res);
  return parseApiJson<T>(await res.text());
}

/* ─────────── توابع API فرم درخواست نهاده ─────────── */

/* الف) پیش‌پرکردن بخش ۱ — اسنپ‌شات کشاورز:
   { hasProfile, fullName, phone, nationalId, regionId, regionName, village } */
export async function getFarmerSummary(): Promise<FarmerSummary> {
  return json<FarmerSummary>(await authFetch("/farmers/me/summary"));
}

/* ویرایش بخش ۱ — PUT /api/farmers/me/profile (بریف بک‌اند)
   فیلدها اختیاری‌اند: مقدار تهی «» یعنی پاک شدن آن فیلد؛ نبودِ فیلد
   یعنی دست‌نخورده. موبایل قابل ویرایش نیست (شمارهٔ ورود است) و کد ملی
   باید ۱۰ رقم با رقم کنترل معتبر باشد وگرنه ۴۰۰ فارسی برمی‌گردد.
   پاسخ موفق: همان summary به‌روز */
export type FarmerProfilePatch = {
  fullName?: string;
  nationalId?: string;
  regionId?: number;
  village?: string;
  address?: string;
};

export async function updateFarmerProfile(
  patch: FarmerProfilePatch,
): Promise<FarmerSummary> {
  return json<FarmerSummary>(
    await authFetch("/farmers/me/profile", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),
  );
}

/* ب) کامبوهای فرم — پاسخ همیشه [{ id, code, title, sortOrder }] */
export async function getLookups(domain: string): Promise<LookupOption[]> {
  return json<LookupOption[]>(
    await authFetch(`/lookups?domain=${encodeURIComponent(domain)}`),
  );
}

/* ج) رقم‌های گندم */
export async function getWheatVarieties(): Promise<Variety[]> {
  return json<Variety[]>(
    await authFetch("/catalog/varieties?cropCode=wheat"),
  );
}

/* ۱) شروع فرم بدون id (isDraft:true) یا ثبت یک‌جا بدون پیش‌نویس
      (isDraft:false + بدنهٔ کامل — همه‌چیز در یک call) */
export async function createSupplyRequest(
  isDraft: boolean,
  payload?: SupplyRequestPayload,
): Promise<SupplyRequestCreated> {
  return json<SupplyRequestCreated>(
    await authFetch("/supply-requests", {
      method: "POST",
      body: JSON.stringify({ isDraft, ...(payload ?? {}) }),
    }),
  );
}

/* ۲) ذخیرهٔ خودکار/دستی پیش‌نویس — همیشه بدنهٔ کامل فعلی فرم
   گام ۱۲: isDraft صریح — «true برای پیش‌نویس، false برای ثبت نهایی» */
export async function saveDraft(
  id: string,
  payload: SupplyRequestPayload,
): Promise<void> {
  const res = await authFetch(`/supply-requests/${id}/draft`, {
    method: "PUT",
    body: JSON.stringify({ isDraft: true, ...payload }),
  });
  if (!res.ok) await readError(res);
  /* پاسخ { message: "پیش‌نویس ذخیره شد" } است؛ نیازی به آن نیست */
}
/* ۳) ثبت نهایی پیش‌نویسِ موجود */
export async function submitExisting(
  id: string,
): Promise<SubmitResult> {
  return json<SubmitResult>(
    await authFetch(`/supply-requests/${id}/submit`, { method: "POST" }),
  );
}

/* ۴) لغو درخواست — پاسخ { message } است و به آن نیازی نداریم؛
      اگر بک‌اند لغو را رد کند (مثلاً وضعیت اجازه نمی‌دهد) همان
      پیام فارسی 400 از readError بیرون می‌آید و نمایش داده می‌شود */
export async function cancelSupplyRequest(id: string): Promise<void> {
  const res = await authFetch(`/supply-requests/${id}/cancel`, {
    method: "POST",
  });
  if (!res.ok) await readError(res);
}

/* ۵) فهرست درخواست‌های من (صفحه‌بندی) */
export async function getMyRequests(
  pageNumber = 1,
  pageSize = 10,
): Promise<MyRequestsPage> {
  return json<MyRequestsPage>(
    await authFetch(
      `/supply-requests/my?pageNumber=${pageNumber}&pageSize=${pageSize}`,
    ),
  );
}

/* ۶) جزئیات یک درخواست — برای ویرایش مجدد پیش‌نویس */
export async function getSupplyRequest(
  id: string,
): Promise<SupplyRequestDetail> {
  return json<SupplyRequestDetail>(
    await authFetch(`/supply-requests/${id}`),
  );
}

/* ─── وضعیت فعلی کشاورز — قلبِ «جریان تک‌درخواستی» ───
   قانون محصول: هر کشاورز در هر لحظه فقط «یک» درخواست فعال دارد
   (پیش‌نویس باز یا ثبت‌شده). این تابع همان یک درخواست را پیدا
   می‌کند تا خانه و فرم هر دو بر اساس یک منبع واحد تصمیم بگیرند:
     activeSubmitted → درخواست ثبت‌شدهٔ در جریان (فقط پیگیری؛
                       درخواست جدید ممنوع)
     openDraft       → پیش‌نویس نیمه‌کاره (ادامهٔ همان)
   لغو‌شده‌ها (canceled) مسیر را نمی‌بندند و فقط برای چک‌لیست
   مرحلهٔ ۳ برمی‌گردند. صفحه‌بندی تا ۵۰ آیتم می‌رود؛ id اسنووفلِیک
   رشته‌ای مقایسه می‌شود (تازه‌تر = بزرگ‌تر). */
export type FarmerRequestState = {
  activeSubmitted: MyRequestItem | null;
  openDraft: MyRequestItem | null;
  /* همهٔ آیتم‌های برگشته — برای محاسبهٔ چک‌لیست مراحل خانه */
  all: MyRequestItem[];
};

export async function getFarmerRequestState(): Promise<FarmerRequestState> {
  const page = await getMyRequests(1, 50);
  const sorted = [...page.items].sort((a, b) =>
    compareRequestIds(b.id, a.id),
  ); // نزولی: تازه‌ترین اول
  return {
    /* «assigned» هم یعنی درخواست فعال در جریان است (تخصیص‌یافته به کارشناس) */
    activeSubmitted:
      sorted.find((item) => isActiveSubmitted(item.statusCode)) ?? null,
    openDraft: sorted.find((item) => item.statusCode === "draft") ?? null,
    all: sorted,
  };
}
