/**
 * instanceDefaultName — 인스턴스를 새로 만들 때의 자동 이름(조각 ㋕)
 *
 * 인스턴스 추가 폼에는 이름 입력칸이 없다(회장님 지시). 이름은 고른 브로커에서 자동으로
 * 만들어진다. 예전 규칙은 `BROKERS[].name.split(' ')[0] + ' 실계좌'` 였는데, 그러면
 * **한 브랜드가 여러 시장에 연 계좌가 글자까지 똑같은 이름**을 받는다:
 *
 *   · `binance`(선물) · `binance_spot`(현물)  → 둘 다 `바이낸스 실계좌`
 *   · `bybit`(선물)   · `bybit_spot`(현물)    → 둘 다 `바이비트 실계좌`
 *   · `kis_us`(해외주식) · `kis`(선물옵션)     → 둘 다 `한국투자 실계좌`
 *
 * 인스턴스 탭에는 `brokerBrand` 배지가 붙어 구별되지만(조각 ㋑·㋒), **배지가 없는
 * 화면에서는 두 줄이 완전히 같은 글자로 보인다.** 실제로 두 곳이다 —
 * `DailyLaunchModal`(오늘의 출발: 이름·자산군·모의/실전만) ·
 * `UnifiedDashboard`(통합 대시보드 표: 이름·자산군·계좌번호. 코인은 계좌번호가 `-`).
 * 어느 쪽이 선물이고 어느 쪽이 현물인지 고객이 알 방법이 없다.
 *
 * ★이미 저장된 이름은 건드리지 않는다★ 고객이 직접 고친 이름을 덮게 된다.
 * 여기서 정하는 것은 **새로 만들 때의 기본값**뿐이다.
 */
import { BROKERS } from '../types'
import { ALWAYS_PAPER_BROKER_IDS } from './paperMode'

/**
 * 브로커 표시명 → 이름에 쓸 밑동.
 * 기본 규칙은 괄호(영문명·부연)를 떼는 것이다 — `바이낸스 (Binance)` → `바이낸스`,
 * `한국투자 해외주식(KIS)` → `한국투자 해외주식`. 시장을 가리키는 말은 남으므로
 * 위 세 쌍 중 `_spot`·`kis_us`·`kis` 쪽은 이것만으로 갈린다.
 * 짝의 반대편(`binance`·`bybit`)은 표시명에 시장이 안 적혀 있어 여기서 붙인다.
 */
const BASE_NAME_OVERRIDE: Record<string, string> = {
  binance: '바이낸스 선물',
  bybit: '바이비트 선물',
}

export function brokerBaseName(brokerId: string, brokerName: string): string {
  const override = BASE_NAME_OVERRIDE[brokerId]
  if (override) return override
  const stripped = brokerName.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  return stripped || brokerName.trim()
}

/** 브로커를 아직 안 골랐을 때의 임시명. */
export const UNSELECTED_INSTANCE_NAME = '새 인스턴스'

/**
 * 새 인스턴스의 기본 이름. 브로커 미선택이면 임시명.
 * 예) `바이비트 현물 실계좌` · `바이비트 선물 실계좌` · `키움증권 모의투자`
 */
export function defaultInstanceName(
  broker: { id: string; name: string } | undefined | null,
  isMock: boolean,
): string {
  if (!broker) return UNSELECTED_INSTANCE_NAME
  const base = brokerBaseName(broker.id, broker.name)
  // ★「모의투자 모의투자」·「모의투자 실계좌」를 만들지 않는다(BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★
  //   `mock` 은 브랜드 이름 자체가 「모의투자」이고 토글과 무관하게 가상체결이다.
  //   온보딩이 붙이는 이름(`mockOnboardInstance.MOCK_BASE_NAME`)과 같게 둔다.
  if (ALWAYS_PAPER_BROKER_IDS.includes(broker.id.trim().toLowerCase())) return base
  return `${base} ${isMock ? '모의투자' : '실계좌'}`
}

/** 지금 `BROKERS` 로 만들 수 있는 기본 이름 전부(테스트·점검용). */
export function allDefaultInstanceNames(isMock: boolean): Array<{ id: string; name: string }> {
  return BROKERS.map((b) => ({ id: b.id, name: defaultInstanceName(b, isMock) }))
}
