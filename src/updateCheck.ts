/** A newer version exists if the service reports one greater than the installed. */
export type UpdateInfo = { version: string; downloadUrl: string };

/** True when `remote` is a higher version than `local` (compared part by part). */
export function isNewerVersion(remote: string, local: string): boolean {
  const a = remote.split('.').map((part) => Number(part) || 0);
  const b = local.split('.').map((part) => Number(part) || 0);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

/** Asks the service which version is current. Returns null when the service is
 * unreachable or does not report a version, so a failed check never blocks the
 * app. */
export async function checkForUpdate(
  apiUrl: string,
  installedVersion: string,
): Promise<UpdateInfo | null> {
  try {
    const response = await fetch(`${apiUrl}/version`, { method: 'GET' });
    if (!response.ok) return null;
    const payload = (await response.json()) as { version?: unknown; downloadUrl?: unknown };
    const version = typeof payload.version === 'string' ? payload.version.trim() : '';
    const downloadUrl = typeof payload.downloadUrl === 'string' ? payload.downloadUrl.trim() : '';
    if (!version || !isNewerVersion(version, installedVersion)) return null;
    return { version, downloadUrl };
  } catch {
    return null;
  }
}
