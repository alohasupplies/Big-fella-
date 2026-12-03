import { NativeModules } from 'react-native';

export type TreadmillWatchSnapshot = {
  status: 'unavailable' | 'install' | 'ready' | 'connecting' | 'connected' | 'disconnected';
  distanceMeters?: number;
  heartRate?: number;
  cadence?: number;
};

const bridge = NativeModules.TreadmillWatchBridge as undefined | {
  snapshot(id: string): Promise<TreadmillWatchSnapshot>;
  connect(id: string): Promise<boolean>;
  setPaused(id: string, paused: boolean): void;
  stop(): void;
};

export async function getTreadmillWatchSnapshot(id?: string): Promise<TreadmillWatchSnapshot> {
  try { return await bridge?.snapshot(id ?? '') ?? { status: 'unavailable' }; }
  catch { return { status: 'unavailable' }; }
}

export async function connectTreadmillWatch(id: string): Promise<boolean> {
  try { return await bridge?.connect(id) ?? false; }
  catch { return false; }
}

export function pauseTreadmillWatch(id: string, paused: boolean) { bridge?.setPaused(id, paused); }
export function stopTreadmillWatch() { bridge?.stop(); }
