export const RECAP_ASPECT_RATIO = 9 / 16;
export const RECAP_IMAGE_SIZE = { width: 1080, height: 1920 };

// iOS ViewShot takes points, then multiplies by the display's pixel density.
// Passing 1080 directly on a 3x phone would allocate a 3240 x 5760 bitmap.
export function recapCaptureSize(pixelRatio: number) {
  const scale = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return { width: RECAP_IMAGE_SIZE.width / scale, height: RECAP_IMAGE_SIZE.height / scale };
}

// Keep the route clear of branding and the stats, not just inside the canvas.
export function recapMapPadding(width: number) {
  const height = width / RECAP_ASPECT_RATIO;
  return { top: height * 0.26, right: width * 0.12,
    bottom: Math.max(height * 0.44, height * 0.15 + 190), left: width * 0.08 };
}
