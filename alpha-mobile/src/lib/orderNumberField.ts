// 폰 「주문」 화면의 **수량·가격 입력칸** 판정 — 순수 함수
//
// ★왜 필요한가 (2026-09-05 실측 — 추측 0건)★
// `app/order.tsx` 의 「수량」 행과 「가격」 행에는 **숫자를 보여 주는 칸이 없었다.**
//   :340~350 <Row label="수량">  StepBtn(-) StepBtn(+) BeigeBtn(주) BeigeBtn(가)
//   :353~366 <Row label="가격">  StepBtn(-) StepBtn(+) BeigeBtn(원) ☐시장가
// `grep -n 'value={qty}\|value={price}' app/order.tsx` 결과가 **0줄**이었다
// (이 파일의 `TextInput` 은 정정/취소 탭의 「주문번호」 하나뿐이었다).
// 즉 고객은 몇 주를 얼마에 내는지 **폼에서 볼 수 없었고**, `-`/`+` 를 눌러도
// 화면에는 아무 변화가 없었다. 값은 확인창(`OrderConfirmModal`)에서 **처음** 보였다.
// 앞선 회차들이 실시세로 채워 둔 가격(`phoneOrderTarget.priceSeed`)도, 「시장가에서는
// 이 숫자가 안 쓰입니다」 안내도, 정작 그 **숫자 자체가 안 보이니** 반쪽이었다.
//
// 규칙 — ★고객이 친 것만 담는다(§178)★
//   1) 입력은 **숫자만** 받는다. 수량은 정수(주), 가격은 소수점 한 개까지
//      (`priceSeed` 가 소수 시세를 그대로 문자열로 넘길 수 있다).
//   2) **빈 칸을 허용한다.** 비우는 즉시 `0` 을 써 넣지 않는다 — 안 고른 값을
//      고른 것처럼 만들지 않는다. 비어 있으면 `orderBlockReason` 이 이미 막고 이유를 적는다.
//   3) `-` 는 **없는 값을 만들어 내지 않는다.** 빈 칸에서 내리면 빈 칸 그대로다.
//      `+` 는 고객이 스스로 누른 것이므로 0 에서 한 칸 올린다.
//   4) 수량의 바닥은 `1` 이다(0주 주문은 없다). 가격의 바닥은 `0` 이다.
//   5) 가격의 한 걸음은 **호가 한 칸**이다(`krxTick.ts`). ±10원 고정이 아니다 —
//      이 폼은 국내주식 전용이고, 국내주식 호가 단위는 가격대마다 다르다.

import {
  krxOffTickWarningText,
  krxTickHintText,
  krxTickSize,
  stepKrxPrice,
} from './krxTick';

/** 수량 칸이 받는 글자 — 정수만. 앞자리 0 은 지운다(`007` → `7`). */
export function sanitizeQtyInput(raw: string): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (digits === '') return '';
  const trimmed = digits.replace(/^0+(?=\d)/, '');
  return trimmed;
}

/** 가격 칸이 받는 글자 — 숫자와 소수점 한 개. `.5` 는 `0.5` 로 세우지 않는다(치는 중일 수 있다). */
export function sanitizePriceInput(raw: string): string {
  const kept = String(raw ?? '').replace(/[^0-9.]/g, '');
  const dot = kept.indexOf('.');
  if (dot === -1) return kept.replace(/^0+(?=\d)/, '');
  const head = kept.slice(0, dot).replace(/^0+(?=\d)/, '');
  const tail = kept.slice(dot + 1).replace(/\./g, '');
  return `${head}.${tail}`;
}

/** [-]/[+] 가 만든 다음 수량. 빈 칸에서 내리면 빈 칸 그대로다. */
export function stepQty(cur: string, delta: number): string {
  const s = sanitizeQtyInput(cur);
  if (s === '') return delta > 0 ? String(Math.max(1, delta)) : '';
  const n = Number(s);
  if (!Number.isFinite(n)) return s;
  return String(Math.max(1, n + delta));
}

/**
 * [-]/[+] 가 만든 다음 가격 — **호가 한 칸**만큼 움직인다.
 *
 * ★종전에는 «±10원 고정» 이었다(BACKLOG ⓡ-1ᵇ¹ᵃ)★ 이 폼은 국내주식 전용인데
 * (`phoneOrderAccount.FORM_ASSET_CLASS = 'stock'`), 국내주식의 호가 단위는 가격대마다
 * 다르다. 10원 고정이면 1,500원짜리에서는 **호가 열 칸**을 뛰고, 70,000원짜리에서는
 * 한 칸(100원)의 **1/10** 이라 눌러도 호가가 안 바뀌고 오히려 호가에 어긋난 값
 * (70,010원)이 만들어졌다. 그런 지정가는 증권사가 반려한다(`krxTick.ts` 머리말).
 *
 * ★규칙 3(빈 칸)은 그대로다★ 빈 칸에서 내리면 빈 칸 그대로고, 올리면 0 에서 한 칸
 * (가장 낮은 대역의 호가 단위 = 1원) 올린다 — 없는 값을 크게 지어내지 않는다.
 */
export function stepPriceByTick(cur: string, dir: 1 | -1): string {
  const s = sanitizePriceInput(cur);
  if (s === '' || s === '.') return dir > 0 ? String(krxTickSize(0)) : '';
  const n = Number(s);
  if (!Number.isFinite(n)) return s;
  if (n <= 0) return dir > 0 ? String(krxTickSize(0)) : s;
  return String(stepKrxPrice(n, dir));
}

/**
 * 가격 칸 아래에 적는 「이 가격대의 호가 단위」 한 줄. 할 말이 없으면 `null`.
 *
 * ★시장가일 때는 아무 말도 하지 않는다★ 그 칸의 숫자가 주문에 안 쓰이기 때문이다
 * (`orderKindChoice` 가 그 사실을 이미 따로 말한다 — 한 화면이 두 번 말하지 않는다).
 */
export function priceTickHint(cur: string, isMarket: boolean): string | null {
  if (isMarket) return null;
  const s = sanitizePriceInput(cur);
  if (s === '' || s === '.') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return krxTickHintText(n);
}

/** 친 값이 호가에 어긋날 때의 경고 한 줄. 맞으면 `null`(아무 말도 하지 않는다). */
export function priceOffTickWarning(cur: string, isMarket: boolean): string | null {
  if (isMarket) return null;
  const s = sanitizePriceInput(cur);
  if (s === '' || s === '.') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return krxOffTickWarningText(n);
}

/** 가격 칸이 비어 있을 때 그 자리에 적을 짧은 말. 비어 있는 이유를 칸 안에서도 말한다. */
export function pricePlaceholder(hasSeed: boolean): string {
  return hasSeed ? '가격' : '시세 없음';
}
