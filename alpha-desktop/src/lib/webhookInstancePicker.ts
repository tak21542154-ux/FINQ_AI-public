/**
 * 웹훅 만들기 창(`WebhookCreateModal`)의 **「연결 인스턴스 *」 자리**가 무슨 말을 할지 정한다
 * (조각 ㋿⁹⁵ — ㋿⁹⁴′ 가 지목한 자리).
 *
 * ★고치기 전에 있던 것★ 그 창은 `usable = instances.filter(i => !!i.backendId)` 하나로 갈라
 *  `usable.length === 0` 이면 언제나 「백엔드에 연결된 인스턴스가 없습니다 — 우측 상단 [+]로
 *  증권사/거래소 인스턴스를 먼저 추가하세요.」를 띄웠다. 그런데
 *  · `backendId` 를 채우는 곳은 `useInstanceHydrate`(`/api/instances`) **하나뿐**이고,
 *  · `useAppStore` 의 persist `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 만 담는다.
 *  즉 앱을 켜면 매번 `instances=[]` · `instancesLoaded=false` 에서 시작하고, 조회가 도착하기
 *  전이나 조회가 실패해 재시도를 소진한 뒤에도 화면은 **집계 결과처럼** '없습니다' 라고 말한
 *  뒤 **[+]로 추가하라고 시켰다.** 계좌를 이미 걸어 둔 고객이 그걸 '지워졌다' 로 읽고 또
 *  등록하러 가는 그 피해다(§178 · `instanceListEmptyState.ts` 머리주석과 같은 사건).
 *
 * ★새 문구를 만들지 않는다★ 못 읽음 갈래의 한 줄은 통합 대시보드 목록 빈 자리
 *  (`instanceListEmptyView`) 문장 **그대로**다 — 같은 원인을 같은 말로 해야 고객이 두 문제로
 *  읽지 않는다.
 *
 * ★[만들기] 버튼은 건드리지 않는다★ 어느 갈래든 연결된 인스턴스가 없으면 웹훅은 만들 수
 *  없다(`disabled={... || usable.length === 0}`). 이 판정은 **무슨 말을 하는가** 만 정한다.
 * ★추가하러 보내는 갈래가 없는 버튼을 가리켰다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴ⓒ ·
 *  소스로 셌다)★ `empty` 갈래는 「… **우측 상단 [+]**로 … 먼저 추가하세요.」 였는데
 *  이 패널이 서는 자리 **둘 다** 그 [+] 가 없다 ::
 *  · 상단 메인 탭 「웹훅」(`TradingScreen.tsx:461~466`) — 인스턴스 탭줄의
 *    [+ 증권사 추가] 는 `mainTab === 'trading'` 일 때만 그려진다(`:206~210`).
 *    웹훅 탭의 우측 상단에 서는 것은 메인 탭줄의 `ToolTabsBar`(📷·💬·도구탭)다.
 *  · 떠 있는 도구창(`ToolWindowHost.tsx:25`) — 그 창의 우측 상단은 **닫기 버튼**이다.
 *  그래서 자리 이름을 손으로 적지 않고 **`INSTANCE_ADD_WHERE` 한 벌**을 부른다
 *  (2026-09-25 `8b54e0344` 가 같은 부류를 세 자리에서 고치며 세운 것). 그 값은
 *  탭 이름부터 짚어 주므로 도구창에서 읽어도 길이 끊기지 않는다.
 */
import { instanceListEmptyView } from './instanceListEmptyState'
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

export type WebhookInstancePickerKind =
  /** 고를 수 있는 인스턴스가 있다 — 선택 상자를 그린다. */
  | 'ready'
  /** 목록을 한 번도 못 읽었다 — 없는 것인지 모른다. */
  | 'unloaded'
  /** 포트폴리오는 있는데 아직 백엔드와 연결(backendId)되지 않았다. */
  | 'unlinked'
  /** 읽었고 정말로 하나도 없다 — 추가하러 보내도 되는 유일한 갈래. */
  | 'empty'

export interface WebhookInstancePickerView {
  kind: WebhookInstancePickerKind
  /** 선택 상자 대신 찍을 한 줄. `ready` 면 빈 문자열. */
  text: string
}

export function webhookInstancePickerView(input: {
  /** `backendId` 가 있어 실제로 고를 수 있는 인스턴스 수. */
  usableCount: number
  /** 스토어에 들어 있는 인스턴스 전체 수. */
  totalCount: number
  /** 목록을 한 번이라도 받아 봤는가(`useAppStore.instancesLoaded`). */
  loaded?: boolean
}): WebhookInstancePickerView {
  if ((input.usableCount ?? 0) > 0) return { kind: 'ready', text: '' }

  // ★플래그보다 데이터가 우선★ 항목이 하나라도 있으면 `loaded` 와 무관하게 «있음» 이다 —
  // 걸어 둔 계좌를 '없다' 고 말하지 않는다. 다만 아직 고를 수는 없으므로 그 사실만 말한다.
  if ((input.totalCount ?? 0) > 0) {
    return {
      kind: 'unlinked',
      text: `등록된 포트폴리오 ${input.totalCount}개가 아직 서버와 연결되지 않았습니다 — 연결되면 여기에서 고를 수 있습니다.`,
    }
  }

  if (!input.loaded) {
    return { kind: 'unloaded', text: instanceListEmptyView({ count: 0, loaded: false }).text }
  }

  return {
    kind: 'empty',
    text: `서버에 연결된 인스턴스가 없습니다 — ${INSTANCE_ADD_WHERE} 에서 증권사/거래소 인스턴스를 먼저 추가하세요.`,
  }
}
