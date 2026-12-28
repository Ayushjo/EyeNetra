/** The weather outside the shop, as the onboarding backdrop needs it. */
export type Weather = {
  /** 0..1 */
  cloud: number;
  rain: number;
  fog: number;
  storm: boolean;
  tempC: number;
  /** Minutes after midnight, shop time. */
  sunrise: number;
  sunset: number;
};

export type SkyKind = "clear" | "cloudy" | "fog" | "rain" | "storm";
export type DayPart = "morning" | "afternoon" | "evening" | "night";

/** Open-Meteo's answer → Weather. WMO codes: open-meteo.com/en/docs. */
export function parseWeather(json: unknown): Weather | null {
  const j = json as {
    current?: { temperature_2m?: number; weather_code?: number; cloud_cover?: number };
    daily?: { sunrise?: string[]; sunset?: string[] };
  } | null;
  const code = j?.current?.weather_code;
  const tempC = j?.current?.temperature_2m;
  const minutes = (iso?: string) => {
    const m = /T(\d\d):(\d\d)/.exec(iso ?? "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const sunrise = minutes(j?.daily?.sunrise?.[0]);
  const sunset = minutes(j?.daily?.sunset?.[0]);
  if (code == null || tempC == null || sunrise == null || sunset == null) return null;
  const light = [51, 53, 56, 61, 66, 80].includes(code);
  const heavy = [65, 82, 95, 96, 99].includes(code);
  const wet = code >= 51 && !(code >= 71 && code <= 77) && code !== 85 && code !== 86;
  return {
    cloud: Math.max((j?.current?.cloud_cover ?? 0) / 100, wet ? 0.8 : 0),
    rain: !wet ? 0 : light ? 0.35 : heavy ? 1 : 0.65,
    fog: code === 45 || code === 48 ? 1 : 0,
    storm: code >= 95,
    tempC,
    sunrise,
    sunset,
  };
}

/** Until the weather is known (or without internet): a clear sky, usual sun times. */
export const CLEAR: Weather = { cloud: 0.2, rain: 0, fog: 0, storm: false, tempC: NaN, sunrise: 6 * 60 + 15, sunset: 18 * 60 + 15 };

/**
 * The sun: `height` -1 (midnight) … 0 (horizon) … 1 (noon), and how far it
 * (by night, the moon) is on its way across the sky, 0..1.
 */
export function sunAt(minute: number, w: Pick<Weather, "sunrise" | "sunset">): { height: number; across: number } {
  const day = w.sunset - w.sunrise;
  if (minute >= w.sunrise && minute <= w.sunset) {
    const across = (minute - w.sunrise) / day;
    return { height: Math.sin(Math.PI * across), across };
  }
  const across = ((minute - w.sunset + 1440) % 1440) / (1440 - day);
  return { height: -Math.sin(Math.PI * across), across };
}

export function dayPart(minute: number, w: Pick<Weather, "sunset">): DayPart {
  if (minute >= 4 * 60 && minute < 12 * 60) return "morning";
  if (minute >= 12 * 60 && minute < Math.min(17 * 60, w.sunset - 30)) return "afternoon";
  if (minute >= 12 * 60 && minute < 21 * 60) return "evening";
  return "night";
}

export function skyKind(w: Weather): SkyKind {
  if (w.storm) return "storm";
  if (w.rain) return "rain";
  if (w.fog) return "fog";
  return w.cloud > 0.6 ? "cloudy" : "clear";
}

const KINDS: Record<SkyKind, Partial<Weather>> = {
  clear: { cloud: 0.15, rain: 0, fog: 0, storm: false },
  cloudy: { cloud: 0.9, rain: 0, fog: 0, storm: false },
  fog: { cloud: 0.6, rain: 0, fog: 1, storm: false },
  rain: { cloud: 0.9, rain: 0.7, fog: 0, storm: false },
  storm: { cloud: 1, rain: 1, fog: 0, storm: true },
};

/** To look at any sky: ?sky=clear|cloudy|fog|rain|storm and ?hour=0…24 (18.5 = half past six). */
export function skyFromUrl(search: string): { weather: Partial<Weather>; minute: number | null } {
  const p = new URLSearchParams(search);
  const kind = p.get("sky") as SkyKind | null;
  const hour = p.get("hour");
  const h = hour == null || hour === "" ? NaN : Number(hour);
  return { weather: (kind && KINDS[kind]) || {}, minute: h >= 0 && h <= 24 ? (h * 60) % 1440 : null };
}
