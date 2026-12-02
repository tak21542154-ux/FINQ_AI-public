/**
 * 조건검색 결과 행의 «[예/아니오] 간편등록 확인창»(`RegisterConfirmModal`)이
 * **등록할 수 없을 때 무슨 말을 하는지** 정한다 (조각 ㋿⁹⁶ — ㋿⁹⁴′ 목록 중 한 곳).
 *
 * ★고치기 전에 있던 것★ 그 창은 `canRegister = !!getAuthToken() && !!targetInst?.backendId`
 *  하나로만 갈라, 아니면 노란 경고 상자에
 *  「〈종목〉 은(는) 해외주식 종목입니다 — 해외주식 계좌가 연결되어 있지 않아 등록할 수
 *  없습니다. 우측 상단에서 해외주식 계좌를 추가하세요.」 (또는 「증권사/거래소 인스턴스를
 *  먼저 연결하세요 (우측 상단 인스턴스 추가).」) 를 띄웠다. 그런데
 *  · `backendId` 를 채우는 곳은 `useInstanceHydrate`(`/api/instances`) **하나뿐**이고,
 *  · `useAppStore` 의 persist `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 만 담는다.
 *  즉 앱을 켤 때마다 `instances=[]` · `instancesLoaded=false` 에서 시작한다. 목록이 도착하기
 *  전이나 조회가 실패해 재시도를 소진한 뒤에도 화면은 **읽어 본 것처럼** '연결되어 있지
 *  않다' 고 단정한 뒤 **계좌를 또 추가하라고 시켰다** — 거짓 주장 + 추가 유도가 한 문장
 *  안에 있는 그 모양이다(㋿⁹³ 도넛 · ㋿⁹⁵ 웹훅 창과 같은 사건 · §178).
 *
 * ★새 문구를 만들지 않는다★ 못 읽음 갈래의 한 줄은 통합 대시보드 목록 빈 자리
 *  (`instanceListEmptyView`) 문장 **그대로**다 — 같은 원인은 같은 말로 해야 고객이 두
 *  문제로 읽지 않는다. 읽고 나서 정말 없는 갈래(`empty`)·시장이 안 맞는 갈래(`mismatch`)는
 *  **종전 문장 그대로**다(그때는 그 말이 참이다).
 *
 * ★[예] 버튼은 건드리지 않는다★ 어느 갈래든 `targetInst.backendId` 가 없으면 등록은 못
 *  한다(`disabled={submitting || !canRegister}`). 이 판정은 **무슨 말을 하는가** 만 정한다.
 */
import { instanceListEmptyView } from './instanceListEmptyState'
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

export type RegisterTargetKind =
  /** 담을 계좌를 찾았다 — 안내 상자를 아예 그리지 않는다. */
  | 'ready'
  /** 로그인이 안 돼 있다. */
  | 'unauthed'
  /** 인스턴스 목록을 한 번도 못 읽었다 — 없는 것인지 모른다. */
  | 'unloaded'
  /** 포트폴리오는 있는데 아직 하나도 백엔드와 연결(backendId)되지 않았다. */
  | 'unlinked'
  /** 연결된 계좌는 있는데 이 종목의 시장 계좌가 아니다. */
  | 'mismatch'
  /**
   * ★그 시장 계좌가 **있는데** 전부 주문이 안 나가는 증권사다 (2026-09-20 · BACKLOG ᵈʳᵛ-a²ᵃ)★
   * 이 갈래에 `mismatch`·`empty` 를 말하면 거짓이 된다 — 고객은 그 계좌를 걸어 두었고
   * 화면 탭줄에서 보고 있다. 「연결되어 있지 않아 등록할 수 없습니다 · 추가하세요」 는
   * 없는 사실이다(§178). 그래서 갈래를 따로 둔다.
   */
  | 'dead'
  /** 읽었고 정말로 하나도 없다 — 추가하러 보내도 되는 유일한 갈래. */
  | 'empty'

export interface RegisterTargetView {
  kind: RegisterTargetKind
  /** 경고 상자에 찍을 한 줄. `ready` 면 빈 문자열. */
  text: string
}

export function registerTargetView(input: {
  /** 로그인 토큰이 있는가. */
  authed: boolean
  /** 이 종목을 담을 수 있는 계좌(`backendId` 보유)를 찾았는가. */
  hasTarget: boolean
  /** 스토어에 들어 있는 인스턴스 전체 수. */
  totalCount: number
  /** 그중 `backendId` 가 있어 실제로 등록에 쓸 수 있는 수. */
  linkedCount: number
  /** 목록을 한 번이라도 받아 봤는가(`useAppStore.instancesLoaded`). */
  loaded?: boolean
  /** 종목 이름 — `mismatch` 문장에만 쓴다. */
  itemName: string
  /** 이 종목이 요구하는 시장 이름(국내주식·해외주식·코인). 구버전 서버 응답이면 없다. */
  marketLabel?: string
  /**
   * ★그 시장 계좌가 있는데 전부 주문이 안 나가는 증권사일 때의 한 줄★
   * `pickLiveRegisterTarget().deadLine` 을 그대로 넘긴다 — 문장을 여기서 새로 쓰지 않는다.
   * 없으면 `null`/생략이고, 그때 이 함수는 예전과 **한 글자도 다르지 않게** 동작한다.
   */
  deadLine?: string | null
}): RegisterTargetView {
  if (input.hasTarget) return { kind: 'ready', text: '' }
  if (!input.authed) return { kind: 'unauthed', text: '로그인이 필요합니다.' }

  /* ★계좌는 걸려 있고 시장도 맞는데 그 증권사로는 주문이 한 건도 안 나가는 경우★
     아래 갈래들(`unlinked`·`unloaded`·`mismatch`·`empty`)보다 **먼저** 와야 한다 —
     뒤로 밀면 「그 시장 계좌가 없다」 는 거짓을 먼저 말하게 된다. */
  if (input.deadLine) return { kind: 'dead', text: input.deadLine }

  // ★플래그보다 데이터가 우선★ 인스턴스가 하나라도 있으면 `loaded` 와 무관하게 «있음» 이다 —
  // 걸어 둔 계좌를 '없다' 고 말하지 않는다. 다만 아직 등록에 쓸 수 없다는 사실만 말한다.
  if ((input.totalCount ?? 0) > 0 && (input.linkedCount ?? 0) === 0) {
    return {
      kind: 'unlinked',
      text: `등록된 포트폴리오 ${input.totalCount}개가 아직 서버와 연결되지 않았습니다 — 연결되면 이 종목을 등록할 수 있습니다.`,
    }
  }

  // 아직 한 번도 못 읽었다 — 없는 것인지 알 수 없으므로 «없다» 고 하지 않고 추가로도 보내지 않는다.
  if (!input.loaded && (input.totalCount ?? 0) === 0) {
    return { kind: 'unloaded', text: instanceListEmptyView({ count: 0, loaded: false }).text }
  }

  // 여기부터는 목록을 읽었다 — 종전 문장이 참인 자리다.
  if (input.marketLabel) {
    return {
      kind: 'mismatch',
      text: `${input.itemName} 은(는) ${input.marketLabel} 종목입니다 — ${input.marketLabel} 계좌가 연결되어 있지 않아 등록할 수 없습니다. ${INSTANCE_ADD_WHERE} 에서 ${input.marketLabel} 계좌를 만들어 주세요.`,
    }
  }
  return {
    kind: 'empty',
    text: `증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`,
  }
}

/**
 * 「등록 계좌: …」 처럼 **담을 계좌를 한 낱말로 적는 자리**가 계좌를 못 찾았을 때 무슨 말을
 * 할지 (조각 ㋿⁹⁷ — `AIRecommendations` 의 [예] 팝오버).
 *
 * ★고치기 전에 있던 것★ `activeInst ? '브로커 (계좌번호)' : '미연결'` — 목록을 한 번도 못
 *  읽은 상태에서도 **'미연결'** 이라고 단정했다. 바로 아래 경고 상자가 「먼저 연결하세요
 *  (우측 상단 인스턴스 추가)」 였으므로, 계좌를 걸어 둔 고객은 한 카드에서 **거짓 단정과
 *  추가 유도를 함께** 읽었다(㋿⁹³·㋿⁹⁵·㋿⁹⁶ 와 같은 사건 · §178).
 *
 * ★'미연결' 은 읽고 나서만 쓴다★ 못 읽은 동안은 모른다고 적는다. 읽었는데 아직 백엔드에
 *  안 붙은 것(`unlinked`)은 '미연결' 이 참이다.
 */
export function registerTargetAccountLabel(kind: RegisterTargetKind): string {
  if (kind === 'unloaded') return '아직 읽지 못함'
  return '미연결'
}
