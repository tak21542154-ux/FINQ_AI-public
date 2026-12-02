// 전략 등록·미리보기가 실패했을 때 **고객이 읽을 문장** (2026-09-02)
//
// ★지어낸 문제가 아니다★ 백엔드는 등록을 거절할 때 이미 고객이 읽을 수 있는 한국어를
// 준다 — `scheduled_strategy.py` 의 400 들은 `진입 사이즈는 0보다 커야 합니다.` ·
// `법적 사전 동의가 필요합니다 (consent_accepted=true).` · `종가매수와 종가매도는 함께
// 사용할 수 없습니다. 하나만 선택하세요.` 다. 그런데 **그 문장이 고객에게 닿지 않는다.**
//   · PC  `api/backend.ts:248` 이 `` `${path} → ${status}: ${text}` `` 로 던져서
//     화면에는 `등록 실패: /api/strategies/scheduled → 400:
//     {"detail":"진입 사이즈는 0보다 커야 합니다."}` 가 뜬다. 고객은 고칠 칸이
//     '진입 사이즈' 라는 것을 JSON 안에서 찾아 읽어야 한다.
//   · 폰 `src/api/client.ts` 는 `API Error: 400 — <사유>` 로 접두사를 붙인다.
//     사유는 살아 있지만 앞의 `API Error: 400 — ` 는 고객이 읽을 말이 아니다.
//
// ★이 파일은 폰(`alpha-mobile/src/lib/strategySubmitFail.ts`)과 같은 한 벌이다★
// 같은 전략을 두 기기로 등록하는 고객이 다른 말을 읽으면 안 된다.
//
// ★조건검색식 문구를 여기에 옮기지 않는다(§178)★ `finqConditionRequestFailNote()` 의
// 404·400 은 **조건식** 얘기다(`조건식을 찾을 수 없습니다` 등). 등록의 400 은 조건식이
// 아니라 주문 파라미터 검증이라, 그 문장을 실으면 사실이 아닌 안내가 된다.
// 공통으로 묶는 것은 **401 하나뿐**이고, 나머지는 서버가 준 사유를 그대로 싣는다.

import { apiErrorText } from './apiErrorText'

/**
 * 로그인 도중 토큰이 끊겼을 때 할 말.
 *
 * ★새 어휘를 만들지 않는다★ 같은 화면의 게이트가 이미 쓰는 말이다
 * (`StrategyForm.tsx` 의 `handlePreview`·`handleSave` 첫 줄 `toastError('로그인이 필요합니다')`).
 * ★'만료' 라고 단정하지 않는다★ 여기까지 오는 갈래는 토큰이 있었던 경우지만,
 * 서버 재시작·권한 변경도 401 을 준다 — 고객이 할 일(다시 로그인)만 말한다.
 */
export const STRATEGY_SUBMIT_LOGIN_NOTE =
  '로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.'

/**
 * 422 의 `detail`(배열) → 고객이 읽을 한 줄. (2026-09-20)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 등록 폼은 값을 **상한까지 다듬지 않고** 보낸다.
 *   · PC `StrategyForm.tsx:761~762` — `Math.max(0.1, …)` 뿐이라 **위쪽이 열려 있고**,
 *     그 칸의 `<input type="number">` 에는 `max` 가 없다(`:1242`·`:1244`).
 *   · 폰 `app/scheduled-new.tsx:776·781~783` — `Number(…)` 그대로다. 칸을 비우면 `0`.
 *   백엔드는 `auto_hold_first_pct`·`_step_pct` 가 `ge=0.1, le=100`,
 *   `hold_line_pct` 가 `ge=0.1, le=90` 이라(`scheduled_strategy.py:118·123~125`)
 *   150 을 적거나 칸을 비우면 **422** 가 떨어진다.
 * 그때 고객이 읽던 것은 이랬다 —
 *   `등록 실패: /api/strategies/scheduled → 422: {"detail":[{"type":"less_than_equal",`
 *   `"loc":["body","auto_hold_first_pct"],"msg":"Input should be less than or equal to 100"…}]}`
 * 어느 칸을 고쳐야 하는지가 영어와 JSON 안에 묻혀 있었다.
 *
 * ★규칙을 지어내지 않는다(§178)★ 아래 문장의 숫자는 **서버가 `ctx` 에 실어 준 값**
 * 그대로다. 우리가 상한을 아는 척 적지 않는다 — `ctx` 가 없으면 숫자를 말하지 않는다.
 * ★새 어휘를 만들지 않는다★ 칸 이름은 등록 폼이 **화면에 이미 쓰는 글자**다
 * (PC `StrategyForm.tsx:1241·1243·1245`·`:10` · 폰 `scheduled-new.tsx:1505·1513·1521·1468`).
 * 표에 없는 칸은 **서버가 준 이름 그대로** 싣는다 — 모르는 것을 번역하지 않는다.
 */
const SUBMIT_FIELD_LABEL: Record<string, string> = {
  auto_hold_first_pct: '첫 목표가',
  auto_hold_step_pct: '상향 스텝',
  auto_hold_scale_pct: '매도비중',
  hold_line_pct: '보유선',
  take_profit_pct: '목표선',
  stop_loss_pct: '손절',
  half_sell_pct: '절반매도',
  // ★조각 ᵈʳᵛ-m²ᵇ★ 이 둘이 없어서 그 422 는 칸 이름을 `split_buy_interval_sec` 라는
  // **영어 그대로** 말했다. 값이 새는 길은 PC 환경설정(상한 없는 「초 간격」 두 칸)이고
  // 그쪽은 `envSplitIntervalEntry` 가 [적용] 에서 막지만, **이미 저장해 둔** 값
  // (localStorage 영속)으로 등록하면 여기까지 온다 — 그때 읽을 한국어가 필요하다.
  // 글자는 `formServerRejectNotes` 의 분할 간격 갈래(`분할매수 간격`)와 같은 한 벌이다.
  split_buy_interval_sec: '분할매수 간격',
  split_sell_interval_sec: '분할매도 간격',
}

interface ValidationItem {
  loc?: unknown
  type?: unknown
  ctx?: Record<string, unknown> | null
}

/** `["body","auto_hold_first_pct"]` → `첫 목표가`. 못 고르면 `null`. */
function fieldLabelOf(loc: unknown): string | null {
  if (!Array.isArray(loc)) return null
  const names = loc.filter((v): v is string => typeof v === 'string' && v !== 'body' && v !== 'query')
  const name = names[names.length - 1]
  if (!name) return null
  return SUBMIT_FIELD_LABEL[name] ?? name
}

/** 숫자 경계 — 서버가 준 것만 쓴다. 없으면 `null`. */
function boundOf(ctx: Record<string, unknown> | null | undefined, key: string): string | null {
  const v = ctx?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : null
}

function validationSentence(item: ValidationItem): string | null {
  const label = fieldLabelOf(item.loc)
  if (!label) return null
  const head = `「${label}」 칸`
  const ctx = item.ctx ?? null
  switch (item.type) {
    case 'missing':
      return `${head}이 비어 있습니다 — 값을 입력한 뒤 다시 등록해 주세요.`
    case 'greater_than_equal': {
      const ge = boundOf(ctx, 'ge')
      return ge ? `${head}은 ${ge} 이상이어야 합니다.` : `${head}의 값이 너무 작습니다.`
    }
    case 'greater_than': {
      const gt = boundOf(ctx, 'gt')
      return gt ? `${head}은 ${gt}보다 커야 합니다.` : `${head}의 값이 너무 작습니다.`
    }
    case 'less_than_equal': {
      const le = boundOf(ctx, 'le')
      return le ? `${head}은 ${le} 이하여야 합니다.` : `${head}의 값이 너무 큽니다.`
    }
    case 'less_than': {
      const lt = boundOf(ctx, 'lt')
      return lt ? `${head}은 ${lt}보다 작아야 합니다.` : `${head}의 값이 너무 큽니다.`
    }
    case 'float_parsing':
    case 'int_parsing':
      return `${head}에 숫자를 입력해 주세요.`
    default:
      return `${head}의 값이 규칙에 맞지 않습니다.`
  }
}

/**
 * `detail` 이 배열일 때 첫 칸의 사유를 싣는다. 나머지는 **개수만** 말한다 —
 * 토스트 한 줄에 다 적으면 읽히지 않는다(고친 뒤 다음 칸이 다시 떨어진다).
 */
function validationNoteOf(detail: unknown): string | null {
  if (!Array.isArray(detail) || detail.length === 0) return null
  const lines: string[] = []
  for (const it of detail) {
    if (!it || typeof it !== 'object') continue
    const s = validationSentence(it as ValidationItem)
    if (s && !lines.includes(s)) lines.push(s)
  }
  if (lines.length === 0) return null
  const rest = lines.length - 1
  return rest > 0 ? `${lines[0]} (그 밖에 ${rest}칸이 더 있습니다.)` : lines[0]
}

/** `{"detail":"…"}` 본문에서 사유만 꺼낸다. 못 꺼내면 `null`(지어내지 않는다). */
function detailOf(msg: string): string | null {
  const open = msg.indexOf('{')
  if (open < 0) return null
  const close = msg.lastIndexOf('}')
  if (close <= open) return null
  try {
    const j = JSON.parse(msg.slice(open, close + 1))
    const d = (j as { detail?: unknown })?.detail
    if (typeof d === 'string' && d.trim()) return d.trim()
    // FastAPI 422 의 `detail` 은 문자열이 아니라 **배열**이다 — 여태 여기서 `null` 을
    // 돌려 `경로 → 422: {…}` 원문이 통째로 고객 화면에 떨어졌다. 이제 아래가
    // **어느 칸을 어떻게 고쳐야 하는지** 한 줄로 바꾼다.
    return validationNoteOf(d)
  } catch {
    return null
  }
}

/**
 * **422 갈래만** 꺼내 본다 — 그 밖의 실패는 `null`. (2026-09-20, 조각 `ᵈʳᵛ-m²ᵇ¹`)
 *
 * ★왜 따로 내보내나 — 이 함수를 통째로 못 쓰는 화면이 하나 있다★ 전략을 등록하는 PC
 * 화면 넷 중 `ImageProposeModal` 만 `strategySubmitFailNote` 대신 `apiErrorText` 를
 * 쓴다(`git grep` 으로 셌다). 그 화면은 **배치**라, 사유를 못 찾은 회에
 * 「<종목> 등록에 실패했습니다」처럼 **종목 이름을 실은** `fallback` 을 쓴다.
 * `strategySubmitFailNote` 는 `fallback` 을 받지 않아 그 이름을 못 싣는다 — 통째로
 * 갈아끼우면 어느 종목이 걸렸는지를 고객이 잃는다. 그래서 **모자란 한 갈래(422)만**
 * 떼어 주고, 나머지는 그 화면이 쓰던 길에 맡긴다.
 *
 * ★네트워크 갈래는 2026-09-20 조각 `ᵈʳᵛ-m²ᵇ¹ᵃ` 이후 **둘이 같다**★ 예전에 이 주석은
 * 「`strategySubmitFailNote`(PC 판)는 마지막 줄이 `return msg` 라 `Failed to fetch` 를
 * 영어 그대로 싣는다」고 적었는데, 그 줄이 `apiErrorText` 로 바뀌어 더는 참이 아니다.
 *
 * ★폰에는 안 넣었다★ 폰에는 이미지 제안 화면이 없어 부를 자리가 0곳이다 —
 * 안 쓰는 export 를 한 벌 맞추려고 짓지 않는다. 문장을 짓는 표
 * (`SUBMIT_FIELD_LABEL`·`validationSentence`)는 **양쪽이 여전히 같은 한 벌**이다.
 */
export function strategyValidationNote(err: unknown): string | null {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg) return null
  const open = msg.indexOf('{')
  const close = msg.lastIndexOf('}')
  if (open < 0 || close <= open) return null
  try {
    const j = JSON.parse(msg.slice(open, close + 1)) as { detail?: unknown }
    return validationNoteOf(j?.detail)
  } catch {
    return null
  }
}

/**
 * 등록·미리보기 실패 → 고객에게 할 말.
 *
 * ① 401 계열 → 로그인 안내(공통).
 * ② 서버가 준 `detail` 이 있으면 **그 문장만** 싣는다 — 경로·상태코드·JSON 은 버린다.
 * ③ 나머지는 받은 말을 그대로 싣는다. ★모르는 사유를 지어내지 않는다(§178)★
 */
export function strategySubmitFailNote(err: unknown): string {
  // ★`[object Object]` 를 고객 화면에 싣지 않는다★ 메시지 없는 객체로 거절되는
  // 경로가 있다(`{ status: 500 }` 등).
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]') {
    return '요청이 실패했습니다. 잠시 후 다시 시도해 주세요.'
  }

  if (msg.includes('401') || msg.includes('Not authenticated') || msg.includes('인증 만료')) {
    return STRATEGY_SUBMIT_LOGIN_NOTE
  }

  const detail = detailOf(msg)
  if (detail) return detail

  // 폰 클라이언트의 `API Error: 400 — <사유>` — 접두사만 떼고 사유를 남긴다.
  const prefixed = /^API Error:\s*\d{3}\s*—\s*(.+)$/s.exec(msg)
  if (prefixed) return prefixed[1].trim()

  // ★마지막 갈래에 날것을 싣지 않는다(2026-09-20, 조각 `ᵈʳᵛ-m²ᵇ¹ᵃ`)★ 위 분기는 전부 **서버에 닿은**
  // 실패만 본다 — `detail` 도 상태코드도 없는 갈래가 여기로 떨어진다. 인터넷이
  // 끊겼거나 서버가 TCP 를 안 받으면 `timedFetch`(`src/api/backend.ts`)가
  // Chromium 의 `TypeError: Failed to fetch` 를 **그대로** 올리므로, 고객은
  // 「등록 실패: Failed to fetch」라는 영어를 읽었다. 폰은 조각 ⓜ-1ᵇ⁗ 이
  // 같은 자리를 이미 고쳤는데(`Network request failed`) PC 사본만 남아 있었다.
  // ★규칙을 베끼지 않는다★ 판정도 문장도 `apiErrorText` 한 벌뿐이다.
  return apiErrorText(err, '요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
}

/**
 * 등록 **전** 종목 대조(`POST /api/strategies/scheduled/check-symbol`)가
 * 실패했을 때 고객에게 할 말.
 *
 * ★지어낸 문제가 아니다★ PC 등록 폼(`ScheduledStrategyPanel.tsx`)의 대조 결과 줄은
 * `(symChecking || symCheck)` 로 게이트되어 있었고, 조회가 실패하면 `symCheck` 가
 * `null` 이 되어 **줄이 통째로 사라졌다.** 「종목 확인 중…」이 떴다가 아무 말 없이
 * 없어지므로, 고객 화면은 *아직 두 글자를 안 쳤을 때* 와 한 픽셀도 다르지 않다 —
 * 대조를 했는지조차 알 수 없다. 그 사이 `catch` 는 예외를 **인자로 받지도 않아**
 * `${path} → ${status}: ${body}`(`api/backend.ts` `apiFetch`) ·
 * `서버가 20초 안에 응답하지 않았습니다. …` · `서버가 응답하지 않습니다(110초 대기). …`
 * (`timedFetch`) · `Failed to fetch` 가 전부 버려졌다.
 *
 * ★단정하지 않는다★ 화면 주석이 못박은 원칙(통과했다고 말하면 거짓이고, 막으면
 * 서버 장애가 곧 등록 장애가 된다)은 그대로다. 여기서 더하는 것은 **모른다는 사실과
 * 그 사유** 뿐이고, 등록 버튼·`ok` 판정·`⚠ reason` 상자는 한 줄도 건드리지 않는다.
 *
 * ★새 어휘를 만들지 않는다★ 사유 문장은 같은 화면이 이미 쓰는
 * `strategySubmitFailNote()` 한 벌 그대로다(401 → 로그인 안내, `detail` 추출,
 * `API Error: 4xx — ` 접두사 제거).
 *
 * ★폰과 한 벌이다★ 문장·라우트 한 줄이 폰
 * (`alpha-mobile/src/lib/strategySubmitFail.ts` — 조각 ㊳¹³ᶠ³)과 **글자까지 같다.**
 * 같은 전략을 두 기기로 등록하는 고객이 다른 말을 읽으면 안 된다. 한쪽을 고치면
 * 다른 쪽도 같이 고쳐라.
 */
export const SCHEDULED_SYMBOL_CHECK_ROUTE =
  '요청: 종목 대조 /api/strategies/scheduled/check-symbol'

/** 실패 갈래 첫 줄 — **통과도 거절도 아니라는 사실**만 말한다(§178). */
export const SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD =
  '종목을 대조하지 못했습니다 — 통과도, 거절도 아닙니다. 이대로 등록할 수 있지만 등록이 같은 이유로 거절될 수 있습니다.'

export function scheduledSymbolCheckFailNote(err: unknown): string {
  return [
    SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD,
    strategySubmitFailNote(err),
    SCHEDULED_SYMBOL_CHECK_ROUTE,
  ].join('\n')
}
