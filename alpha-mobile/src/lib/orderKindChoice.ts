// 폰 「주문」 화면의 **「종류」 칸** — 순수 판정
//
// ★왜 필요한가 (2026-09-05 실측 — 추측 0건)★
// `app/order.tsx` 의 「종류」 칸이 화면 안에 박힌 별개 상태를 읽고 있었다.
//   :58  const [orderType, setOrderType] = useState('지정가')   // 호출부 0곳
//   :293 <Text style={styles.fieldText}>{orderType}</Text>      // 이 두 줄이 전부
// 그리고 그 줄을 감싼 `<TouchableOpacity style={styles.drop}>` 에 `onPress` 가 없었다
// (옆에 `caret-down` 화살표가 붙어 있어 **고를 수 있는 것처럼 보인다**).
//
// 실제 주문 종류는 아래 [시장가] 체크박스(`isMarket`)가 정하고
//   :218 order_type: isMarket ? 'market' : 'limit'
// 로 전송된다. 즉 고객이 [시장가]를 체크하면 확인창은 「매수 · 시장가」라고 말하는데
// 폼의 「종류」 칸은 여전히 「지정가」였다 — **한 화면이 같은 주문을 두 이름으로 불렀고,
// 폼 쪽이 틀렸다.** 돈이 걸린 화면에서 종류가 어긋나 보이면 안 된다.
//
// 규칙
//   1) ★라벨은 기억하지 않고 파생시킨다★ 「종류」는 `isMarket` 하나에서 나온다.
//      두 위젯(드롭다운·체크박스)이 같은 상태를 쓰면 어긋날 수가 없다.
//   2) ★어휘를 새로 짓지 않는다★ `'지정가' | '시장가'` 는 이 앱이 이미 쓰는 말이다
//      (`app/paper-account.tsx:112` 의 모의투자 주문창이 같은 두 말로 돈다).
//   3) ★재 본 것만 말한다(§178)★ 시장가로 바꿀 때 남기는 안내는 **가격 칸에 실제
//      숫자가 들어 있을 때만** 만든다. 빈 칸이면 쓰이지 않을 값이 없으므로 말이 없다.

import { pendingNumberText } from './pendingOrdersView';

export type OrderKind = '지정가' | '시장가';

/** 고를 수 있는 것 전부. 이 폼이 백엔드로 보낼 수 있는 종류는 이 둘뿐이다
 *  (`app/order.tsx:218` → `'market' | 'limit'`). */
export const ORDER_KINDS: readonly OrderKind[] = ['지정가', '시장가'];

/** 「종류」 칸이 말할 말. 전송값(`isMarket`)에서 **파생**된다 — 따로 기억하지 않는다. */
export function orderKindLabel(isMarket: boolean): OrderKind {
  return isMarket ? '시장가' : '지정가';
}

/** 고른 종류 → 전송값. */
export function orderKindIsMarket(kind: OrderKind): boolean {
  return kind === '시장가';
}

export type OrderKindOption = {
  kind: OrderKind;
  /** 목록에 띄울 글자. 지금 고른 것에는 표시가 남는다 — 무엇이 켜져 있는지 보여야 한다. */
  label: string;
  current: boolean;
};

/** 고르는 목록. 지금 값이 어느 것인지 목록 안에서 보인다. */
export function orderKindOptions(isMarket: boolean): OrderKindOption[] {
  const now = orderKindLabel(isMarket);
  return ORDER_KINDS.map((kind) => ({
    kind,
    label: kind === now ? `${kind} (현재)` : kind,
    current: kind === now,
  }));
}

/** 실수인가 — `0`·음수·NaN·빈칸은 '가격이 없다' 다(`phoneOrderTarget` 과 같은 잣대). */
function typedPrice(price: string): number | null {
  const t = typeof price === 'string' ? price.trim() : '';
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type OrderKindPickInput = {
  /** 고객이 고른 것. */
  kind: OrderKind;
  /** 지금 전송값. */
  isMarket: boolean;
  /** 가격 칸에 들어 있는 글자 그대로. */
  price: string;
};

export type OrderKindPickResult = {
  /** 새 전송값. */
  isMarket: boolean;
  /** 값이 실제로 바뀌는가. */
  changed: boolean;
  /** 남길 안내. 없으면 `null` — 할 말이 없으면 아무 말도 만들지 않는다. */
  note: string | null;
};

/**
 * 종류를 골랐을 때 무엇이 바뀌고 무엇을 말해야 하는가.
 *
 * ★시장가로 바꿀 때만 말이 생긴다★ 전송은 `price: undefined` 로 나가는데
 * (`app/order.tsx:217`) 확인창은 그 숫자를 「예상 가격」으로 보여 준다. 고객이 직접 친
 * 가격이 그대로 남아 있으면 **그 값에 체결된다고 읽힌다.** 그래서 안 쓰인다고 말한다.
 * 가격 칸은 **비우지 않는다** — 다시 지정가로 돌아왔을 때 방금 친 값이 사라지면 안 된다.
 *
 * ★지정가로 바꿀 때는 여기서 말하지 않는다★ 가격이 비었으면 이미
 * `orderBlockReason` 이 「지정가 주문은 가격이 있어야 합니다…」로 막고 그 이유를 적는다.
 * 같은 사실을 두 벌로 말하면 문구가 갈린다.
 */
export function pickOrderKind(input: OrderKindPickInput): OrderKindPickResult {
  const next = orderKindIsMarket(input.kind);
  const changed = next !== input.isMarket;
  if (!changed) return { isMarket: input.isMarket, changed: false, note: null };

  if (next) {
    const typed = typedPrice(input.price);
    if (typed !== null) {
      return {
        isMarket: true,
        changed: true,
        note: `시장가 주문은 가격을 지정하지 않습니다. 입력한 ${pendingNumberText(typed)}원은 주문에 쓰이지 않고, 체결가는 시장에서 정해집니다.`,
      };
    }
    return { isMarket: true, changed: true, note: null };
  }

  return { isMarket: false, changed: true, note: null };
}
