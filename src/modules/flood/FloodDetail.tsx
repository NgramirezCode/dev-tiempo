import { OFFICIAL_URLS } from '@shared/constants/sources';
import { formatCalendarDateAr, formatDateTimeAr } from '@shared/risk/datetime';
import {
  formatDischargeM3s,
  formatHeightM,
  formatNumberEsAr,
  formatPrecipitationMm,
  formatSignedDeltaM,
  formatWindDirectionCardinal,
  formatWindSpeed,
} from '@shared/risk/units';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { HydrologyOfficialStatus, HydrologyTrend } from '@shared/schemas/hydrology';
import type { WindUnit } from '@shared/schemas/preferences';
import { ExternalLink, RefreshCw, Waves, Wind } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import {
  COMPACT_CORRIDOR_LIMIT,
  selectCompactCorridorStations,
  useCompactViewport,
} from '@/modules/flood/corridorCompact';
import type { ClientApiError } from '@/services/apiClient';

interface FloodDetailProps {
  flood: FloodRiskSnapshot | null;
  error: ClientApiError | null;
  windUnit?: WindUnit;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
  onRetry: () => void;
}

const OFFICIAL_STATUS_LABELS_ES: Record<HydrologyOfficialStatus, string> = {
  low_water: 'Aguas bajas',
  normal: 'Normal',
  alert: 'Alerta',
  evacuation: 'Evacuación',
  unknown: 'Sin clasificar',
};

const TREND_LABELS_ES: Record<HydrologyTrend, string> = {
  rising: 'Crece',
  steady: 'Estacionario',
  falling: 'Baja',
  unknown: 'Sin tendencia',
};

function statusToRiskLevel(status: HydrologyOfficialStatus) {
  if (status === 'evacuation') return 'very_high' as const;
  if (status === 'alert') return 'high' as const;
  if (status === 'low_water') return 'moderate' as const;
  return 'low' as const;
}

function getGaugeLabelTransform(pct: number): string {
  if (pct <= 16) return 'translateX(0%)';
  if (pct >= 84) return 'translateX(-95%)';
  if (pct >= 72) return 'translateX(-75%)';
  return 'translateX(-50%)';
}

function formatShortDayMonth(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function FloodDetail({
  flood,
  error,
  windUnit = 'kmh',
  isOfflineCache,
  cachedSavedAt,
  onRetry,
}: FloodDetailProps) {
  const corridorCaptionId = useId();
  const corridorTableId = useId();
  const isCompactViewport = useCompactViewport();
  const [corridorExpanded, setCorridorExpanded] = useState(false);

  const corridorStations = useMemo(() => flood?.corridorStations ?? [], [flood?.corridorStations]);
  const canCollapseCorridor = isCompactViewport && corridorStations.length > COMPACT_CORRIDOR_LIMIT;
  const visibleCorridorStations = useMemo(
    () =>
      canCollapseCorridor && !corridorExpanded
        ? selectCompactCorridorStations(corridorStations)
        : corridorStations,
    [canCollapseCorridor, corridorExpanded, corridorStations],
  );

  if (!flood) {
    return (
      <section className="card" role="alert">
        <div className="card-title-row">
          <Waves size={20} aria-hidden="true" />
          <h2>{MESSAGES_ES_AR.flood.detailTitle}</h2>
        </div>
        <p className="meta-text">
          {error?.userMessage ?? 'Sin datos disponibles del modelo hidrológico en este momento.'}
        </p>
        <div>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>{MESSAGES_ES_AR.common.retry}</span>
          </button>
        </div>
      </section>
    );
  }

  const station = flood.primaryStation ?? null;
  const sudestada = flood.sudestadaMetrics ?? null;
  const topoZones = flood.topographicZones ?? [];
  const officialLinks = flood.officialLinks ?? {
    ina: OFFICIAL_URLS.inaPortal,
    pna: OFFICIAL_URLS.pnaAlturas,
  };

  const maxSeriesVal = Math.max(
    1,
    ...flood.dischargeSeries.map((pt) => pt.dischargeM3s ?? 0),
    flood.fluvialMetrics.baselineP90M3s ?? 0,
  );

  // Escala visual para la barra de cotas del hidrómetro local
  const gaugeMaxM = station
    ? Math.max(station.heightM + 0.5, (station.evacuationLevelM ?? station.heightM + 0.5) + 0.6, 1)
    : 1;
  const heightPct = station ? Math.min(100, Math.max(2, (station.heightM / gaugeMaxM) * 100)) : 0;
  const alertPct =
    station?.alertLevelM !== null && station?.alertLevelM !== undefined
      ? Math.min(98, Math.max(2, (station.alertLevelM / gaugeMaxM) * 100))
      : null;
  const evacPct =
    station?.evacuationLevelM !== null && station?.evacuationLevelM !== undefined
      ? Math.min(98, Math.max(2, (station.evacuationLevelM / gaugeMaxM) * 100))
      : null;

  // Geometría del gráfico SVG GloFAS con márgenes de escala, fechas y margen derecho dedicado para píldora p90
  const chartLeftPad = 56;
  const chartRightPad = 44;
  const chartTopPad = 16;
  const chartPlotHeight = 92;
  const chartBottomPad = 24;
  const chartBarStep = 24;
  const chartPlotWidth = Math.max(260, flood.dischargeSeries.length * chartBarStep);
  const chartViewWidth = chartLeftPad + chartPlotWidth + chartRightPad;
  const chartViewHeight = chartTopPad + chartPlotHeight + chartBottomPad;
  const chartBaselineY = chartTopPad + chartPlotHeight;
  const firstForecastIdx = flood.dischargeSeries.findIndex((pt) => pt.isForecast);
  const p90LineY =
    flood.fluvialMetrics.baselineP90M3s !== null
      ? chartBaselineY - (flood.fluvialMetrics.baselineP90M3s / maxSeriesVal) * chartPlotHeight
      : null;
  const p90PillWidth = 34;
  const p90PillHeight = 16;
  const p90PillX = chartLeftPad + chartPlotWidth + 6;
  const p90PillY =
    p90LineY !== null
      ? Math.min(
          chartBaselineY - p90PillHeight,
          Math.max(chartTopPad - 4, p90LineY - p90PillHeight / 2),
        )
      : null;

  return (
    <section className="card" aria-labelledby="flood-detail-heading">
      <div className="card-header">
        <span className="card-title-row">
          <Waves size={20} aria-hidden="true" />
          <h2 id="flood-detail-heading">{MESSAGES_ES_AR.flood.detailTitle}</h2>
        </span>
        <RiskBadge level={flood.level} prefix={`Puntaje ${flood.score}/100`} />
      </div>

      {flood.status === 'degraded' && (
        <div className="banner banner-info" role="status">
          <span>
            Evaluación parcial (degradada): alguna sub-fuente no estuvo disponible en la última
            consulta.
          </span>
        </div>
      )}

      {/* Bloque primario: Altura real del Río Paraná (INA SIyAH / PNA) */}
      {station && (
        <div className="hydrology-station-panel">
          <div className="card-header">
            <div>
              <h3>
                Puerto {station.name} · {station.river}
              </h3>
              <p className="meta-text tabular-nums">
                Lectura oficial (
                {station.telemetryKind === 'sat2_hourly' ? 'SAT2 horario' : 'Escala PNA'}
                ): {formatDateTimeAr(station.observedAt)}
                {station.isStale ? ' · Dato antiguo (> 24 h)' : ''}
              </p>
            </div>
            <RiskBadge
              level={statusToRiskLevel(station.officialStatus)}
              toneOverride={station.officialStatus === 'low_water' ? 'low_water' : undefined}
              labelOverride={`Estado oficial: ${OFFICIAL_STATUS_LABELS_ES[station.officialStatus]}`}
            />
          </div>

          {station.isStale && (
            <div className="banner banner-warning" role="status">
              <span>
                Lectura oficial antigua (&gt; 24 h): esta altura se muestra solo como referencia
                histórica y no se mezcla con el puntaje hidrológico actual (calculado con lluvia y
                caudal GloFAS).
              </span>
            </div>
          )}

          <div className="metrics-grid">
            <div className="metric-item">
              <span className="metric-label">{MESSAGES_ES_AR.flood.riverHeight}</span>
              <span className="metric-value tabular-nums" style={{ fontSize: '1.25rem' }}>
                {formatHeightM(station.heightM)}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Variación 24 h / Tendencia</span>
              <span className="metric-value tabular-nums">
                {formatSignedDeltaM(station.delta24hM)} · {TREND_LABELS_ES[station.trend]}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Cota de Alerta oficial</span>
              <span className="metric-value tabular-nums">
                {formatHeightM(station.alertLevelM)}
              </span>
            </div>
            <div className="metric-item">
              <span className="metric-label">Cota de Evacuación oficial</span>
              <span className="metric-value tabular-nums">
                {formatHeightM(station.evacuationLevelM)}
              </span>
            </div>
          </div>

          {/* Barra accesible de altura vs. cotas oficiales (etiquetas ancladas a su marca porcentual) */}
          <div
            className="gauge-bar-wrap"
            role="img"
            aria-label={`Altura actual ${formatHeightM(station.heightM)} en ${station.name}; cota de alerta ${formatHeightM(station.alertLevelM)}, evacuación ${formatHeightM(station.evacuationLevelM)}`}
          >
            {alertPct !== null && station.alertLevelM !== null && (
              <div
                className="gauge-label-rail gauge-label-rail-top tabular-nums"
                aria-hidden="true"
              >
                <span
                  className="gauge-threshold-label gauge-threshold-alert"
                  style={{
                    left: `${alertPct}%`,
                    transform: getGaugeLabelTransform(alertPct),
                  }}
                >
                  Alerta {formatHeightM(station.alertLevelM)}
                </span>
                <span
                  className="gauge-threshold-stem gauge-threshold-stem-alert"
                  style={{ left: `${alertPct}%` }}
                />
              </div>
            )}

            <div className="gauge-bar-track">
              <div
                className={`gauge-bar-fill gauge-fill-${statusToRiskLevel(station.officialStatus)}`}
                style={{ width: `${heightPct}%` }}
              />
              {alertPct !== null && (
                <span
                  className="gauge-marker gauge-marker-alert"
                  style={{ left: `${alertPct}%` }}
                  title={`Alerta: ${formatHeightM(station.alertLevelM)}`}
                />
              )}
              {evacPct !== null && (
                <span
                  className="gauge-marker gauge-marker-evac"
                  style={{ left: `${evacPct}%` }}
                  title={`Evacuación: ${formatHeightM(station.evacuationLevelM)}`}
                />
              )}
            </div>

            {evacPct !== null && station.evacuationLevelM !== null && (
              <div
                className="gauge-label-rail gauge-label-rail-bottom tabular-nums"
                aria-hidden="true"
              >
                <span
                  className="gauge-threshold-stem gauge-threshold-stem-evac"
                  style={{ left: `${evacPct}%` }}
                />
                <span
                  className="gauge-threshold-label gauge-threshold-evac"
                  style={{
                    left: `${evacPct}%`,
                    transform: getGaugeLabelTransform(evacPct),
                  }}
                >
                  Evac. {formatHeightM(station.evacuationLevelM)}
                </span>
              </div>
            )}

            <div className="gauge-bar-legend meta-text tabular-nums">
              <span>Escala: 0,00 m – {formatHeightM(gaugeMaxM)}</span>
              {station.zeroIgnM !== null && (
                <span>
                  Cero IGN (referencia altimétrica): {formatNumberEsAr(station.zeroIgnM, 3)} m
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <a
              href={officialLinks.ina}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              <span>Consultar INA SIyAH</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
            <a
              href={officialLinks.pna}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
            >
              <span>Consultar Prefectura Naval (PNA)</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {/* Aviso de sudestada (viento SE–S represando el Paraná/Delta) */}
      {sudestada?.active && (
        <div
          className={`banner ${sudestada.severity === 'strong' ? 'banner-warning' : 'banner-info'}`}
          role="status"
        >
          <div className="banner-content">
            <Wind size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div className="tabular-nums">
              <strong>
                Factor Sudestada ({sudestada.severity === 'strong' ? 'Fuerte' : 'Moderada'}):
              </strong>{' '}
              viento del sector {formatWindDirectionCardinal(sudestada.dominantDirectionDeg)} hasta{' '}
              {formatWindSpeed(sudestada.sustainedSeWindKmh, windUnit)}
              {sudestada.maxSeGustKmh
                ? ` (ráfagas ${formatWindSpeed(sudestada.maxSeGustKmh, windUnit)})`
                : ''}{' '}
              durante {sudestada.durationHoursNext24h} h en las próximas 24 h (+
              {sudestada.bonusPoints} pts en zona ribereña/islas).
            </div>
          </div>
        </div>
      )}

      {/* Zonificación topológica: Barranca vs. Costanera/Puerto vs. Islas del Delta */}
      {topoZones.length > 0 && (
        <div>
          <h3 style={{ marginBottom: '0.5rem' }}>Impacto diferenciado por zona topográfica</h3>
          <div className="topo-grid">
            {topoZones.map((zone) => (
              <div key={zone.zone} className="topo-card">
                <div className="topo-card-header">
                  <strong>{zone.labelEs}</strong>
                  <RiskBadge level={zone.level} />
                </div>
                <span className="meta-text">{zone.elevationHintEs}</span>
                <p className="meta-text" style={{ color: 'var(--text-primary)' }}>
                  {zone.summaryEs}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Métricas consolidadas Pluvial + Fluvial / GloFAS */}
      <div className="metrics-grid">
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.pluvialIndex}</span>
          <span className="metric-value tabular-nums">
            {flood.pluvialSubIndex !== null ? `${flood.pluvialSubIndex} / 100` : '—'}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">
            {flood.hydrologySource === 'ina_real_gauge'
              ? MESSAGES_ES_AR.flood.gaugeIndex
              : MESSAGES_ES_AR.flood.fluvialIndex}
          </span>
          <span className="metric-value tabular-nums">
            {flood.fluvialSubIndex !== null
              ? `${flood.fluvialSubIndex} / 100`
              : flood.fluvialApplicable
                ? '—'
                : 'No aplica'}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain24h}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain24hMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain72h}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain72hMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.rain7d}</span>
          <span className="metric-value tabular-nums">
            {formatPrecipitationMm(flood.pluvialMetrics.rain7dAntecedentMm)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.currentDischarge}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.currentDischargeM3s)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.peak7d}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.peakForecast7dM3s)}
          </span>
        </div>
        <div className="metric-item">
          <span className="metric-label">{MESSAGES_ES_AR.flood.median365}</span>
          <span className="metric-value tabular-nums">
            {formatDischargeM3s(flood.fluvialMetrics.baselineP50M3s)}
            {flood.fluvialMetrics.ratioToMedian !== null
              ? ` (${formatNumberEsAr(flood.fluvialMetrics.ratioToMedian, 2)}×)`
              : ''}
          </span>
        </div>
      </div>

      {/* Tabla del corredor hidrométrico (aguas arriba -> estación local -> aguas abajo) */}
      {corridorStations.length > 0 && (
        <div className="corridor-table-section">
          <div
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Contenedor de tabla desplazable por teclado (WCAG 2.1.1)
            tabIndex={0}
            role="region"
            aria-labelledby={corridorCaptionId}
            className="table-wrapper table-wrapper-corridor"
          >
            <table id={corridorTableId} className="data-table stations-table tabular-nums">
              <caption id={corridorCaptionId}>
                Corredor Río Paraná y Delta (INA SIyAH / PNA — aguas arriba hacia aguas abajo)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Puerto</th>
                  <th scope="col">Altura</th>
                  <th scope="col">Var. 24 h</th>
                  <th scope="col">Alerta / Evac.</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Lectura (UTC-3)</th>
                </tr>
              </thead>
              <tbody>
                {visibleCorridorStations.map((st) => (
                  <tr
                    key={st.stationId}
                    className={st.role === 'primary' ? 'station-row-primary' : ''}
                  >
                    <th scope="row">
                      {st.name}
                      {st.role === 'primary' && <span className="station-local-pill">Local</span>}
                    </th>
                    <td>
                      <strong>{formatHeightM(st.heightM)}</strong>
                    </td>
                    <td>
                      {formatSignedDeltaM(st.delta24hM)} ({TREND_LABELS_ES[st.trend]})
                    </td>
                    <td>
                      {formatHeightM(st.alertLevelM)} / {formatHeightM(st.evacuationLevelM)}
                    </td>
                    <td>
                      <RiskBadge
                        level={statusToRiskLevel(st.officialStatus)}
                        toneOverride={st.officialStatus === 'low_water' ? 'low_water' : undefined}
                        labelOverride={OFFICIAL_STATUS_LABELS_ES[st.officialStatus]}
                      />
                    </td>
                    <td>{formatDateTimeAr(st.observedAt, undefined, undefined, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canCollapseCorridor && (
            <div className="corridor-toggle-wrap">
              <span className="meta-text">
                {corridorExpanded
                  ? `Mostrando las ${corridorStations.length} estaciones del corredor.`
                  : `Mostrando ${visibleCorridorStations.length} estaciones prioritarias de ${corridorStations.length}.`}
              </span>
              <button
                type="button"
                className="btn btn-secondary corridor-toggle-btn"
                aria-expanded={corridorExpanded}
                aria-controls={corridorTableId}
                onClick={() => setCorridorExpanded((prev) => !prev)}
              >
                {corridorExpanded
                  ? 'Mostrar solo estaciones principales'
                  : `Ver las ${corridorStations.length} estaciones del corredor`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Gráfico simple accesible de caudal GloFAS (tendencia de cuenca 7 d pasados + 14 d previstos) */}
      {flood.dischargeSeries.length > 0 && flood.fluvialMetrics.baselineP50M3s !== null && (
        <figure className="chart-box">
          <svg
            data-testid="glofas-chart"
            role="img"
            aria-label="Evolución del caudal fluvial modelado GloFAS de los últimos 7 días y próximos 14 días"
            viewBox={`0 0 ${chartViewWidth} ${chartViewHeight}`}
            style={{ width: '100%', height: 'auto', maxHeight: '165px', display: 'block' }}
          >
            <title>Tendencia de caudal fluvial modelado GloFAS (m³/s)</title>

            {/* Ejes y marcas mínimas de escala Y (m³/s) */}
            <line
              x1={chartLeftPad}
              x2={chartLeftPad + chartPlotWidth}
              y1={chartBaselineY}
              y2={chartBaselineY}
              stroke="var(--border)"
              strokeWidth="1"
            />
            <line
              x1={chartLeftPad}
              x2={chartLeftPad + chartPlotWidth}
              y1={chartTopPad}
              y2={chartTopPad}
              stroke="var(--border-subtle)"
              strokeDasharray="2 3"
              strokeWidth="1"
            />
            <text
              x={chartLeftPad - 6}
              y={chartTopPad + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--text-secondary)"
            >
              {formatNumberEsAr(Math.round(maxSeriesVal), 0)}
            </text>
            <text
              x={chartLeftPad - 6}
              y={chartBaselineY + 3}
              textAnchor="end"
              fontSize="10"
              fill="var(--text-secondary)"
            >
              0
            </text>
            <text
              x={chartLeftPad - 6}
              y={chartTopPad + chartPlotHeight / 2 + 3}
              textAnchor="end"
              fontSize="9"
              fill="var(--text-secondary)"
            >
              m³/s
            </text>

            {/* Línea de referencia p90 de 5 años (conectada a la píldora fuera del área de barras) */}
            {p90LineY !== null && (
              <line
                x1={chartLeftPad}
                x2={p90PillX}
                y1={p90LineY}
                y2={p90LineY}
                stroke="var(--risk-high-border)"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
            )}

            {/* Separador entre observado y pronóstico */}
            {firstForecastIdx > 0 && (
              <line
                x1={chartLeftPad + firstForecastIdx * chartBarStep}
                x2={chartLeftPad + firstForecastIdx * chartBarStep}
                y1={chartTopPad}
                y2={chartBaselineY}
                stroke="var(--border)"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
            )}

            {flood.dischargeSeries.map((pt, i) => {
              const val = pt.dischargeM3s ?? 0;
              const barHeight = Math.max(2, (val / maxSeriesVal) * chartPlotHeight);
              const x = chartLeftPad + i * chartBarStep + 4;
              const y = chartBaselineY - barHeight;
              return (
                <rect
                  key={pt.date}
                  className="glofas-bar"
                  data-testid="glofas-bar"
                  x={x}
                  y={y}
                  width="16"
                  height={barHeight}
                  rx="3"
                  fill={pt.isForecast ? 'var(--primary)' : 'var(--text-secondary)'}
                  opacity={pt.isForecast ? 0.9 : 0.55}
                >
                  <title>
                    {`${formatCalendarDateAr(pt.date, false)}: ${formatDischargeM3s(pt.dischargeM3s)}`}
                  </title>
                </rect>
              );
            })}

            {/* Píldora p90 en margen derecho reservado (fuera de las barras, alto contraste WCAG AA) */}
            {p90PillY !== null && (
              <g className="glofas-p90-pill" data-testid="glofas-p90-pill">
                <rect
                  className="glofas-p90-pill-bg"
                  x={p90PillX}
                  y={p90PillY}
                  width={p90PillWidth}
                  height={p90PillHeight}
                  rx="4"
                />
                <text
                  className="glofas-p90-pill-text"
                  x={p90PillX + p90PillWidth / 2}
                  y={p90PillY + p90PillHeight / 2 + 3.25}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  p90
                </text>
              </g>
            )}

            {/* Etiquetas mínimas de fechas en eje X */}
            {flood.dischargeSeries[0] && (
              <text
                x={chartLeftPad + 4}
                y={chartBaselineY + 15}
                textAnchor="start"
                fontSize="10"
                fill="var(--text-secondary)"
              >
                {formatShortDayMonth(flood.dischargeSeries[0].date)}
              </text>
            )}
            {firstForecastIdx > 1 &&
              firstForecastIdx < flood.dischargeSeries.length - 2 &&
              flood.dischargeSeries[firstForecastIdx] && (
                <text
                  x={chartLeftPad + firstForecastIdx * chartBarStep + 12}
                  y={chartBaselineY + 15}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="var(--text-primary)"
                >
                  {formatShortDayMonth(flood.dischargeSeries[firstForecastIdx].date)}
                </text>
              )}
            {flood.dischargeSeries.length > 1 && (
              <text
                x={chartLeftPad + (flood.dischargeSeries.length - 1) * chartBarStep + 20}
                y={chartBaselineY + 15}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-secondary)"
              >
                {formatShortDayMonth(flood.dischargeSeries[flood.dischargeSeries.length - 1]!.date)}
              </text>
            )}
          </svg>
          <figcaption className="meta-text" style={{ marginTop: '4px' }}>
            Tendencia de cuenca (GloFAS 5 km): últimos 7 días (gris) y pronóstico 14 días (azul) ·
            Línea punteada: percentil 90 histórico de 5 años (p90 ={' '}
            {formatDischargeM3s(flood.fluvialMetrics.baselineP90M3s)}).
          </figcaption>
          <details className="glofas-data-details">
            <summary>
              Ver tabla de datos del gráfico GloFAS ({flood.dischargeSeries.length} días)
            </summary>
            <div className="glofas-data-table-wrap">
              <table className="glofas-data-table tabular-nums">
                <caption className="visually-hidden">
                  Serie diaria de caudal modelado GloFAS
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Caudal</th>
                    <th scope="col">Tramo</th>
                  </tr>
                </thead>
                <tbody>
                  {flood.dischargeSeries.map((pt) => (
                    <tr key={pt.date}>
                      <th scope="row">{formatCalendarDateAr(pt.date, false)}</th>
                      <td>{formatDischargeM3s(pt.dischargeM3s)}</td>
                      <td>{pt.isForecast ? 'Pronóstico' : 'Observado'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </figure>
      )}

      {flood.factors.length > 0 && (
        <div>
          <h3 style={{ marginBottom: '0.5rem' }}>Factores considerados</h3>
          <ul className="factors-list">
            {flood.factors.map((factor) => (
              <li key={factor.id} className="factor-row">
                <span>{factor.label}</span>
                <span className="tabular-nums" style={{ fontWeight: 600 }}>
                  {factor.valueFormatted}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 style={{ marginBottom: '0.25rem' }}>{MESSAGES_ES_AR.flood.limitationsTitle}</h3>
        <ul className="limitations-list">
          {flood.limitations.map((lim) => (
            <li key={lim}>{lim}</li>
          ))}
        </ul>
      </div>

      <AttributionFooter
        attributions={flood.attributions}
        isOfflineCache={isOfflineCache}
        cachedSavedAt={cachedSavedAt}
      />
    </section>
  );
}
