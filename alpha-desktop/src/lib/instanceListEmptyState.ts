/**
 * 통합 대시보드 「분산 포트폴리오 현황」의 **빈 자리**가 무슨 말을 할지 정한다.
 *
 * ★고치기 전에 있던 것★ `UnifiedDashboard.tsx` 는 `instances.length === 0` 하나로
 *  갈라 언제나 「등록된 포트폴리오가 없습니다. 우측 상단에서 추가하세요.」를 띄웠다.
 *  그런데 그 목록은 앱을 켠 직후 `[]` 이고(`useAppStore.instances` 초기값, persist 대상이
 *  아니다 — `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 뿐), `setInstances` 는
 *  **조회에 성공했을 때만** 불린다(`useInstanceHydrate.ts:100`). 즉 로그인 전·백엔드
 *  연결 실패·최초 조회 도착 전에도 화면이 **집계 결과처럼** '없습니다' 라고 말했고,
 *  이미 계좌를 걸어 둔 고객이 그걸 '지워졌다' 로 읽고 **또 등록하러 갔다**(§178).
 *
 * ★플래그보다 데이터가 우선★ 항목이 하나라도 있으면 `loaded` 가 false 여도 «있음» 이다 —
 *  스토어를 다른 경로로 채우는 코드가 생겨도 실제 계좌를 숨기지 않는다
 *  (`balanceSummaryState.ts`·`systemRunState.ts` 와 같은 한 벌).
 */

export type InstanceListEmptyKind =
  /** 목록을 한 번도 못 읽었다 — 없는 것인지 모른다. */
  | 'unloaded'
  /** 읽었고 정말로 하나도 없다. */
  | 'empty'
  /** 그릴 항목이 있다 — 빈 자리를 렌더하지 않는다. */
  | 'ready'

export interface InstanceListEmptyView {
  kind: InstanceListEmptyKind
  /** 빈 자리에 찍을 한 줄. `ready` 면 빈 문자열(렌더하지 않는다). */
  text: string
}

export function instanceListEmptyView(input: {
  count: number
  loaded?: boolean
}): InstanceListEmptyView {
  if ((input.count ?? 0) > 0) return { kind: 'ready', text: '' }
  if (!input.loaded) {
    return {
      kind: 'unloaded',
      // `systemRunState.ts` 의 'unknown' 갈래와 같은 어휘를 쓴다 — 같은 원인에 같은 말.
      text: '포트폴리오 목록을 아직 읽지 못했습니다 — 로그인과 서버 연결을 확인해주세요.',
    }
  }
  return { kind: 'empty', text: '등록된 포트폴리오가 없습니다. 우측 상단에서 추가하세요.' }
}

/**
 * 같은 화면 **KPI 4칸**(총 평가금액 · 총 수익률 · 오늘 수익 · 운영 포트폴리오)의
 * «못 읽음» 자리에 찍을 한 줄.
 *
 * ★왜 따로 두나★ 위 `instanceListEmptyView().text` 는 「분산 포트폴리오 현황」 표의 빈
 *  자리(가로 한 판)를 위한 문장이라 앞에 '포트폴리오 목록을' 이 붙는다. KPI 는 4열 그리드의
 *  좁은 칸이고 이미 제목(「총 평가금액」…)이 무엇에 대한 말인지 알려 준다 — 주어를 두 번
 *  쓰지 않는다. ★뒷부분(무엇을 해야 값이 나오는지)은 한 글자도 다르지 않다★ 같은 원인에
 *  같은 말이어야 고객이 두 자리를 다른 문제로 읽지 않는다.
 */
export const INSTANCE_LIST_UNLOADED_KPI_NOTE =
  '아직 읽지 못했습니다 — 로그인과 서버 연결을 확인해주세요.'

/**
 * 같은 화면 한가운데 **'보유 자산' 도넛**이 아무것도 그릴 것이 없을 때 무슨 말을 할지 (조각 ㋿⁹³).
 *
 * ★고치기 전에 있던 것 — 한 화면이 두 사실을 말했다★
 * 도넛 3갈래 게이트(`hasCoinHoldings` → `hasAcHoldings` → 빈 자리)는 두 도넛이 모두
 * `instances`/`liveBalances` 파생이라 **목록을 한 번도 못 읽은 상태에서 무조건 세 번째로
 * 떨어진다.** 그 갈래는 「보유 자산이 없습니다.」 + 「연결된 거래소 계좌에 **입금하면** …」 +
 * 「**+ 포트폴리오 추가**」 버튼이었다. ㋿⁹¹·㋿⁹² 가 위 KPI 4칸과 아래 목록을 「아직 읽지
 * 못했습니다」로 갈라 놓은 뒤에도, 계좌를 걸어 둔 고객은 **한가운데 도넛에서만** '네 자산은
 * 없고 입금해야 한다' 는 말을 들었다(§178).
 *
 * ★버튼을 내리는 것이 이 조각의 핵심이다★ 이 파일 머리주석이 적어 둔 피해가
 * '지워졌다 → **또 등록하러 갔다**' 인데, 못 읽은 화면에 붙은 '추가' 버튼이 그 행동을
 * 직접 유도한다. 못 읽는 동안은 **더할 것이 아니라 연결을 확인할 것**이다.
 *
 * ★새 문구를 만들지 않는다★ 못 읽음 갈래의 한 줄은 목록 빈 자리(`instanceListEmptyView`)
 * 문장 **그대로**다 — 같은 원인을 같은 말로 해야 고객이 두 문제로 읽지 않는다.
 *
 * @param fallbackHeadline 못 읽음이 아닐 때 쓸 종전 머리말(`emptyDonutHeadline()`).
 *        평가 못한 코인이 있으면 「코인별 비중을 낼 수 없습니다.」라 **그 갈래는 건드리지 않는다**.
 */
export interface AssetDonutEmptyView {
  /** 빈 도넛 자리에 찍을 한 줄. */
  headline: string
  /** 입금 유도 문구와 「+ 포트폴리오 추가」 버튼을 낼지. 못 읽은 동안은 내지 않는다. */
  showAdd: boolean
}

export function assetDonutEmptyView(input: {
  list: InstanceListEmptyView
  fallbackHeadline: string
}): AssetDonutEmptyView {
  if (input.list.kind === 'unloaded') return { headline: input.list.text, showAdd: false }
  return { headline: input.fallbackHeadline, showAdd: true }
}
