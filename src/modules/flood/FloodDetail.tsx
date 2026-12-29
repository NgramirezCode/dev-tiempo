import { OFFICIAL_URLS } from '@shared/constants/sources';
import { formatCalendarDateAr, formatDateTimeAr } from '@shared/risk/datetime';
import {
  formatDischargeM3s,
  formatHeightM,
  formatNumberEsAr,
  formatPrecipitationMm,
  formatSignedDeltaM,
  formatWindDirectionCardinal,
} from '@shared/risk/units';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { HydrologyOfficialStatus, HydrologyTrend } from '@shared/schemas/hydrology';
import { ExternalLink, RefreshCw, Waves, Wind } from 'lucide-react';
import { useId } from 'react';
import { AttributionFooter } from '@/components/AttributionFooter';
import { RiskBadge } from '@/components/RiskBadge';
import { MESSAGES_ES_AR } from '@/i18n/es-AR';
import type { ClientApiError } from '@/services/apiClient';

interface FloodDetailProps {
  flood: FloodRiskSnapshot | null;
  error: ClientApiError | null;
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

export function FloodDetail({
  flood,
  error,
  isOfflineCache,
  cachedSavedAt,
  onRetry,
}: FloodDetailProps) {
  const corridorCaptionId = useId();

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
  const corridorStations = flood.corridorStations ?? [];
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
              labelOverride={`Estado oficial: ${OFFICIAL_STATUS_LABELS_ES[station.officialStatus]}`}
            />
          </div>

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

          {/* Barra accesible de altura vs. cotas oficiales */}
          <div
            className="gauge-bar-wrap"
            role="img"
            aria-label={`Altura actual ${formatHeightM(station.heightM)} en ${station.name}; cota de alerta ${formatHeightM(station.alertLevelM)}, evacuación ${formatHeightM(station.evacuationLevelM)}`}
          >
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
            <div className="gauge-bar-legend meta-text tabular-nums">
              <span>0,00 m</span>
              {station.alertLevelM !== null && (
                <span>Alerta: {formatHeightM(station.alertLevelM)}</span>
              )}
              {station.evacuationLevelM !== null && (
                <span>Evac.: {formatHeightM(station.evacuationLevelM)}</span>
              )}
              {station.zeroIgnM !== null && (
                <span>Cero IGN: {formatNumberEsAr(station.zeroIgnM, 3)} m</span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <a
              href={officialLinks.ina}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ minHeight: '36px', padding: '0.25rem 0.75rem' }}
            >
              <span>Consultar INA SIyAH</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
            <a
              href={officialLinks.pna}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ minHeight: '36px', padding: '0.25rem 0.75rem' }}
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
              {formatNumberEsAr(sudestada.sustainedSeWindKmh, 0)} km/h
              {sudestada.maxSeGustKmh
                ? ` (ráfagas ${formatNumberEsAr(sudestada.maxSeGustKmh, 0)} km/h)`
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
                <div className="card-header">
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
        <div
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Contenedor de tabla desplazable por teclado (WCAG 2.1.1)
          tabIndex={0}
          role="region"
          aria-labelledby={corridorCaptionId}
          className="table-wrapper"
        >
          <table className="data-table stations-table tabular-nums">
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
              {corridorStations.map((st) => (
                <tr
                  key={st.stationId}
                  className={st.role === 'primary' ? 'station-row-primary' : ''}
                >
                  <th scope="row">
                    {st.name}
                    {st.role === 'primary' ? ' (Local)' : ''}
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
                      labelOverride={OFFICIAL_STATUS_LABELS_ES[st.officialStatus]}
                    />
                  </td>
                  <td>{formatDateTimeAr(st.observedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Gráfico simple accesible de caudal GloFAS (tendencia de cuenca 7 d pasados + 14 d previstos) */}
      {flood.dischargeSeries.length > 0 && flood.fluvialMetrics.baselineP50M3s !== null && (
        <figure className="chart-box">
          <svg
            role="img"
            aria-label="Evolución del caudal fluvial modelado GloFAS de los últimos 7 días y próximos 14 días"
            viewBox={`0 0 ${Math.max(320, flood.dischargeSeries.length * 24)} 120`}
            style={{ width: '100%', height: '120px', display: 'block' }}
          >
            <title>Tendencia de caudal fluvial modelado GloFAS (m³/s)</title>
            {flood.fluvialMetrics.baselineP90M3s !== null && (
              <line
                x1="0"
                x2={Math.max(320, flood.dischargeSeries.length * 24)}
                y1={105 - (flood.fluvialMetrics.baselineP90M3s / maxSeriesVal) * 90}
                y2={105 - (flood.fluvialMetrics.baselineP90M3s / maxSeriesVal) * 90}
                stroke="var(--risk-high-border)"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
            )}
            {flood.dischargeSeries.map((pt, i) => {
              const val = pt.dischargeM3s ?? 0;
              const barHeight = Math.max(2, (val / maxSeriesVal) * 90);
              const x = i * 24 + 4;
              const y = 105 - barHeight;
              return (
                <rect
                  key={pt.date}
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
          </svg>
          <figcaption className="meta-text" style={{ marginTop: '4px' }}>
            Tendencia de cuenca (GloFAS 5 km): últimos 7 días (gris) y pronóstico 14 días (azul) ·
            Línea punteada: p90 de 5 años ({formatDischargeM3s(flood.fluvialMetrics.baselineP90M3s)}
            ).
          </figcaption>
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
