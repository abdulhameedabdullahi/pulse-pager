import { registerSW } from "virtual:pwa-register";

export type UpdateFn = (reloadPage?: boolean) => Promise<void>;

/**
 * Registers the service worker. `onNeedRefresh` runs when a new version is
 * waiting. Nothing reloads until the caller runs the returned function with `true`.
 */
export function registerUpdate(onNeedRefresh: () => void): UpdateFn {
  return registerSW({ onNeedRefresh });
}
