// 데스크톱 mock 데이터 — 백엔드 미가동 시 fallback
// ⚠️ 거짓 자산/수익 숫자는 표시하지 않음 (자본시장법 §178 시세표시 오인 회피).
// 백엔드 연결 안 됐을 때는 인스턴스 0개 = "백엔드 연결 안 됨" 안내가 떠야 정상.

import type { TradingInstance } from '../types'

// 빈 배열 = 백엔드 미가동 시 fallback. 가짜 거래 인스턴스 노출 금지.
export const MOCK_INSTANCES: TradingInstance[] = []
