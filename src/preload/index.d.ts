import type { MeridianApi } from '../shared/ipc';

declare global {
  interface Window {
    meridian: MeridianApi;
  }
}

export {};
