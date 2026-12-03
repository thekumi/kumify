// Versions of the pieces that make up the running app, for display and bug
// reports. The SPA's own version is baked in at build time; it can lag behind
// the server's until a waiting update is applied.

export const spaVersion = import.meta.env.VITE_APP_VERSION ?? 'dev'

export function androidAppVersion() {
  try {
    return JSON.parse(window.Android?.getDeviceInfo?.() ?? 'null')?.app_version ?? null
  } catch {
    return null
  }
}
