/**
 * assetClassLabel — 화면에 적을 **자산군 이름 한 벌** (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁗)★ 추측 0건, 폰 소스로 셌다.
 *
 * 직전 회차(`851727a41`)가 증권사 이름을 한 벌로 모았는데, **바로 옆 칸이 아직
 * 내부 코드였다.** 한 줄 안에서 어휘가 두 벌이다:
 *
 *     us_stock · 한국투자 해외주식        ← 앞은 내부 코드, 뒤는 정식 명칭
 *
 * 내부 코드를 그대로 적던 자리 — grep 으로 센 세 곳이다:
 *   · `app/scheduled-new.tsx:792`   예약 주문 계좌 고르기 → `{i.asset_class}`
 *   · `app/(tabs)/scheduled.tsx:404` 예약 목록 메타 줄 → `{s.asset_class.toUpperCase()}`
 *   · `app/portfolio.tsx:173,211`   표에 없는 자산군이면 **키를 그대로** 적는 폴백
 *
 * ★이름표를 어디에 둘지(BACKLOG 가 「먼저 정하라」고 남긴 것)★
 * 폰 안에 자산군 이름표가 세 벌로 흩어져 있었다 —
 *   · `app/(tabs)/instances.tsx:33`  ASSET_LABEL (crypto: '코인 (KR)')
 *   · `app/(tabs)/market.tsx:45`     ASSET_LABEL (crypto: '코인 KR')
 *   · `src/lib/phoneOrderTarget.ts:27` ASSET_LABEL (crypto: '코인 KR')
 * 값은 `crypto` 한 칸(괄호 유무)만 갈렸고 나머지는 같았다. **다수가 쓰는 쪽**
 * (`코인 KR` — 시세 탭·포트폴리오·라이센스·종목표·i18n 이 전부 이 표기다)을
 * 한 벌로 삼고 세 파일이 여기를 부르게 했다.
 *
 * ★폰이 안 고르지만 서버가 줄 수 있는 자산군★ 국내 선물·옵션(`kr_futures`·
 * `kr_options`)은 폰의 `AssetClass` 에 없지만 백엔드가 실제로 돌려준다
 * (`adapters/unified_registry.py:116 DERIVATIVES_ASSET_CLASSES`). PC 가 이미
 * 쓰는 이름(`alpha-desktop/src/lib/manualOrderConfirm.ts:133`)을 그대로 옮겼다 —
 * 새 이름을 지어내면 PC 와 폰이 같은 계좌를 다르게 부른다.
 *
 * ★모르는 값은 지어내지 않는다(§178)★ 표에 없으면 내부 코드를 그대로 적는다.
 * '기타'·'주식' 같은 말로 뭉개면 고객이 무엇을 보고 있는지 알 수 없게 된다.
 */

/** 화면에 적을 자산군 이름 — 폰의 유일한 표. */
export const ASSET_CLASS_NAMES: Record<string, string> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인 KR',
  spot: '코인 현물',
  futures: '코인 선물',
  // 폰이 고르게 하지는 않지만 서버가 돌려줄 수 있는 것(PC 에서 만든 계좌).
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
};

/** 아는 이름이면 그것, 모르면 `null`. '이 자산군' 같은 대체어가 필요한 자리용. */
export function assetClassLabelOrNull(ac: string | null | undefined): string | null {
  const id = (ac ?? '').trim();
  if (!id) return null;
  return ASSET_CLASS_NAMES[id.toLowerCase()] ?? null;
}

/**
 * 화면에 적을 자산군 이름. 모르면 **지어내지 않고** 내부 코드를 그대로 적는다.
 * 값이 아예 없으면 빈 문자열이다(없는 칸을 '-' 로 채우지 않는다).
 */
export function assetClassLabel(ac: string | null | undefined): string {
  const id = (ac ?? '').trim();
  if (!id) return '';
  return assetClassLabelOrNull(id) ?? id;
}
