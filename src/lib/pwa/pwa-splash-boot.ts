// src/lib/pwa/pwa-splash-boot.ts
// Generates the synchronous Frame-0 <head> inline script that activates the terracotta PWA curtain
// before first paint exclusively for unseen standalone PWA launches.

import {
  PWA_BOOT_SKIP_PATH_PREFIXES,
  PWA_BOOT_SPLASH_ATTR,
  PWA_BOOT_SPLASH_START_ATTR,
  PWA_DISPLAY_MODE_QUERIES,
  PWA_LAUNCH_SPLASH_STORAGE_KEY,
} from "@/lib/pwa/pwa-platform";

/**
 * Builds a deterministic inline boot script from centralized PWA constants so standalone launches
 * paint the matching terracotta + emblem curtain at Frame 0 without flashing underlying content.
 */
export function buildPwaSplashBootScript(): string {
  const skipPrefixesJson = JSON.stringify(PWA_BOOT_SKIP_PATH_PREFIXES);
  const queriesJson = JSON.stringify(PWA_DISPLAY_MODE_QUERIES);
  const storageKeyJson = JSON.stringify(PWA_LAUNCH_SPLASH_STORAGE_KEY);
  const splashAttrJson = JSON.stringify(PWA_BOOT_SPLASH_ATTR);
  const splashStartAttrJson = JSON.stringify(PWA_BOOT_SPLASH_START_ATTR);

  return `(function(){try{var d=document.documentElement,n=window.navigator,p=(window.location&&window.location.pathname)||"";var skip=${skipPrefixesJson};for(var i=0;i<skip.length;i++){if(p===skip[i]||p.indexOf(skip[i]+"/")===0)return;}var queries=${queriesJson};var standalone=Boolean(n&&n.standalone===true)||(typeof document.referrer==="string"&&document.referrer.indexOf("android-app://")===0);if(!standalone&&typeof window.matchMedia==="function"){for(var j=0;j<queries.length;j++){if(window.matchMedia(queries[j]).matches){standalone=true;break;}}}if(!standalone)return;try{if(window.sessionStorage&&window.sessionStorage.getItem(${storageKeyJson})==="1")return;}catch(_e){}d.setAttribute(${splashAttrJson},"booting");d.setAttribute(${splashStartAttrJson},String(Date.now()));}catch(_err){}})();`;
}
