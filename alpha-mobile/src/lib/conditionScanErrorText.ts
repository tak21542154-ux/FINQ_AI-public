// 조건검색 화면의 실패 → 고객이 읽을 문장 (2026-09-07, 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ′¹ᵃ²)
//
// ★지어낸 문제가 아니다★ 이 화면(`app/condition-search.tsx`)은 실패를 상태코드
// **부분 일치**로만 갈라, 서버가 보낸 사유를 **읽지도 않고** 제 문장 한 줄로 덮고
// 있었다. 그런데 사유는 폰까지 오고 있다 — `src/api/client.ts` 가 본문 `detail` 을
// 파싱해 `API Error: <status> — <사유>` 로 던진다(그 자리 주석이 「사유를 버리지
// 않는다(§178)」라고 적어 뒀다). 즉 **오는 것을 화면이 버렸다.**
//
// 잃은 것이 구체적이다 —
//  · 503: 백엔드가 갈래(제한 시간 / 연결 / 알 수 없음)를 갈라 보내고 「조건식 검증은
//    통과했습니다」까지 적어 준다. 폰은 그걸 버리고 한 줄로 뭉갰다. 그래서 폰 고객만
//    「내 조건식 탓인지」를 못 들었다(PC 는 `apiErrorText` 로 그대로 싣는다).
//  · 400: 서버가 「조건식 '○○' 에 규칙이 없습니다」처럼 **고객이 넣은 값을 짚어** 준다.
//    폰은 「서버 검증을 통과하지 못했습니다」로 뭉개, 어느 칸을 고쳐야 하는지 지웠다.
//
// ★`apiErrorText` 를 대신하지 않는다★ 그 함수(27개 파일이 쓴다)는 **0줄도 안 바꾼다.**
// 여기는 그 위에 이 화면만의 것 둘을 얹는다 — ⑴ 사유가 없을 때(상태코드만 온 갈래)
// 할 말을 코드별로 정한다, ⑵ 인증 갈래는 「로그인이 필요합니다」로 보낸다.
import { apiErrorText } from './apiErrorText'

/** `API Error: <status>` · `API Error: <status> — <사유>` 두 형태만 본다.
 *
 * ★`includes` 로 세지 않는다★ 종전 판정은 메시지 어디에든 '503' 이 있으면 503 이라
 * 했다. 이제 사유가 함께 오므로 **사유 문장에 든 숫자**가 상태코드로 오인될 수 있다
 * (예: 사유에 '404' 가 섞인 400 응답). 접두사에서만 읽는다. */
const API_ERROR = /^API Error:\s*(\d{3})\s*(?:—\s*([\s\S]+))?$/

/**
 * 서버가 사유를 **안 줬을 때만** 쓰는 말. 상태코드가 뜻하는 것만 적는다(§178).
 * 사유가 왔으면 이 표는 쓰지 않는다 — 서버가 더 많이 안다.
 */
const SCAN_STATUS_ONLY_TEXT: Record<string, string> = {
  '503': '조건검색에 필요한 시세(일봉)를 서버가 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
  '404': '조건식을 찾을 수 없습니다. 목록을 새로고침해 주세요.',
  '400': '조건식이 서버 검증을 통과하지 못했습니다.',
}

/**
 * 같은 규칙을 **조건식 편집기**(`src/ui/ConditionEditorModal.tsx` — 저장·삭제)에도 쓴다.
 *
 * ★지어낸 문제가 아니다(2026-09-20 · 소스로 셌다)★ 그 화면은 **제 판정 한 벌**을
 * 따로 들고 있었고(`humanError`), 상태코드를 `msg.includes('400')` 로 **부분 일치**시켜
 * **서버가 준 사유를 읽기도 전에** 제 문장으로 덮었다. 그래서 백엔드
 * `condition_engine.validate_rules` 가 「규칙 #2: 지원하지 않는 지표 'xyz'」 처럼
 * **몇 번째 규칙의 무엇이 틀렸는지** 짚어 줘도 고객은 그것을 못 읽었다 — 이 파일
 * 머리말이 적어 둔 바로 그 손실이 편집기에만 남아 있었다.
 *
 * ★표를 따로 두는 이유★ 위 스캔 표의 503 문장(「조건검색에 필요한 시세(일봉)를 …」)은
 * **스캔에만 참**이다. 저장·삭제가 503 으로 막힌 날 그 말을 하면 거짓이라, 편집기 표는
 * 그 칸을 비워 두고 `apiErrorText` 규칙(`fallback (503)`)에 맡긴다.
 *
 * ★새 어휘를 0줄 짓지 않았다★ 아래 두 문장은 편집기가 **원래 쓰던 그 말** 그대로다.
 */
const EDITOR_STATUS_ONLY_TEXT: Record<string, string> = {
  '404': '조건식을 찾을 수 없습니다. 목록을 새로고침해 주세요.',
  '400': '조건식이 서버 검증을 통과하지 못했습니다. 지표·연산자·값을 확인해 주세요.',
}

/** 로그인이 풀린 갈래. `client.ts` 는 401 을 `인증 만료` 로만 던지고 상태코드를 안 싣는다. */
const AUTH_EXPIRED = '인증 만료'

/** 로그인이 풀린 갈래에 할 말. 이 파일이 원래 쓰던 문장 그대로다(새 어휘 0줄). */
const LOGIN_REQUIRED = '로그인이 필요합니다.'

/** 던져진 값에서 메시지 한 줄을 꺼낸다. 규칙을 두 벌로 두지 않으려고 뽑아 둔다. */
function errMessage(err: unknown): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  return String(raw ?? '').trim()
}

/**
 * 실패 → 조건검색 화면이 할 말.
 *
 * ① 인증이 풀린 갈래(`인증 만료` · 401)는 「로그인이 필요합니다」.
 *    ★`includes('인증')` 으로 잡지 않는다★ 서버 사유에 '인증' 이 섞였다는 이유로
 *    로그인하라고 하면 거짓 안내다 — 이 갈래인 것을 아는 두 꼴만 본다.
 * ② 서버가 사유를 줬으면 **그 문장 그대로.** 우리가 덧붙일 말이 없다.
 * ③ 사유 없이 상태코드만 왔으면 위 표의 문장. 표에 없는 코드는 `apiErrorText` 규칙
 *    (`fallback (코드)`)을 그대로 따른다 — 코드는 고객이 문의할 때 유일한 단서다.
 * ④ 서버에 닿지도 못한 갈래·그 밖의 말은 `apiErrorText` 한 벌에 맡긴다.
 */
function conditionErrorText(
  err: unknown,
  fallback: string,
  statusOnly: Record<string, string>,
): string {
  const msg = errMessage(err)

  if (msg === AUTH_EXPIRED) return LOGIN_REQUIRED

  const m = API_ERROR.exec(msg)
  if (m) {
    const status = m[1]
    const reason = (m[2] ?? '').trim()
    if (status === '401') return LOGIN_REQUIRED
    if (reason) return reason
    const known = statusOnly[status]
    if (known) return known
  }

  return apiErrorText(err, fallback)
}

export function conditionScanErrorText(err: unknown, fallback: string): string {
  return conditionErrorText(err, fallback, SCAN_STATUS_ONLY_TEXT)
}

/**
 * 실패 → 조건식 **편집기**(저장·삭제)가 할 말. 판정은 위 한 벌 그대로다 —
 * 사유가 왔으면 그 문장, 없으면 편집기 표, 그 밖은 `apiErrorText`.
 */
export function conditionEditorErrorText(err: unknown, fallback: string): string {
  return conditionErrorText(err, fallback, EDITOR_STATUS_ONLY_TEXT)
}

/* ── '내 보유종목' 스캔이 **보내지지도 못한** 회 ─────────────────────────────
   (2026-09-22, 조각 ᵈʳᵛ-h⁴ᵇ — `ᵈʳᵛ-h⁴` 가 시킨 「사유를 싣지 않는 다른 낱말」 전수에서 났다)

   ★지어낸 문제가 아니다 — 소스로 셌다★ `app/condition-search.tsx` 는 '내 보유종목'
   스캔을 **실행 직전에 보유를 다시 읽고** 보낸다. 모의·실계좌 두 원본이 **둘 다**
   실패하면 스캔을 아예 안 보내고 한 줄을 세우는데, 그 줄이

       「보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다. 잠시 후 다시 시도해 주세요.」

   로 **늘 같았다.** 그런데 사유는 그 자리에 이미 와 있다 — 같은 함수가 바로 윗줄에서
   `humanError(paperRes.reason, …)` 로 문장을 만들어 칩 아래에 적고 있다. 즉 화면 아래는
   「로그인이 필요합니다.」라고 말하는데 결과 상자는 「잠시 후 다시 시도해 주세요.」라고
   해서, **한 화면의 위아래가 서로 다른 할 일을 시켰다**(`ᵈʳᵛ-g⁵` 가 고친 그 병).

   ★새 어휘를 0줄 짓는다★ 사유를 한 마디도 못 얻은 회에는 **종전 문장을 글자 하나**
   **안 바꾼다**(아래 시험이 그 전문을 못 박는다). 사유를 아는 회에만 그 말을 잇는다.

   ★상태코드 표를 쓰지 않는다★ 여기서 실패한 것은 **보유 조회**이지 스캔이 아니다.
   `SCAN_STATUS_ONLY_TEXT` 의 503 문장(「조건검색에 필요한 시세(일봉)를 …」)을 여기에
   쓰면 거짓이라, 이 갈래는 **서버가 제 말로 준 사유와 로그인 갈래만** 싣는다. */

/** 사유를 한 마디도 못 얻은 회의 말. ★종전 문장 그대로다★ */
export const HOLDINGS_SCAN_BLOCKED_NO_REASON =
  '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다. 잠시 후 다시 시도해 주세요.'

const HOLDINGS_SCAN_BLOCKED_LEAD = '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다'

/** 이 실패에서 **아는 사유**만 꺼낸다. 모르면 `''` — 지어내지 않는다(§178). */
function knownFailReason(err: unknown): string {
  const msg = errMessage(err)
  if (!msg) return ''
  if (msg === AUTH_EXPIRED) return LOGIN_REQUIRED

  const m = API_ERROR.exec(msg)
  if (!m) return ''
  if (m[1] === '401') return LOGIN_REQUIRED
  return (m[2] ?? '').trim()
}

/**
 * 모의·실계좌 보유를 **둘 다** 못 읽어 스캔을 보내지 않은 회에 결과 상자가 할 말.
 *
 * 두 실패를 다 본다 — 한쪽만 사유를 들고 오는 회가 있다(모의는 닿지도 못했는데
 * 계좌 쪽은 서버가 401 로 거절한 회 따위). **먼저 아는 쪽**의 사유를 싣는다.
 */
export function holdingsScanBlockedNote(paperErr: unknown, liveErr: unknown): string {
  const reason = knownFailReason(paperErr) || knownFailReason(liveErr)
  return reason ? `${HOLDINGS_SCAN_BLOCKED_LEAD} — ${reason}` : HOLDINGS_SCAN_BLOCKED_NO_REASON
}
