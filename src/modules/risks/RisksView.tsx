import type { AirQualitySnapshot } from '@shared/schemas/airQuality';
import type { AlertItem } from '@shared/schemas/alerts';
import type { FloodRiskSnapshot } from '@shared/schemas/flood';
import type { TempUnit, WindUnit } from '@shared/schemas/preferences';
import type { WildfireSnapshot } from '@shared/schemas/wildfire';
import { AlertsPanel } from '@/modules/alerts/AlertsPanel';
import { FloodDetail } from '@/modules/flood/FloodDetail';
import { WildfireDetail } from '@/modules/wildfire/WildfireDetail';
import type { DomainErrors } from '@/services/useWeatherData';

interface RisksViewProps {
  alerts: AlertItem[];
  flood: FloodRiskSnapshot | null;
  wildfire: WildfireSnapshot | null;
  airQuality: AirQualitySnapshot | null;
  errors: DomainErrors;
  tempUnit: TempUnit;
  windUnit: WindUnit;
  isOfflineCache: boolean;
  cachedSavedAt: string | null;
  onRetryDomain: (domain: keyof DomainErrors) => void;
  onOpenMap: () => void;
}

export default function RisksView({
  alerts,
  flood,
  wildfire,
  airQuality,
  errors,
  tempUnit,
  windUnit,
  isOfflineCache,
  cachedSavedAt,
  onRetryDomain,
  onOpenMap,
}: RisksViewProps) {
  return (
    <>
      <AlertsPanel alerts={alerts} />
      <FloodDetail
        flood={flood}
        error={errors.flood}
        windUnit={windUnit}
        isOfflineCache={isOfflineCache}
        cachedSavedAt={cachedSavedAt}
        onRetry={() => onRetryDomain('flood')}
      />
      <WildfireDetail
        wildfire={wildfire}
        airQuality={airQuality}
        error={errors.wildfire}
        tempUnit={tempUnit}
        windUnit={windUnit}
        isOfflineCache={isOfflineCache}
        cachedSavedAt={cachedSavedAt}
        onRetry={() => onRetryDomain('wildfire')}
        onOpenMap={onOpenMap}
      />
    </>
  );
}
