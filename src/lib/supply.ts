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
     401 → خود authFetch یک بار refresh و retry می‌کند؛ اگر باز 401 آمد پیام مناسب
     403 → نقش Farmer نیست → «دسترسی فقط برای کشاورز»
     500 → گاهی خطای FluentValidation با 500 برمی‌گردد → اگر message فارسی بود همان، وگرنه پیام عمومی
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

/* بدنهٔ ثبت/ویرایش — جدول «نگاشت فیلدهای فرم ← payload» بریف */
export type SupplyRequestPayload = {
  farmerFullName: string | null;
  nationalId: string | null;
  mobile: string | null;
  regionId: number | null; // فعلاً همیشه null — endpoint فهرست مناطق نیست
  totalAreaHectares: number;
  wheatAreaHectares: number;
  landOwnershipLookupId: number | null;
  varietyId: number | null; // «هنوز انتخاب نکردم» = null
  landAddress: string | null;
  soilTestStatusLookupId: number | null;
  waterSourceLookupId: number | null;
  waterAccessLookupId: number | null;
  irrigationTypeLookupId: number | null;
  needLookupIds: number[];
  extraNote: string | null;
};

export type SupplyRequestCreated = {
  id: number;
  trackingCode: string;
  isDraft?: boolean;
};

export type SubmitResult = {
  id: number;
  trackingCode: string;
  submittedAtUtc: string | null;
};

export type RequestStatus = "draft" | "submitted" | "canceled";

export type MyRequestItem = {
  id: number;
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
  id: number;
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
};

/* ─────────── خطای API با پیام فارسی آماده برای نمایش ─────────── */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* تبدیل پاسخ‌های خطا به پیام فارسی قابل نمایش به کاربر */
async function readError(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as
    | { code?: string; message?: string; details?: unknown }
    | null;

  if (res.status === 401)
    throw new ApiError(401, "نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.");
  if (res.status === 403)
    throw new ApiError(403, "دسترسی فقط برای کشاورز");

  /* 400 خطای بیزینسی است و 500 ممکن است خطای FluentValidation باشد؛
     هر دو: اگر message فارسی در بدنه بود همان را نشان بده */
  throw new ApiError(
    res.status,
    body?.message || "ثبت درخواست انجام نشد؛ لطفاً دوباره تلاش کنید.",
  );
}

/* GET/POST/PUT موفق → JSON؛ ناموفق → ApiError با پیام فارسی */
async function json<T>(res: Response): Promise<T> {
  if (!res.ok) await readError(res);
  return (await res.json()) as T;
}

/* ─────────── توابع API فرم درخواست نهاده ─────────── */

/* الف) پیش‌پرکردن بخش ۱ — اسنپ‌شات کشاورز */
export async function getFarmerSummary(): Promise<FarmerSummary> {
  return json<FarmerSummary>(await authFetch("/farmers/me/summary"));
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

/* ۲) ذخیرهٔ خودکار/دستی پیش‌نویس — همیشه بدنهٔ کامل فعلی فرم */
export async function saveDraft(
  id: number,
  payload: SupplyRequestPayload,
): Promise<void> {
  const res = await authFetch(`/supply-requests/${id}/draft`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) await readError(res);
  /* پاسخ { message: "پیش‌نویس ذخیره شد" } است؛ نیازی به آن نیست */
}

/* ۳) ثبت نهایی پیش‌نویسِ موجود */
export async function submitExisting(
  id: number,
): Promise<SubmitResult> {
  return json<SubmitResult>(
    await authFetch(`/supply-requests/${id}/submit`, { method: "POST" }),
  );
}

/* ۴) لغو درخواست — پاسخ { message } است و به آن نیازی نداریم؛
      اگر بک‌اند لغو را رد کند (مثلاً وضعیت اجازه نمی‌دهد) همان
      پیام فارسی 400 از readError بیرون می‌آید و نمایش داده می‌شود */
export async function cancelSupplyRequest(id: number): Promise<void> {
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
  id: number,
): Promise<SupplyRequestDetail> {
  return json<SupplyRequestDetail>(
    await authFetch(`/supply-requests/${id}`),
  );
}

/* آخرین پیش‌نویس بازِ کاربر (statusCode === "draft")؛ بر اساس id
   مرتب می‌کنیم چون id های بک‌اند snowflake هستند — بزرگ‌تر = تازه‌تر */
export async function findOpenDraft(): Promise<MyRequestItem | null> {
  const page = await getMyRequests(1, 10);
  const drafts = page.items
    .filter((item) => item.statusCode === "draft")
    .sort((a, b) => b.id - a.id);
  return drafts[0] ?? null;
}
