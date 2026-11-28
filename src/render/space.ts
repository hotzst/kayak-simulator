// World (metres, y north/up) <-> scene (pixels, y down) conversion. Everything
// that draws goes through these, so the y-flip lives in exactly one place.

/** Scene pixels per metre at camera zoom 1. */
export const PPM = 16;

export const sx = (worldX: number) => worldX * PPM;
export const sy = (worldY: number) => -worldY * PPM;
/** World heading (CCW from east) -> scene rotation (clockwise, y down). */
export const sRot = (heading: number) => -heading;

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
