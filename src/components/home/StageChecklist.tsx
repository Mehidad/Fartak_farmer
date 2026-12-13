import { Check } from "lucide-react";

/* ────────────────────────────────────────────────────────────────
   چک‌لیست «برای تکمیل این مرحله» — حالا با دیتای واقعی بک‌اند

   تا قبل از اتصال به بک‌اند، آیتم‌ها از mock.ts می‌آمدند؛ از گام
   «مرحلهٔ واقعی کشاورز»، HomePage با صدا زدن
     GET /api/farmers/me/summary   (مرحلهٔ ۱ و ۲)
     GET /api/supply-requests/my   (مرحلهٔ ۳ و ۴)
   وضعیت واقعی هر آیتم را حساب می‌کند و همین‌جا می‌فرستد.
   این کامپوننت فقط «نشان می‌دهد»؛ هیچ fetch‌ای ندارد.
   ──────────────────────────────────────────────────────────────── */

export type ChecklistItem = { label: string; done: boolean };

type StageChecklistProps = {
  items: ChecklistItem[];
};

export default function StageChecklist({ items }: StageChecklistProps) {
  /* چند مورد انجام شده؟ filter فقط موارد done=true را نگه می‌دارد */
  const doneCount = items.filter((item) => item.done).length;

  return (
    <section className="mx-4 rounded-2xl border border-border bg-white p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-forest-950">
          برای تکمیل این مرحله
        </h3>
        <span className="text-xs font-bold text-muted-foreground">
          {doneCount.toLocaleString("fa-IR")} از{" "}
          {items.length.toLocaleString("fa-IR")}
        </span>
      </div>

      <ul className="mt-4 flex flex-col gap-3.5">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-3">
            <span
              className={
                "flex size-6 shrink-0 items-center justify-center rounded-full " +
                (item.done
                  ? "bg-forest-600 text-white"
                  : "border-2 border-forest-200 bg-forest-50")
              }
            >
              {item.done ? <Check size={14} strokeWidth={3} /> : null}
            </span>

            <span
              className={
                "text-sm font-bold " +
                (item.done ? "text-forest-900" : "text-muted-foreground")
              }
            >
              {item.label}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
