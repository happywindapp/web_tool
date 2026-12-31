// Unit tests for WeatherHourly (hourly slicing + AQI levels/parse) and Alarms.nextOccurrence (daily & weekdays).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({
  I18n: { add() {} },
  T: s => s,
  Dom: { esc: s => String(s ?? "") },
  URLSearchParams,
});
vm.runInContext([
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/i18n/weather-codes-and-vn-provinces-vi-en.js",
  "js/weather/open-meteo-daily-weather-client.js",
  "js/weather/open-meteo-hourly-and-aqi.js",
  "js/ui/alarm-clock-and-countdown.js",
].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { Weather, WeatherHourly, Alarms };", ctx);
const { Weather, WeatherHourly, Alarms } = ctx.M;

test("Weather.parse: parses hourly array safely and handles missing hourly", () => {
  const full = Weather.parse({
    daily: { time: ["2026-11-15"], weather_code: [1], temperature_2m_max: [30], temperature_2m_min: [24] },
    hourly: { time: ["2026-11-15T10:00", "2026-11-15T11:00"], weather_code: [1, 2], temperature_2m: [28, 29], precipitation_probability: [10, 20], precipitation: [0, 0.2], uv_index: [5, 7] },
  });
  assert.equal(full.hourly.length, 2);
  assert.equal(full.hourly[1].temp, 29);
  assert.equal(full.hourly[1].uv, 7);
  const noHourly = Weather.parse({ daily: { time: ["2026-11-15"], weather_code: [1] } });
  assert.equal(noHourly.hourly.length, 0);
  const u = new URL(Weather.url(10.77, 106.7));
  assert.ok(u.searchParams.get("hourly").includes("temperature_2m"));
});

test("WeatherHourly: slices 24h from VN current hour and classifies US AQI", () => {
  const hourly = Array.from({ length: 48 }, (_, i) => {
    const d = 15 + Math.floor(i / 24), h = String(i % 24).padStart(2, "0");
    return { time: `2026-11-${d}T${h}:00`, temp: 25 + (i % 6), code: 0, pop: 10, uv: 3 };
  });
  const nowMs = Date.parse("2026-11-15T10:15:00+07:00");
  const slice = WeatherHourly.sliceNextHours(hourly, nowMs, 24);
  assert.equal(slice.length, 24);
  assert.equal(slice[0].time, "2026-11-15T10:00");
  assert.equal(WeatherHourly.aqiLevel(30).label, "Tốt");
  assert.equal(WeatherHourly.aqiLevel(85).label, "Trung bình");
  assert.equal(WeatherHourly.aqiLevel(130).label, "Kém");
  assert.equal(WeatherHourly.aqiLevel(180).label, "Xấu");
  assert.equal(WeatherHourly.aqiLevel(250).label, "Rất xấu");
  assert.equal(WeatherHourly.aqiLevel(350).label, "Nguy hại");
  assert.deepEqual({ ...WeatherHourly.parseAqi({ current: { us_aqi: 72, pm2_5: 18.5, pm10: 32 } }) }, { aqi: 72, pm25: 18.5, pm10: 32 });
});

test("Alarms.nextOccurrence: daily jumps to next future day; weekdays skips Sat/Sun", () => {
  // Friday 2026-11-13 08:00 local time
  const fri = new Date(2026, 10, 13, 8, 0, 0).getTime();
  const nextDaily = new Date(Alarms.nextOccurrence(fri, "daily", fri));
  assert.equal(nextDaily.getDate(), 14);
  assert.equal(nextDaily.getHours(), 8);
  const nextWd = new Date(Alarms.nextOccurrence(fri, "weekdays", fri));
  assert.equal(nextWd.getDay(), 1); // Monday
  assert.equal(nextWd.getDate(), 16);
  // Opening app 10 days late jumps past now in one step
  const late = new Date(2026, 10, 23, 9, 0, 0).getTime();
  const catchup = Alarms.nextOccurrence(fri, "daily", late);
  assert.ok(catchup > late);
  assert.equal(Alarms.nextOccurrence(fri, "once", fri), null);
});
