// 폰 「주문」 화면이 **무엇을 주문할지** 를 정하는 판정 — 순수 함수
//
// ★왜 필요한가 (2026-09-05 실측 — 추측 0건)★
// `app/order.tsx` 가 주문 대상을 화면 안에 박아 두고 있었다.
//   :32 const [stockName] = useState('삼화페인트')   // 세터 없음
//   :33 const [stockCode] = useState('000390')       // 세터 없음
//   :36 const [price, setPrice] = useState('10550')  // 어디서도 받은 적 없는 숫자
// 그런데 이 화면은 고아가 아니다 — `app/(tabs)/market.tsx:564` 의 [주문] 버튼이
// 파라미터 없이 `router.push('/order')` 로 연다. 그래서 고객이 비트코인이나
// LG전자를 보다가 [주문]을 눌러도 폼은 늘 **삼화페인트 000390 @ 10,550원**이고,
// 그대로 누르면 실주문 엔드포인트(`/api/instances/{id}/order`)로 나간다.
// 시세 화면은 이미 공용 store(`src/store/selected.tsx`)를 읽는데 주문 화면만
// 안 읽어서, 같은 앱의 두 화면이 서로 다른 종목을 말했다.
//
// 규칙 — ★모르는 값을 채우지 않는다(§178)★
//   1) 주문 대상은 시세 화면과 **같은 store** 를 그대로 따른다. 화면이 따로 기억하지 않는다.
//   2) 실시세(유한한 양수)가 있을 때만 가격 칸을 채운다. `0`·음수·NaN 은 '아직 못 받았다'
//      이므로 **빈 칸**으로 두고, 왜 비었는지 한 줄로 말한다.
//   3) 이 폼은 국내주식 폼이다(수량 '주', 가격 '원', 지정가/시장가). 다른 자산군은
//      **막고 이유를 말한다** — PC 는 `OrderPanelRouter` 로 자산군마다 다른 주문창을
//      띄우지만 폰에는 이 폼 하나뿐이라, 코인 종목을 이 폼으로 보내면 안 된다.
//   4) 종목코드가 없으면 주문 대상이 없는 것이다. 막는다.

import type { SelectedAssetClass } from '../store/selected';
import type { QuotePriceSource } from './orderbookFailNote';
import { assetClassLabelOrNull } from './assetClassLabel';
import {
  orderAccountBlockReason,
  ORDER_NO_ACCOUNT_REASON,
  type OrderAccount,
  type OrderBlockPlace,
} from './phoneOrderAccount';

/**
 * 시세 화면이 쓰는 것과 같은 어휘 — 표는 `assetClassLabel` 한 벌뿐이다.
 * 모르는 자산군이면 `null` 이라 아래에서 '이 자산군' 으로 적는다(코드 노출 금지).
 */

export type OrderTargetInput = {
  code?: string | null;
  name?: string | null;
  assetClass?: SelectedAssetClass | null;
  price?: number | null;
  /**
   * 그 `price` 를 **어디서 얻었는가**(시세 탭이 store 에 실어 보낸다).
   * 모르면(`undefined`) 아무 말도 하지 않는다 — 지어내지 않는다(§178).
   */
  priceSource?: QuotePriceSource | null;
};

export type OrderTarget = {
  /** 주문에 실을 종목코드. 비어 있으면 주문 대상이 없다. */
  code: string;
  /** 화면에 쓸 종목명. 이름을 모르면 코드를 그대로 보여 준다(지어내지 않는다). */
  name: string;
  /** 가격 칸의 씨앗값. `''` 이면 **채우지 않는다** — 가짜 가격을 넣지 않는다. */
  priceSeed: string;
  /** 이 폼으로 주문을 낼 수 있는가. */
  canOrder: boolean;
  /** 못 내는 이유, 또는 비어 있는 칸의 사유. 없으면 `null`. */
  note: string | null;
  /**
   * 채워 넣은 가격이 **실시간 값이 아닐 때** 그 사실. 없으면 `null`.
   * `note`(막힌 이유)와 자리를 나눈 이유: 이건 주문을 막는 사유가 아니라
   * **채운 숫자에 붙는 단서**다. 둘을 한 칸에 담으면 하나가 다른 하나를 가린다.
   */
  priceNote: string | null;
  /**
   * 시장가 확인창이 「현재가」라고 단정해도 되는가 — 대체된 값이면 안 된다.
   *
   * ★확인창이 「일봉 종가」라고 적어도 되는 이유★ 이 값을 받는
   * `orderConfirmAmounts` 는 참이면 라벨을 「예상 가격 (일봉 종가)」로 바꾼다.
   * 그 창은 **국내주식에서만 열린다**(다른 자산군은 `canOrder === false` 라
   * `orderBlockReason` 이 [매수]를 막는다). 그리고 국내주식에서 `'delayed'` 는
   * 백엔드 `price_source === 'fdr_daily'` 한 갈래뿐이다(`lib/stockPriceSource`) —
   * 즉 그 회의 값은 실제로 일봉 종가다. 해외주식의 `'delayed'`(장마감 최근가일 수
   * 있다)는 그 창에 닿지 않는다.
   */
  priceDelayed: boolean;
  /**
   * 이 폼이 **무엇으로 보고 주문을 받는가** — 위 `canOrder`·`note` 가 쓴 그 값이다.
   *
   * ★왜 내보내는가(2026-10-01 · 소스로 셌다 · 추측 0건)★ `assetClass` 가 비어 있을 때
   * 이 함수는 `?? 'stock'` 으로 **국내주식으로 보고 주문을 받는다**. 그런데 같은 화면의
   * 장 상태 게이트(`app/order.tsx`)는 `?? null` 로 읽어 `sessionMarketFor` 가 `null` 을
   * 내고 **서버에 아예 묻지 않았다** — 한 화면이 같은 종목을 두 가지로 보고,
   * 「주문할 수 있다」면서 「장이 닫혔다」는 말은 한 글자도 안 했다.
   * 기본값을 두 벌로 두지 않으려고 **이 함수가 정한 값 하나**를 내보낸다.
   */
  assetClass: SelectedAssetClass;
};

/**
 * 지연된 가격을 칸에 채웠을 때 붙이는 단서.
 *
 * ★왜 필요한가 (2026-09-07 실측 — 추측 0건)★ 국내주식은 현재가도 호가 라우트에서
 * 오는데, 그게 막히면 시세 탭이 일봉 오늘 행의 종가로 대신 채운다
 * (`lib/stockQuoteFallback` · 조각 ㉠-8). 시세 탭은 그때 초록 「실시세」 대신 노랑
 * 「일봉 종가 · 실시간 아님」 배지를 다는데, **주문 화면에는 그 말이 안 따라갔다** —
 * 폼은 그 값을 지정가 칸에 말없이 미리 채웠고, 고객은 지연된 가격으로 지정가를 냈다.
 *
 * 어휘는 시세 탭의 배지·호가 꼬리와 같은 말을 쓴다(두 화면이 다른 말을 하면 안 된다).
 */
export const DAILY_PRICE_SEED_NOTE =
  '이 가격은 실시간 체결가가 아니라 일봉 종가입니다 — 지금 호가를 받지 못해 시세 화면이 대신 표시 중인 값입니다. 지정가로 내기 전에 가격을 확인해 주세요.';

/**
 * `'delayed'` 씨앗에 붙이는 단서 — 위 `'daily'` 와 **다른 문장이어야 한다.**
 *
 * ★왜 따로 필요한가 (2026-09-17 · 소스로 셌다 · 추측 0건)★ 여기 오는 회는
 * 호가 호출이 **성공한** 회다(`lib/stockPriceSource` — 백엔드 `price_source` 가
 * `fdr_daily` 인 국내주식 · `lib/usStockQuote` 의 장마감 최근가·일봉 폴백).
 * 호가는 KIS 로 멀쩡히 왔을 수도 있으므로 위 문장의 「지금 호가를 받지 못해」를
 * 그대로 쓰면 **거짓**이다(§178). 그래서 그 절을 빼고, 무엇으로 대체했는지도
 * 단정하지 않는다 — 국내주식은 일봉 종가지만 해외주식은 장마감 최근가일 수도 있다.
 *
 * 어휘는 시세 탭이 같은 회에 쓰는 말과 같다 — 배지 「실시간 아님」 ·
 * 호가 꼬리 `DELAYED_PRICE_TAIL`(「현재가는 실시간 값이 아닙니다.」).
 * 두 화면이 같은 값을 두고 다른 말을 하면 안 된다.
 */
export const DELAYED_PRICE_SEED_NOTE =
  '이 가격은 실시간 값이 아닙니다 — 시세 화면이 「실시간 아님」으로 표시 중인 값입니다. 지정가로 내기 전에 가격을 확인해 주세요.';

/** 실시세인가 — 유한한 양수만. `0`·음수·NaN·null 은 '아직 못 받았다' 다. */
function isRealQuote(price?: number | null): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0;
}

/** 지수표기(1e-7)로 새지 않게 — 입력칸에 그대로 들어갈 문자열을 만든다. */
function priceText(price: number): string {
  const s = String(price);
  return s.includes('e') || s.includes('E')
    ? price.toFixed(12).replace(/0+$/, '').replace(/\.$/, '')
    : s;
}

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim() : '';
}

export function orderTarget(input: OrderTargetInput): OrderTarget {
  const code = norm(input.code);
  const name = norm(input.name) || code;
  const cls = input.assetClass ?? 'stock';
  const priceSeed = isRealQuote(input.price) ? priceText(input.price) : '';
  // ★채운 값에만 붙는다★ 칸이 비어 있으면 붙일 숫자가 없으므로 할 말도 없다.
  //   출처를 모르면(`undefined`) 침묵한다 — 지연됐다고 단정하지 않는다(§178).
  // ★`'daily'` 와 `'delayed'` 는 둘 다 실시간이 아니지만 «왜» 가 다르다★
  //   전자는 호가 호출이 실패해 대신 채운 회, 후자는 호출이 성공했는데 그 갈래가
  //   주는 값이 원래 실시간이 아닌 회다. 문장을 한 벌로 뭉치면 한쪽이 거짓이 된다.
  const seedSource = priceSeed !== '' ? (input.priceSource ?? null) : null;
  const delayed = seedSource === 'daily' || seedSource === 'delayed';
  const priceNote =
    seedSource === 'daily' ? DAILY_PRICE_SEED_NOTE
    : seedSource === 'delayed' ? DELAYED_PRICE_SEED_NOTE
    : null;

  if (code === '') {
    return {
      code: '',
      name: '',
      priceSeed: '',
      canOrder: false,
      note: '주문할 종목이 정해지지 않았습니다. 시세 화면에서 종목을 먼저 고른 뒤 [주문]을 눌러 주세요.',
      priceNote: null,
      priceDelayed: false,
      assetClass: cls,
    };
  }

  if (cls !== 'stock') {
    const label = assetClassLabelOrNull(cls) ?? '이 자산군';
    return {
      code,
      name,
      priceSeed,
      canOrder: false,
      note: `이 화면은 국내주식 주문 폼입니다. ${label} 주문은 여기서 낼 수 없습니다 — PC 앱의 해당 주문창을 이용해 주세요.`,
      priceNote,
      priceDelayed: delayed,
      assetClass: cls,
    };
  }

  if (priceSeed === '') {
    return {
      code,
      name,
      priceSeed: '',
      canOrder: true,
      note: '현재가를 아직 받지 못했습니다. 지정가로 내려면 가격을 직접 입력하거나 [시장가]를 선택해 주세요.',
      priceNote: null,
      priceDelayed: false,
      assetClass: cls,
    };
  }

  return { code, name, priceSeed, canOrder: true, note: null, priceNote, priceDelayed: delayed, assetClass: cls };
}

export type OrderSubmitInput = {
  target: OrderTarget;
  qty: string;
  price: string;
  isMarket: boolean;
  hasInstance: boolean;
  /**
   * 지금 고른 계좌 — **무엇을 주문하는가** 만이 아니라 **어디로 나가는가** 도 따진다.
   * 판정은 `lib/phoneOrderAccount`(그 파일 머리에 백엔드 라우트 실측이 있다).
   * 생략하면 계좌를 따지지 않는다 — 종전 동작 그대로다.
   */
  account?: OrderAccount | null;
  /**
   * 그 사유를 **어디에 적는가** — 「그래서 어디로 가라」가 달라진다.
   * 생략하면 `'form'`(주문 폼의 사유 줄). 이 폼의 주문을 받을 계좌가 하나도 없으면
   * 화면이 `'formOnly'` 를 넘긴다 — 없는 계좌를 고르라고 하지 않는다.
   */
  accountPlace?: OrderBlockPlace;
};

/** 지금 [매수]/[매도] 를 눌러도 되는가 — 누르기 전에 막는다(누른 뒤 서버가 거절하면 늦다). */
export function orderBlockReason(input: OrderSubmitInput): string | null {
  // ★«어디서» 를 적는다(2026-09-24 · 조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹)★ 종전 문장은 「계좌를 먼저
  //   연결해 주세요」 로 끝나 **자리를 한 곳도 짚지 않았다.** 그런데 이 갈래가 서는 회
  //   (계좌가 0개)에는 주문 화면에서 계좌로 갈 길이 **하나도 안 그려진다** —
  //   계좌 줄(`orderAccountLine`)이 `null` 이라 그 줄도, 그 줄에 붙는 「계좌 변경」도,
  //   그것만이 여는 고르개(그 맨 위 안내가 자리를 적는다)도 전부 안 선다.
  //   즉 고객은 「연결해 주세요」만 읽고 어디로 갈지 스스로 찾아야 했다.
  // ★자리 이름은 `phoneOrderAccount` 한 벌을 가져다 쓴다★ 고르개의 「하나도 못 고른다」
  //   안내(`PICKER_NONE_SELECTABLE`)와 같은 자리를 짚어야 한다 — 새로 지으면 한 앱이
  //   같은 일을 두 곳으로 보낸다.
  if (!input.hasInstance) return ORDER_NO_ACCOUNT_REASON;
  // ★종목보다 먼저 계좌다★ 계좌가 이 폼을 못 받으면 종목을 아무리 바꿔도 못 낸다 —
  //   「종목을 고르세요」로 먼저 보내면 고객은 엉뚱한 것을 고치러 간다.
  const accountReason = orderAccountBlockReason(input.account, input.accountPlace ?? 'form');
  if (accountReason !== null) return accountReason;
  if (!input.target.canOrder) return input.target.note;

  const qty = Number(input.qty);
  if (!Number.isFinite(qty) || qty <= 0) return '수량을 1 이상으로 입력해 주세요.';

  if (!input.isMarket) {
    const price = Number(input.price);
    if (!Number.isFinite(price) || price <= 0) {
      return '지정가 주문은 가격이 있어야 합니다. 가격을 입력하거나 [시장가]를 선택해 주세요.';
    }
  }
  return null;
}

// ── 가격 칸을 언제 채우고 언제 두는가 ──────────────────────────────────────
// PC 의 `orderPriceSeed.nextOrderPrice` 와 **같은 규칙**이다(어휘를 두 벌로 만들지 않는다).
//   1) 종목이 바뀌면 이전 종목의 가격을 남기지 않는다 — 새 실시세가 있으면 그것으로,
//      없으면 **빈 칸**으로 바꾼다.
//   2) 같은 종목에서 **첫 실시세**가 도착하면 한 번 채운다.
//   3) 그 뒤 틱이 계속 들어와도 건드리지 않는다 — 고객이 입력한 값을 덮으면 안 된다.

export type PriceSeedMemo = {
  /** 마지막으로 본 종목코드. */
  code: string;
  /** 그 종목에서 실시세로 이미 채웠는지. */
  seeded: boolean;
};

export type PriceSeedResult = {
  memo: PriceSeedMemo;
  /** 칸에 넣을 값. `null` 이면 **건드리지 않는다**(고객 입력 보존). */
  next: string | null;
};

export function initialPriceSeed(target: OrderTarget): PriceSeedMemo {
  return { code: target.code, seeded: target.priceSeed !== '' };
}

export function nextOrderPrice(memo: PriceSeedMemo, target: OrderTarget): PriceSeedResult {
  if (memo.code !== target.code) {
    return { memo: { code: target.code, seeded: target.priceSeed !== '' }, next: target.priceSeed };
  }
  if (!memo.seeded && target.priceSeed !== '') {
    return { memo: { code: target.code, seeded: true }, next: target.priceSeed };
  }
  return { memo, next: null };
}
