import { describe, expect, it } from "vitest";
import { CLEAR, dayPart, parseWeather, skyFromUrl, skyKind, sunAt } from "./sky";

const answer = (code: number, cloud = 0) => ({
  current: { temperature_2m: 19.1, weather_code: code, cloud_cover: cloud },
  daily: { sunrise: ["2026-12-27T06:38"], sunset: ["2026-12-27T17:29"] },
});

describe("sky", () => {
  it("reads Open-Meteo's answer", () => {
    expect(parseWeather(answer(3, 96))).toEqual({
      cloud: 0.96, rain: 0, fog: 0, storm: false, tempC: 19.1, sunrise: 398, sunset: 1049,
    });
    const kinds = ([[0, "clear"], [45, "fog"], [61, "rain"], [82, "rain"], [95, "storm"]] as const).map(
      ([code, kind]) => [skyKind(parseWeather(answer(code))!), kind],
    );
    for (const [got, want] of kinds) expect(got).toBe(want);
    expect(skyKind(parseWeather(answer(2, 70))!)).toBe("cloudy");
  });
  it("has no weather for a broken answer", () => {
    for (const bad of [null, {}, { error: true }, { current: {} }]) expect(parseWeather(bad)).toBeNull();
  });
  it("moves the sun: up by day, down by night, on the horizon at sunrise and sunset", () => {
    expect(sunAt(CLEAR.sunrise, CLEAR).height).toBeCloseTo(0);
    expect(sunAt(CLEAR.sunset, CLEAR).height).toBeCloseTo(0);
    expect(sunAt((CLEAR.sunrise + CLEAR.sunset) / 2, CLEAR).height).toBeCloseTo(1);
    expect(sunAt(0, CLEAR).height).toBeLessThan(-0.9);
    expect(sunAt(CLEAR.sunset + 10, CLEAR).height).toBeLessThan(0);
  });
  it("names the part of the day", () => {
    const at = (h: number) => dayPart(h * 60, CLEAR);
    expect([at(8), at(13), at(17.5), at(20), at(23), at(2)]).toEqual([
      "morning", "afternoon", "evening", "evening", "night", "night",
    ]);
  });
  it("can be told which sky to show", () => {
    expect(skyFromUrl("?sky=rain&hour=18.5")).toMatchObject({ weather: { rain: 0.7 }, minute: 1110 });
    expect(skyFromUrl("?sky=lava&hour=x")).toEqual({ weather: {}, minute: null });
    expect(skyFromUrl("")).toEqual({ weather: {}, minute: null });
  });
});
