/**
 * assetClassBuckets — 계좌를 «자산군» 으로 묶는 규칙 한 벌 (순수)
 *
 * ★2026-09-07 실측(BACKLOG 조각 40 의 남은 자리 ⓓ)★ 추측 0건, 소스로 셌다.
 *
 * 폰 인스턴스 탭(`app/(tabs)/instances.tsx`)의 자산군 칸이 **세 벌만** 세고 있었다 —
 * `['stock','crypto','futures']` 가 세 자리에 하드코딩돼 있었다(334·391·407·414행).
 * 그런데 폰이 만들게 해 주는 자산군은 **다섯**이다(`src/api/client.ts` `BROKERS` 의
 * `assetClass`): stock · us_stock · crypto · spot · futures.
 *   → 해외주식(`us_stock`)·코인 현물(`spot`) 계좌는 「전체」에는 나오지만
 *     ⑴ 「자산군 N종」 KPI 가 **안 세고** ⑵ 「자산군 배분」 카드가 **없고**
 *     ⑶ 그 자산군만 골라 볼 필터 칩이 **없었다.**
 *
 * ★그리고 여섯째가 오면 앱이 통째로 죽었다★ 백엔드는 `kr_futures`·`kr_options`
 * (국내 선물·옵션)도 돌려준다(`app/api/routes/instances.py:216`, `:362`) — PC 에서
 * 만든 계좌다. 폰 store 는 `byAssetClass` 를 **다섯 칸짜리 객체 리터럴**로 만들어
 * 놓고 `byAssetClass[ac].count += 1` 을 했다(`src/store/instances.tsx:278`). 없는
 * 칸이면 `undefined.count` 라 **TypeError** 다. 그 계산은 `InstancesProvider` 의
 * `useMemo` 안이고, 이 provider 는 `app/_layout.tsx:61` 에서 **앱 전체를 감싼다** —
 * 즉 국내 선물·옵션 계좌를 하나라도 가진 고객은 로그인 직후 **앱이 통째로** 죽었다.
 *
 * 그래서 묶는 일 자체를 여기로 뽑는다. 칸을 미리 못 박지 않고 **본 것을 그대로**
 * 만든다 — 앞으로 백엔드가 새 자산군을 줘도 화면이 죽지 않고 이름만 모른 채 센다.
 *
 * ★모르는 것을 지어내지 않는다(§178)★
 * · 자산군을 못 읽은 계좌(빈 값)는 **아무 칸에도 넣지 않는다.** 'stock' 으로
 *   밀어 넣으면 고객은 국내주식 계좌가 하나 더 있다고 읽는다.
 * · 표에 없는 자산군도 **버리지 않고** 그대로 센다. 이름은 `assetClassLabel` 이
 *   내부 코드를 그대로 적는다(거기서 이미 정한 규칙이다).
 * · 계좌가 0개인 자산군은 카드도 칩도 그리지 않는다 — 눌러도 빈 목록만 나오는
 *   칩을 다섯 개씩 늘어놓으면 화면 밖으로 밀려 나간다(`filterRow` 는 한 줄이다).
 */

export interface AssetClassStat {
  count: number;
  asset: number;
  running: number;
}

/**
 * 폰이 «만들게 해 주는» 자산군과 그 **표시 순서**.
 * `src/api/client.ts` 의 `BROKERS` 에 실제로 있는 `assetClass` 다섯을 그대로 센 값이다.
 * (국내주식 → 해외주식 → 코인 KR → 코인 현물 → 코인 선물)
 */
export const PHONE_ASSET_CLASSES: readonly string[] = [
  'stock',
  'us_stock',
  'crypto',
  'spot',
  'futures',
];

export interface AssetClassInput {
  /** 이 계좌의 자산군. 못 읽었으면 빈 값 — 그러면 어느 칸에도 안 들어간다. */
  assetClass: string | null | undefined;
  /** 이 계좌의 자산(원). 없으면 0 으로 센다. */
  asset?: number | null;
  /** 지금 실행 중인가. */
  running?: boolean;
}

function normalize(ac: string | null | undefined): string {
  return (ac ?? '').trim().toLowerCase();
}

/**
 * 계좌들을 자산군별로 센다. 폰이 만들게 해 주는 다섯 칸은 **계좌가 없어도 0 으로**
 * 있고(그 칸을 읽는 옛 코드가 죽지 않는다), 그 밖의 자산군은 본 순간 칸이 생긴다.
 */
export function accumulateAssetClasses(
  items: readonly AssetClassInput[],
): Record<string, AssetClassStat> {
  const by: Record<string, AssetClassStat> = {};
  for (const ac of PHONE_ASSET_CLASSES) by[ac] = { count: 0, asset: 0, running: 0 };
  for (const item of items) {
    const key = normalize(item.assetClass);
    if (!key) continue; // 자산군을 모르는 계좌 — 아무 칸에도 넣지 않는다 (§178)
    const bucket = by[key] ?? (by[key] = { count: 0, asset: 0, running: 0 });
    bucket.count += 1;
    bucket.asset += item.asset || 0;
    if (item.running) bucket.running += 1;
  }
  return by;
}

/**
 * 지금 **계좌가 한 개 이상 있는** 자산군을 화면 순서대로. 폰이 만들게 해 주는
 * 다섯이 먼저, 그 밖의 자산군(PC 에서 만든 국내 선물·옵션 등)이 뒤에 붙는다.
 */
export function presentAssetClasses(
  by: Record<string, AssetClassStat | undefined> | null | undefined,
): string[] {
  if (!by) return [];
  const known = PHONE_ASSET_CLASSES.filter((ac) => (by[ac]?.count ?? 0) > 0);
  const extra = Object.keys(by).filter(
    (ac) => !PHONE_ASSET_CLASSES.includes(ac) && (by[ac]?.count ?? 0) > 0,
  );
  return [...known, ...extra];
}

/**
 * 필터 칩 목록 — 맨 앞은 언제나 `'all'`(전체).
 *
 * ★지금 고른 칩은 계좌가 0개가 돼도 남긴다★ 마지막 계좌를 지우거나 그 자산군만
 * 보고 있는데 칩이 사라지면, 고객은 «아무것도 안 눌렀는데» 목록이 통째로 바뀐 것을
 * 보게 된다. 칩을 남겨 두면 「0개」를 보고 스스로 「전체」로 돌아온다.
 */
export function assetClassFilterChips(
  by: Record<string, AssetClassStat | undefined> | null | undefined,
  current: string | null | undefined,
): string[] {
  const present = presentAssetClasses(by);
  const cur = normalize(current);
  if (cur && cur !== 'all' && !present.includes(cur)) present.push(cur);
  return ['all', ...present];
}
