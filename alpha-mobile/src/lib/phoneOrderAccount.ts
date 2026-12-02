/**
 * phoneOrderAccount(폰) — 「지금 고른 **계좌**로 이 주문을 낼 수 있는가」 판정 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓕ). 추측 0건, 소스로 셌다★
 * 폰 주문 화면(`app/order.tsx`)은 **종목**은 따졌지만 **계좌**는 한 번도 안 봤다.
 *   · `lib/phoneOrderTarget.orderTarget()` 은 고른 «종목» 의 자산군이 `stock` 이
 *     아니면 막는다 — 이 폼은 국내주식 폼이기 때문이다(수량 '주' · 가격 '원').
 *   · 그런데 `orderBlockReason()` 이 계좌에 대해 묻는 것은 **`hasInstance` 하나**,
 *     즉 «있는가» 뿐이었다(`phoneOrderTarget.ts` 종전 155행). 그 계좌가 국내주식을
 *     받을 수 있는 계좌인지는 **아무도 안 물었다.**
 *   · `submitOrder()` 는 그대로 `activeInstance.id` 로 `POST /api/instances/{id}/order`
 *     를 부른다. 그 라우트는 **계좌의 `asset_class` 로 갈라 보낸다**
 *     (`app/api/routes/instances.py:513` `ac = inst.asset_class or "stock"`).
 *
 * 즉 국내주식 종목을 골라 놓고 코인·해외주식·국내 선물 계좌가 활성이면, 폼은
 * **누르게 해 주고** 서버는 그 종목코드를 엉뚱한 곳으로 보냈다:
 *   · `crypto`      → `KRW-005930` 으로 업비트에 매수 요청(`instances.py:536`)
 *   · `spot·futures`→ ccxt `create_order('005930', …)`(`:545`)
 *   · `us_stock`    → 해외주식 어댑터에 국내 종목코드(`:520`)
 *   · `kr_futures`·`kr_options` → KIS 선물옵션 어댑터. 그런데 그 어댑터는
 *     `_LIVE_ORDER_ENABLED=False`(`app/adapters/kis_derivatives_broker.py:42`) 라
 *     **주문이 전송되지 않는다** — 거절이 아니라 미전송이다.
 * 어느 쪽이든 고객이 보는 것은 거래소가 뱉은 알 수 없는 오류이거나, 아무 일도
 * 일어나지 않는 화면이다. **누르기 전에** 막고 이유를 말해야 한다.
 *
 * ★새 규칙을 짓지 않았다★ 위 갈래는 백엔드 라우트의 `if/elif` 를 그대로 읽은 것이고,
 * 자산군 이름은 `assetClassLabel.ASSET_CLASS_NAMES` 한 벌을 쓴다. 국내 선물·옵션의
 * 「전송되지 않는다」는 `lib/assetSupportMatrix` 의 `LIVE_BLOCKED` 와 같은 사실이다.
 *
 * ★모르면 막지 않는다(§178)★ 계좌의 자산군이 비어 있으면 **막지 않는다** — 백엔드가
 * 그때 하는 일이 정확히 `or "stock"`(국내주식으로 취급)이기 때문이다. 못 읽었다는
 * 이유로 주문을 막으면, 서버는 받아 줬을 주문을 폰이 혼자 거절하는 것이 된다.
 * 표에 없는 자산군이면 이름을 지어내지 않고 내부 코드를 그대로 적는다.
 */
import { assetClassLabelOrNull } from './assetClassLabel';
import { brokerSupport } from './brokerSupport';
import { brokerLabel } from './brokerLabel';
import { INSTANCE_ADD_WHERE } from './instanceStartGuide';

/**
 * 주문 화면이 계좌 줄 오른쪽에 **실제로 그리는** 글자(`app/order.tsx`).
 *
 * ★왜 상수인가 — 2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁶★ 사유 문장이 짚는 자리 이름과 화면이
 * 그리는 글자를 두 벌로 두면 한쪽이 낡는다(`instanceStartGuide` 머리말과 같은 규약).
 */
export const ORDER_ACCOUNT_CHANGE_LABEL = '계좌 변경';

/**
 * 이 사유를 **어디에 적는가**. 「그래서 어디로 가라」가 자리마다 다르다.
 *
 * ★왜 갈라야 하나 — 2026-09-23 실측(BACKLOG ᵈʳᵛ-o¹ᵇ · `git grep` 으로 셌다 · 추측 0건)★
 * 종전에는 어느 자리에서나 「계좌 목록에서 …고른 뒤」·「계좌 탭에서 …다시 등록한 뒤」라고
 * 적었는데, 폰에 **「계좌 목록」 이라고 그려지는 자리는 0곳**이고(난 것은 전부 주석·시험·
 * 오류문구다) 하단 「계좌」 탭은 잔고·체결 화면이라 **계좌를 만드는 자리가 0곳**이다
 * (`app/(tabs)/account.tsx` — `instance-add` 로 가는 길 0건). 즉 시킨 대로 간 고객은
 * 그 이름을 못 찾거나, 찾아가도 시킨 일을 할 수 없었다.
 *   · `'form'`     — 주문 폼의 사유 줄. 계좌를 바꾸는 자리는 **같은 화면**에 있다.
 *   · `'formOnly'` — 주문 폼인데 이 폼의 주문을 받을 계좌가 **하나도 없다**. 바꿀 것이
 *                    없으니 만들러 보낸다(없는 것을 고르라고 하지 않는다).
 *   · `'row'`      — 계좌 고르개의 줄. 고객이 이미 그 목록을 보고 있으므로 «어디로
 *                    가라» 를 적지 않는다(맨 위 안내가 그 말을 한다).
 */
export type OrderBlockPlace = 'form' | 'formOnly' | 'row';

/**
 * 국내주식 계좌를 «만들러» 갈 곳 한 벌 — 이 폼의 주문을 받을 계좌가 **하나도 없는** 회의 말.
 *
 * ★두 벌로 두지 않는다(2026-09-24 · 조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹)★ 아래 `pickStockAccountTail`
 *   의 `'formOnly'` 갈래와 `phoneOrderTarget` 의 「계좌가 아예 0개」 갈래가 같은 말을
 *   해야 한다. 한쪽에만 자리를 적어 두면 다른 쪽이 다시 «어디인지 안 말하는» 안내가 된다 —
 *   계좌가 0개인 회에 주문 폼이 실제로 그랬다(그 회에는 「계좌 변경」 자리조차 안 선다).
 */
export const STOCK_ACCOUNT_CREATE_WHERE =
  `${INSTANCE_ADD_WHERE} 에서 국내주식 계좌를 먼저 만들어 주세요.`;

/**
 * 「주문을 낼 계좌가 **하나도 없다**」 — 이 사실을 말하는 문장 한 벌.
 *
 * ★두 벌로 두지 않는다(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹³⁾)★ 여태 이 문장은
 *   `phoneOrderTarget.orderBlockReason` 안에 **인라인으로만** 있었다. 그래서 같은
 *   사실을 말해야 하는 두 번째 자리(`app/order.tsx` 의 확인창 뒤 마지막 문)가
 *   그것을 못 가져다 쓰고 제 말을 따로 지었다 — 「인스턴스 없음 / 계좌를 먼저
 *   선택하세요」. 상수로 빼 두면 다음에 자리가 더 생겨도 갈라지지 않는다.
 */
export const ORDER_NO_ACCOUNT_REASON = `주문을 낼 계좌가 없습니다 — ${STOCK_ACCOUNT_CREATE_WHERE}`;

/** 「그래서 어디서 국내주식 계좌를 고르나」 — 자리마다 다른 꼬리말. 없으면 빈 문자열. */
function pickStockAccountTail(place: OrderBlockPlace): string {
  if (place === 'row') return '';
  if (place === 'formOnly') {
    return ` ${STOCK_ACCOUNT_CREATE_WHERE}`;
  }
  return ` 이 화면의 「${ORDER_ACCOUNT_CHANGE_LABEL}」 에서 국내주식 계좌를 골라 주세요.`;
}

/** 주문 화면이 아는 «지금 고른 계좌» — 이 판정에 필요한 것만. */
export type OrderAccount = {
  /** 백엔드 `InstanceDto.asset_class`. 폰의 `AssetClass` 밖 값(`kr_futures` 등)도 온다. */
  assetClass?: string | null;
  /** 계좌 이름. 어느 계좌를 말하는지 문장에 넣는다. 없으면 이름 없이 적는다. */
  name?: string | null;
  /**
   * 백엔드 `InstanceDto.broker_type`. 「그 증권사로 주문이 나가기는 하는가」를 묻는다.
   * 생략하면 **묻지 않는다** — 종전 동작 그대로다(모르면 막지 않는다 · §178).
   */
  brokerType?: string | null;
};

/**
 * 이 폼(국내주식)이 주문을 낼 수 있는 계좌 자산군.
 * 백엔드 `place_order_on_instance` 의 `ac in ("stock", "us_stock")` 중 **국내** 쪽만이다 —
 * 해외주식 계좌에 국내 종목코드를 보내는 것은 이 폼이 할 일이 아니다.
 */
const FORM_ASSET_CLASS = 'stock';

/** 실전 주문이 아예 전송되지 않는 자산군(`_LIVE_ORDER_ENABLED=False`). */
const LIVE_BLOCKED_ASSET_CLASSES = new Set(['kr_futures', 'kr_options']);

function norm(v?: string | null): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * 지금 고른 계좌로 이 폼의 주문을 낼 수 있는가 — 낼 수 없으면 그 이유, 낼 수 있으면 `null`.
 *
 * @param account 계좌가 아예 없으면 `null`/`undefined` — 그 경우는 `hasInstance` 가
 *                따로 말하므로 여기서는 아무 말도 하지 않는다(한 화면이 두 번 말하지 않는다).
 */
export function orderAccountBlockReason(
  account?: OrderAccount | null,
  place: OrderBlockPlace = 'form',
): string | null {
  if (!account) return null;

  const ac = norm(account.assetClass).toLowerCase();
  // 못 읽었으면 막지 않는다 — 백엔드도 이때 국내주식으로 취급한다(§178).
  // ★자산군을 «먼저» 본다★ 이 폼이 아예 못 받는 계좌(코인·해외주식·국내 선물)에는
  //   「국내주식 계좌를 고르세요」가 더 할 일이 분명한 말이다. 증권사 사유를 먼저
  //   적으면 고객이 그 계좌를 고치러 간다 — 고쳐도 이 폼으로는 못 낸다.
  if (ac === '' || ac === FORM_ASSET_CLASS) return deadBrokerBlockReason(account, place);

  const label = assetClassLabelOrNull(ac) ?? ac;
  const name = norm(account.name);
  const who = name ? `지금 고른 계좌 「${name}」는` : '지금 고른 계좌는';

  if (LIVE_BLOCKED_ASSET_CLASSES.has(ac)) {
    // 계좌를 바꾸라고만 하면 절반만 말한 것이 된다 — 그 계좌 자체가 아직 주문을
    // 내보내지 못한다는 사실을 함께 적는다(PC 도 같은 말을 한다).
    return (
      `${who} ${label} 계좌입니다. 이 화면은 국내주식 주문 폼이라 이 계좌로는 주문을 낼 수 없습니다. ` +
      `${label}은(는) 지금 PC 앱에서도 실전 주문이 전송되지 않습니다 — 검증이 끝나면 알려 드립니다.` +
      pickStockAccountTail(place)
    );
  }

  return (
    `${who} ${label} 계좌입니다. 이 화면은 국내주식 주문 폼이라 이 계좌로는 주문을 낼 수 없습니다.` +
    pickStockAccountTail(place)
  );
}

/**
 * 그 계좌의 **증권사로 주문이 나가는가** — 안 나가면 그 이유, 나가면 `null`.
 *
 * ★왜 필요한가 — 2026-09-19 실측(BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ¹ 을 재다 옆에서 세었다).
 *   추측 0건, 소스로 셌다★
 * 이 판정은 여태 계좌의 **자산군만** 봤다. 그래서 백엔드에 붙을 어댑터가 없는
 * 증권사로 만들어진 **국내주식** 계좌(유안타·KB·넥스트레이드·삼성·미래에셋·대신·NH)는
 * `asset_class === 'stock'` 이라 이 문을 **그냥 지나갔다**:
 *   · 계좌 탭·홈 배너·AI 픽·예약 자동선택은 그 계좌를 이미 ⛔ 로 갈라 놓았다
 *     (`deadInstanceNotice.isDeadInstance` · `instanceForAsset.pickInstanceForAsset`).
 *   · 그런데 주문 화면의 계좌 고르개(`orderAccountPicker`)는 **고를 수 있는 계좌로**
 *     내놓았고, [매수]·[매도] 게이트(`phoneOrderTarget.orderBlockReason`)도 통과시켰다.
 *     한 앱이 같은 계좌를 두고 한쪽에서는 「주문이 한 건도 되지 않습니다」 라 적고
 *     다른 쪽에서는 주문을 받았다.
 *   · 그 계좌 목록은 PC·폰이 같은 `GET /api/instances` 한 벌이고, 백엔드의 400 게이트
 *     (`instances.py` · `STOCK_NO_ENDPOINT`·`US_STOCK_NO_ADAPTER`) **이전에** 만들어진
 *     행은 그대로 남아 있다(`deadInstanceNotice.ts` 머리글의 실측).
 *   · `ocx_kiwoom_only`(삼성·미래에셋·대신·NH)는 가만 두면 더 나쁘다 — 그 갈래의 사실
 *     문장이 적는 대로 **「PC 에 키움 프로그램이 함께 떠 있으면 주문이 키움 계좌로 나갈
 *     수 있습니다」**. 누르게 두면 고객이 고르지 않은 계좌로 실주문이 나간다.
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `brokerSupport` 한 벌이다
 * (계좌 탭 ⛔ 와 **같은 함수**). 어댑터가 생겨 그 표에서 빠지면 이 문도 같이 열린다.
 * 사실 문장(`sup.text`)도 그 표의 것을 그대로 쓴다 — 여기서 새로 지으면 같은 계좌를
 * 두고 계좌 탭과 주문 화면이 다른 사유를 적는다.
 *
 * ★모르는 증권사는 막지 않는다(§178)★ `brokerSupport` 가 모르는 id 에 `selectable:true`
 * 를 주므로, 못 읽은 계좌를 폰이 혼자 거절하는 일은 없다.
 */
function deadBrokerBlockReason(account: OrderAccount, place: OrderBlockPlace): string | null {
  const bt = norm(account.brokerType);
  if (bt === '') return null;
  const sup = brokerSupport(bt);
  if (sup.selectable) return null;

  const name = norm(account.name);
  const where = name ? `지금 고른 계좌 「${name}」 — ` : '지금 고른 계좌 — ';
  // 머리말 규칙은 `deadInstanceNotice` 와 **같은 갈래**다. `venue`(NXT)를 「이 계좌의
  // 증권사는」 으로 받으면 「증권사는 증권사가 아니라 대체거래소입니다」 가 된다.
  const who = brokerLabel(bt);
  const head = who
    ? `${who} 는 `
    : sup.kind === 'venue'
      ? '이 계좌의 증권사 칸에 적힌 것은 '
      : '이 계좌의 증권사는 ';
  // ★꼬리말이 자리마다 다르다★ 「그 증권사가 안 붙는다」는 계좌를 **바꾸면** 풀리지만,
  //   바꿀 계좌가 하나도 없으면 «고를 수 있는 증권사로 다시 등록» 하는 수밖에 없다.
  //   어느 쪽이든 **폰에 실재하는 자리**를 짚는다(「계좌 탭」 에는 등록하는 자리가 0곳이다).
  const tail =
    place === 'row'
      ? ''
      : place === 'formOnly'
        ? ` — ${INSTANCE_ADD_WHERE} 에서 고를 수 있는 증권사로 다시 등록해 주세요.`
        : ` — 이 화면의 「${ORDER_ACCOUNT_CHANGE_LABEL}」 에서 다른 계좌를 골라 주세요.`;
  return (
    `${where}${head}${sup.text ?? '아직 연동되지 않았습니다.'} ` +
    `그래서 이 계좌로는 주문을 낼 수 없습니다${tail === '' ? '.' : tail}`
  );
}
