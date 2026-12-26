// Science scanner (decided 2026-12-16): a trained science officer reads
// contacts through fog and walls within a short radius, so the team can
// watch a sentry, its view and its round before stepping into its sight.
// Science as a real alternative to walking in blind. Pure rules.
import { OFFICERS } from './crew.mjs';

export const GROUND_SCANNER = Object.freeze({ science: 4, range: 4 });
const science = id => OFFICERS.find(officer => officer.id === id)?.skills.science ?? 0;

/**
 * Contacts read by the team's scanners: [{ hostile, officer }], one per
 * contact (the first trained officer in team order who reads it). Fallen
 * contacts give no reading.
 */
export function groundScannerReadings(officers, hostiles) {
  if (!Array.isArray(officers) || !Array.isArray(hostiles)) throw new TypeError('Invalid scanner input');
  const scanners = officers.filter(officer => science(officer.id) >= GROUND_SCANNER.science);
  const readings = [];
  for (const hostile of hostiles) {
    if ((hostile.hp ?? 1) <= 0) continue;
    const reader = scanners.find(officer =>
      Math.hypot(officer.x - hostile.x, officer.y - hostile.y) <= GROUND_SCANNER.range);
    if (reader) readings.push({ hostile: hostile.id, officer: reader.id });
  }
  return readings;
}
