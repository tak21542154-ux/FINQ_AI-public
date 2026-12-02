/**
 * '내 기록'(`MyLogsPanel`) — 접속 로그·매매 로그 조회 실패의 갈래.
 *
 * 왜 필요한가(2026-08-28 실측, 수정 전 `MyLogsPanel.tsx:50~57`·`:153~159`·`:260~265`):
 * 두 탭 모두 `catch` 에서 `isSilentEmptyError(e)` 가 참이면 **오류를 지우고**
 * `items: []`·`error: ''` 로 만들었다. 그러면 화면은 빈 상태 문구를 냈다 —
 *   접속 탭: 「접속 기록이 없습니다」
 *   매매 탭: 「매매 로그가 없습니다 / 선택한 기간·조건에 시스템 트레이딩 기록이 없습니다」
 * 그런데 그 갈래에 들어오는 것은 **404(엔드포인트 없음)와 네트워크 실패**다.
 * 둘 다 '조회를 못 했다' 이지 **'기록이 없다' 가 아니다**(§178 — 확인하지 않은
 * 사실을 확인한 것처럼 말한 것).
 *
 * ★두 화면 다 그 거짓말의 대가가 크다★
 *  · 접속 로그는 **보안 화면**이다. 고객이 '내 계정에 누가 들어왔나' 를 보러 와서
 *    「접속 기록이 없습니다」를 읽으면 무단 접속을 못 보고 창을 닫는다.
 *  · 매매 로그는 **체결 사실**이다. 「기록이 없습니다」는 '내 전략이 안 돌았다' 로
 *    읽힌다 — 실제로는 서버에 못 물어본 것뿐인데 고객이 전략을 껐다 켜거나
 *    수동으로 같은 주문을 또 낸다.
 *
 * ★'미배포라 조용히' 라는 전제는 이미 낡았다★ 두 라우터 모두 백엔드에 실재한다
 * (`alpha-backend/app/api/routes/access_logs.py:26` `/api/access-logs`,
 *  `alpha-backend/app/api/routes/trade_logs.py:21` `/api/trade-logs`).
 * 그러므로 지금 404 가 뜬다면 그것은 '아직 안 만들었다' 가 아니라
 * **고객이 붙은 서버가 낡았다**는 운영 사실이고, 그것도 말해 줘야 고칠 수 있다.
 *
 * 이 모듈은 실패를 **없애지 않고 갈라 주기만** 한다. 새 플래그를 만들지 않고
 * 던져진 오류 메시지만 읽는다(`apiFetch` 가 `"path → 404: {json}"` 형태로 던진다).
 */

import { apiErrorText, NETWORK_FAIL_CAUSE, NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText'

/** 조회 실패의 갈래. 어느 것도 '기록이 없다' 를 뜻하지 않는다. */
export type LogsFailureKind =
  /** 서버에 닿지 못했다 — 오프라인·백엔드 다운·DNS 실패 */
  | 'offline'
  /** 서버에는 닿았는데 그 경로가 없다(404) — 고객이 붙은 서버가 낡았다 */
  | 'unavailable'
  /** 그 외(401/403/500 …) — 서버가 준 사유를 그대로 보여 준다 */
  | 'error'

export type LogsFailure = {
  kind: LogsFailureKind
  /** 큰 글씨 — 무엇이 일어났는지. **'없다' 고 말하지 않는다.** */
  title: string
  /** 작은 글씨 — 고객이 다음에 할 일 */
  hint: string
  /** 서버/런타임이 준 원문(있을 때만). 화면 맨 아래 회색 글씨. */
  detail: string
}

/** 사유를 한 마디도 못 얻었을 때 쓸 말. `lib/backendOrderFailText.ts:167` 과 같은 문장이다. */
const NO_REASON = '서버가 사유를 주지 않았습니다'

/**
 * `apiFetch` 오류 메시지(`"path → 404: {json}"`)에서 서버 detail 을 정직하게 뽑는다.
 * 뽑을 것이 없으면 사유 없음 + 상태코드만 남긴다 — 지어내지 않는다.
 *
 * ★2026-09-02(㋕ᶠ¹⁶) — 예전에는 뽑지 못하면 `return raw` 였다★ 그래서 본문이
 * `{"detail":"..."}` 가 아닌 순간 고객이 `MyLogsPanel:411` 회색 줄에서
 *   `/api/trade-logs → 502: <html><head><title>502 Bad Gateway...`
 * 를 읽었다. Render 프록시의 502/503 은 평문·HTML 이고 422 는 `detail` 이 배열이라
 * 둘 다 이 갈래로 떨어진다. 상태코드는 버리지 않는다 — 문의가 오면 그 숫자가 단서다.
 *
 * ★분기하는 자리는 건드리지 않는다★ 아래 `classifyLogsFailure` 의 오프라인/404 판정은
 * 이 함수가 아니라 `e.message` 원문을 따로 읽는다.
 */
export function logsErrorDetail(e: unknown): string {
  return apiErrorText(e, NO_REASON)
}

/** 브라우저·Electron 런타임이 내는 '서버에 못 닿았다' 문구들. */
const OFFLINE_MARKERS = [
  'failed to fetch',      // Chromium
  'networkerror',         // Firefox
  'load failed',          // WebKit
  'err_connection',       // Electron/Chromium 하위 코드
  'econnrefused',
  'enotfound',
  'aborted',              // 요청이 끊겼다 — 응답을 못 받은 것은 같다
]

/**
 * 목적격 조사 — 받침이 있으면 '을', 없으면 '를'.
 * ('접속 기록'→기록을 / '매매 로그'→로그를. 한글이 아니면 '를' 로 둔다.)
 */
function objectParticle(label: string): string {
  const last = label.trim().slice(-1)
  const code = last.charCodeAt(0)
  if (code < 0xac00 || code > 0xd7a3) return '를'
  return (code - 0xac00) % 28 === 0 ? '를' : '을'
}

/**
 * 던져진 오류를 갈래로 나눈다.
 *
 * ★어느 갈래도 빈 상태로 접지 않는다★ 이 함수는 항상 실패를 돌려준다.
 * '기록이 없다' 는 **서버가 200 으로 0건을 준 경우에만** 화면이 말할 수 있다.
 */
export function classifyLogsFailure(e: unknown, label: string): LogsFailure {
  const detail = logsErrorDetail(e)
  const raw = (e instanceof Error ? e.message : String(e)).toLowerCase()
  const obj = `${label}${objectParticle(label)}`

  if (OFFLINE_MARKERS.some((m) => raw.includes(m))) {
    return {
      kind: 'offline',
      title: `${obj} 불러오지 못했습니다`,
      // ★고객 탓으로 단정하지 않는다(2026-09-20 · 조각 ᵈʳᵛ-g⁶ · §178)★ 종전 꼬리는
      //   「인터넷 연결을 확인한 뒤 다시 시도해 주세요」였다. 이 갈래(`OFFLINE_MARKERS`)가
      //   아는 것은 「서버까지 가지 못했다」 하나뿐인데, 그 말은 **백엔드가 내려간 날**
      //   보안 화면(접속 기록)을 보러 온 고객에게 제 공유기를 붙잡게 한다.
      //   까닭·권유 둘 다 제품이 이미 쓰는 한 벌이다(`apiErrorText`) — 새 어휘 0줄.
      hint: `서버에 연결하지 못했습니다. 기록이 없다는 뜻이 아닙니다. ${NETWORK_FAIL_CAUSE}. ${NETWORK_FAIL_RETRY_ADVICE}`,
      detail,
    }
  }

  // "→ 404" 는 apiFetch 형식, "404" 단독은 다른 경로에서 온 것까지 받는다.
  if (raw.includes('→ 404') || /\b404\b/.test(raw)) {
    return {
      kind: 'unavailable',
      title: `이 서버에서는 ${obj} 조회할 수 없습니다`,
      hint: '서버에 조회 경로가 없습니다(404). 기록이 없다는 뜻이 아닙니다. 앱을 최신 버전으로 업데이트하거나 잠시 뒤 다시 시도해 주세요.',
      detail,
    }
  }

  return {
    kind: 'error',
    title: `${obj} 불러오지 못했습니다`,
    hint: '서버가 아래 사유로 조회를 거절했습니다. 기록이 없다는 뜻이 아닙니다.',
    detail,
  }
}
