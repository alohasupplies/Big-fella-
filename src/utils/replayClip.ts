import { RoutePoint } from '../types';

// Include every rendered input so preview and sharing always use the same clip.
// Night mode only affects 3D; a cached Rewind remains reusable after toggling it.
export function replayClipKey(mode: string, night: boolean, points: RoutePoint[], distance: number,
  duration: number, pace: number, unit: string): string {
  return JSON.stringify(['9:16-v1', mode, mode === '3d' && night, points, distance, duration, pace, unit]);
}
