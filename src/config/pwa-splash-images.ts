// src/config/pwa-splash-images.ts
// Centralized iOS apple-touch-startup-image catalog covering modern iPhone and iPad portrait viewports.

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

const IOS_PORTRAIT_DEVICES: readonly DeviceSplashMetric[] = [
  { deviceWidth: 375, deviceHeight: 667, dpr: 2, width: 750, height: 1334 },
  { deviceWidth: 414, deviceHeight: 736, dpr: 3, width: 1242, height: 2208 },
  { deviceWidth: 375, deviceHeight: 812, dpr: 3, width: 1125, height: 2436 },
  { deviceWidth: 414, deviceHeight: 896, dpr: 2, width: 828, height: 1792 },
  { deviceWidth: 414, deviceHeight: 896, dpr: 3, width: 1242, height: 2688 },
  { deviceWidth: 390, deviceHeight: 844, dpr: 3, width: 1170, height: 2532 },
  { deviceWidth: 428, deviceHeight: 926, dpr: 3, width: 1284, height: 2778 },
  { deviceWidth: 393, deviceHeight: 852, dpr: 3, width: 1179, height: 2556 },
  { deviceWidth: 430, deviceHeight: 932, dpr: 3, width: 1290, height: 2796 },
  { deviceWidth: 402, deviceHeight: 874, dpr: 3, width: 1206, height: 2622 },
  { deviceWidth: 440, deviceHeight: 956, dpr: 3, width: 1320, height: 2868 },
  { deviceWidth: 744, deviceHeight: 1133, dpr: 2, width: 1488, height: 2266 },
  { deviceWidth: 768, deviceHeight: 1024, dpr: 2, width: 1536, height: 2048 },
  { deviceWidth: 810, deviceHeight: 1080, dpr: 2, width: 1620, height: 2160 },
  { deviceWidth: 820, deviceHeight: 1180, dpr: 2, width: 1640, height: 2360 },
  { deviceWidth: 834, deviceHeight: 1194, dpr: 2, width: 1668, height: 2388 },
  { deviceWidth: 834, deviceHeight: 1210, dpr: 2, width: 1668, height: 2420 },
  { deviceWidth: 1024, deviceHeight: 1366, dpr: 2, width: 2048, height: 2732 },
  { deviceWidth: 1032, deviceHeight: 1376, dpr: 2, width: 2064, height: 2752 },
];

/**
 * Portrait iOS startup image entries matching `public/splash/` PNG assets for `appleWebApp.startupImage`.
 */
export const appleStartupImages: AppleStartupImageSpec[] = IOS_PORTRAIT_DEVICES.map((device) => ({
  url: `/splash/apple-splash-${device.width}x${device.height}.png`,
  media: `screen and (device-width: ${device.deviceWidth}px) and (device-height: ${device.deviceHeight}px) and (-webkit-device-pixel-ratio: ${device.dpr}) and (orientation: portrait)`,
}));
