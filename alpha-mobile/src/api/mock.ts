// 데모/Mock 데이터 — 백엔드 실패 시 fallback
// ⚠️ 거짓 거래/수익 숫자는 표시하지 않음 (자본시장법 §178 시세표시 오인 회피).
// 백엔드 미가동 시 빈 배열 = "백엔드 연결 안 됨" 안내가 떠야 정상.

import type {
  InstanceDto,
  InstanceSyncCacheResp,
  ScheduledStrategyDto,
  SniperSnapshot,
  SniperTrade,
} from './client';

export const MOCK_INSTANCES: InstanceDto[] = [];

export const MOCK_SYNC_CACHE: InstanceSyncCacheResp = {
  instances: {},
  total_asset: 0,
  count: 0,
};

export const MOCK_SCHEDULED: ScheduledStrategyDto[] = [];

export const MOCK_SNIPER_SNAPSHOT: SniperSnapshot = {
  instance_id: 0,
  running: false,
  halted_reason: null,
  tracked_symbols: [],
  positions: [],
  stats: {
    trades_total: 0,
    trades_win: 0,
    trades_loss: 0,
    pnl_today: 0,
    pnl_total: 0,
    win_rate: 0,
  },
};

export const MOCK_SNIPER_TRADES: SniperTrade[] = [];
