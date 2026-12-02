/**
 * 폰 «모의투자 매매» 화면이 **담는 계좌의 범위**를 말한다
 * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³, §178).
 *
 * ★고치기 전에 있던 것★ `app/mock-trading.tsx:220` 이
 *   `i.is_mock && i.asset_class === 'stock'` 으로 거른다. 이 필터 자체는 이유가
 *   있다 — 이 화면의 빠른매매 6종목(삼성전자·SK하이닉스…)과 호가·주문 단위가
 *   **국내주식 전용**이다.
 *   그런데 걸러진 계좌를 화면이 **한 마디도 하지 않았다.** 그래서 코인·해외주식
 *   모의 계좌만 가진 고객에게 이 화면은:
 *     「모의투자 인스턴스 없음」  ← 있는데 없다고 말한다(§178)
 *     [매수] 를 누르면 → 「모의투자 인스턴스를 먼저 생성하세요.」
 *   고객이 읽는 뜻은 '이 화면은 국내주식만 담는다' 가 아니라 **'내 모의계좌가
 *   사라졌다'** 다. 실제로 있는 계좌를 두고 **또 만들라고** 시키고 있었다.
 *
 * ★이 모듈이 하는 일★ 「몇 개가 왜 빠졌는지」를 **센 그대로** 문장으로 만든다.
 * 필터를 넓히지 않는다(그건 빠른매매 UI 를 바꾸는 별개의 일이다) —
 * **없는 것으로 말하던 것을 있는 그대로 말하게** 할 뿐이다.
 *
 * ★이름은 지어내지 않는다★ 자산군 이름표는 폰의 한 벌(`assetClassLabel`)을 쓴다.
 * 서버가 자산군을 안 준 계좌는 '자산군 미상' 이라고 적는다 — 국내주식이 아니어서
 * 빠진 것은 사실이지만, 무엇인지는 우리가 모르기 때문이다.
 *
 * 이 모듈은 **판정·문장만** 한다. 주문·조회·리셋 호출 경로는 한 줄도 건드리지 않는다.
 */

import { assetClassLabelOrNull } from './assetClassLabel';

/** 이 화면이 담는 자산군. 화면의 필터와 **같은 한 벌**이다. */
export const MOCK_TRADING_ASSET_CLASS = 'stock';

/** 자산군을 못 받은 계좌 자리에 적는 말. '국내주식' 으로 넘겨짚지 않는다(§178). */
export const UNKNOWN_ASSET_TEXT = '자산군 미상';

export interface ScopedInstance {
  is_mock?: boolean | null;
  asset_class?: string | null;
}

export interface MockTradingScope<T> {
  /** 이 화면이 고를 수 있는 계좌 — 모의 + 국내주식. */
  shown: T[];
  /** 모의 계좌인데 자산군이 달라 빠진 것. 여기 있는 것이 「없다」고 말하던 자리다. */
  excluded: T[];
}

/**
 * 목록을 이 화면의 범위로 가른다. 실계좌는 어느 쪽에도 담지 않는다 —
 * 애초에 이 화면의 일이 아니다(모의투자 매매다).
 */
export function splitMockTradingScope<T extends ScopedInstance>(
  list: readonly T[] | null | undefined,
): MockTradingScope<T> {
  const shown: T[] = [];
  const excluded: T[] = [];
  for (const i of list ?? []) {
    if (!i || i.is_mock !== true) continue;
    if ((i.asset_class ?? '').trim().toLowerCase() === MOCK_TRADING_ASSET_CLASS) shown.push(i);
    else excluded.push(i);
  }
  return { shown, excluded };
}

/**
 * 빠진 계좌를 자산군별로 센다 — 「코인 KR 1개 · 해외주식 2개」.
 * 순서는 **처음 나온 차례** 그대로다(임의로 정렬해 순위처럼 보이게 하지 않는다).
 */
export function excludedAssetBreakdown(excluded: readonly ScopedInstance[]): string {
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const i of excluded ?? []) {
    const raw = (i?.asset_class ?? '').trim();
    const name = assetClassLabelOrNull(raw) ?? raw ?? '';
    const key = name || UNKNOWN_ASSET_TEXT;
    if (!counts.has(key)) order.push(key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return order.map((n) => `${n} ${counts.get(n)}개`).join(' · ');
}

/**
 * 「인스턴스」 카드 아래에 적을 한 문단. 빠진 것이 없으면 `null` —
 * 그때는 덧붙일 사실이 없다(없는 말을 지어내지 않는다).
 *
 * @param shown 이 화면이 실제로 고를 수 있게 된 계좌 수.
 */
export function mockTradingScopeNote(
  shown: number,
  excluded: readonly ScopedInstance[],
): string | null {
  const n = (excluded ?? []).length;
  if (n === 0) return null;
  const head =
    shown > 0
      ? `모의투자 계좌 ${n}개가 이 화면에서 빠져 있습니다 — ${excludedAssetBreakdown(excluded)}.`
      : `모의투자 계좌 ${n}개가 있지만 이 화면에는 하나도 담기지 않습니다 — ${excludedAssetBreakdown(excluded)}.`;
  return [
    head,
    '이 화면의 빠른매매 6종목·호가가 국내주식 전용이라 국내주식 모의 계좌만 고를 수 있습니다.',
    '잔고 보기와 [초기화]는 «시스템 › 인스턴스» 의 계좌 카드에서 됩니다.',
  ].join('\n');
}

export interface NoInstanceAlert {
  title: string;
  text: string;
}

/**
 * 계좌를 고르지 않은 채 [매수]/[매도] 를 눌렀을 때 낼 말.
 *
 * 빠진 계좌가 있으면 **「먼저 생성하세요」라고 말하지 않는다** — 이미 있다.
 * 하나도 없을 때의 문구는 종전 그대로다(그때는 그 말이 맞다).
 */
export function mockTradingNoInstanceAlert(
  shown: number,
  excluded: readonly ScopedInstance[],
): NoInstanceAlert {
  const note = mockTradingScopeNote(shown, excluded);
  if (!note) return { title: '인스턴스 없음', text: '모의투자 인스턴스를 먼저 생성하세요.' };
  return { title: '국내주식 모의 계좌 없음', text: note };
}

/**
 * 「시스템」 탭의 **진입 카드**(`app/(tabs)/system.tsx` 「모의투자 매매」)에 적을 부제
 * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵃ, §178).
 *
 * ★고치기 전에 있던 것★ 부제가 `키움 mock 즉시 매매` 였다. 두 가지가 틀렸다 —
 *   ⑴ 이 화면의 필터는 **증권사**(`kiwoom`)가 아니라 **자산군**(`asset_class==='stock'`)을
 *      본다. 「키움」은 필터가 보지도 않는 이름이다.
 *   ⑵ 자산군을 한 마디도 안 한다. 그래서 코인·해외주식 모의 계좌만 가진 고객은
 *      ᵐ³ᵃ³¹ 이 화면 **안에** 붙여 놓은 설명을 **눌러 본 뒤에야** 읽는다.
 *      들어가기 전에는 여전히 알 수 없었다.
 *
 * ★이 함수가 하는 일★ 「지금 내가 이 화면에서 고를 수 있는 계좌가 몇 개인가」를
 * 센 그대로 적는다. 0개면 **0개라고 적는다** — 그것이 사실이고, 고객은 누르기 전에
 * 안다. 왜 0개인지(코인 계좌가 빠졌다는 사실)는 화면 안에서
 * `mockTradingScopeNote` 가 이미 말한다. 카드는 한 줄(`numberOfLines={1}`)이라
 * 그 문단을 담을 수 없다 — 여기서 요약해 **다른 말**을 만들지 않는다.
 *
 * ★아직 못 세었으면 숫자를 적지 않는다(§178)★ 조회 전·조회 실패에는 `null` 이
 * 들어온다. 그때 「0개」라고 적으면 **못 물어본 것**이 **없는 것**으로 둔갑한다.
 * 그 자리에는 숫자 없이 범위만 적는다.
 *
 * ★폭★ 카드 안 글자 폭은 약 100pt 다(3열 · `width:'31.5%'` · 좌우 `Spacing.md`).
 * 여기 두 문장은 10pt 기준 약 82pt·86pt 로, 지금 제일 긴 부제
 * (`증권사·거래소 추가` ≈ 87pt)와 같은 자리다. **셈한 값이지 렌더로 잰 값이 아니다.**
 *
 * @param shown 이 화면이 고를 수 있는 계좌 수(`splitMockTradingScope().shown.length`).
 *              아직 세지 못했으면 `null`.
 */
export const MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN = '국내주식 모의 매매';

export function mockTradingEntrySubtitle(shown: number | null | undefined): string {
  if (typeof shown !== 'number' || !Number.isFinite(shown) || shown < 0) {
    return MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN;
  }
  return `국내주식 모의 ${Math.floor(shown)}개`;
}
