// src/config/pwa-splash-images.ts
// Centralized iOS apple-touch-startup-image catalog covering modern iPhone and iPad portrait & landscape viewports.

import splashDevices from "@/config/pwa-splash-devices.json";

export interface AppleStartupImageSpec {
  url: string;
  media: string;
}

interface DeviceSplashMetric {
  readonly deviceWidth: number;
  readonly deviceHeight: number;
  readonly dpr: number;
  readonly width: number;
  readonly height: number;
}

const IOS_DEVICES: readonly DeviceSplashMetric[] = splashDevices;

function buildStartupMediaQuery(
  device: DeviceSplashMetric,
  orientation: "portrait" | "landscape"
): string {
  // iOS WebKit keeps device-width/device-height in portrait dimensions even when orientation is landscape.
  return `screen and (device-width: ${device.deviceWidth}px) and (device-height: ${device.deviceHeight}px) and (-webkit-device-pixel-ratio: ${device.dpr}) and (orientation: ${orientation})`;
}

/**
 * Portrait and landscape iOS startup image entries matching `public/splash/` PNG assets
 * for `appleWebApp.startupImage`.
 */
export const appleStartupImages: AppleStartupImageSpec[] = IOS_DEVICES.flatMap((device) => [
  {
    url: `/splash/apple-splash-${device.width}x${device.height}.png`,
    media: buildStartupMediaQuery(device, "portrait"),
  },
  {
    url: `/splash/apple-splash-${device.height}x${device.width}.png`,
    media: buildStartupMediaQuery(device, "landscape"),
  },
]);
