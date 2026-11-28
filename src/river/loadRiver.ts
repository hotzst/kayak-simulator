import { GridRiver } from './GridRiver';
import { loadV0, type RiverAssetManifestV0 } from './format/v0';
import { RiverAssetError, httpReader, type AssetReader } from './reader';
import type { River } from './types';

/**
 * Loads a river asset through `reader` and returns the game-facing `River`.
 * Picks the adapter from the manifest's `format` / `version`; supporting a new
 * asset format means adding one adapter here, nothing else in the game changes.
 */
export async function loadRiver(reader: AssetReader, manifestPath = 'river.json'): Promise<River> {
  const manifest = (await reader.json(manifestPath)) as { format?: unknown; version?: unknown } | null;
  if (!manifest || typeof manifest !== 'object') {
    throw new RiverAssetError('river manifest is not a JSON object');
  }
  if (manifest.format === 'rivermap-river-asset' && manifest.version === 0) {
    return new GridRiver(await loadV0(manifest as RiverAssetManifestV0, reader));
  }
  throw new RiverAssetError(
    `unsupported river asset (format=${JSON.stringify(manifest.format)}, version=${JSON.stringify(manifest.version)})`,
  );
}

/** Convenience for the browser: `manifestUrl` points at the manifest JSON. */
export function loadRiverFromUrl(manifestUrl: string): Promise<River> {
  const absolute = new URL(manifestUrl, document.baseURI);
  const file = absolute.pathname.split('/').pop() || 'river.json';
  return loadRiver(httpReader(new URL('.', absolute).toString()), file);
}
