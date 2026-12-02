import AsyncStorage from '@react-native-async-storage/async-storage';
// base URL 은 중앙 config 모듈에서만 정의 (src/lib/config.ts) — INTEGRATION_CONFIG.md 기준.
import { API_BASE } from '../lib/config';

export type AppMode = 'stock' | 'crypto';

const MODE_KEY = 'alpha_app_mode';

// 주식/코인 모두 단일 백엔드 base 사용 (죽은 railway/api.alphasystem.kr 제거)
const STOCK_API_BASE = API_BASE;
const CRYPTO_API_BASE = API_BASE;

export const modeStore = {
  async getMode(): Promise<AppMode> {
    try {
      const val = await AsyncStorage.getItem(MODE_KEY);
      return (val as AppMode) ?? 'stock';
    } catch {
      return 'stock';
    }
  },

  async setMode(mode: AppMode): Promise<void> {
    try {
      await AsyncStorage.setItem(MODE_KEY, mode);
    } catch (e) {
      console.warn('[modeStore] setMode error', e);
    }
  },

  getApiBase(mode: AppMode): string {
    return mode === 'crypto' ? CRYPTO_API_BASE : STOCK_API_BASE;
  },
  // (2026-10-28 Q-178) getCryptoEndpoints/getStockEndpoints 삭제 — 호출처 0곳, 담긴 경로 다수가
  //   백엔드에 없다(/api/crypto/strategy/start·/api/market·/api/account·/api/order). 되살리면 404.
};

export default modeStore;
