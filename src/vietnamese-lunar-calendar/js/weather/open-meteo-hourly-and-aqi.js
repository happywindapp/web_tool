// Thời tiết theo giờ (24–48h tới từ cùng response Open-Meteo) và chỉ số AQI/PM2.5 từ air-quality-api.open-meteo.com (cache sessionStorage 30 phút, theo N1).
const WeatherHourly = (() => {
  const AQI_API = "https://air-quality-api.open-meteo.com/v1/air-quality";
  const AQI_KEY = "web_tool.vietnamese-lunar-calendar.aqi.";
  const TTL = 30 * 60e3;
  const fix = v => Number(v).toFixed(2);
  const pad = n => String(n).padStart(2, "0");

  function vnHourKey(nowMs = Date.now()) {
    const d = new Date(nowMs + 7 * 3600e3);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:00`;
  }

  function sliceNextHours(hourly, nowMs = Date.now(), count = 24) {
    if (!Array.isArray(hourly) || !hourly.length) return [];
    const key = vnHourKey(nowMs);
    let start = hourly.findIndex(x => x && typeof x.time === "string" && x.time >= key);
    if (start < 0) start = Math.max(0, hourly.length - count);
    return hourly.slice(start, start + count).filter(x => x && x.temp != null);
  }

  function aqiLevel(aqi) {
    if (aqi == null || !Number.isFinite(aqi)) return null;
    if (aqi <= 50) return { label: "Tốt", cls: "good" };
    if (aqi <= 100) return { label: "Trung bình", cls: "" };
    if (aqi <= 150) return { label: "Kém", cls: "warn" };
    if (aqi <= 200) return { label: "Xấu", cls: "bad" };
    if (aqi <= 300) return { label: "Rất xấu", cls: "bad" };
    return { label: "Nguy hại", cls: "bad" };
  }

  const aqiUrl = (lat, lon) => AQI_API + "?" + new URLSearchParams({ latitude: fix(lat), longitude: fix(lon), current: "us_aqi,pm2_5,pm10", timezone: "Asia/Ho_Chi_Minh" });

  function parseAqi(j) {
    const c = j && j.current;
    if (!c || (c.us_aqi == null && c.pm2_5 == null)) return null;
    return { aqi: c.us_aqi ?? null, pm25: c.pm2_5 ?? null, pm10: c.pm10 ?? null };
  }

  async function loadAqi(lat, lon) {
    const k = AQI_KEY + fix(lat) + "," + fix(lon);
    try { const c = JSON.parse(sessionStorage.getItem(k)); if (c && Date.now() - c.at < TTL) return parseAqi(c.json); } catch { /* no cache */ }
    const r = await fetch(aqiUrl(lat, lon));
    if (!r.ok) throw new Error("HTTP " + r.status);
    const json = await r.json();
    try { sessionStorage.setItem(k, JSON.stringify({ at: Date.now(), json })); } catch { /* blocked */ }
    return parseAqi(json);
  }

  return { vnHourKey, sliceNextHours, aqiLevel, aqiUrl, parseAqi, loadAqi };
})();
