export const MESSAGES_ES_AR = {
  appName: 'AlertaClima',
  appSubtitle: 'Provincia de Buenos Aires',
  skipToContent: 'Saltar al contenido principal',
  nav: {
    label: 'Navegación principal',
    home: 'Inicio',
    risks: 'Riesgos',
    map: 'Mapa',
    settings: 'Ajustes',
  },
  header: {
    changeLocation: 'Cambiar ubicación',
    useGps: 'Usar mi ubicación (GPS)',
    refresh: 'Actualizar datos',
    refreshing: 'Actualizando...',
    toggleTheme: 'Cambiar tema claro/oscuro',
  },
  banners: {
    offlineTitle: 'Sin conexión a internet',
    offlineBody: 'Mostrando los últimos datos guardados del {{timestamp}}.',
    offlineEmpty: 'Sin conexión y sin datos guardados para esta ubicación.',
    serverErrorTitle: 'Servicio temporalmente no disponible',
    serverErrorBody:
      'El servidor respondió con un error (HTTP {{status}}) al consultar los datos. Intentá nuevamente en unos instantes.',
    serverErrorCachedBody:
      'El servidor respondió con un error (HTTP {{status}}) al actualizar. Mostrando los últimos datos guardados del {{timestamp}}.',
    outsidePbaTitle: 'Ubicación fuera de la Provincia de Buenos Aires',
    outsidePbaBody:
      'El clima y la calidad del aire funcionan normalmente, pero los focos satelitales FIRMS y los umbrales de inundación están calibrados para PBA + Delta del Paraná.',
    backToSanPedro: 'Volver a San Pedro',
    fallbackActive:
      'Fuente alternativa activa: MET Norway Locationforecast 2.0 (sin sensación térmica ni ráfagas).',
    rateLimited:
      'Se alcanzó el límite temporal de consultas (HTTP 429). Reintentá en aproximadamente {{minutes}} min.',
    gpsDenied:
      'No pudimos acceder a tu ubicación GPS. Mantenemos {{location}}; podés elegir cualquier localidad desde el buscador.',
    firmsMissingConfig:
      'Focos satelitales NASA FIRMS sin configurar en este servidor (FIRMS_MAP_KEY ausente). El riesgo de incendio se calcula con 30-30-30 y humo.',
  },
  weather: {
    currentTitle: 'Clima actual',
    feelsLike: 'Sensación térmica',
    humidity: 'Humedad',
    wind: 'Viento',
    gusts: 'Ráfagas',
    precipitation: 'Precipitación',
    hourlyTitle: 'Próximas 48 horas (UTC-3)',
    dailyTitle: 'Próximos 7 días',
    airQualityTitle: 'Aire y Humo',
    airQualityUnavailable: 'Calidad del aire temporalmente no disponible',
    viewSmokeDetail: 'Ver detalle de humo',
  },
  flood: {
    title: 'Riesgo de Inundación',
    detailTitle: 'Detalle de Inundación (Pluvial + Fluvial)',
    pluvialIndex: 'Sub-índice Pluvial',
    fluvialIndex: 'Sub-índice Fluvial (GloFAS)',
    rain24h: 'Lluvia 24 h',
    rain72h: 'Lluvia 72 h',
    rain7d: 'Antecedente 7 días',
    currentDischarge: 'Caudal actual',
    peak7d: 'Pico previsto 7 d',
    median365: 'Mediana anual (p50)',
    noRiverCell: 'Celda sin cauce fluvial principal en grilla GloFAS (5 km)',
    limitationsTitle: 'Limitaciones del modelo',
  },
  wildfire: {
    title: 'Incendios y Humo',
    detailTitle: 'Detalle de Incendios, Focos VIIRS y Humo',
    rule303030: 'Regla 30-30-30',
    dryDays: 'Días secos (< 2 mm)',
    hotspots15km: 'Focos ≤ 15 km',
    hotspots50km: 'Focos ≤ 50 km',
    nearestHotspot: 'Foco más cercano',
    smokeSection: 'Calidad del aire y humo (CAMS ~45 km)',
    limitationsTitle: 'Limitaciones científicas',
    viewOnMap: 'Ver en el mapa',
  },
  alerts: {
    title: 'Avisos estimados',
    badgeNonOfficial: 'Aviso estimado (no oficial)',
    empty: 'Sin avisos estimados activos para las próximas 24 horas.',
    smnCta: 'Consultar alertas oficiales en SAT SMN',
    recommendations: 'Recomendaciones preventivas',
    triggeredBy: 'Factores disparadores',
  },
  map: {
    title: 'Mapa interactivo PBA y Delta',
    layersLabel: 'Capas del mapa',
    layerHotspots: 'Focos FIRMS',
    layerHydrology: 'Hidrología y radios',
    layerSmoke: 'Indicador de humo/aire',
    filterAll: 'Todos',
    filterReliable: 'Alta y Nominal',
    window24h: '24 h',
    window48h: '48 h',
    toggleTable: 'Ver focos como tabla accesible',
    toggleMap: 'Volver al mapa interactivo',
    recenter: 'Centrar en ubicación',
    fallbackNotice:
      'Mostrando vista en tabla accesible (modo offline o teselas del mapa temporalmente no disponibles).',
  },
  common: {
    retry: 'Reintentar',
    close: 'Cerrar',
    updatedAt: 'Actualizado',
    source: 'Fuente',
    viewDetail: 'Ver detalle',
    loading: 'Cargando datos...',
    noData: '—',
  },
} as const;

export function interpolateMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : '',
  );
}
