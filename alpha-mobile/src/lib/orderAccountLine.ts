/**
 * orderAccountLine(폰) — 「이 주문이 **어느 계좌**로 나가는가」를 적을 한 줄 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓖ). 추측 0건, 소스로 셌다★
 * 직전 회차(`d17269849`, 조각 43)가 「이 계좌로는 못 낸다」를 **막을 때만** 말하게
 * 했다. 그래서 낼 수 있는 계좌일 때는 화면이 계좌에 대해 **한 마디도 하지 않는다**:
 *   · `app/order.tsx` 에 계좌를 적는 줄 **0곳**(`activeInstance` 는 `id` 로만 쓰인다 —
 *     `:161,172,199,483` 전부 잔고 조회·주문 전송용 id 다).
 *   · `src/ui/OrderConfirmModal.tsx` 가 적는 것은 종목·구분·수량·가격·금액뿐이다
 *     (`Row` 다섯 갈래) — **계좌 칸이 없다.**
 *   · 활성 계좌는 고객이 고른 것도 아니다. store 가 **첫 running, 없으면 첫 번째**를
 *     자동으로 잡는다(`src/store/instances.tsx` `SET_INSTANCES`).
 * 즉 국내주식 계좌가 둘 이상인 고객(모의 하나 + 실계좌 하나가 흔한 구성이다)은
 * **어느 계좌로 나가는지 모른 채** 「매수 주문 실행」을 누른다. 실계좌인 줄 알고
 * 모의에 냈거나, 모의인 줄 알고 실계좌에 낸 것을 **체결된 뒤에야** 안다.
 *
 * ★없던 사실을 만들지 않는다★ 여기서 적는 것은 서버가 이미 준 `InstanceDto` 의
 * 칸들뿐이다(`name`·`broker_type`·`account_no`·`is_mock`). 증권사 이름은
 * `lib/brokerLabel` 한 벌을 쓴다 — 새 표를 만들면 계좌 카드와 확인창이 같은 계좌를
 * 다르게 부른다. 「모의 / 실계좌」라는 말도 계좌 화면이 이미 쓰는 어휘 그대로다
 * (`app/(tabs)/account.tsx:106~107`).
 *
 * ★모르면 아무 말도 하지 않는다(§178)★ `is_mock` 이 `null`/`undefined` 면
 * **실계좌라고도 모의라고도 하지 않는다.** 「실제 자금이 나갑니다」는 서버가 실제로
 * 실계좌라고 말했을 때만 하는 말이고, 「모의라 돈이 안 나갑니다」는 더더욱 그렇다 —
 * 틀리면 고객이 진짜 돈을 잃는다.
 */

import { brokerLabel } from './brokerLabel';

/** 주문 화면이 아는 「지금 고른 계좌」 — 이 줄에 필요한 것만. */
export type OrderAccountInfo = {
  /** `InstanceDto.name`. */
  name?: string | null;
  /** `InstanceDto.broker_type`. */
  brokerType?: string | null;
  /** `InstanceDto.account_no`. */
  accountNo?: string | null;
  /** `InstanceDto.is_mock`. 서버가 안 줬으면 `null`/`undefined` — 그때는 말하지 않는다. */
  isMock?: boolean | null;
};

export type OrderAccountLine = {
  /** 「계좌」 칸에 적을 값. 이름 → 증권사 → 계좌번호 순으로 **아는 것 중 하나**. */
  title: string;
  /** 그 아래 줄(증권사 · 계좌번호). 적을 것이 없으면 `null`. */
  meta: string | null;
  /** `true`=실계좌 · `false`=모의 · `null`=모른다(아무 말도 하지 않는다). */
  live: boolean | null;
  /** 실계좌/모의를 한 문장으로. 모르면 `null`. */
  note: string | null;
};

/** 계좌 화면(`account.tsx`)이 쓰는 어휘 그대로. */
export const ORDER_ACCOUNT_MOCK_NOTE = '모의투자 계좌입니다 — 실제 자금은 나가지 않습니다.';
export const ORDER_ACCOUNT_LIVE_NOTE = '실계좌입니다 — 실제 자금으로 주문이 나갑니다.';

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * 지금 고른 계좌를 화면에 적을 한 줄. 적을 것이 하나도 없으면 `null`
 * (계좌가 없다는 말은 이미 사유 줄이 한다 — 한 화면이 두 번 말하지 않는다).
 */
export function orderAccountLine(account?: OrderAccountInfo | null): OrderAccountLine | null {
  if (!account) return null;

  const name = norm(account.name);
  const broker = brokerLabel(account.brokerType);
  const accountNo = norm(account.accountNo);

  // 제목은 고객이 스스로 붙인 이름이 가장 정확하다. 없으면 증권사, 그것도 없으면 계좌번호.
  const title = name || broker || accountNo;
  if (!title) return null;

  // 이름이 이미 증권사를 품고 있으면(「키움증권 실전」 같은 기본 이름) 두 번 적지 않는다.
  const metaParts: string[] = [];
  if (broker && broker !== title && !name.includes(broker)) metaParts.push(broker);
  if (accountNo && accountNo !== title) metaParts.push(accountNo);

  const live = account.isMock === true ? false : account.isMock === false ? true : null;

  return {
    title,
    meta: metaParts.length > 0 ? metaParts.join(' · ') : null,
    live,
    note: live === null ? null : live ? ORDER_ACCOUNT_LIVE_NOTE : ORDER_ACCOUNT_MOCK_NOTE,
  };
}
