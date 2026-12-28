import { parseWeather } from "@/lib/sky";

/** The shop: Raipur, unless SHOP_LAT / SHOP_LON say otherwise. */
const LAT = Number(process.env.SHOP_LAT) || 21.25;
const LON = Number(process.env.SHOP_LON) || 81.63;

export const dynamic = "force-dynamic";

/**
 * The weather outside the shop, for the onboarding backdrop; null when it
 * can't be had. Only the city's position is sent. Open-Meteo needs no key,
 * but its free service is for non-commercial use: docs/onboarding.md.
 */
export async function GET() {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    "&current=temperature_2m,weather_code,cloud_cover&daily=sunrise,sunset&timezone=auto&forecast_days=1";
  try {
    const res = await fetch(url, { next: { revalidate: 900 }, signal: AbortSignal.timeout(6000) });
    return Response.json(res.ok ? parseWeather(await res.json()) : null);
  } catch {
    return Response.json(null);
  }
}
