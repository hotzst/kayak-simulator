export class RiverAssetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RiverAssetError';
  }
}

/**
 * Reads files that belong to one river asset. Paths are relative to the
 * directory of the asset's manifest. Abstracted so assets can come from HTTP,
 * the file system (tests) or an archive later.
 */
export interface AssetReader {
  json(path: string): Promise<unknown>;
  binary(path: string): Promise<ArrayBuffer>;
}

/** Reader for assets served over HTTP next to their manifest. */
export function httpReader(baseUrl: string): AssetReader {
  const get = async (path: string): Promise<Response> => {
    const url = new URL(path, baseUrl).toString();
    let res: Response;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new RiverAssetError(`could not fetch ${url}: ${(e as Error).message}`);
    }
    if (!res.ok) throw new RiverAssetError(`could not fetch ${url}: HTTP ${res.status}`);
    return res;
  };
  return {
    json: async (path) => {
      const res = await get(path);
      try {
        return await res.json();
      } catch {
        throw new RiverAssetError(`${path} is missing or not valid JSON`);
      }
    },
    binary: async (path) => (await get(path)).arrayBuffer(),
  };
}
