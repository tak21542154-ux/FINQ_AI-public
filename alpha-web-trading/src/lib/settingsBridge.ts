/**
 * settingsBridge.ts — 웹 트레이딩 환경설정 ⟪서버 레코드 ↔ 이 창의 상태⟫ 사이의 다리.
 *
 * ★왜 있나★ `/api/settings` 의 한 레코드를 ★PC(`alpha-desktop`)·폰(`alpha-mobile`)·
 * 이 웹★ 셋이 같이 쓴다. 그런데 `roundSettings` 의 ⟪생김새⟫ 가 서로 달랐다 ::
 *   · PC·폰  : `{ "1차": { targetPct, splitBuyN, splitBuyInterval,
 *                          splitSellN, splitSellInterval, stopLossPct } }`  ← 객체
 *   · 이 웹   : `[{ round: 1, targetPct, splitBuyCount, splitBuySec, ... }, …]` ← 배열 10개
 * 그래서 PC 에서 환경설정을 한 번 저장한 고객이 이 창을 열면 서버가 준 ★객체★ 가
 * 그대로 상태에 들어가 `settings.roundSettings[0]` 이 `undefined` 가 되고,
 * 「매도전략」 칸을 그리는 순간 창이 ★하얗게 죽었다★. 이 파일이 두 생김새를
 * 양방향으로 번역해 그 자리를 없앤다.
 *
 * ★겹치는 여섯 칸은 1:1 이다 — 지어낸 대응이 0개다(§178)★
 *   targetPct↔targetPct · splitBuyCount↔splitBuyN · splitBuySec↔splitBuyInterval ·
 *   splitSellCount↔splitSellN · splitSellSec↔splitSellInterval · stopLossPct↔stopLossPct
 *   (근거: `alpha-desktop/src/lib/settingsSync.ts` `Round1Common`·`toServerCommon`,
 *    `alpha-mobile/src/lib/settingsSync.ts:85` 의 같은 여섯 칸)
 * ★웹에만 있는 네 칸★(`holdQtyPct`·`holdLine`·`complete`·`repeatMode`)은 PC·폰이
 *   ⟪맨 위⟫ 에 다른 이름으로 들고 있어 ★대응을 단정할 근거가 없다★ — 그래서
 *   번역하지 않고 ⟪같은 N차 객체 안의 여분 칸⟫ 으로 그대로 싣는다. PC·폰의 reader 는
 *   제가 아는 여섯 칸만 읽고 여분은 ★무시한다★(위 두 파일 확인) ⟹ 왕복이 무손실이다.
 */

export interface RoundSetting {
  round: number
  targetPct: string
  holdQtyPct: string
  holdLine: string
  complete: boolean
  splitBuyCount: string
  splitBuySec: string
  splitSellCount: string
  splitSellSec: string
  stopLossPct: string
  repeatMode: string
}

/** PC·폰이 쓰는 `roundSettings["N차"]` 한 칸의 생김새(+웹 여분 칸). */
export interface ServerRound {
  targetPct?: string
  splitBuyN?: string
  splitBuyInterval?: string
  splitSellN?: string
  splitSellInterval?: string
  stopLossPct?: string
  // 웹에만 있는 칸 — PC·폰은 읽지 않는다.
  holdQtyPct?: string
  holdLine?: string
  complete?: boolean
  repeatMode?: string
}

export const WEB_ROUND_COUNT = 10

/** PC·폰과 ★한 글자도 다르지 않은★ 열 키(`1차`…`10차`). */
export const roundKey = (n: number): string => `${n}차`

export const DEFAULT_ROUND = (): RoundSetting => ({
  round: 0,
  targetPct: '',
  holdQtyPct: '50',
  holdLine: '목표가보유선',
  complete: false,
  splitBuyCount: '10',
  splitBuySec: '10',
  splitSellCount: '10',
  splitSellSec: '10',
  stopLossPct: '',
  repeatMode: '사용안함',
})

export const defaultRounds = (): RoundSetting[] =>
  Array.from({ length: WEB_ROUND_COUNT }, (_, i) => ({ ...DEFAULT_ROUND(), round: i + 1 }))

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** 같은 타입일 때만 얹는다 — 꼴이 다른 값으로 상태를 깨뜨리지 않는다. */
const takeIfSameType = <T>(raw: unknown, fallback: T): T =>
  typeof raw === typeof fallback && raw !== null ? (raw as T) : fallback

/** 서버가 준 한 N차 칸(어느 생김새든) → 이 창의 한 회차. */
const roundFromServer = (raw: unknown, round: number): RoundSetting => {
  const out: RoundSetting = { ...DEFAULT_ROUND(), round }
  if (!isPlainObject(raw)) return out
  // 웹이 적어 둔 배열 원소는 제 이름을 그대로 쓴다.
  out.targetPct = takeIfSameType(raw.targetPct, out.targetPct)
  out.stopLossPct = takeIfSameType(raw.stopLossPct, out.stopLossPct)
  out.holdQtyPct = takeIfSameType(raw.holdQtyPct, out.holdQtyPct)
  out.holdLine = takeIfSameType(raw.holdLine, out.holdLine)
  out.complete = takeIfSameType(raw.complete, out.complete)
  out.repeatMode = takeIfSameType(raw.repeatMode, out.repeatMode)
  // PC·폰 이름이 있으면 그쪽이 ⟪서버 정본⟫ 이다. 웹 이름이 같이 있으면 PC 이름이 이긴다.
  out.splitBuyCount = takeIfSameType(raw.splitBuyN ?? raw.splitBuyCount, out.splitBuyCount)
  out.splitBuySec = takeIfSameType(raw.splitBuyInterval ?? raw.splitBuySec, out.splitBuySec)
  out.splitSellCount = takeIfSameType(raw.splitSellN ?? raw.splitSellCount, out.splitSellCount)
  out.splitSellSec = takeIfSameType(raw.splitSellInterval ?? raw.splitSellSec, out.splitSellSec)
  return out
}

/**
 * 서버의 `roundSettings`(배열이든 `"N차"` 객체든 쓰레기든) → ★언제나 10개 배열★.
 * 이 함수가 돌려준 값은 `[0]`…`[9]` 가 ★전부 있다★ — 창이 하얗게 죽을 자리가 없다.
 */
export function roundsFromServer(raw: unknown): RoundSetting[] {
  if (Array.isArray(raw)) {
    return Array.from({ length: WEB_ROUND_COUNT }, (_, i) => roundFromServer(raw[i], i + 1))
  }
  if (isPlainObject(raw)) {
    return Array.from({ length: WEB_ROUND_COUNT }, (_, i) =>
      roundFromServer(raw[roundKey(i + 1)], i + 1),
    )
  }
  return defaultRounds()
}

/** 이 창의 10개 배열 → PC·폰이 읽는 `"N차"` 객체(+웹 여분 칸). */
export function roundsToServer(rounds: RoundSetting[]): Record<string, ServerRound> {
  const out: Record<string, ServerRound> = {}
  rounds.forEach((r, i) => {
    out[roundKey(typeof r.round === 'number' && r.round > 0 ? r.round : i + 1)] = {
      targetPct: r.targetPct,
      splitBuyN: r.splitBuyCount,
      splitBuyInterval: r.splitBuySec,
      splitSellN: r.splitSellCount,
      splitSellInterval: r.splitSellSec,
      stopLossPct: r.stopLossPct,
      holdQtyPct: r.holdQtyPct,
      holdLine: r.holdLine,
      complete: r.complete,
      repeatMode: r.repeatMode,
    }
  })
  return out
}

/**
 * 서버 레코드 → 이 창의 상태. ★기본값 한 벌 위에 얹는다★ 서버에 없는 칸은
 * 기본값이 남고(종전에는 `undefined` 가 되어 입력칸이 uncontrolled 로 바뀌었다),
 * 꼴이 다른 칸은 무시한다.
 */
export function settingsFromServer<T extends object>(raw: unknown, defaults: T): T {
  const base = defaults as unknown as Record<string, unknown>
  const out = { ...base }
  if (!isPlainObject(raw)) {
    out.roundSettings = defaultRounds()
    return out as T
  }
  for (const key of Object.keys(base)) {
    if (key === 'roundSettings') continue
    if (!(key in raw)) continue
    out[key] = takeIfSameType(raw[key], base[key])
  }
  out.roundSettings = roundsFromServer(raw.roundSettings)
  return out as T
}

/**
 * 이 창의 상태 → `PATCH /api/settings` 본문.
 *
 * ★`PUT` 이 아니다★ `PUT` 은 서버가 제 입으로 「전체 교체」라 적어 둔 길이고
 * (`alpha-backend/app/api/routes/settings.py` `save_settings`), 이 창이 서버 값을
 * ★못 읽은 회★ 에 [적용] 을 누르면 PC·폰이 맞춰 둔 맨 위 칸(`holdLineMode`·
 * `holdLineDone`·`recursiveMode`·`recursiveMaxCycles`·맨 위 `holdQtyPct`)이
 * ★한 번에 지워졌다★. `PATCH` 는 ⟪보낸 칸만⟫ 바꾼다 — 이 창이 모르는 칸은 산다.
 */
export function settingsToServerPatch(settings: object): Record<string, unknown> {
  const src = settings as Record<string, unknown>
  const body: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(src)) {
    if (key === 'roundSettings') continue
    body[key] = value
  }
  const rounds = src.roundSettings
  body.roundSettings = roundsToServer(Array.isArray(rounds) ? (rounds as RoundSetting[]) : defaultRounds())
  return body
}

/**
 * ⟪설정을 못 읽은 사유⟫ 를 고객이 읽는 한 줄로 낸다.
 *
 * ★왜 있는가(§178)★ 종전의 이 창은 ⟪못 읽었다⟫ 를 사유 없이 한 문장으로만 적고
 * [적용] 을 잠갔다 — 그런데 ★언제나 못 읽었다★(`SettingsModal` 이 서버가 아닌
 * 제 자신에게 물어보고, 있지도 않은 토큰 칸을 읽었다). 고객에게 보이는 것은
 * 「창을 닫고 다시 열어주세요」 한 줄이었고, 닫고 열어도 ★영원히 같았다★.
 * 사유를 갈라 적지 않으면 ⟪로그인이 끊긴 것⟫ 과 ⟪서버가 죽은 것⟫ 이 같은 글자다.
 *
 * `status` 가 `null` 이면 ⟪응답 자체를 못 받았다⟫(네트워크·주소·CORS).
 */
export function settingsLoadFailText(status: number | null): string {
  if (status === null) return '⚠ 서버에 닿지 못해 저장한 설정을 불러오지 못했습니다 — 덮어쓰지 않도록 저장을 막았습니다. 네트워크를 확인해주세요.'
  if (status === 401 || status === 403) return '⚠ 로그인이 만료되어 저장한 설정을 불러오지 못했습니다 — 덮어쓰지 않도록 저장을 막았습니다. 다시 로그인해주세요.'
  if (status === 404) return '⚠ 서버에 환경설정 경로가 없습니다(404) — 덮어쓰지 않도록 저장을 막았습니다. 서버 버전을 확인해주세요.'
  return `⚠ 서버가 설정을 내주지 못했습니다(HTTP ${status}) — 덮어쓰지 않도록 저장을 막았습니다. 창을 닫고 다시 열어주세요.`
}

/** 저장이 실패한 사유. `status` 가 `null` 이면 응답 자체를 못 받았다. */
export function settingsSaveFailText(status: number | null): string {
  if (status === null) return '❌ 서버에 닿지 못해 저장하지 못했습니다'
  if (status === 401 || status === 403) return '❌ 로그인이 만료되어 저장하지 못했습니다 — 다시 로그인해주세요'
  return `❌ 저장 실패 (HTTP ${status})`
}
