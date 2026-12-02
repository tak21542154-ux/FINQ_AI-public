/**
 * orderAccountHoldings(폰) — 계좌 고르개의 각 줄에 「**이 계좌가 이 종목을 들고 있다**」
 * 를 적는다 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓟ). 추측 0건, 소스로 셌다★
 * 조각 47(`5a52a6156`)이 주문 화면 안에 계좌 고르개를 놓았다. 그런데 그 고르개가
 * 보는 것은 **자산군까지**다(`orderAccountBlockReason`) — 국내주식 계좌가 둘이면
 * 둘 다 똑같이 「고를 수 있음」으로 서 있고, **그 종목을 실제로 들고 있는 쪽이
 * 어느 것인지는 한 글자도 말하지 않는다.** 매도 탭에서 이것이 곧바로 실패가 된다:
 * 보유가 없는 계좌를 고르고 [매도] 를 누르면 폼은 막지 않고(막는 것은 서버다)
 * 증권사가 거절한 뒤에야 계좌가 틀렸다는 것을 안다.
 *
 * ★새 요청을 한 건도 늘리지 않는다 — 이미 손에 있는 응답이다★
 * BACKLOG ⓟ 는 「잔고는 계좌마다 따로 불러야 해서」 못 했다고 적어 두었는데,
 * 그 전제가 틀렸다. 매도 탭이 이미 두드리는 `GET /api/account/holdings`
 * (`src/api/client.ts` `getHoldings()`)는 **인스턴스 id 를 받지 않는다** — 계정의
 * 보유를 한 배열로 주고 줄마다 `instance_id`·`instance_name`·`asset_class` 가 실려
 * 온다(`sellableQty.ts` 맨 위 주석의 실측). `sellableState` 는 그중 활성 계좌 줄만
 * 골라 쓰고 **나머지를 버리고 있었다.** 이 파일은 버려지던 그 줄을 고르개에 놓는다.
 *
 * ★재 본 범위를 넓혀 말하지 않는다(§178)★
 * · `source === 'instance'` 줄만 센다. `source === 'account'` 는 DB 누적 장부라
 *   `instance_id` 가 없고(라우트가 그렇게 못박는다) 어느 계좌로 팔 수 있는 몫인지
 *   말할 수 없다 — 계좌 줄에 갖다 붙이면 없는 근거를 지어내는 것이다.
 * · **가동중이 아닌 계좌의 보유는 이 응답에 아예 오지 않는다.** 그래서 줄이 없는
 *   계좌에 「보유 없음」이라고 적지 않는다 — 침묵하고, 목록 맨 위에 재 본 범위
 *   (`SELLABLE_SCOPE_NOTE`, 매도 탭 보유줄이 쓰는 그 문장)를 그대로 적는다.
 * · 재 보지 못했으면(아직 안 두드림·도는 중·실패·종목 없음) **아무 줄도 안 만든다.**
 *   매수·정정 탭은 이 조회를 두드리지 않으므로 자연히 여기에 걸려 침묵한다.
 *
 * ★막지 않는다 — 보여주기만 한다★ 보유가 없는 계좌도 그대로 고를 수 있다.
 * `selectable`·`reason` 은 `orderAccountPicker` 것 그대로이고 이 파일은 그 판정을
 * 한 글자도 건드리지 않는다(위 두 번째 이유 때문이다 — 안 보이는 보유가 있다).
 *
 * ★어휘를 새로 만들지 않는다★ 수+단위는 `holdingQtyWithUnit` 한 벌(계좌 「보유종목」
 * 표·매도 탭 보유줄이 쓰는 그것), 줄 고르기는 `holdingRowsFor` 한 벌이다.
 */

import {
  holdingQty,
  holdingQtyWithUnit,
  holdingRowsFor,
  SELLABLE_SCOPE_NOTE,
  type RawHolding,
} from './sellableQty';

export interface AccountHoldingsInput {
  /** 조회가 도는 중인가. */
  loading: boolean;
  /** 조회에 성공한 적이 있는가(그때만 잰 값을 말할 수 있다). */
  loaded: boolean;
  /** 마지막 조회가 던진 것. 없으면 `null`. */
  error: unknown;
  /** 마지막으로 받은 응답(`getHoldings`). */
  raw: unknown;
  /** 주문을 낼 종목 코드. */
  code: string;
}

export interface AccountHoldings {
  /**
   * 인스턴스 id → 그 계좌 줄에 적을 한 마디. **잰 계좌만** 들어 있다 —
   * 없는 키를 「보유 0」으로 읽으면 안 된다(가동중이 아닌 계좌는 응답에 안 온다).
   */
  byId: Record<number, string>;
  /**
   * 목록 맨 위에 적을 재 본 범위. 잰 것이 있을 때만 값이 있다 —
   * 아무것도 못 쟀으면 `null`(할 말이 없으면 안 적는다).
   */
  scopeNote: string | null;
}

const NONE: AccountHoldings = { byId: {}, scopeNote: null };

/** 이 종목의 `source === 'instance'` 줄을 계좌별로 모은다. */
function byInstance(rows: RawHolding[]): Map<number, RawHolding[]> {
  const out = new Map<number, RawHolding[]>();
  for (const r of rows) {
    if (r.source !== 'instance') continue;
    const id = r.instance_id;
    if (typeof id !== 'number' || !Number.isFinite(id)) continue;
    const cur = out.get(id);
    if (cur) cur.push(r);
    else out.set(id, [r]);
  }
  return out;
}

/** 수를 실제로 읽은 줄만 더한다. 한 줄도 못 읽었으면 `null`(0 을 만들지 않는다). */
function sumQty(rows: RawHolding[]): number | null {
  let total = 0;
  let read = 0;
  for (const r of rows) {
    const q = holdingQty(r.quantity);
    if (q == null) continue;
    total += q;
    read += 1;
  }
  return read > 0 ? total : null;
}

export function orderAccountHoldings(input: AccountHoldingsInput): AccountHoldings {
  // 실패했거나 아직 못 쟀으면 아무 말도 하지 않는다 — 침묵이 「없다」로 읽히지 않게
  // 하는 것은 `scopeNote` 가 아니라 **줄을 아예 안 그리는 것**이다.
  if (input.error != null || input.loading || !input.loaded) return NONE;
  if (typeof input.code !== 'string' || input.code.trim() === '') return NONE;

  const rows = holdingRowsFor(input.raw, input.code);
  const groups = byInstance(rows);
  if (groups.size === 0) return NONE;

  const byId: Record<number, string> = {};
  for (const [id, list] of groups) {
    const qty = sumQty(list);
    // 수를 못 읽은 줄만 온 계좌는 「보유」라고 적을 근거가 없다 — 건너뛴다.
    if (qty == null) continue;
    byId[id] = `이 종목 ${holdingQtyWithUnit(qty, list)} 보유`;
  }
  if (Object.keys(byId).length === 0) return NONE;
  return { byId, scopeNote: SELLABLE_SCOPE_NOTE };
}
