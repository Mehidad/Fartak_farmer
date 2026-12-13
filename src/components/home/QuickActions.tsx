import { ClipboardPlus } from "lucide-react";
import { quickActions } from "@/data/mock";

/* ────────────────────────────────────────────────────────────────
   سه کارت پایین صفحه — کارت اول «میان‌برِ همان کارت سبز خانه» است
   تا کاربر از هر مسیری به یک مقصد واحد برسد و مسیر گیج‌کننده
   دوتایی ساخته نشود:
     - درخواست ندارد      → «ثبت درخواست نهاده گندم»
     - پیش‌نویس نیمه‌کاره → «ادامهٔ درخواست نهاده گندم»
     - درخواست در جریان   → «پیگیری درخواست»
   دو کارت بعدی فعلاً placeholder هستند تا صفحه‌هایشان ساخته شود.
   ──────────────────────────────────────────────────────────────── */

type PrimaryAction = {
  title: string;
  hint: string;
  onClick: () => void;
};

type QuickActionsProps = {
  primary: PrimaryAction;
};

export default function QuickActions({ primary }: QuickActionsProps) {
  return (
    <div className="mx-4 flex flex-col gap-3">
      {/* کارت اول — همان اقدام اصلی خانه (تک‌مسیره) */}
      <button
        type="button"
        onClick={primary.onClick}
        className="
          w-full rounded-2xl border border-border bg-white p-4
          flex items-center justify-between text-right
          transition-transform duration-150
          hover:scale-[1.01] active:scale-[0.98]
        "
      >
        <span className="flex flex-col items-start gap-1">
          <span className="text-sm font-extrabold text-forest-950">
            {primary.title}
          </span>
          <span className="text-xs text-muted-foreground">{primary.hint}</span>
        </span>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-700">
          <ClipboardPlus size={20} strokeWidth={2.2} />
        </span>
      </button>

      {/* دو کارت ثابت بعدی */}
      {quickActions.map((action) => (
        <button
          key={action.title}
          type="button"
          onClick={() =>
            alert(
              `«${action.title}» — در گام‌های بعدی صفحه واقعی خودش ساخته می‌شود`,
            )
          }
          className="
            w-full rounded-2xl border border-border bg-white p-4
            flex items-center justify-between text-right
            transition-transform duration-150
            hover:scale-[1.01] active:scale-[0.98]
          "
        >
            <span className="flex flex-col items-start gap-1">
            <span className="text-sm font-extrabold text-forest-950">
              {action.title}
            </span>
            <span className="text-xs text-muted-foreground">
              {action.hint}
            </span>
          </span>

           <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-700">
            <action.icon size={20} strokeWidth={2.2} />
          </span>
        </button>
      ))}
    </div>
  );
}
