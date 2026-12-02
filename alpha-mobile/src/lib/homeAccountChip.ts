// homeAccountChip — 홈 「내 투자」 큰 자산 카드의 오른쪽 칩 한 줄.
//
// ★고치기 전에는 칩이 계좌 **하나**를 말하는데 숫자는 **전부의 합**이었다★
// `app/(tabs)/index.tsx` 는 라벨을 `activeInstance.name` 으로 두는데, 바로 아래
// 금액·손익은 store 가 `state.instances` 를 통째로 reduce 한 **전체 합계**다
// (`src/store/instances.tsx:209~210` — 정지된 인스턴스까지 더한다). 그래서
// 계좌가 셋인 고객은 「코인봇1」이라 적힌 카드가 세 계좌의 합을 세우는 것을 본다.
// 자기 코인봇1 에 그만큼이 있는 줄 알고 주문을 건다 — 화면이 계좌 사실을 틀리게
// 말하는 자리다(§178).
//
// ★왜 라벨을 고치고 숫자는 그대로 두는가(실측 — 추측 0건)★
//  · 칩은 `router.push('/(tabs)/instances')` **이동 버튼**이다. 눌러도 활성
//    인스턴스를 바꾸지 않는다(`setActive` 를 부르는 곳이 홈에 없다).
//  · 활성 인스턴스는 고객이 고른 것도 아니다 — store 가 **첫 running, 없으면 첫
//    번째**를 자동으로 잡는다(`SET_INSTANCES`).
//  · 숫자를 활성 계좌 것으로 좁히면 홈의 「내 투자」가 고객 총자산보다 작은 수를
//    세우게 되고, 같은 카드의 낡음 안내(`syncFreshness` — 전체 인스턴스 기준)와도
//    어긋난다.
//  즉 틀린 것은 숫자가 아니라 **라벨**이다.
//
// ★계좌가 1개면 한 글자도 바뀌지 않는다★ 그 고객에게는 합계 = 그 계좌라
// 이름이 맞는 말이다. 없던 문구를 늘리지 않는다.

import { HOME_ASSET_FAIL_CHIP } from './homeAssetFailNote';
import { INSTANCE_ADD_WHERE } from './instanceStartGuide';

/** 인스턴스가 하나도 없을 때의 칩. 종전 문구 그대로다. */
export const HOME_ACCOUNT_CHIP_NONE = '연결된 계좌 없음';

/**
 * 계좌가 한 개도 없는 회에 카드 «금액 자리»가 적는 줄.
 *
 * ★종전에는 자리를 한 곳도 안 짚었다(2026-09-24 · 조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ)★
 * `app/(tabs)/index.tsx` 가 「계좌를 연결하면 실시간 자산이 표시됩니다」 한 줄만 냈다.
 * 그 회에 홈이 그리는 계좌 쪽 길은 위 칩 하나뿐인데, 그 칩의 글자는
 * `HOME_ACCOUNT_CHIP_NONE`(「연결된 계좌 없음」) — **상태를 말하는 낱말이지**
 * **«가서 만들라»는 이름이 아니다**(게다가 그 칩이 여는 곳은 목록 화면이다).
 * 그래서 「연결」 이라는 말만 들고 탭을 헤매게 된다.
 *
 * ★자리 이름을 여기서 «짓지» 않는다★ 계좌를 만드는 자리는 `instanceStartGuide`
 * 한 벌(`INSTANCE_ADD_WHERE` — 「시스템」 탭 › 「새 인스턴스」)이고, 주문 화면의
 * 같은 갈래(`phoneOrderAccount.STOCK_ACCOUNT_CREATE_WHERE`)도 그것을 가져다 쓴다.
 * 여기서 글자를 새로 적으면 세 자리가 다른 곳을 가리키게 된다.
 *
 * ★「시스템」 탭은 이 회에도 서 있다★ 하단 탭줄(`app/(tabs)/_layout.tsx`)이 계좌 수와
 * 무관하게 늘 그리므로, 짚은 자리가 그 회에 사라지는 일이 없다.
 */
export const HOME_NO_ACCOUNT_NOTE =
  `계좌를 연결하면 실시간 자산이 표시됩니다 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`;

/** 합계에 들어간 계좌 수를 말하는 칩. */
export function allAccountsChip(count: number): string {
  return `전체 ${count}개 계좌`;
}

export interface HomeAccountChipInput {
  /** 카드의 금액·손익 합계에 **실제로 들어간** 인스턴스 수(`instances.length`). */
  instanceCount: number;
  /** 활성 인스턴스 이름. 없으면 `null`. */
  activeName: string | null;
  /** 목록 조회 자체가 실패한 갈래(`!!error && instances.length === 0`). */
  offline: boolean;
}

/**
 * 카드 오른쪽 칩에 적을 한 줄.
 *
 * 갈래는 종전과 같은 셋에 **하나만** 갈라진다:
 *  · 활성 계좌 있음 + 합계에 들어간 계좌가 **2개 이상** → 「전체 N개 계좌」(새 갈래)
 *  · 활성 계좌 있음 + 1개                              → 그 계좌 이름(종전 그대로)
 *  · 활성 계좌 없음 + 조회 실패                        → 「불러오지 못함」(종전 그대로)
 *  · 활성 계좌 없음                                    → 「연결된 계좌 없음」(종전 그대로)
 */
export function homeAccountChipLabel({
  instanceCount,
  activeName,
  offline,
}: HomeAccountChipInput): string {
  if (activeName !== null) {
    // ★수를 지어내지 않는다★ 합계를 만든 목록이 곧 이 수다. 목록이 비었는데
    // 활성 이름이 남아 있는 순간(삭제 직후 등)에는 세지 말고 이름을 그대로 둔다.
    if (instanceCount >= 2) return allAccountsChip(instanceCount);
    return activeName;
  }
  return offline ? HOME_ASSET_FAIL_CHIP : HOME_ACCOUNT_CHIP_NONE;
}
