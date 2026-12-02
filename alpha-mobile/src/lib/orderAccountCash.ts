/**
 * orderAccountCash(폰) — 계좌 고르개의 각 줄에 「**이 계좌로 얼마까지 살 수 있나**」
 * 를 적는다 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓠ). 추측 0건, 소스로 셌다★
 * 조각 48(`51a15ebeb`)이 고르개 각 줄에 「이 종목 N주 보유」를 붙였다. 그런데 그것은
 * **매도 탭에서만** 나온다 — 매수 탭은 보유 조회를 두드리지 않기 때문이다(그럴 이유가
 * 없다). 그래서 **살 때는 고르개가 계좌를 가를 근거를 한 글자도 주지 않는다**:
 * 국내주식 계좌가 둘이면 둘 다 똑같이 「고를 수 있음」으로 서 있고, 돈이 어느 쪽에
 * 있는지는 [매수] 를 눌러 증권사가 거절한 뒤에야 안다.
 *
 * ★살 때 계좌를 가르는 근거는 보유가 아니라 «매수가능 현금» 이다★
 * 그리고 그 현금은 조각 48 이 보유에 대해 **틀렸다고 밝힌 그 사정**이 여기서는 참이다 —
 * `GET /api/instances/{id}/stock-balance`(`src/api/client.ts` `getInstanceStockBalance`)
 * 는 인스턴스 id 를 **받는다.** 계정 전체를 한 번에 주는 응답이 없으므로 이 줄은
 * 계좌마다 따로 물어야 한다. 그래서 화면은 **고르개를 연 매수 탭에서만**, 그리고
 * **이 폼의 주문을 받을 수 있는 계좌에만** 묻는다(이 파일은 그 결과만 옮긴다).
 *
 * ★새 어휘를 만들지 않는다★ 금액·이름표·사유 문장은 매수 탭 안내줄이 쓰는
 * `buyableCash.buyableState` 한 벌 그대로다. 같은 계좌의 같은 수를 안내줄과 고르개가
 * 다르게 부르면 안 된다 — 특히 이름표를 확인하지 못한 회(「증권사 잔고 (항목 미확인)」)
 * 에 고르개만 「매수가능」이라 부르면 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ 가 막아 둔 그 오해가 되살아난다.
 *
 * ★재 본 범위를 넓혀 말하지 않는다(§178)★
 * · 두드리지 않은 계좌에는 **아무 줄도 안 그린다.** 침묵을 「0원」으로 읽지 않게 하는
 *   것은 문구가 아니라 목록 맨 위의 범위 고지(`BUYABLE_SCOPE_NOTE`)다.
 * · 가동중이 아닌 계좌는 서버가 금액 대신 사유를 준다(`not_running`). 그 사유를
 *   **그대로** 옮기고 「돈이 없다」로 바꾸지 않는다.
 * · 실패한 회는 낡은 수를 남기지 않고 실패했다고 적는다.
 *
 * ★막지 않는다 — 보여주기만 한다★ 금액을 못 읽은 계좌도 그대로 고를 수 있다.
 * `selectable`·`reason` 판정은 `orderAccountPicker` 것 그대로이고 이 파일은 그것을
 * 한 글자도 건드리지 않는다(조각 48 이 보유에 대해 세운 규칙 그대로다).
 */

import { buyableState, BUYABLE_SCOPE_NOTE } from './buyableCash';

/** 계좌 하나의 마지막 조회 결과. 화면 state 를 그대로 옮긴 모양이다. */
export interface AccountCashEntry {
  loading: boolean;
  loaded: boolean;
  error: unknown;
  raw: unknown;
}

export interface AccountCashInput {
  /**
   * 매수 탭인가. 아니면 이 줄 자체가 없다 — 매도·정정 탭은 이 조회를 두드리지
   * 않으므로 여기서 말할 것이 없다(있다고 해도 살 때의 근거다).
   */
  isBuy: boolean;
  /** 인스턴스 id → 마지막 조회 결과. **두드린 계좌만** 들어 있다. */
  byId: Readonly<Record<number, AccountCashEntry | undefined>>;
}

export interface AccountCashLine {
  /** 줄에 적을 한 마디. */
  text: string;
  /** 금액을 **실제로 읽었나**. 아니면(도는 중·실패·사유) 흐린 글씨로 적는다. */
  measured: boolean;
}

export interface AccountCash {
  /** 인스턴스 id → 그 줄에 적을 한 마디. **두드린 계좌만** 들어 있다. */
  byId: Record<number, AccountCashLine>;
  /** 목록 맨 위에 적을 재 본 범위. 적을 줄이 하나도 없으면 `null`. */
  scopeNote: string | null;
}

const NONE: AccountCash = { byId: {}, scopeNote: null };

/** 여러 줄짜리 안내 문구에서 **첫 줄**만. 고르개 한 줄에 문단을 넣지 않는다. */
function firstLine(note: string): string {
  const i = note.indexOf('\n');
  return i === -1 ? note : note.slice(0, i);
}

export function orderAccountCash(input: AccountCashInput): AccountCash {
  if (!input.isBuy) return NONE;
  const src = input.byId;
  if (src == null || typeof src !== 'object') return NONE;

  const byId: Record<number, AccountCashLine> = {};
  for (const key of Object.keys(src)) {
    const id = Number(key);
    if (!Number.isFinite(id)) continue;
    const e = src[id];
    if (e == null) continue;

    // 안내줄과 **같은 함수**로 읽는다 — 같은 응답을 두 벌로 해석하지 않는다.
    const b = buyableState({
      loading: e.loading,
      loaded: e.loaded,
      error: e.error,
      raw: e.raw,
      instanceId: id,
    });

    if (b.kind === 'idle') continue; // 아직 안 두드렸다 — 할 말이 없다.
    if (b.kind === 'have') {
      // 이름을 확인한 회만 「매수가능」이다. 못 확인한 회는 `budgetWord` 가
      // 「증권사 잔고 (항목 미확인)」이라 스스로 밝힌다.
      byId[id] = { text: `${b.budgetWord} ${b.cashText}`, measured: true };
      continue;
    }
    // loading · failed · unknown — 사유를 그대로 옮긴다(§178).
    byId[id] = { text: firstLine(b.note), measured: false };
  }

  if (Object.keys(byId).length === 0) return NONE;
  return { byId, scopeNote: BUYABLE_SCOPE_NOTE };
}
