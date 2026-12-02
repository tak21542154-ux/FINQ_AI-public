/**
 * marketStrategyRoute — 폰 「시세」 화면 ‹전략› 단추가 **어디로 가며 무엇을 들고 가는가** (순수).
 *
 * ★왜 생겼나 — 폰 소스로 셌다(§178 · 추측 0건 · 2026-10-08)★
 *   ⑴ ★그 단추는 눌려도 아무 일도 안 했다★ `app/(tabs)/market.tsx` 종목 헤더 오른쪽
 *      `rightActions` 는 둘이다 :: ‹주문›(`onPress` 있음 → `/order`) · ‹전략›
 *      ★`onPress` 0개★ 인 `TouchableOpacity`. 폰 전체에서 `onPress` 없는
 *      `TouchableOpacity` 를 센 것이 ⟪셋⟫ 이고 그 하나다.
 *   ⑵ ★돌아갈 자리는 이미 있었다★ 같은 앱의 ⟪조건검색⟫·⟪실시간 신호⟫ 는 진작부터
 *      `/scheduled-new` 로 ★종목을 들고★ 간다(`app/condition-search.tsx` ·
 *      `app/live-signals.tsx`) · 그 폼은 `preset_symbol`·`preset_symbol_name`·
 *      `preset_asset_class` 를 받는 칸을 갖고 있다(`app/scheduled-new.tsx`).
 *      ⟹ ★새 화면·새 라우트·새 칸을 짓는 일이 0개★ 다 — 배선만 없었다.
 *   ⑶ ★고객이 겪던 일★ 시세 화면에서 종목을 골라 놓고 ‹전략› 을 눌러도 0픽셀이라,
 *      「시스템」 탭 → 「예약 매매」 → ➕ 로 돌아가 ★종목 코드를 손으로 다시 적어야★ 했다.
 *      시세 화면은 그 코드를 이미 들고 있다(공용 store `store/selected`).
 *
 * ★진입 가격은 ⟪일부러⟫ 안 들고 간다(§178)★ 이 화면의 `stock.price` 는
 *   ⓐ 아직 못 받은 회에 `0` 이고(`DEFAULT_STOCK` · 「가짜 초기 가격을 넣지 않는다」)
 *   ⓑ 받은 회에도 ⟪일봉 종가⟫ 일 수 있다(`priceSource` · `lib/stockQuoteFallback`).
 *   그리고 폼의 그 칸은 ★조용히 실패하지 않고 진입 조건이 된다★ — 형제 조각
 *   `ᵈʳᵛ-ʷʰᵏᵖʳᶜ` 가 PC 에서 센 그 성질이다. 모르는 값을 진입 조건에 심지 않는다.
 *   ⟹ 폼의 `entryValue` 는 종전 기본값 `''` 로 남고 고객이 적는다(등록 게이트가 센다).
 *
 * ★이름을 모르면 코드를 적는다 · 코드를 모르면 아무것도 안 들고 간다★ 빈 `preset_symbol`
 *   을 실어 보내면 폼이 ⟪종목 없는 프리셋⟫ 으로 열린다 — 폼 쪽 `if (params.preset_symbol)`
 *   가 걸러 주지만, 거짓을 보내 놓고 저쪽이 걸러 주길 기대하지 않는다.
 */
import type { SelectedAssetClass } from '../store/selected';

/** 실제로 조건을 걸어 등록하는 화면 — 조건검색·실시간 신호가 쓰는 그 경로다. */
export const MARKET_STRATEGY_ROUTE = '/scheduled-new';

export type MarketStrategyTarget = {
  /** 시세 화면이 보고 있는 종목코드(`store/selected` 의 `code`). */
  code?: string | null;
  /** 종목명. 없으면 코드를 그대로 적는다 — 지어내지 않는다. */
  name?: string | null;
  /** 그 종목의 자산군. 폼이 맞는 계좌를 골라 두는 데 쓴다(`pickInstanceForAsset`). */
  assetClass?: SelectedAssetClass | null;
};

export type MarketStrategyNav = {
  pathname: typeof MARKET_STRATEGY_ROUTE;
  params: Record<string, string>;
};

/**
 * ‹전략› 을 눌렀을 때 밀어 넣을 라우트 — `router.push()` 에 그대로 넘긴다.
 *
 * ★막지 않는다★ 종목을 못 읽은 회에도 폼은 열린다(고객이 거기서 적을 수 있다) —
 * 다만 ★모르는 칸을 채워 보내지 않는다★.
 */
export function marketStrategyNav(target: MarketStrategyTarget): MarketStrategyNav {
  const code = (target.code ?? '').trim();
  const name = (target.name ?? '').trim();
  const asset = (target.assetClass ?? '').trim();
  const params: Record<string, string> = {};
  if (code) {
    params.preset_symbol = code;
    params.preset_symbol_name = name || code;
  }
  if (asset) params.preset_asset_class = asset;
  return { pathname: MARKET_STRATEGY_ROUTE, params };
}

export default marketStrategyNav;
