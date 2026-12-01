/**
 * Shared Weather & Forecast Service for Krishi Vaani
 * Single source of truth across weather.js, advisory.js, cropAlerts.js, and farmer.js:
 * OpenWeatherMap -> PostgreSQL weather_data persistence -> Open-Meteo fallback -> DB fallback.
 */
const axios = require('axios');
const { query } = require('../config/db');

const weatherCache = new Map();
const inFlightWeather = new Map();
const CACHE_TTL_CURRENT = 10 * 60 * 1000;  // 10 minutes
const CACHE_TTL_FORECAST = 30 * 60 * 1000; // 30 minutes

function getCacheKey(type, lat, lon) {
  return `${type}:${parseFloat(lat).toFixed(2)}:${parseFloat(lon).toFixed(2)}`;
}

function getFromCache(key) {
  const cached = weatherCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }
  weatherCache.delete(key);
  return null;
}

function setInCache(key, data, ttl) {
  if (weatherCache.size > 500) {
    const oldest = weatherCache.keys().next().value;
    if (oldest) weatherCache.delete(oldest);
  }
  weatherCache.set(key, {
    data,
    expiresAt: Date.now() + ttl
  });
}

function mapWmoToOpenWeather(code) {
  const c = Number(code) || 0;
  if (c === 0) return { main: 'Clear', description: 'clear sky', icon: '01d' };
  if (c === 1) return { main: 'Clear', description: 'mainly clear', icon: '01d' };
  if (c === 2) return { main: 'Clouds', description: 'partly cloudy', icon: '02d' };
  if (c === 3) return { main: 'Clouds', description: 'overcast', icon: '04d' };
  if (c === 45 || c === 48) return { main: 'Fog', description: 'fog', icon: '50d' };
  if (c >= 51 && c <= 55) return { main: 'Drizzle', description: 'light drizzle', icon: '09d' };
  if (c >= 61 && c <= 65) return { main: 'Rain', description: 'rain', icon: '10d' };
  if (c >= 71 && c <= 77) return { main: 'Snow', description: 'snow', icon: '13d' };
  if (c >= 80 && c <= 82) return { main: 'Rain', description: 'rain showers', icon: '09d' };
  if (c >= 95) return { main: 'Thunderstorm', description: 'thunderstorm', icon: '11d' };
  return { main: 'Clouds', description: 'scattered clouds', icon: '03d' };
}

async function fetchOpenMeteoCurrent(latitude, longitude) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,surface_pressure,wind_speed_10m&timezone=auto`;
    const res = await axios.get(url, { timeout: 7000 });
    const cur = res.data?.current;
    if (!cur) return null;
    const cond = mapWmoToOpenWeather(cur.weather_code);
    return {
      name: 'Local Farm',
      coord: { lat: latitude, lon: longitude },
      main: {
        temp: Math.round(cur.temperature_2m),
        feels_like: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
        humidity: Math.round(cur.relative_humidity_2m ?? 65),
        pressure: Math.round(cur.surface_pressure ?? 1012)
      },
      wind: {
        speed: parseFloat(((cur.wind_speed_10m || 0) / 3.6).toFixed(1))
      },
      rain: cur.precipitation ? { '1h': cur.precipitation } : undefined,
      visibility: 10000,
      weather: [{
        main: cond.main,
        description: cond.description,
        icon: cond.icon
      }],
      dt: Math.floor(Date.now() / 1000),
      _source: 'open-meteo'
    };
  } catch (e) {
    console.warn('Open-Meteo current fallback warning:', e.message);
    return null;
  }
}

async function fetchOpenMeteoForecast(latitude, longitude, maxHours = 48) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&hourly=temperature_2m,weather_code,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m&forecast_days=3&timezone=auto`;
    const res = await axios.get(url, { timeout: 7000 });
    const hourly = res.data?.hourly;
    if (!hourly || !Array.isArray(hourly.time)) return null;
    const list = [];
    const now = new Date();
    for (let i = 0; i < hourly.time.length; i++) {
      const dt = new Date(hourly.time[i]);
      if (dt >= now && list.length < maxHours) {
        const cond = mapWmoToOpenWeather(hourly.weather_code[i]);
        list.push({
          dt: Math.floor(dt.getTime() / 1000),
          dt_txt: hourly.time[i],
          main: {
            temp: Math.round(hourly.temperature_2m[i]),
            humidity: hourly.relative_humidity_2m?.[i] ?? 60
          },
          wind: {
            speed: parseFloat(((hourly.wind_speed_10m?.[i] || 0) / 3.6).toFixed(1))
          },
          rain: hourly.precipitation?.[i] ? { '1h': parseFloat((hourly.precipitation[i] || 0).toFixed(1)) } : undefined,
          pop: (hourly.precipitation_probability?.[i] || 0) / 100,
          weather: [{
            main: cond.main,
            description: cond.description,
            icon: cond.icon
          }]
        });
      }
    }
    return { list, _source: 'open-meteo' };
  } catch (e) {
    console.warn('Open-Meteo forecast fallback warning:', e.message);
    return null;
  }
}

async function saveWeatherToDb(lat, lon, weatherData) {
  try {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);
    const city = weatherData.name || '';
    const temp = weatherData.main?.temp ?? null;
    const feelsLike = weatherData.main?.feels_like ?? null;
    const humidity = weatherData.main?.humidity ?? null;
    const windSpeed = weatherData.wind?.speed ?? null;
    const condition = weatherData.weather?.[0]?.main || 'Unknown';
    const description = weatherData.weather?.[0]?.description || '';
    const precipitation = weatherData.rain?.['1h'] || weatherData.rain?.['3h'] || 0;
    const recordedAt = weatherData.dt ? new Date(weatherData.dt * 1000) : new Date();

    await query(`
      INSERT INTO weather_data (
        latitude, longitude, geom, city, temperature, feels_like,
        humidity, wind_speed, condition, description, precipitation,
        raw_data, recorded_at
      ) VALUES (
        $1, $2, ST_SetSRID(ST_MakePoint($2, $1), 4326), $3, $4, $5,
        $6, $7, $8, $9, $10, $11, $12
      )
    `, [
      latitude, longitude, city, temp, feelsLike,
      humidity, windSpeed, condition, description, precipitation,
      JSON.stringify(weatherData), recordedAt
    ]);
  } catch (err) {
    console.warn('⚠️ Non-fatal: Could not persist weather to DB:', err.message);
  }
}

async function getLatestStoredWeather(lat, lon) {
  try {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    const res = await query(`
      SELECT raw_data, recorded_at 
      FROM weather_data 
      WHERE ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 50000)
      ORDER BY recorded_at DESC 
      LIMIT 1
    `, [longitude, latitude]);

    if (res.rows.length > 0 && res.rows[0].raw_data) {
      const parsed = typeof res.rows[0].raw_data === 'string'
        ? JSON.parse(res.rows[0].raw_data)
        : res.rows[0].raw_data;
      const recDate = new Date(res.rows[0].recorded_at);
      const isStale = (Date.now() - recDate.getTime()) > (24 * 60 * 60 * 1000);
      return {
        ...parsed,
        _recordedAt: res.rows[0].recorded_at,
        _isStale: isStale,
        _source: 'postgres_cache'
      };
    }
  } catch (err) {
    console.warn('⚠️ Could not query fallback weather from DB:', err.message);
  }
  return null;
}

/**
 * Retrieve raw OpenWeather-compatible current weather payload.
 */
async function getCurrentWeather(lat, lon) {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lon);
  const cacheKey = getCacheKey('current', latitude, longitude);

  const cached = getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cached: true, fallback: Boolean(cached._isFallback) };
  }

  if (inFlightWeather.has(cacheKey)) {
    try {
      const shared = await inFlightWeather.get(cacheKey);
      return { data: shared, shared: true, fallback: Boolean(shared?._isFallback) };
    } catch (_) {
      // Proceed independently
    }
  }

  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (apiKey && apiKey !== 'mock_openweather_key') {
    const fetchPromise = (async () => {
      try {
        const url = `https://api.openweathermap.org/data/2.5/weather?lat=${latitude}&lon=${longitude}&appid=${apiKey}&units=metric`;
        const response = await axios.get(url, { timeout: 8000 });
        const weatherData = response.data;
        await saveWeatherToDb(latitude, longitude, weatherData);
        setInCache(cacheKey, weatherData, CACHE_TTL_CURRENT);
        return weatherData;
      } finally {
        inFlightWeather.delete(cacheKey);
      }
    })();

    inFlightWeather.set(cacheKey, fetchPromise);

    try {
      const data = await fetchPromise;
      return { data, cached: false, fallback: false };
    } catch (apiErr) {
      console.error('❌ OpenWeather API Error:', apiErr.response?.status || apiErr.message);
    }
  }

  const omData = await fetchOpenMeteoCurrent(latitude, longitude);
  if (omData) {
    const payload = { ...omData, _isFallback: true };
    setInCache(cacheKey, payload, CACHE_TTL_CURRENT);
    return { data: payload, cached: false, fallback: true };
  }

  const stored = await getLatestStoredWeather(latitude, longitude);
  if (stored) {
    return { data: { ...stored, _isFallback: true }, cached: false, fallback: true };
  }

  return { data: null, cached: false, fallback: false };
}

/**
 * Retrieve raw OpenWeather-compatible forecast payload.
 */
async function getForecastWeather(lat, lon, maxOpenMeteoHours = 8) {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lon);
  const cacheKey = getCacheKey(`forecast_${maxOpenMeteoHours}`, latitude, longitude);

  const cached = getFromCache(cacheKey);
  if (cached) {
    return { data: cached, cached: true, fallback: Boolean(cached._isFallback) };
  }

  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (apiKey && apiKey !== 'mock_openweather_key') {
    try {
      const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${latitude}&lon=${longitude}&appid=${apiKey}&units=metric`;
      const response = await axios.get(url, { timeout: 8000 });
      const forecastData = response.data;
      setInCache(cacheKey, forecastData, CACHE_TTL_FORECAST);
      return { data: forecastData, cached: false, fallback: false };
    } catch (apiErr) {
      console.error('❌ OpenWeather Forecast API Error:', apiErr.response?.status || apiErr.message);
    }
  }

  const omForecast = await fetchOpenMeteoForecast(latitude, longitude, maxOpenMeteoHours);
  if (omForecast) {
    const payload = { ...omForecast, _isFallback: true };
    setInCache(cacheKey, payload, CACHE_TTL_FORECAST);
    return { data: payload, cached: false, fallback: true };
  }

  return { data: null, cached: false, fallback: false };
}

/**
 * Normalized current weather structure for deterministic agronomic advisory rules.
 */
async function getAdvisoryWeather(lat, lon) {
  const { data } = await getCurrentWeather(lat, lon);
  if (data && data.main) {
    return {
      temp: Math.round(data.main.temp),
      humidity: Math.round(data.main.humidity ?? 60),
      windSpeedKmH: Math.round((data.wind?.speed || 0) * 3.6),
      weatherMain: data.weather?.[0]?.main || 'Clear',
      weatherDesc: data.weather?.[0]?.description || '',
      rain1hMm: data.rain?.['1h'] || data.rain?.['3h'] || 0,
      dt: data.dt || Math.floor(Date.now() / 1000),
      source: data._source || 'openweather',
      isStale: Boolean(data._isStale)
    };
  }

  return {
    temp: 27,
    humidity: 65,
    windSpeedKmH: 10,
    weatherMain: 'Clear',
    weatherDesc: 'clear sky',
    rain1hMm: 0,
    dt: Math.floor(Date.now() / 1000),
    source: 'fallback',
    isStale: true
  };
}

/**
 * Normalized 48-hour forecast list for deterministic agronomic advisory rules.
 */
async function getAdvisoryForecast48h(lat, lon) {
  const { data } = await getForecastWeather(lat, lon, 48);
  if (!data || !Array.isArray(data.list)) return [];

  const isOpenMeteo = data._source === 'open-meteo';
  if (isOpenMeteo) {
    return data.list.slice(0, 48).map(item => ({
      time: item.dt_txt,
      dt: item.dt,
      temp: Math.round(item.main?.temp ?? 25),
      humidity: Math.round(item.main?.humidity ?? 60),
      windSpeedKmH: Math.round((item.wind?.speed || 0) * 3.6),
      rainMm: item.rain?.['1h'] || 0,
      popPercent: Math.round((item.pop || 0) * 100),
      weatherMain: item.weather?.[0]?.main || 'Clear',
      intervalHours: 1
    }));
  }

  return data.list.slice(0, 16).map(item => ({
    time: item.dt_txt,
    dt: item.dt,
    temp: Math.round(item.main?.temp ?? 25),
    humidity: Math.round(item.main?.humidity ?? 60),
    windSpeedKmH: Math.round((item.wind?.speed || 0) * 3.6),
    rainMm: item.rain?.['3h'] || 0,
    popPercent: Math.round((item.pop || 0) * 100),
    weatherMain: item.weather?.[0]?.main || 'Clear',
    intervalHours: 3
  }));
}

module.exports = {
  getCurrentWeather,
  getForecastWeather,
  getAdvisoryWeather,
  getAdvisoryForecast48h,
  getLatestStoredWeather,
  saveWeatherToDb,
  mapWmoToOpenWeather
};
