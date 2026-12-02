/**
 * orderAccountPicker(폰) — 「주문 화면에서 **계좌를 바꿀 수 있게** 한다」 판정 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓙ · PC ⓛ · ⓜ 와 같은 자리). 추측 0건, 소스로 셌다★
 * 조각 44(`1d5d9f50d`)가 폰 주문 화면에 「어느 계좌로 나가는지」를 적게 했다. 그런데
 * 그 계좌를 **바꿀 방법이 그 화면에 없었다**:
 *   · `app/order.tsx` 는 `useInstances()` 에서 `activeInstance` 만 읽는다 —
 *     `setActive` 를 부르는 곳이 **0곳**이다.
 *   · 폰에서 `setActive` 를 부르는 화면은 계좌 탭(`app/(tabs)/instances.tsx:507`)과
 *     인스턴스 추가(`app/instance-add.tsx:175`) **둘뿐**이다.
 *   · 활성 계좌는 애초에 고객이 고른 것도 아니다 — store 가 **첫 running, 없으면
 *     첫 번째**를 자동으로 잡는다(`src/store/instances.tsx` `SET_INSTANCES`).
 * 그래서 계좌가 둘 이상인 고객(모의 하나 + 실계좌 하나가 흔한 구성이다)은 주문 화면
 * 맨 아래에서 계좌가 틀린 것을 보고도, **종목·수량·가격을 적어 둔 이 폼을 버리고**
 * 계좌 탭으로 가서 고른 뒤 다시 들어와야 했다(화면 state 라 돌아오면 비어 있다).
 *
 * ★새 규칙을 짓지 않았다★ 줄에 적는 말은 `lib/orderAccountLine` 한 벌이고(계좌 칸과
 * 확인창이 같은 계좌를 다르게 부르면 안 된다), 「이 계좌로는 못 낸다」 판정은
 * `lib/phoneOrderAccount.orderAccountBlockReason` 그대로다(폼이 이미 막을 때 쓰는 것).
 *
 * ★못 고르는 계좌를 목록에서 지우지 않는다(§178)★ 코인·해외주식 계좌를 숨기면
 * 고객은 「그 계좌가 사라졌다」고 읽는다. 보여 주되 **왜 못 고르는지**를 함께 적는다.
 */

import { orderAccountLine, type OrderAccountInfo } from './orderAccountLine';
import { orderAccountBlockReason, STOCK_ACCOUNT_CREATE_WHERE } from './phoneOrderAccount';
import { INSTANCE_ADD_WHERE } from './instanceStartGuide';

/** 목록에 놓을 계좌 하나 — store 의 `InstanceState` 에서 이 판정에 필요한 것만. */
export type PickableAccount = OrderAccountInfo & {
  id: number;
  /** `InstanceDto.asset_class`. 폰의 `AssetClass` 밖 값(`kr_futures` 등)도 온다. */
  assetClass?: string | null;
};

export type AccountChoice = {
  id: number;
  /** 이름 → 증권사 → 계좌번호 순으로 아는 것 중 하나(`orderAccountLine` 과 같은 규칙). */
  title: string;
  /** 증권사 · 계좌번호. 적을 것이 없으면 `null`. */
  meta: string | null;
  /** `true`=실계좌 · `false`=모의 · `null`=모른다(아무 말도 하지 않는다). */
  live: boolean | null;
  /** 지금 이 계좌로 나가는가. */
  selected: boolean;
  /** 이 폼(국내주식)의 주문을 낼 수 있는 계좌인가(자산군 + 그 증권사로 나가는가). */
  selectable: boolean;
  /** 못 고르는 이유. 고를 수 있으면 `null`. */
  reason: string | null;
};

export type AccountPicker = {
  choices: AccountChoice[];
  /**
   * 이 화면에서 **바꿀 것이 있는가**. 계좌가 하나뿐이면 `false` —
   * 고를 것이 없는데 고르는 시늉을 하지 않는다.
   */
  canPick: boolean;
  /**
   * 목록을 열었을 때 맨 위에 적을 한 줄. 고를 수 있는 계좌가 하나도 없으면
   * 그 사실을 적는다. 평범하면 `null`(할 말이 없으면 안 적는다).
   */
  note: string | null;
};

export const PICKER_TITLE = '이 주문을 낼 계좌';
export const PICKER_HINT = '고르면 이 화면에 적은 종목·수량·가격은 그대로 둔 채 계좌만 바뀝니다.';
/**
 * ★「계좌 탭」 이라고 적지 않는다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁵)★ 폰 하단 탭 「계좌」 는
 * 잔고·체결 화면이라 계좌를 만드는 자리가 **0곳**이다(`app/(tabs)/account.tsx`).
 * 시킨 대로 거기에 가면 만들 것이 없다 — 실재하는 자리를 짚는다.
 */
export const PICKER_NONE_SELECTABLE =
  `이 화면은 국내주식 주문 폼입니다. 지금 계좌 중에는 국내주식 주문을 받을 수 있는 계좌가 없습니다 — ${STOCK_ACCOUNT_CREATE_WHERE}`;

/**
 * 국내주식 계좌가 **있는데** 그 증권사로 주문이 안 나가는 회의 머리말.
 *
 * ★위 문장을 그대로 쓰면 거짓이 된다(§178)★ 「국내주식 계좌를 먼저 만들어 주세요」는
 * 계좌가 **없을** 때의 말이다. 유안타 계좌를 하나 갖고 있는 고객에게 그렇게 적으면
 * 있는 것을 없다고 말하는 셈이고, 새로 만들어도 같은 증권사를 다시 고르면 똑같이 막힌다.
 * 사유는 줄마다 이미 적혀 있으므로 여기서는 **어디를 보라**만 가리킨다.
 */
export const PICKER_NONE_SELECTABLE_DEAD_BROKER =
  `이 화면은 국내주식 주문 폼입니다. 국내주식 계좌는 있지만 그 증권사로는 주문이 나가지 않습니다 — 아래 각 줄의 사유를 보시고, ${INSTANCE_ADD_WHERE} 에서 고를 수 있는 증권사로 다시 등록해 주세요.`;

export function orderAccountPicker(
  accounts: readonly PickableAccount[] | null | undefined,
  activeId: number | null | undefined,
): AccountPicker {
  const list = Array.isArray(accounts) ? accounts : [];

  const choices: AccountChoice[] = [];
  for (const a of list) {
    const line = orderAccountLine(a);
    // 적을 것이 하나도 없는 계좌는 고객이 무엇을 고르는지 알 수 없다 — 이름도
    // 증권사도 계좌번호도 없는 줄을 「계좌」라며 내놓지 않는다.
    if (line === null) continue;
    // ★자산군만 묻지 않는다★ 백엔드에 붙을 어댑터가 없는 증권사로 만들어진 국내주식
    //   계좌는 자산군이 `stock` 이라 여기를 그냥 지나갔다 — 계좌 탭이 ⛔ 로 막아 둔
    //   바로 그 계좌를 이 고르개는 「고를 수 있음」 으로 내놓았다(`phoneOrderAccount`).
    // ★`'row'` — 이 줄에는 «어디로 가라» 를 적지 않는다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁶)★
    //   고객은 지금 **이 목록을 보고 있다.** 줄마다 「이 화면의 「계좌 변경」 에서 고르세요」
    //   라고 적으면 방금 누른 그 버튼을 다시 누르라는 말이 된다. 하나도 못 고르는 회에
    //   무엇을 해야 하는지는 아래 `note` 가 한 번만 말한다.
    const reason = orderAccountBlockReason(
      {
        assetClass: a.assetClass,
        name: a.name,
        brokerType: a.brokerType,
      },
      'row',
    );
    choices.push({
      id: a.id,
      title: line.title,
      meta: line.meta,
      live: line.live,
      selected: a.id === activeId,
      selectable: reason === null,
      reason,
    });
  }

  const selectableCount = choices.filter((c) => c.selectable).length;
  // 「하나도 못 고른다」는 같아도 **고객이 할 일이 다르다** — 국내주식 계좌가 아예
  // 없는 것과, 있는데 그 증권사가 안 붙는 것은 다른 말을 해야 한다.
  const hasStockAccount = list.some(
    (a) => (typeof a.assetClass === 'string' ? a.assetClass.trim().toLowerCase() : '') === 'stock',
  );
  return {
    choices,
    // 고를 것이 하나뿐이고 그것이 이미 고른 것이면 바꿀 것이 없다.
    canPick: choices.length > 1,
    note:
      choices.length > 0 && selectableCount === 0
        ? hasStockAccount
          ? PICKER_NONE_SELECTABLE_DEAD_BROKER
          : PICKER_NONE_SELECTABLE
        : null,
  };
}
