import { shiftIsoDate } from '@shared/risk/datetime';

export function buildOpenMeteoForecastFixture(overrides?: {
  tempC?: number;
  humidityPct?: number;
  windKmh?: number;
  gustsKmh?: number;
  weatherCode?: number;
  rain24h?: number;
  pastDailyRain?: number[];
}) {
  const today = '2026-12-29';
  const temp = overrides?.tempC ?? 24.5;
  const humidity = overrides?.humidityPct ?? 62;
  const wind = overrides?.windKmh ?? 16.2;
  const gusts = overrides?.gustsKmh ?? 29.5;
  const weatherCode = overrides?.weatherCode ?? 1;
  const hourlyRainValue = overrides?.rain24h !== undefined ? overrides.rain24h / 24 : 0;

  // 7 días pasados + 7 días futuros = 14 días
  const dailyDates: string[] = [];
  for (let d = -7; d < 7; d += 1) {
    dailyDates.push(shiftIsoDate(today, d));
  }

  const pastRain = overrides?.pastDailyRain ?? [0, 0, 1.2, 0, 0, 0, 0];
  const dailyPrecip = [...pastRain, overrides?.rain24h ?? 0, 6.6, 0, 2.4, 0, 0, 0];

  // 72 horas pasadas + 72 horas futuras = 144 horas
  const hourlyTime: string[] = [];
  const hourlyTemp: number[] = [];
  const hourlyHumidity: number[] = [];
  const hourlyProb: number[] = [];
  const hourlyPrecip: number[] = [];
  const hourlyWmo: number[] = [];
  const hourlyWind: number[] = [];
  const hourlyGusts: number[] = [];
  const hourlyWindDir: number[] = [];

  const anchorMs = Date.parse('2026-12-29T12:00:00Z'); // 09:00 ART
  for (let h = -72; h < 72; h += 1) {
    const dt = new Date(anchorMs + h * 3_600_000 - 3 * 3_600_000);
    const isoLocal = dt.toISOString().slice(0, 16);
    hourlyTime.push(isoLocal);
    hourlyTemp.push(temp + (h % 6) * 0.5);
    hourlyHumidity.push(humidity);
    hourlyProb.push(hourlyRainValue > 0 ? 80 : 15);
    hourlyPrecip.push(h >= 0 && h < 24 ? hourlyRainValue : 0);
    hourlyWmo.push(h === 0 ? weatherCode : 1);
    hourlyWind.push(wind);
    hourlyGusts.push(gusts);
    hourlyWindDir.push(35);
  }

  return {
    latitude: -33.68,
    longitude: -59.67,
    utc_offset_seconds: -10800,
    timezone: 'America/Argentina/Buenos_Aires',
    timezone_abbreviation: 'GMT-3',
    elevation: 29,
    current: {
      time: '2026-12-29T09:00',
      interval: 900,
      temperature_2m: temp,
      relative_humidity_2m: humidity,
      apparent_temperature: temp + 1.2,
      precipitation: hourlyRainValue,
      weather_code: weatherCode,
      wind_speed_10m: wind,
      wind_direction_10m: 35,
      wind_gusts_10m: gusts,
      is_day: 1,
    },
    hourly: {
      time: hourlyTime,
      temperature_2m: hourlyTemp,
      relative_humidity_2m: hourlyHumidity,
      precipitation_probability: hourlyProb,
      precipitation: hourlyPrecip,
      weather_code: hourlyWmo,
      wind_speed_10m: hourlyWind,
      wind_gusts_10m: hourlyGusts,
      wind_direction_10m: hourlyWindDir,
    },
    daily: {
      time: dailyDates,
      weather_code: dailyDates.map((_, idx) => (idx === 7 ? weatherCode : idx === 8 ? 95 : 1)),
      temperature_2m_max: dailyDates.map(() => temp + 4),
      temperature_2m_min: dailyDates.map(() => temp - 7),
      precipitation_sum: dailyPrecip,
      precipitation_probability_max: dailyDates.map((_, idx) => (idx === 8 ? 85 : 20)),
      wind_speed_10m_max: dailyDates.map(() => wind + 6),
      wind_gusts_10m_max: dailyDates.map((_, idx) => (idx === 8 ? Math.max(gusts, 65) : gusts)),
    },
  };
}

export const MET_NORWAY_COMPACT_SAN_PEDRO = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [-59.67, -33.68, 29] },
  properties: {
    meta: {
      updated_at: '2026-12-29T12:00:00Z',
      units: {
        air_pressure_at_sea_level: 'hPa',
        air_temperature: 'celsius',
        precipitation_amount: 'mm',
        relative_humidity: '%',
        wind_from_direction: 'degrees',
        wind_speed: 'm/s',
      },
    },
    timeseries: [
      {
        time: '2026-12-29T12:00:00Z',
        data: {
          instant: {
            details: {
              air_pressure_at_sea_level: 1013.4,
              air_temperature: 23.8,
              relative_humidity: 70.0,
              wind_from_direction: 45.0,
              wind_speed: 5.0, // 5.0 m/s = 18.0 km/h
            },
          },
          next_1_hours: {
            summary: { symbol_code: 'partlycloudy_day' },
            details: { precipitation_amount: 0.4 },
          },
          next_6_hours: {
            summary: { symbol_code: 'lightrain_day' },
            details: { precipitation_amount: 2.1 },
          },
        },
      },
      {
        time: '2026-12-29T15:00:00Z',
        data: {
          instant: {
            details: {
              air_temperature: 26.5,
              relative_humidity: 58.0,
              wind_from_direction: 50.0,
              wind_speed: 6.0,
            },
          },
          next_1_hours: {
            summary: { symbol_code: 'clearsky_day' },
            details: { precipitation_amount: 0.0 },
          },
        },
      },
    ],
  },
};

export function buildAirQualityFixture(overrides?: { pm25?: number; usAqi?: number }) {
  const pm25 = overrides?.pm25 ?? 4.6;
  const usAqi = overrides?.usAqi ?? 23;
  return {
    latitude: -33.7,
    longitude: -59.7,
    utc_offset_seconds: -10800,
    timezone: 'America/Argentina/Buenos_Aires',
    current: {
      time: '2026-12-29T09:00',
      pm2_5: pm25,
      pm10: pm25 * 1.35,
      carbon_monoxide: 112.0,
      us_aqi: usAqi,
      european_aqi: Math.round(usAqi * 0.8),
    },
    hourly: {
      time: ['2026-12-29T09:00', '2026-12-29T10:00', '2026-12-29T11:00'],
      pm2_5: [pm25, pm25 + 0.8, pm25 + 1.2],
      us_aqi: [usAqi, usAqi + 2, usAqi + 4],
    },
  };
}

export function buildFloodFixture(mode: 'surge' | 'normal' | 'no_river', today = '2026-12-29') {
  const times: string[] = [];
  const discharge: (number | null)[] = [];
  const p75: (number | null)[] = [];
  const maxArr: (number | null)[] = [];

  for (let d = -365; d <= 14; d += 1) {
    times.push(shiftIsoDate(today, d));
    if (mode === 'no_river') {
      discharge.push(d % 15 === 0 ? null : 0.25);
      p75.push(0.3);
      maxArr.push(0.4);
    } else if (mode === 'normal') {
      const val = 13500 + (d % 20) * 120;
      discharge.push(val);
      p75.push(val + 300);
      maxArr.push(val + 600);
    } else {
      // Escenario real de crecida Paraná en San Pedro (~14.000 mediana, pico ~42.657)
      let val: number;
      if (d < -30) {
        val = 11000 + ((d + 365) % 40) * 180;
      } else if (d < 0) {
        val = 18000 + (d + 30) * 820;
      } else {
        val = Math.max(38000, 42363 - d * 190);
      }
      discharge.push(val);
      p75.push(val + 450);
      maxArr.push(val + 900);
    }
  }

  return {
    latitude: -33.675,
    longitude: -59.675,
    utc_offset_seconds: 0,
    timezone: 'GMT',
    daily: {
      time: times,
      river_discharge: discharge,
      river_discharge_p75: p75,
      river_discharge_max: maxArr,
    },
  };
}

export const NASA_FIRMS_SNPP_CSV = [
  'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight',
  '-33.5900,-59.6100,342.1,0.41,0.37,2026-12-29,45,N,VIIRS,h,2.0NRT,298.4,34.8,N',
  '-33.6100,-59.5800,331.4,0.41,0.37,2026-12-28,1742,N,VIIRS,n,2.0NRT,295.2,14.2,D',
  '-33.9200,-59.3500,318.0,0.41,0.37,2026-12-28,1742,N,VIIRS,l,2.0NRT,292.0,4.5,D',
].join('\n');

export const NASA_FIRMS_NOAA20_CSV = [
  'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight',
  // Duplicado intencional de SNPP para verificar deduplicación
  '-33.5900,-59.6100,342.1,0.41,0.37,2026-12-29,45,N,VIIRS,h,2.0NRT,298.4,34.8,N',
  // Foco nuevo NOAA-20 en islas frente a San Pedro
  '-33.6050,-59.6020,351.2,0.40,0.36,2026-12-29,1610,N20,VIIRS,h,2.0NRT,301.1,52.4,D',
].join('\n');

export const NASA_FIRMS_EMPTY_CSV =
  'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight\n';

export const OPEN_METEO_GEOCODE_SAN_PEDRO = {
  results: [
    {
      id: 3428577,
      name: 'San Pedro',
      latitude: -26.6218,
      longitude: -54.10902,
      country_code: 'AR',
      timezone: 'America/Argentina/Cordoba',
      population: 23736,
      admin1: 'Provincia de Misiones',
      admin2: 'Departamento de San Pedro',
    },
    {
      id: 3428576,
      name: 'San Pedro',
      latitude: -33.67918,
      longitude: -59.66633,
      elevation: 30,
      country_code: 'AR',
      timezone: 'America/Argentina/Buenos_Aires',
      population: 47452,
      admin1: 'Buenos Aires',
      admin2: 'Partido de San Pedro',
    },
    {
      id: 3837056,
      name: 'San Pedro',
      latitude: -33.24,
      longitude: -65.99,
      country_code: 'AR',
      timezone: 'America/Argentina/San_Luis',
      population: 5000,
      admin1: 'San Luis',
    },
  ],
};

export function buildInaWfsCorridorFixture(observedIso = new Date().toISOString()) {
  const mkFeature = (props: {
    unid: number;
    series_id: number;
    nombre: string;
    tabla: string;
    valor: number;
    valor_precedente: number;
    tendencia: string;
    estado: string;
    alerta: number;
    evac: number;
    bajas: number | null;
    cero_ign: number | null;
    lon: number;
    lat: number;
    fecha?: string;
  }) => ({
    type: 'Feature',
    id: `ultimas_alturas_con_timeseries.${props.unid}`,
    geometry: {
      type: 'Point',
      coordinates: [props.lon, props.lat],
    },
    properties: {
      unid: props.unid,
      series_id: props.series_id,
      nombre: props.nombre,
      tabla: props.tabla,
      valor: props.valor,
      valor_precedente: props.valor_precedente,
      fecha: props.fecha ?? observedIso,
      timeend: props.fecha ?? observedIso,
      tendencia: props.tendencia,
      estado: props.estado,
      nivel_de_alerta: props.alerta,
      nivel_de_evacuacion: props.evac,
      nivel_de_aguas_bajas: props.bajas,
      cero_ign: props.cero_ign,
      timeseries: JSON.stringify([
        ['2026-12-28T03:00:00.000Z', String(props.valor_precedente)],
        [props.fecha ?? observedIso, String(props.valor)],
      ]),
    },
  });

  const fresherSat2Iso = new Date(Date.parse(observedIso) + 3_600_000).toISOString();

  return {
    type: 'FeatureCollection',
    features: [
      mkFeature({
        unid: 31,
        series_id: 31,
        nombre: 'Diamante',
        tabla: 'alturas_prefe',
        valor: 5.82,
        valor_precedente: 5.79,
        tendencia: 'crece',
        estado: 'evacuación',
        alerta: 5.3,
        evac: 5.5,
        bajas: null,
        cero_ign: null,
        lon: -60.65,
        lat: -32.066,
      }),
      mkFeature({
        unid: 32,
        series_id: 32,
        nombre: 'Victoria',
        tabla: 'alturas_prefe',
        valor: 5.36,
        valor_precedente: 5.34,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 4.6,
        evac: 5.9,
        bajas: 2.48,
        cero_ign: 1.536,
        lon: -60.2196,
        lat: -32.6559,
      }),
      mkFeature({
        unid: 5894,
        series_id: 29438,
        nombre: 'Riacho Victoria - Victoria',
        tabla: 'sat2',
        valor: 5.41,
        valor_precedente: 5.38,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 4.6,
        evac: 5.9,
        bajas: 2.6,
        cero_ign: 1.536,
        lon: -60.1653,
        lat: -32.6317,
        fecha: fresherSat2Iso,
      }),
      mkFeature({
        unid: 34,
        series_id: 34,
        nombre: 'Rosario',
        tabla: 'alturas_prefe',
        valor: 5.09,
        valor_precedente: 5.04,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 5.0,
        evac: 5.25,
        bajas: 1.64,
        cero_ign: 2.923,
        lon: -60.6308,
        lat: -32.9433,
      }),
      mkFeature({
        unid: 5893,
        series_id: 29435,
        nombre: 'Paraná - Rosario',
        tabla: 'sat2',
        valor: 5.03,
        valor_precedente: 4.98,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 5.0,
        evac: 5.25,
        bajas: 1.64,
        cero_ign: 2.923,
        lon: -60.6256,
        lat: -32.9514,
        fecha: fresherSat2Iso,
      }),
      mkFeature({
        unid: 37,
        series_id: 37,
        nombre: 'Ramallo',
        tabla: 'alturas_prefe',
        valor: 3.69,
        valor_precedente: 3.66,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 3.5,
        evac: 4.0,
        bajas: 1.1,
        cero_ign: 1.642,
        lon: -59.9957,
        lat: -33.4781,
      }),
      mkFeature({
        unid: 38,
        series_id: 38,
        nombre: 'San Pedro',
        tabla: 'alturas_prefe',
        valor: 3.17,
        valor_precedente: 3.12,
        tendencia: 'crece',
        estado: 'normal',
        alerta: 3.4000000953674316,
        evac: 3.5999999046325684,
        bajas: 0.8399999737739563,
        cero_ign: 0.714,
        lon: -59.6497,
        lat: -33.6745,
      }),
      mkFeature({
        unid: 39,
        series_id: 39,
        nombre: 'Baradero',
        tabla: 'alturas_prefe',
        valor: 2.93,
        valor_precedente: 2.9,
        tendencia: 'crece',
        estado: 'alerta',
        alerta: 2.7,
        evac: 3.1,
        bajas: 0.7,
        cero_ign: 0.641,
        lon: -59.4956,
        lat: -33.8007,
      }),
      mkFeature({
        unid: 40,
        series_id: 40,
        nombre: 'Zárate',
        tabla: 'alturas_prefe',
        valor: 1.6,
        valor_precedente: 1.82,
        tendencia: 'baja',
        estado: 'normal',
        alerta: 2.0,
        evac: 2.2,
        bajas: 0.25,
        cero_ign: 0.243,
        lon: -59.0109,
        lat: -34.0988,
      }),
    ],
  };
}

export const INA_A5_SAN_PEDRO_SERIES_FIXTURE = [
  { series_id: 38, timestart: '2026-12-28T03:00:00.000Z', valor: 3.12 },
  { series_id: 38, timestart: '2026-12-29T03:00:00.000Z', valor: 3.17 },
];
