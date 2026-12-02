// 폰 「주문」 매수 탭의 「매수가능 금액」 한 줄 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′)
//
// ★직전 회차가 여기서 접었고, 그 이유를 이 파일이 답한다★
//   조각 ㋿¹⁹⁵ᶠ 는 매도 탭에 「이 계좌 보유 N주」를 붙이면서 매수 탭은 **일부러 비웠다**.
//   「매수가능(예수금)」을 `/api/account/summary` 의 `cash_balance` 로 적으면 **실계좌에서
//   거짓**이기 때문이다(§178): 폰 주문은 `placeInstanceOrder` →
//   `POST /api/instances/{id}/order`(`instances.py:440`)로 **broker 어댑터에 직행**하고
//   `Account.cash_balance` 게이트(`order.py:60` — 「잔고가 부족합니다」)를 **타지 않는다.**
//   그 회차는 국내주식 인스턴스에 잔고 라우트가 있는지 세었고 — **0개**였다
//   (`/{id}/crypto-balance` 하나뿐이고 코인 전용, `/sync-cache` 에는 현금 칸이 없다).
//
// ★그래서 이 회차가 라우트를 열었다★
//   `GET /api/instances/{id}/stock-balance`(`instances.py:913`, READ-ONLY) —
//   **가동 중인 런타임 broker**(`instance_manager._runtime`)의 `get_balance()` 만 읽는다.
//   그 broker 객체가 바로 이 주문이 갈 곳이라, 여기 적히는 수는 **주문이 마주할 수**다.
//   키 복호화도 임시 어댑터 생성도 하지 않는다(중지된 계좌는 금액이 `null` 이다).
//
// ★막지 않는다 — 보여주기만 한다★
//   중지된 계좌·못 읽은 계좌의 현금은 `null` 로 온다. 그 `null` 을 '살 돈이 없다' 로 읽고
//   매수를 막으면 **살 수 있는 고객이 못 산다.** 판정은 서버(증권사)가 한다. 이 파일은
//   재 본 것과 그 근거만 적는다 — 매도 탭(`sellableQty.ts`)이 세운 규칙 그대로다.
//
// ★새 표기 규칙은 금액 한 벌뿐이다★ 실패 사유 문장은 `quoteFailNote` 한 벌 그대로
//   (시세·호가·알림·감사로그·미체결·보유가 쓰는 그것). 금액 문자열은 이 파일에서 처음
//   짓는다 — 폰 `src/lib` 에 원화 포맷 한 벌이 아직 없었고(`dcaPlan.ts:64` 가 자기 화면
//   안에서 `toLocaleString('ko-KR')` 을 쓴다), 그 모양을 따랐다.

import { balanceRejectedSaid } from './connectCheck';
import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 줄이 두드리는 라우트(`src/api/client.ts` `getInstanceStockBalance`). */
export const STOCK_BALANCE_ROUTE: QuoteRoute = {
  label: '매수가능 금액',
  path: '/api/instances/{id}/stock-balance',
};

/** 서버가 준 응답. 전부 optional 로 받는다 — 화면이 서버를 믿고 깨지면 안 된다. */
export interface RawStockBalance {
  available_cash?: unknown;
  total_asset?: unknown;
  is_mock?: unknown;
  reason?: unknown;
  /** 증권사가 「이 현금이 어느 칸의 값인지」 알려 준 이름표. 못 받았으면 없다. */
  cash_field?: unknown;
  /** 이 경로가 이름표를 실을 수 있는가(키움 브리지 갈래에서 true). */
  cash_field_expected?: unknown;
}

export type BuyableState =
  /** 아직 두드린 적이 없다(계좌 미선택 포함). */
  | { kind: 'idle'; note: string }
  /** 재는 중 — '없다' 고 말하지 않는다. */
  | { kind: 'loading'; note: string }
  /** 못 읽었다. 사유와 라우트를 함께 말한다. */
  | { kind: 'failed'; note: string }
  /** 두드렸는데 서버가 금액을 낼 수 없다고 했다(중지된 계좌 등). 사유를 그대로 옮긴다. */
  | { kind: 'unknown'; note: string }
  /** 이 계좌 broker 가 말한 현금을 실제로 읽었다. */
  | {
      kind: 'have';
      note: string;
      cash: number;
      cashText: string;
      /**
       * 이 숫자의 이름표를 확인하지 못했을 때 안내줄이 낸 그 한 줄(확인했으면 `null`).
       * [최대] 버튼이 **같은 사정**을 자기 입으로 말할 때 이것을 그대로 쓴다 —
       * 같은 상황을 두 벌의 어휘로 말하지 않는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ).
       */
      fieldNote: string | null;
      /** 이 숫자를 **문장 안에서** 부를 이름. 안내줄과 같은 한 벌이다. */
      budgetWord: string;
    };

export interface BuyableInput {
  /** 조회가 도는 중인가. */
  loading: boolean;
  /** 조회에 성공한 적이 있는가. */
  loaded: boolean;
  /** 마지막 조회가 던진 것. 없으면 null. */
  error: unknown;
  /** 마지막으로 받은 응답. */
  raw: unknown;
  /** 주문이 나갈 인스턴스. 없으면 물어볼 곳이 없다. */
  instanceId: number | null;
}

export const BUYABLE_IDLE_NOTE = '매수가능 금액을 아직 조회하지 않았습니다.';
export const BUYABLE_LOADING_NOTE = '매수가능 금액을 불러오는 중입니다…';
export const BUYABLE_NO_INSTANCE_NOTE =
  '계좌를 먼저 선택하면 이 계좌의 매수가능 금액을 조회합니다.';

/**
 * ★이 줄이 **재 본 범위**★ 가동 중인 계좌의 broker 에게만 물을 수 있다
 * (`instances.py` 가 `instance_manager._runtime` 만 읽는다). 못 읽었다고 해서
 * 살 돈이 없는 것이 아니다 — 판정은 증권사가 한다.
 */
export const BUYABLE_SCOPE_NOTE =
  '가동중인 계좌의 증권사 잔고만 조회됩니다 — 금액을 못 읽어도 주문은 막지 않습니다.';

/** 서버 `reason` 을 고객의 말로. 모르는 사유는 **지어내지 않고 그대로** 옮긴다. */
export function stockBalanceReasonNote(reason: string): string {
  if (reason === 'not_running') {
    return '이 계좌가 가동중이 아니라 증권사 잔고를 조회하지 못했습니다.';
  }
  if (reason === 'use_crypto_balance') {
    return '이 계좌는 코인·해외 거래소 계좌라 이 화면에서 매수가능 금액을 말할 수 없습니다.';
  }
  if (reason === 'unreadable_balance') {
    return '증권사가 보낸 잔고를 숫자로 읽지 못했습니다.';
  }
  if (reason.startsWith('error: ')) {
    // ★증권사가 말한 사유를 그대로 옮긴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ)★ 서버는
    //   이제 `error: <예외이름>[: <원문 한 줄>]` 로 보낸다. 종전에는 그 전부를 괄호에
    //   넣어 「(RuntimeError)」 라고만 적었다 — 고객은 **왜** 실패했는지(토큰 만료·
    //   IP 미등록·브리지 꺼짐) 알 수 없었다. 미체결 칸(`openOrdersReasonNote`)과
    //   **같은 꼴**로 읽는다. 원문이 없는 회는 종전과 한 글자도 같다.
    const said = balanceRejectedSaid({ reason });
    if (said) {
      return `증권사 잔고 조회가 실패했습니다 — ${said}`;
    }
    return `증권사 잔고 조회가 실패했습니다 (${reason.slice(7)}).`;
  }
  return `증권사 잔고를 조회하지 못했습니다 (${reason}).`;
}

/**
 * 브리지가 「주문가능금액」을 실었을 때 붙이는 이름표.
 * ★새 글자를 짓지 않았다★ 브리지 `balance_cache.DEPOSIT_FIELD_ORDERABLE` ·
 * PC `lib/depositFieldTrust.ts` 의 `DEPOSIT_FIELD_ORDERABLE` 과 **같은 글자**다.
 */
export const CASH_FIELD_ORDERABLE = '주문가능금액';

/**
 * 이름표가 **안 온** 회에 붙이는 한 줄 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″).
 *
 * ★무엇이 실제로 있었나(소스 실측)★ 이 라우트의 현금은 인스턴스 broker 의
 * `get_balance()` 다. 키움 브리지 갈래에서는 그 값이 브리지 `/balance` 의 `deposit`
 * 키에서 오는데, 그 자리에는 두 가지가 들어올 수 있다 — `opw00001` 의
 * **주문가능금액**(제 값)과, 그 자리를 덮어쓰던 **옛 브리지의 추정예탁자산**
 * (현금 + 보유주식 평가금액 = 계좌 총액)이다. 브리지는 exe 로 따로 깔리고
 * **자동 업데이트가 없어** 옛 버전이 고객 PC 에 섞여 돈다.
 *
 * ★단정하지 않는다(§178)★ 「이건 계좌 총액입니다」라고 말하지 않는다. 우리가 아는 것은
 * 「어느 칸인지 못 들었다」와 「옛 브리지는 계좌 총액을 보낸다」 둘뿐이라 그대로만 적는다.
 * ★막지 않는다★ 금액도 [최대] 도 종전 그대로 낸다 — 이 파일이 세운 규칙이다.
 * ★PC 와 어휘를 두 벌로 만들지 않았다★ 문장은 PC `DEPOSIT_FIELD_UNNAMED_NOTE` 와
 * 같은 말이고, 할 일을 하는 곳이 폰이 아니라 PC 라서 그 한 마디만 앞에 붙는다.
 */
export const CASH_FIELD_UNNAMED_NOTE =
  '증권사 잔고가 이 숫자를 어느 칸의 값인지 알려주지 않았습니다. 옛 키움 브리지는 이 자리에 ' +
  '주문가능금액이 아니라 계좌 총액(현금+주식 평가금액)을 보내므로, 실제로 살 수 있는 금액보다 ' +
  '클 수 있습니다. PC 의 키움 브리지를 최신 버전으로 다시 설치한 뒤 확인해 주세요.';

/**
 * 이름을 모르는 값의 라벨. 「매수가능」이라고도, 「계좌 총액」이라고도 단정하지 않는다.
 * ★새 글자를 짓지 않았다★ PC `depositFieldTrust.ts` 의 `DEPOSIT_FIELD_UNNAMED_LABEL` 과
 * **같은 글자**다.
 */
export const CASH_FIELD_UNNAMED_LABEL = '증권사 잔고 (항목 미확인)';

/** 이름을 확인한 값에만 쓰는 이름. 안내줄이 종전부터 쓰던 그 말이다. */
export const CASH_FIELD_ORDERABLE_LABEL = '매수가능';

/**
 * 이 숫자를 **문장 안에서** 부를 이름(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ).
 * 안내줄이 「증권사 잔고 (항목 미확인)」이라 적는데 버튼 아래 문장만 「매수가능」이라
 * 부르면 고객은 둘이 다른 값인 줄 안다 — 라벨 한 벌을 같이 읽는다.
 * PC `depositBudgetWord` 와 **같은 구조**다(그쪽 확인된 이름은 「예수금」이다).
 */
export function cashBudgetWord(fieldNote: string | null): string {
  return fieldNote === null ? CASH_FIELD_ORDERABLE_LABEL : CASH_FIELD_UNNAMED_LABEL;
}

/** 이름표는 왔는데 이 화면이 아는 이름이 아닐 때. 받은 이름을 **그대로** 옮긴다. */
export function cashFieldOtherNote(field: string): string {
  return (
    `증권사 잔고가 이 숫자를 「${field}」라고 알려왔습니다. 이 화면이 아는 항목이 아니라 ` +
    '주문가능금액인지 확인하지 못했습니다 — PC 프로그램과 키움 브리지를 최신 버전으로 맞춰 주세요.'
  );
}

/**
 * 이름표에 따른 한 줄. **이름표를 실을 수 있는 경로에서만** 말한다 —
 * 이름표를 아예 다루지 않는 증권사(`cash_field_expected` 가 false)에까지 이 말을 붙이면
 * 없는 사정을 만드는 것이 된다(§178). 확인된 값이면 `null`(화면 종전 그대로).
 */
export function cashFieldNote(raw: RawStockBalance): string | null {
  if (raw.cash_field_expected !== true) return null;
  const field = typeof raw.cash_field === 'string' ? raw.cash_field.trim() : '';
  if (field === '') return CASH_FIELD_UNNAMED_NOTE;
  if (field === CASH_FIELD_ORDERABLE) return null;
  return cashFieldOtherNote(field);
}

/**
 * [최대] 가 **채운 주수**가 이름을 확인하지 못한 값에서 나왔을 때 한 줄
 * (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ). 확인된 값이면 `null` — 종전 화면이 한 픽셀도 안 바뀐다.
 *
 * ★새 문장을 짓지 않았다★ 뒷문장은 `cashFieldNote` 가 낸 한 벌 **그대로**이고, 앞에
 * 「이 수량이 무엇에서 나왔는지」를 잇는 한 마디만 얹는다. 그 구조도 그 한 마디도
 * PC `depositFieldQtyNote` 의 글자 그대로다(라벨이 같은 한 벌이라 위아래가 안 갈린다).
 *
 * ★막지 않고 채우되 말한다★ 수량이 안 채워지면 고객은 버튼이 고장 난 줄 안다.
 * 이 화면은 같은 갈림길에서 이미 「채우되 말한다」를 골랐다(`buyableCash` 가 세운 규칙).
 */
export function cashFieldQtyNote(fieldNote: string | null): string | null {
  if (fieldNote === null) return null;
  return `이 수량은 위 「${CASH_FIELD_UNNAMED_LABEL}」 값을 기준으로 계산했습니다. ${fieldNote}`;
}

/** 숫자로 읽히는 값만 낸다. 아니면 `null`(§178 — 0 으로 넘겨짚지 않는다). */
function cashNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * 원화 금액 문자열. 소수는 **버리지 않고** 두 자리까지 보여 준다 —
 * 반올림해서 없는 돈을 만들지 않는다(`maximumFractionDigits` 는 표시 자리수일 뿐이다).
 */
export function krwText(v: number): string {
  return `${v.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}원`;
}

export function buyableState(input: BuyableInput): BuyableState {
  // 실패가 최우선이다 — 화면에 남아 있는 수는 낡은 것이고 고객은 그것을 알아야 한다.
  if (input.error != null) {
    return {
      kind: 'failed',
      note: `${quoteFailNote(STOCK_BALANCE_ROUTE, input.error)}\n매수가능 금액이 0원이라고 단정하지 않습니다.`,
    };
  }
  if (input.instanceId == null) return { kind: 'idle', note: BUYABLE_NO_INSTANCE_NOTE };
  if (input.loading) return { kind: 'loading', note: BUYABLE_LOADING_NOTE };
  if (!input.loaded) return { kind: 'idle', note: BUYABLE_IDLE_NOTE };

  const raw = (input.raw ?? null) as RawStockBalance | null;
  if (raw == null || typeof raw !== 'object') {
    return { kind: 'unknown', note: `${stockBalanceReasonNote('빈 응답')}\n${BUYABLE_SCOPE_NOTE}` };
  }

  const cash = cashNumber(raw.available_cash);
  if (cash == null) {
    const reason = typeof raw.reason === 'string' && raw.reason.trim() !== '' ? raw.reason.trim() : '사유 없음';
    return { kind: 'unknown', note: `${stockBalanceReasonNote(reason)}\n${BUYABLE_SCOPE_NOTE}` };
  }

  const cashText = krwText(cash);
  // 모의투자 계좌인지 밝힌다 — 실제 돈이 아닌 수를 실잔고로 읽으면 안 된다(§178).
  const mockTag = raw.is_mock === true ? '모의투자 계좌 ' : '';
  // ★이름을 확인한 값에만 「매수가능」이라 부른다★ (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″)
  //   확인하지 못한 회는 수를 그대로 보여 주되 그 이름을 단정하지 않는다.
  const fieldNote = cashFieldNote(raw);
  if (fieldNote !== null) {
    return {
      kind: 'have',
      cash,
      cashText,
      fieldNote,
      budgetWord: cashBudgetWord(fieldNote),
      note: `${mockTag}${CASH_FIELD_UNNAMED_LABEL} ${cashText}\n${fieldNote}`,
    };
  }
  return {
    kind: 'have',
    cash,
    cashText,
    fieldNote: null,
    budgetWord: cashBudgetWord(null),
    note: `${mockTag}${CASH_FIELD_ORDERABLE_LABEL} ${cashText}`,
  };
}
