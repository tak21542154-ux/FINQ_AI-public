/**
 * 호가플레이어(`components/trading/OrderbookPlayback.tsx`)가 과거 시세를 못 실었을 때
 * **왜 못 실었는지**와 **무엇을 하면 값이 나오는지**를 갈라 말한다. (조각 ㋿¹⁴⁰)
 *
 * ★지어낸 문제가 아니다 — 수정 전 소스가 세 원인을 한 문장으로 접고 있었다★
 * `loadState` 는 `'error'` 한 값뿐이라 화면(`:337~339`)이 늘 같은 말을 했다:
 *   「과거 시세 데이터가 없습니다. (종목코드/기간 확인)」
 * 그런데 그 한 값에 들어오는 길은 셋이다.
 *   ① `:78~81` 입력이 6자리 숫자가 아니다 → **서버에 묻지도 않고** `error`.
 *      묻지 않았는데 «데이터가 없습니다» 라고 말하는 것은 재 본 적 없는 사실을
 *      단정하는 것이다(§178). 고칠 것은 종목코드 하나뿐인데 기간까지 의심하게 했다.
 *   ② `:97~99` `fetchMarketChart` 가 **던졌다** — `catch { data = [] }` 로 사유를
 *      통째로 버리고 `!data.length` 갈래로 합류한다. 백엔드 미연결·Render 콜드스타트
 *      (`backend.ts:217` 인용 2026-08-23 실측 64.6초)·401·500 이 전부 여기로 온다.
 *      ★이게 고객이 실제로 갇히는 자리다★ 서버가 안 닿는 동안 화면은 «종목코드/기간을
 *      확인하라» 고 하므로, 고객은 멀쩡한 005930 을 지웠다 다시 넣기를 반복한다.
 *   ③ 응답 200 + 빈 배열 — 그 종목·기간에 정말 일봉이 없다. **이 갈래에서만**
 *      종전 문장이 참이다.
 *
 * ★새 어휘를 만들지 않는다★ `unreachable` 의 말은 `moversEmptyState.ts:31` 이 쓰는
 * 「백엔드에 연결하지 못했습니다」 그대로고, 서버가 준 사유를 뽑는 것은
 * `apiErrorText`(㋕ᵃ)에 맡긴다 — 이 파일은 사유를 **만들지 않고 고르기만** 한다.
 */
import { apiErrorText } from './apiErrorText'

export type PlaybackFailKind =
  /** 입력이 6자리 종목코드가 아니다 — 서버에 묻지 않았다 */
  | 'bad_code'
  /** 조회가 던졌다 — 응답 자체를 못 받았다 */
  | 'unreachable'
  /** 응답은 받았고 봉이 0개였다 */
  | 'no_candles'

export type PlaybackFail = {
  kind: PlaybackFailKind
  /** 무슨 일이 있었나 (한 줄) */
  note: string
  /** 무엇을 하면 값이 나오나 (한 줄) */
  hint: string
}

/** 종목코드 형식 — `loadCandles` 의 `/^\d{6}$/` 와 같은 판정이다. */
export const STOCK_CODE_RE = /^\d{6}$/

/** 입력이 서버에 물어볼 만한 꼴인가. 판정을 두 벌로 두지 않으려고 여기서 낸다. */
export function isPlaybackCode(code: string): boolean {
  return STOCK_CODE_RE.test(code.trim())
}

/**
 * 실패 → 고객이 읽을 두 줄.
 *
 * @param kind  세 갈래 중 하나. 부르는 쪽이 **이미 알고 있는 것**만 넘긴다 — 이 함수가
 *              원인을 추측하지 않는다.
 * @param err   `unreachable` 일 때 조회가 던진 값. 서버가 사유를 줬으면 그것을 싣는다.
 */
export function playbackFailView(kind: PlaybackFailKind, err?: unknown): PlaybackFail {
  if (kind === 'bad_code') {
    return {
      kind,
      // ★«없다» 고 말하지 않는다★ 서버에 묻지 않았으므로 아는 것은 입력이 틀렸다는 것뿐이다.
      note: '종목코드는 6자리 숫자로 입력해주세요.',
      hint: '예: 삼성전자 005930 · 카카오 035720',
    }
  }
  if (kind === 'unreachable') {
    return {
      kind,
      note: '과거 시세를 불러오지 못했습니다.',
      // 서버가 준 사유가 있으면 그것을, 없으면 같은 저장소가 이미 쓰는 미연결 문구를 쓴다.
      hint: apiErrorText(err, '서버에 연결하지 못했습니다. 연결을 확인해주세요.'),
    }
  }
  return {
    kind: 'no_candles',
    // 응답은 정상이다 — 연결을 의심하게 만들지 않는다.
    note: '이 종목·기간에는 과거 일봉이 없습니다.',
    hint: '기간을 늘리거나 다른 종목코드로 다시 불러와보세요.',
  }
}
