/**
 * marketIndicesView.ts — 홈 화면 KOSPI/KOSDAQ 줄 (2026-10-24).
 *
 * ★PC 는 이미 이 칸을 쥐고 있었다★ `alpha-desktop` 하단 상태바(`StatusBar.tsx`)가
 * `/api/market/indices` 를 묻고 늘 그려 왔다. 폰은 클라이언트 메서드(`api.getIndices`)·
 * 훅(`useIndices`)까지 이미 있었는데 ★부르는 화면이 0곳★ 이었다(2026-10-24 실측 —
 * `grep -rn "useIndices" alpha-mobile` → 선언 1건뿐). 새 조회를 짓지 않고 그 한 벌을
 * 그대로 쓴다.
 *
 * ★웹과 같은 규약(§178)★ `alpha-web-trading/src/lib/statusBarView.ts` 의
 * `marketIndicesView`·`marketIndexView` 와 같은 판정(모르면 수를 적지 않는다 ·
 * `stale:true` 는 「직전 종가」라고 밝힌다)이다 — 그 함수를 베끼지 않고 폰의 훅
 * 모양(`useIndices` → `{data, loading, error}`, HTTP 상태코드가 아니라 `error.message`
 * 문자열)에 맞게 다시 짰다. 상태코드를 다시 재지 않는다 — 이미 있는 한 벌
 * `lib/apiErrorText.apiErrorStatus` 를 그대로 쓴다(그 파일이 `API Error: <status> — …`
 * 꼴을 안다).
 */
import { apiErrorStatus } from './apiErrorText';

export interface MarketIndex {
  value: number;
  change: number;
  changeRate: number;
}

export interface MarketIndicesView {
  kospi: MarketIndex | null;
  kosdaq: MarketIndex | null;
  /** 서버가 `stale:true` 로 답한 회만 참 — 『지금 값』 이 아니다. */
  stale: boolean;
  /** 모르는 자리에 다는 사유. 정상 수신 중엔 `''`. */
  note: string;
}

const UNKNOWN_BASE: Pick<MarketIndicesView, 'kospi' | 'kosdaq' | 'stale'> = {
  kospi: null,
  kosdaq: null,
  stale: false,
};

function measured(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** 서버 칸 이름(`change_rate`, 뱀 표기)을 이 집의 `changeRate`(낙타)로 맞춘다. */
function indexFromBody(raw: unknown): MarketIndex | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const value = d.value;
  const change = d.change;
  const rate = d.change_rate;
  if (!measured(value) || !measured(change) || !measured(rate)) return null;
  return { value, change, changeRate: rate };
}

/**
 * `useIndices()` 가 쥔 세 값을 한 벌에서 번역한다.
 *
 * ★첫 조회 중엔 침묵한다★ `loading && !data` 는 아직 못 물어본 것과 같다 — 사유를
 * 적으면 화면을 열 때마다 한 프레임 동안 「못 받았습니다」가 깜빡인다.
 */
export function marketIndicesView(
  data: unknown,
  loading: boolean,
  error: string | null,
): MarketIndicesView {
  if (error) {
    const status = apiErrorStatus(error);
    if (status === 401 || status === 403) {
      return { ...UNKNOWN_BASE, note: '지수 시세는 로그인한 뒤에 표시됩니다.' };
    }
    if (status === 503) {
      return {
        ...UNKNOWN_BASE,
        note: '지수 시세를 서버가 아직 받지 못했습니다 — 잠시 뒤 다시 표시됩니다.',
      };
    }
    return { ...UNKNOWN_BASE, note: '지수 시세를 받지 못했습니다 — 잠시 뒤 다시 표시됩니다.' };
  }
  if (loading && !data) {
    return { ...UNKNOWN_BASE, note: '' };
  }
  if (!data || typeof data !== 'object') {
    return { ...UNKNOWN_BASE, note: '지수 시세를 아직 받지 못했습니다.' };
  }
  const body = data as Record<string, unknown>;
  const kospi = indexFromBody(body.kospi);
  const kosdaq = indexFromBody(body.kosdaq);
  if (!kospi && !kosdaq) {
    return { ...UNKNOWN_BASE, note: '지수 시세 응답을 읽지 못했습니다.' };
  }
  const stale = body.stale === true;
  return {
    kospi,
    kosdaq,
    stale,
    note: stale ? '직전 정규장 종가입니다 — 지금 값이 아닙니다.' : '',
  };
}
