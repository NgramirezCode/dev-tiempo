import { describeWmoCode } from '@shared/constants/wmo';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  HelpCircle,
  Moon,
  Sun,
} from 'lucide-react';

interface WeatherIconProps {
  weatherCode: number | null;
  isDay?: boolean;
  size?: number;
}

export function WeatherIcon({ weatherCode, isDay = true, size = 28 }: WeatherIconProps) {
  const { icon } = describeWmoCode(weatherCode);

  switch (icon) {
    case 'clear':
      return isDay ? (
        <Sun size={size} aria-hidden="true" />
      ) : (
        <Moon size={size} aria-hidden="true" />
      );
    case 'partly_cloudy':
      return isDay ? (
        <CloudSun size={size} aria-hidden="true" />
      ) : (
        <CloudMoon size={size} aria-hidden="true" />
      );
    case 'cloudy':
      return <Cloud size={size} aria-hidden="true" />;
    case 'fog':
      return <CloudFog size={size} aria-hidden="true" />;
    case 'drizzle':
      return <CloudDrizzle size={size} aria-hidden="true" />;
    case 'rain':
    case 'heavy_rain':
      return <CloudRain size={size} aria-hidden="true" />;
    case 'snow':
      return <CloudSnow size={size} aria-hidden="true" />;
    case 'thunderstorm':
      return <CloudLightning size={size} aria-hidden="true" />;
    default:
      return <HelpCircle size={size} aria-hidden="true" />;
  }
}
