const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const Farmer = require('../models/Farmer');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const { getCurrentWeather, getForecastWeather } = require('../services/weatherService');

router.use(optionalFarmerAuth);

// Helper to log weather query if farmer is logged in
function logWeatherActivity(req, lat, lon, city = '') {
  if (req.farmerId) {
    Farmer.logActivity(req.farmerId, 'WEATHER_VIEW', { lat, lon, city }).catch(() => {});
  }
}

// GET /api/weather/current
router.get('/current', async (req, res) => {
  try {
    const { lat, lon } = req.query;

    if (lat === undefined || lon === undefined || isNaN(parseFloat(lat)) || isNaN(parseFloat(lon))) {
      return res.status(400).json({ error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.' });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Coordinates out of bounds: latitude must be between -90 and 90, longitude between -180 and 180.' });
    }

    const { data, cached, shared } = await getCurrentWeather(latitude, longitude);
    if (!data) {
      const status = !process.env.OPENWEATHER_API_KEY ? 503 : 502;
      return res.status(status).json({
        error: status === 503
          ? 'Weather service is temporarily unconfigured.'
          : 'Unable to retrieve real-time weather at this moment. Please try again shortly.'
      });
    }

    if (!cached && !shared) {
      logWeatherActivity(req, latitude, longitude, data.name || '');
    }

    return res.json({
      ...data,
      ...(cached ? { _cached: true } : {}),
      ...(shared ? { _shared: true } : {})
    });
  } catch (error) {
    console.error('Weather Route Server Error:', error);
    res.status(500).json({ error: 'Internal server error processing weather request.' });
  }
});

// GET /api/weather/forecast
router.get('/forecast', async (req, res) => {
  try {
    const { lat, lon } = req.query;

    if (lat === undefined || lon === undefined || isNaN(parseFloat(lat)) || isNaN(parseFloat(lon))) {
      return res.status(400).json({ error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.' });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Coordinates out of bounds.' });
    }

    const { data, cached } = await getForecastWeather(latitude, longitude, 8);
    if (!data) {
      const status = !process.env.OPENWEATHER_API_KEY ? 503 : 502;
      return res.status(status).json({
        error: status === 503
          ? 'Weather forecast service is temporarily unconfigured.'
          : 'Unable to retrieve weather forecast at this moment. Please try again shortly.'
      });
    }

    return res.json({
      ...data,
      ...(cached ? { _cached: true } : {})
    });
  } catch (error) {
    console.error('Forecast Route Server Error:', error);
    res.status(500).json({ error: 'Internal server error processing forecast request.' });
  }
});

// GET /api/weather/farmer/:id (Location-based weather for a registered farmer)
router.get('/farmer/:id', requireFarmerAuth, async (req, res) => {
  try {
    if (String(req.farmerId) !== String(req.params.id)) {
      return res.status(403).json({ error: 'Forbidden: You can only view weather telemetry for your own farm location.' });
    }
    const farmer = await Farmer.findById(req.params.id);
    if (!farmer) return res.status(404).json({ error: 'Farmer not found.' });

    const [lon, lat] = farmer.location.coordinates;
    const { data } = await getCurrentWeather(lat, lon);
    if (!data) {
      return res.status(503).json({ error: 'Weather service unconfigured.' });
    }

    res.json({
      farmer: { id: farmer.id, name: farmer.name, city: farmer.city, coordinates: [lon, lat] },
      weather: data
    });
  } catch (error) {
    console.error('Farmer Weather Error:', error.message);
    res.status(500).json({ error: 'Failed to retrieve farmer weather data.' });
  }
});

// Trigger AlertGuard check via authorized Vercel cron
const { runAlertGuardCheck } = require('../scheduler/alertGuard');

function verifyCronSecret(req, res, next) {
  const authHeader = req.headers['authorization'];
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const providedSecret = bearerToken || req.headers['x-cron-secret'];

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || !providedSecret) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid CRON_SECRET is required to execute check-alerts.'
    });
  }

  const a = Buffer.from(String(providedSecret), 'utf8');
  const b = Buffer.from(String(cronSecret), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid CRON_SECRET is required to execute check-alerts.'
    });
  }
  next();
}

router.get('/check-alerts', verifyCronSecret, async (req, res) => {
  try {
    const stats = await runAlertGuardCheck();
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      stats
    });
  } catch (err) {
    console.error('Weather check-alerts Error:', err);
    res.status(500).json({
      success: false,
      error: 'Failed to execute weather alerts check.'
    });
  }
});

module.exports = router;
