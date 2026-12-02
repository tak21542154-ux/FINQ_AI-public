/**
 * portfolioClassVenues — 폰 포트폴리오 「자산군별 비중」 한 줄이 **어느 증권사·거래소
 * 계좌를 합친 값인지**.
 *
 * ★고치기 전에 있던 것(2026-09-11 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹ᵇ³ᵃ 가 실측)★
 *   `app/portfolio.tsx` 의 자산군 줄은 서버가 준 `by_asset_class` 를 그대로 그린다 —
 *   「🪙 코인 KR · 2개 · 가동 1 · 현금 500만」. 그 `2개` 가 업비트 하나에 계좌 둘인지,
 *   업비트와 빗썸 하나씩인지 **한 글자도 말하지 않았다.** 막대·금액·비중은 두 곳을
 *   합친 값인데 합쳤다는 사실 자체가 화면에 없었다.
 *   PC 에서는 같은 결함을 코인 도넛 각주로 먼저 고쳤다
 *   (`alpha-desktop/src/lib/coinRowVenue.ts` `coinDonutVenueNote`, 조각 `e5d65eb76`).
 *
 * ★아래 「내 인스턴스」 목록과 겹치지 않나 — 겹치는 만큼만 뺐다★
 *   같은 화면 아래에 계좌 줄이 있고 거기는 이미 `brokerLabel(i.broker_type)` 을 적는다
 *   (`portfolio.tsx`). 다만 그 목록은 **자산군이 섞인 한 덩어리**라, 「이 막대가 무엇을
 *   합친 것인가」를 알려면 고객이 목록 전체를 자산군으로 갈라 가며 읽어야 한다.
 *   그래서 **합쳐진 줄에만** 적는다 — 그 줄이 실제로 두 곳 이상을 합쳤을 때만이다.
 *   한 곳뿐인 줄은 `null` 이라 화면이 종전과 **한 픽셀도 다르지 않다**(계좌가 하나인
 *   흔한 고객은 이 줄을 영영 보지 않는다).
 *
 * ★이름을 지어내지 않는다(§178)★ 코드→이름은 폰이 이미 쓰는 `brokerLabel` 한 벌을
 *   호출부에서 넘겨 받는다. 모르는 코드는 그 함수가 코드를 그대로 돌려준다.
 *
 * ★같은 회사를 두 번 세지 않는다★ 백엔드는 별칭을 정규화하지 않고 받은 그대로
 *   저장한다(`kis`·`hantu`·`korea` 는 모두 한국투자, `nh`·`nhqv` 는 NH). 코드로
 *   중복을 지우면 「한국투자증권 · 한국투자증권」이 나가고, 계좌가 사실은 한 곳인데
 *   **합쳤다고 거짓말**을 하게 된다. 그래서 `brokerLabel` 을 통과시킨 **이름**으로
 *   중복을 지우고, 이름이 하나로 줄면 합친 줄이 아니므로 `null` 이다.
 */

/** 이 판정이 실제로 읽는 칸만 요구한다 — 계좌 한 건의 자산군과 거래소 코드. */
export type ClassVenueInstance = {
  asset_class?: string | null;
  broker_type?: string | null;
};

/**
 * 한 자산군 줄이 합친 증권사·거래소 **이름들** — 중복 없이, 목록에 처음 나온 순서로.
 * 자산군이 다르거나 코드가 빈 건은 세지 않는다(빈 이름을 화면에 적지 않기 위해서).
 */
export function classVenueNames(
  instances: readonly ClassVenueInstance[] | null | undefined,
  assetClass: string,
  label: (code: string) => string,
): string[] {
  const want = (assetClass ?? '').trim();
  if (!want) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const i of instances ?? []) {
    if ((i?.asset_class ?? '').trim() !== want) continue;
    const code = (i?.broker_type ?? '').trim();
    if (!code) continue;
    const name = (label(code) ?? '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/**
 * 자산군 줄 아래에 붙일 한 줄. 적을 것이 없으면 `null`(없는 줄을 만들지 않는다).
 *
 * ★「합쳤다」를 함부로 말하지 않는다(§178)★ 실제로 두 곳 이상일 때만 합쳤다고 적는다.
 *   한 곳뿐이면 그 줄은 합친 것이 아니므로 아무 말도 하지 않는다.
 */
export function classVenueNote(
  instances: readonly ClassVenueInstance[] | null | undefined,
  assetClass: string,
  label: (code: string) => string,
): string | null {
  const names = classVenueNames(instances, assetClass, label);
  if (names.length < 2) return null;
  return `이 줄은 ${names.join(' · ')} 계좌를 합친 값입니다.`;
}
