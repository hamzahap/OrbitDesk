import type { OrbitDeskApi } from '../../preload';

declare global {
  interface Window {
    orbitDesk: OrbitDeskApi;
  }
}
