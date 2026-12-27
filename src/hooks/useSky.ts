"use client";

import { useEffect, useState } from "react";
import { CLEAR, skyFromUrl, type Weather } from "@/lib/sky";

const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** Kept between customers: the start screen opens in the weather it had. */
let lastWeather: Weather | null = null;

/** The shop's sky now: the time each half minute, the weather each quarter hour. */
export function useSky(): { weather: Weather; minute: number; known: boolean } {
  const [weather, setWeather] = useState<Weather | null>(lastWeather);
  const [minute, setMinute] = useState(12 * 60);
  const [chosen, setChosen] = useState<ReturnType<typeof skyFromUrl>>({ weather: {}, minute: null });

  useEffect(() => {
    setChosen(skyFromUrl(window.location.search));
    setMinute(minuteNow());
    const id = setInterval(() => setMinute(minuteNow()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let on = true;
    const load = () =>
      fetch("/api/weather")
        .then((r) => (r.ok ? (r.json() as Promise<Weather | null>) : null))
        // No answer: the last known weather stays.
        .then((w) => {
          if (!w) return;
          lastWeather = w;
          if (on) setWeather(w);
        })
        .catch(() => {});
    void load();
    const id = setInterval(load, 15 * 60_000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, []);

  return { weather: { ...(weather ?? CLEAR), ...chosen.weather }, minute: chosen.minute ?? minute, known: weather !== null };
}
