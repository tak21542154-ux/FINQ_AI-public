/**
 * SNIPER '최근 거래' 표가 **몇 건을 감추고 있는지**를 정한다(조각 ㋼).
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/sniper.tsx`
 *  · `:48` — `api.getSniperTrades(activeInstance.id, 30)` 로 **30건 고정** 조회.
 *  · `:264` — 받은 것을 다시 `trades.slice(0, 20)` 로 잘라 그린다.
 *  · `:260` — 그런데 헤더는 서버가 센 **진짜 전체 건수**를 찍는다
 *    (`total` 은 limit 과 무관한 DB `count()` — `alpha-backend/app/api/routes/sniper.py:254`).
 * 즉 43건 체결한 고객의 화면은 「최근 거래 (43)」 밑에 **20줄만** 있고,
 * 잘렸다는 말도 [더 보기] 도 없었다. 남은 23건은 폰에서 볼 방법이 아예 없다.
 * 체결은 돈이 오간 사실이라 '없는 것처럼 보이는 것' 이 특히 나쁘다(§178).
 *
 * ★서버는 이미 더 줄 수 있다★ 라우트는 `limit: int = Query(100, le=500)` ·
 * `offset: int = Query(0, ge=0)` 를 받는다(`sniper.py:240`). 화면이 안 물어봤을 뿐이다.
 * 데스크톱 입출금 내역(`lib/transferHistoryState.transferMoreView`, 조각 ㈞·㋟′)과
 * **같은 병·같은 처방**이다.
 *
 * ★한 번에 500줄을 그리지 않는다★ 폰의 `ScrollView` 는 가상화가 없어 받은 줄을
 * 전부 만든다. 그래서 [더 보기] 는 상한까지 한 번에 뛰지 않고 **직전 조회의 두 배**로만
 * 늘린다(30 → 60 → 120 → …). 고객이 누른 만큼만 커진다.
 *
 * 이 모듈은 **세기만** 한다. 조회·시작·정지 호출 경로는 한 줄도 건드리지 않는다.
 */

/** 첫 조회에 보내는 건수. 고치기 전 화면이 쓰던 값 그대로다. */
export const SNIPER_TRADE_LIMIT_INITIAL = 30;

/** 라우트 상한(`sniper.py:240` `Query(100, le=500)`). 이 위로는 보낼 수 없다. */
export const SNIPER_TRADE_LIMIT_MAX = 500;

export interface SniperTradeCountInput {
  /** 서버가 센 전체 체결 건수(`total`). limit 과 무관한 DB count 다. */
  total?: number | null;
  /** 화면이 실제로 그리는 줄 수 = 받은 배열 길이. */
  shown?: number | null;
  /** 이번 조회에 보낸 `limit`. */
  limit?: number | null;
}

export interface SniperTradeMore {
  /**
   * `more` — 더 불러올 수 있다.
   * `at_server_max` — 라우트 상한까지 왔고 그래도 남는다.
   */
  kind: 'more' | 'at_server_max';
  /** 지금 화면에 없는 건수. */
  hidden: number;
  /** 잘렸다는 사실을 말하는 한 줄. 버튼이 없어도 이건 항상 뜬다. */
  note: string;
  /** 다음 조회에 보낼 `limit`. `at_server_max` 면 `null`(더 보낼 것이 없다). */
  nextLimit: number | null;
  /** [더 보기] 버튼 문구. `at_server_max` 면 `null`(버튼을 내밀지 않는다). */
  label: string | null;
}

function count(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/**
 * ★잘렸으면 잘렸다고 말한다★ 이 함수의 유일한 규칙이다.
 *
 * 감춰진 것이 없으면 `null` 을 준다 — 그때는 표가 전부이므로 아무 말도 덧붙이지 않는다.
 * `total` 을 못 받았거나(조회 실패) 값이 이상하면 역시 `null` 이다 —
 * **모르는 것을 '전부 보여줬다' 로도 '잘렸다' 로도 단정하지 않는다.**
 */
export function sniperTradeMoreView(input: SniperTradeCountInput): SniperTradeMore | null {
  const total = count(input.total);
  const shown = count(input.shown);
  if (total === null || shown === null) return null;

  const hidden = total - shown;
  if (hidden <= 0) return null;

  const limit = count(input.limit) ?? shown;

  if (limit >= SNIPER_TRADE_LIMIT_MAX) {
    return {
      kind: 'at_server_max',
      hidden,
      note: `전체 ${total.toLocaleString()}건 중 최근 ${shown.toLocaleString()}건입니다 — 한 번에 불러올 수 있는 최대 ${SNIPER_TRADE_LIMIT_MAX.toLocaleString()}건까지 왔습니다.`,
      nextLimit: null,
      label: null,
    };
  }

  // 직전 조회의 두 배까지만. 전체 건수와 라우트 상한을 둘 다 넘지 않는다.
  const nextLimit = Math.min(
    SNIPER_TRADE_LIMIT_MAX,
    total,
    Math.max(limit * 2, SNIPER_TRADE_LIMIT_INITIAL),
  );
  const gain = nextLimit - shown;
  if (gain <= 0) {
    // 더 불러도 늘지 않는다(서버가 limit 보다 적게 준 경우) — 사실만 말하고 버튼은 뺀다.
    return {
      kind: 'at_server_max',
      hidden,
      note: `전체 ${total.toLocaleString()}건 중 최근 ${shown.toLocaleString()}건입니다.`,
      nextLimit: null,
      label: null,
    };
  }

  return {
    kind: 'more',
    hidden,
    note: `전체 ${total.toLocaleString()}건 중 최근 ${shown.toLocaleString()}건입니다.`,
    nextLimit,
    label: `${gain.toLocaleString()}건 더 보기`,
  };
}
