import {
  Check,
  ChevronRight,
  Clock,
  FileText,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import { requestSuccessText, successSteps } from "@/data/mock";

/* ══════════════════════════════════════════════════════════════
   صفحهٔ «ثبت موفق درخواست» — گام ۸ (مطابق عکس طراح)

   ساختار:
   ۱) بنر کرم استاندارد (مثل فرم): «مرحله ۳ از ۴» راست +
      «بازگشت به خانه» چپ + تیتر و توضیح
   ۲) تیک سبز بزرگ وسط صفحه (دایرهٔ تیره داخل حلقهٔ روشن)
      + متن سبز موفقیت + تیتر بزرگ + توضیح خاکستری
   ۳) کارت کرمِ کد رهگیری: برچسب و کد راست، آیکون سند چپ
   ۴) کارت سفید «مراحل بعدی تا نتیجهٔ نهایی»: تایم‌لاین عمودی
      — مرحلهٔ انجام‌شده: دایرهٔ سبز تیک‌دار؛ مراحل بعدی: دایرهٔ
      خالی؛ بین دایره‌ها خط اتصال عمودی
   ۵) جعبهٔ طلایی «نکته مهم» با آیکون هشدار
   ۶) دکمهٔ سبز «زمان‌بندی بازدید مزرعه» (ادامهٔ چرخه) +
      دکمهٔ سفید «بازگشت به خانه»

   مفهوم تازه — تایم‌لاین با map:
   هر مرحله یک ردیف flex است: ستونِ دایره (و خط عمودی زیرش) +
   ستون متن. چون آرایه با map رندر می‌شود، برای خطِ اتصال فقط
   کافی است بگوییم «اگر آخرین مرحله نیستی، خط بکش» — با index
   که map خودش به ما می‌دهد (i < length - 1).
   ══════════════════════════════════════════════════════════════ */

type RequestSuccessPageProps = {
  /* کد رهگیری واقعی از پاسخ بک‌اند (SR-...) که بعد از ثبت موفق پر می‌شود */
  trackingCode: string;
  /* گام ۱۱ — نتیجهٔ مچ‌کردن خودکار کارشناس: null یعنی فعلاً کارشناسی
     تخصیص نیافته و ادمین دستی اقدام می‌کند؛ متن کارت وضعیت بر همین اساس عوض می‌شود */
  assignedExpertUserId: string | null;
  onBack: () => void; // بنر و دکمهٔ سفید پایین: «بازگشت به خانه»
  onNext: () => void; // دکمهٔ سبز: رفتن به صفحهٔ «پیگیری درخواست»
};

export default function RequestSuccessPage({
  trackingCode,
  assignedExpertUserId,
  onBack,
  onNext,
}: RequestSuccessPageProps) {
  /* کارت وضعیت پس از ثبت — بریف بند ۴:
     کارشناس معرفی شد ↔ در حال بررسی برای معرفی کارشناس */
  const assigned = Boolean(assignedExpertUserId);
  return (
    <main className="flex-1 overflow-y-auto">
      {/* ─── ۱) بنر کرم بالای صفحه — همان الگوی فرم درخواست ─── */}
      <div className="mx-4 mt-4 rounded-2xl bg-gold-50 px-4 py-3">
        <div className="flex items-center justify-between">
          {/* در RTL اولین فرزند سمت راست می‌افتد */}
          <span className="text-[11px] text-muted-foreground">
            {requestSuccessText.level}
          </span>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 text-xs font-extrabold text-forest-700 transition-colors hover:text-forest-900"
          >
            {/* در RTL «برگشت» یعنی فلش رو به راست */}
            <ChevronRight size={13} strokeWidth={2.6} />
            {requestSuccessText.backLink}
          </button>
        </div>
        <h2 className="mt-1.5 text-lg font-extrabold text-forest-800">
          {requestSuccessText.bannerTitle}
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          {requestSuccessText.bannerDesc}
        </p>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6 pt-5">
        {/* ─── ۲) تیک سبز + پیام موفقیت، وسط‌چین ───
            حلقهٔ بیرونی forest-100 و دایرهٔ داخلی forest-600؛
            سایهٔ رنگی با shadow-forest-600/30 حس عمق می‌دهد */}
        <div className="flex flex-col items-center text-center">
          <div className="grid size-[76px] place-items-center rounded-full bg-forest-100">
            <div className="grid size-14 place-items-center rounded-full bg-forest-600 shadow-md shadow-forest-600/30">
              <Check size={30} strokeWidth={3} className="text-white" />
            </div>
          </div>
          <p className="mt-4 text-sm font-extrabold text-forest-700">
            {requestSuccessText.chip}
          </p>
          <h1 className="mt-1.5 text-[22px] font-extrabold text-forest-950">
            {requestSuccessText.title}
          </h1>
          <p className="mt-2 max-w-[300px] text-xs leading-6 text-muted-foreground">
            {requestSuccessText.desc}
          </p>
        </div>

        {/* ─── ۳) کارت کد رهگیری ───
            کد لاتین است؛ dir="ltr" می‌گذاریم تا SR-... به‌هم
            نریزد و text-right تا با برچسب بالای‌سرش یکی‌تراز بماند */}
        <div className="flex items-center justify-between rounded-2xl bg-gold-50 px-4 py-4">
          <div>
            <p className="text-[11px] text-muted-foreground">
              {requestSuccessText.trackingLabel}
            </p>
            <p
              dir="ltr"
              className="mt-1 text-right text-xl font-extrabold tracking-wide text-forest-900"
            >
              {trackingCode}
            </p>
          </div>
          {/* در RTL این آیکون سمت چپ می‌افتد — مثل عکس طراح */}
          <div className="grid size-11 place-items-center rounded-xl bg-white text-forest-700 shadow-sm">
            <FileText size={20} />
          </div>
        </div>

        {/* ─── ۳-۱) کارت وضعیت تخصیص کارشناس (گام ۱۱ بند ۴) ───
            کارشناس معرفی‌شده: کارت سبز؛ بدون کارشناس: کارت کرمِ در حال بررسی */}
        {assigned ? (
          <div className="flex items-start gap-3 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-4">
            <UserCheck
              size={20}
              className="mt-0.5 shrink-0 text-forest-700"
            />
            <div>
              <p className="text-sm font-extrabold text-forest-800">
                کارشناس شما معرفی شد
              </p>
              <p className="mt-1 text-[11px] leading-5 text-forest-700/90">
                نام کارشناس و تاریخ تخصیص را می‌توانید در صفحهٔ «پیگیری
                درخواست» ببینید.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl bg-gold-50 px-4 py-4">
            <Clock size={20} className="mt-0.5 shrink-0 text-gold-600" />
            <div>
              <p className="text-sm font-extrabold text-gold-600">
                درخواست شما ثبت شد؛ در حال بررسی برای معرفی کارشناس
              </p>
              <p className="mt-1 text-[11px] leading-5 text-gold-600/90">
                به‌محض معرفی کارشناس، مشخصات او در صفحهٔ «پیگیری درخواست»
                نمایش داده می‌شود.
              </p>
            </div>
          </div>
        )}

        {/* ─── ۴) تایم‌لاین مراحل بعدی ─── */}
        <section className="rounded-2xl border border-border bg-white p-4">
          <h3 className="text-sm font-extrabold text-forest-900">
            {requestSuccessText.stepsTitle}
          </h3>

          <div className="mt-4 flex flex-col">
            {successSteps.map((step, i) => (
              <div key={step.title} className="flex items-start gap-3">
                {/* ستون دایره + خط عمودی اتصال */}
                <div className="flex flex-col items-center">
                  {step.done ? (
                    /* مرحلهٔ انجام‌شده: دایرهٔ سبز تیک‌دار */
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-forest-600">
                      <Check size={13} strokeWidth={3} className="text-white" />
                    </span>
                  ) : (
                    /* مراحل بعدی: دایرهٔ خالی با حلقهٔ خاکستری */
                    <span className="size-6 shrink-0 rounded-full border-2 border-border bg-white" />
                  )}
                  {/* خط بین دایره‌ها — برای همه به‌جز آخری */}
                  {i < successSteps.length - 1 && (
                    <span className="h-9 w-px bg-border" />
                  )}
                </div>

                {/* ستون متن؛ به‌جز آخری، از پایین فاصله تا مرحلهٔ بعد */}
                <div className={i < successSteps.length - 1 ? "pb-4" : ""}>
                  <p
                    className={
                      "text-[13px] font-extrabold " +
                      (step.done ? "text-forest-800" : "text-forest-950")
                    }
                  >
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {step.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ─── ۵) جعبهٔ نکتهٔ مهم ─── */}
        <div className="flex items-start gap-3 rounded-2xl bg-gold-50 px-4 py-4">
          <TriangleAlert
            size={18}
            className="mt-0.5 shrink-0 text-gold-600"
          />
          <div>
            <p className="text-sm font-extrabold text-gold-600">
              {requestSuccessText.noteTitle}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-gold-600/90">
              {requestSuccessText.note}
            </p>
          </div>
        </div>

        {/* ─── ۶) دکمه‌های پایانی: سبز ادامهٔ مسیر + سفید بازگشت ─── */}
        <div className="flex flex-col gap-3 pt-1">
          <button
            type="button"
            onClick={onNext}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-forest-800 text-[13px] font-extrabold text-white transition-transform duration-150 hover:bg-forest-900 active:scale-[0.98]"
          >
            {requestSuccessText.cta}
            {/* در RTL «ادامه» یعنی فلش رو به چپ */}
            <ChevronRight size={16} strokeWidth={2.6} className="rotate-180" />
          </button>
          <button
            type="button"
            onClick={onBack}
            className="h-12 rounded-2xl border border-border bg-white text-[13px] font-extrabold text-forest-900 transition-colors hover:bg-muted"
          >
            {requestSuccessText.back}
          </button>
        </div>
      </div>
    </main>
  );
}
