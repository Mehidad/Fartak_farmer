import { useEffect, useMemo, useState } from "react";
import { divIcon } from "leaflet";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Crosshair, Loader2, MapPin, X } from "lucide-react";

/* ══════════════════════════════════════════════════════════════
   FarmLocationPicker — بخش «مکان مزرعه» فرم درخواست (گام ۱۱)

   بریف بک‌اند (مچ‌کردن خودکار کارشناس):
     - دو فیلد latitude/longitude با ۶ رقم اعشار
     - اختیاری است؛ یا هر دو پر یا هر دو خالی (SupplyRequest.IncompleteLocation)
     - عرض بین -90 و 90، طول بین -180 و 180
     - هدف: فاکتور «فاصلهٔ کارشناس تا مزرعه» در مچ‌کردن — پرکردنش
       معرفی کارشناسِ نزدیک‌تر را بهتر می‌کند
     - UI پیشنهادی: نقشه با انتخاب نقطه + دکمهٔ «استفاده از موقعیت فعلی» (GPS)

   سه راه انتخاب مختصات:
     ۱) کلیک روی نقشه (react-leaflet — هم‌کتابخانهٔ FarmMap صفحهٔ بازدید)
     ۲) دکمهٔ GPS (navigator.geolocation)
     ۳) تایپ دستی در دو ورودی عددی (ارقام فارسی هم پذیرفته می‌شود)

   نکتهٔ leaflet + دیالوگ: pane های داخلی leaflet z-index بالایی دارند؛
   اگر باکس نقشه خودش stacking context نسازد روی دیالوگ‌های z-50 صفحه
   می‌نشینند — با «relative z-0» نقشه در همان زمینهٔ استکِ کارت قفل می‌شود.
   ══════════════════════════════════════════════════════════════ */

/* گرد کردن به ۶ رقم اعشار — دقیقاً طبق قرارداد بک‌اند */
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/* «۳۴٫۶» یا "34.6" یا «۳۴.۶» → 34.6؛ نامعتبر → null
   (همان قاعدهٔ parseFaNumber فرم؛ ایستا و مستقل تا import چرخشی نشود) */
function parseCoordNumber(raw: string): number | null {
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/* ─── نتیجهٔ اعتبارسنجی جفت مختصات ───
   coords=null و errorCode=null → خالی است (اختیاری؛ مشکلی نیست)
   coords=null و errorCode    → خطا (پیام فارسی در FARM_LOCATION_ERROR_TEXT)
   coords                     → آمادهٔ ارسال (۶ رقم اعشار) */
export type FarmLocationResult = {
  coords: { lat: number; lon: number } | null;
  errorCode: "incomplete" | "invalidLat" | "invalidLon" | null;
};

export function validateFarmLocation(
  latRaw: string,
  lonRaw: string,
): FarmLocationResult {
  const latEmpty = latRaw.trim() === "";
  const lonEmpty = lonRaw.trim() === "";
  /* قانون بریف: یا هر دو پر یا هر دو خالی */
  if (latEmpty && lonEmpty) return { coords: null, errorCode: null };
  if (latEmpty || lonEmpty) return { coords: null, errorCode: "incomplete" };

  const lat = parseCoordNumber(latRaw);
  const lon = parseCoordNumber(lonRaw);
  if (lat === null || lat < -90 || lat > 90)
    return { coords: null, errorCode: "invalidLat" };
  if (lon === null || lon < -180 || lon > 180)
    return { coords: null, errorCode: "invalidLon" };
  return { coords: { lat: round6(lat), lon: round6(lon) }, errorCode: null };
}

/* پیام‌های فارسی خطاهای مختصات — هم برای خطای سمت کلاینت و هم برای
   سوییچ روی کدهای ۴۰۰ بک‌اند (IncompleteLocation/InvalidLatitude/InvalidLongitude) */
export const FARM_LOCATION_ERROR_TEXT: Record<string, string> = {
  incomplete: "عرض و طول جغرافیایی باید با هم پر شوند یا با هم خالی بمانند.",
  invalidLat: "عرض جغرافیایی باید عددی بین ‎-90‎ و ‎90‎ باشد.",
  invalidLon: "طول جغرافیایی باید عددی بین ‎-180‎ و ‎180‎ باشد.",
};

/* پین سفارشی سبز — همان سبک FarmMap؛ آیکون پیش‌فرض leaflet با
   باندلر خراب می‌شود، به‌جایش SVG هم‌سبکِ فرتاک */
const pickPin = divIcon({
  className: "",
  html: `
    <svg width="30" height="38" viewBox="0 0 30 38">
      <ellipse cx="15" cy="35" rx="6" ry="2.5" fill="rgba(14,42,31,0.25)"/>
      <path d="M15 2C8.4 2 3 7.3 3 13.8 3 22.6 15 33 15 33s12-10.4 12-19.2C27 7.3 21.6 2 15 2Z"
            fill="#1b4a36" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="15" cy="13.8" r="4.2" fill="#ffffff"/>
    </svg>
  `,
  iconSize: [30, 38],
  iconAnchor: [15, 34],
});

/* مرکز پیش‌فرض نقشه وقتی هنوز نقطه‌ای انتخاب نشده — وسط ایران */
const IRAN_CENTER: [number, number] = [32.4279, 53.688];

/* ─── کلیک روی نقشه → انتخاب نقطه ─── */
function ClickCapture({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (lat: number, lon: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (disabled) return;
      onPick(round6(e.latlng.lat), round6(e.latlng.lng));
    },
  });
  return null;
}

/* ─── هم‌گام‌سازی دوربین نقشه با مختصات بیرونی (GPS/تایپ دستی) ─── */
function SyncCenter({
  lat,
  lon,
}: {
  lat: number | null;
  lon: number | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (lat !== null && lon !== null) {
      map.setView([lat, lon], Math.max(map.getZoom(), 13), {
        animate: true,
      });
    }
  }, [lat, lon, map]);
  return null;
}

type FarmLocationPickerProps = {
  latRaw: string;
  lonRaw: string;
  disabled?: boolean;
  /* تغییر مختصات — patch فقط فیلدهای عوض‌شده را دارد */
  onChange: (patch: { latitude?: string; longitude?: string }) => void;
};

export default function FarmLocationPicker({
  latRaw,
  lonRaw,
  disabled = false,
  onChange,
}: FarmLocationPickerProps) {
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  /* نقطهٔ معتبر فعلی — فقط وقتی هر دو فیلد معتبرند روی نقشه پین می‌خورد */
  const point = useMemo(() => {
    if (latRaw.trim() === "" || lonRaw.trim() === "") return null;
    return validateFarmLocation(latRaw, lonRaw).coords;
  }, [latRaw, lonRaw]);

  const hasAny = latRaw.trim() !== "" || lonRaw.trim() !== "";

  /* مرکز و زوم اولیه فقط یک بار برای mount نقشه — تغییرات بعدی را
     SyncCenter با setView هدایت می‌کند */
  const [initialCenter] = useState<[number, number]>(() =>
    point ? [point.lat, point.lon] : IRAN_CENTER,
  );
  const [initialZoom] = useState(() => (point ? 13 : 5));

  const handleGps = () => {
    if (disabled || gpsBusy) return;
    setGpsError(null);
    if (!("geolocation" in navigator)) {
      setGpsError(
        "مرورگر شما از دریافت موقعیت پشتیبانی نمی‌کند؛ مختصات را دستی وارد کنید.",
      );
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        onChange({
          latitude: round6(pos.coords.latitude).toFixed(6),
          longitude: round6(pos.coords.longitude).toFixed(6),
        });
      },
      () => {
        setGpsBusy(false);
        setGpsError(
          "دسترسی به موقعیت شما ممکن نشد؛ مختصات را دستی وارد کنید یا روی نقشه انتخاب کنید.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const inputCls =
    "h-11 w-full rounded-xl border border-input bg-white px-3 text-sm " +
    "outline-none transition-colors placeholder:text-muted-foreground/60 " +
    "focus:border-forest-500 focus:ring-2 focus:ring-forest-100 " +
    (disabled ? "bg-muted/60 text-foreground/80" : "");

  return (
    <div className="flex flex-col gap-3">
      {/* ─── دو ورودی عددی — dir=ltr برای رفتار درست ممیز ─── */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-muted-foreground">
            عرض جغرافیایی (Latitude)
          </span>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            placeholder="34.641600"
            value={latRaw}
            disabled={disabled}
            onChange={(e) => onChange({ latitude: e.target.value })}
            className={inputCls + " text-right"}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-muted-foreground">
            طول جغرافیایی (Longitude)
          </span>
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            placeholder="62.207800"
            value={lonRaw}
            disabled={disabled}
            onChange={(e) => onChange({ longitude: e.target.value })}
            className={inputCls + " text-right"}
          />
        </label>
      </div>

      {/* ─── دکمه‌های کمکی: GPS + پاک کردن ─── */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleGps}
          disabled={disabled || gpsBusy}
          className="flex h-10 items-center gap-2 rounded-xl border border-forest-300 bg-forest-50 px-4 text-xs font-extrabold text-forest-800 transition-colors hover:bg-forest-100 disabled:opacity-60"
        >
          {gpsBusy ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Crosshair size={15} strokeWidth={2.4} />
          )}
          {gpsBusy ? "در حال دریافت موقعیت…" : "استفاده از موقعیت فعلی"}
        </button>
        {hasAny && (
          <button
            type="button"
            onClick={() => {
              if (disabled) return;
              setGpsError(null);
              onChange({ latitude: "", longitude: "" });
            }}
            disabled={disabled}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-extrabold text-muted-foreground transition-colors hover:bg-muted"
          >
            <X size={14} />
            پاک کردن مختصات
          </button>
        )}
        {point && (
          <span
            dir="ltr"
            className="ml-auto flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground"
          >
            <MapPin size={12} />
            {point.lat.toFixed(6)}, {point.lon.toFixed(6)}
          </span>
        )}
      </div>

      {gpsError && (
        <p className="text-[11px] font-bold leading-5 text-gold-600">
          {gpsError}
        </p>
      )}

      {/* ─── نقشهٔ انتخاب نقطه ─── */}
      <div
        dir="ltr"
        className="relative z-0 h-52 w-full overflow-hidden rounded-2xl border border-border"
      >
        <MapContainer
          center={initialCenter}
          zoom={initialZoom}
          /* اسکرول ماوس نقشه زوم نکند تا اسکرول صفحه به‌هم نریزد */
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickCapture
            disabled={disabled}
            onPick={(lat, lon) =>
              onChange({
                latitude: lat.toFixed(6),
                longitude: lon.toFixed(6),
              })
            }
          />
          <SyncCenter lat={point?.lat ?? null} lon={point?.lon ?? null} />
          {point && (
            <Marker position={[point.lat, point.lon]} icon={pickPin} />
          )}
        </MapContainer>
      </div>
      <p className="text-[10px] leading-4 text-muted-foreground">
        برای انتخاب مکان مزرعه روی نقشه بزنید؛ یا از دکمهٔ «استفاده از موقعیت
        فعلی» کمک بگیرید. کاشی‌ها از OpenStreetMap.
      </p>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   FarmLocationMiniMap — نمایش فقط‌خواندنیِ مکان مزرعه
   (صفحهٔ پیگیری درخواست؛ بدون تعامل — درگ/زوم/کلیک خاموش)
   ══════════════════════════════════════════════════════════════ */
export function FarmLocationMiniMap({
  lat,
  lon,
  heightClass = "h-44",
}: {
  lat: number;
  lon: number;
  heightClass?: string;
}) {
  return (
    <div
      dir="ltr"
      className={`relative z-0 ${heightClass} w-full overflow-hidden rounded-2xl border border-border`}
    >
      <MapContainer
        center={[lat, lon]}
        zoom={13}
        scrollWheelZoom={false}
        dragging={false}
        touchZoom={false}
        doubleClickZoom={false}
        zoomControl={false}
        attributionControl={false}
        className="h-full w-full"
      >
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Marker position={[lat, lon]} icon={pickPin} />
      </MapContainer>
    </div>
  );
}
