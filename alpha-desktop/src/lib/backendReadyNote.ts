/**
 * 로그인 화면이 **누르기 전에** 서버 상태를 말할 수 있게 하는 한 벌
 * (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵).
 *
 * ★지어낸 문제가 아니다 — 운영에서 실측했고 소스로 셌다(추측 0건)★
 *
 * 2026-09-22 16:00 부터 운영 DB(Neon)가 쿼터 초과로 죽어 있고, 그동안
 * `POST /api/auth/login` 은 계속 실패해 왔다(`BACKLOG.md` 맨 위 항목). 그런데
 * PC 로그인 화면은 그 이틀 내내 **아무 말도 하지 않았다.** 까닭을 셌다 ::
 *
 *   `Step1Login.tsx:34` → `checkBackendHealth()` → `GET /api/health`
 *   → `alpha-backend/app/api/routes/health.py:15` `health_simple()` ::
 *        return {"status": "ok", "timestamp": ...}
 *
 * 즉 그 라우트는 **DB 를 한 번도 안 찌르고 늘 `ok`** 를 낸다. 화면은 `res.ok`(=200)
 * 하나만 보므로 DB 가 죽어 있어도 `backendOnline === true` 다 — 빨간 줄이 설 수가
 * 없다. 고객은 아이디·비밀번호를 치고 기다린 **뒤에야** 실패를 만나고, 그 회의
 * 화면 문구는 「로그인 실패: …」라 **제 비밀번호를 의심한다.**
 *
 * ★`/health`(루트)의 `db` 칸은 못 쓴다 — 낡을 수 있다★ `main.py:730` 의 `db_ready`
 * 는 **기동 때 한 번** 정해지고(`:209~219`) 그 뒤로 갱신되는 자리가 0곳이다
 * (`git grep db_ready`). 그래서 ⒜ 뜬 뒤에 DB 가 죽으면 계속 `ok` 라 하고
 * ⒝ 죽은 채로 떴다가 DB 가 살아나면 재배포 전까지 계속 `error` 라 한다.
 * ⒝ 를 그대로 화면에 실으면 **들어올 수 있는 고객에게 「못 들어온다」고 말한다** —
 * 그것이 §178 이 금하는 쪽이다.
 *
 * ★그래서 «지금» 을 재는 자리를 쓴다★ `GET /api/health/ready`
 * (`health.py:33` `readiness()`)는 부를 때마다 `engine.connect()` + `SELECT 1` 을
 * 실제로 돌리고, 실패하면 `503` 과 `checks.database = "fail: <예외종류>"` 를 낸다.
 * 낡은 값이 아니다.
 *
 * ★모르는 회에는 한 글자도 안 말한다(§178)★
 * · 배포된 백엔드에 그 라우트가 없으면(404) — `unknown`. 화면은 아무것도 안 그린다.
 * · `ready:false` 인데 **DB 는 `ok`** 인 회(`ai_modules` 만 실패) — `unknown`.
 *   로그인은 DB 만 타므로 「로그인할 수 없다」고 말할 근거가 없다.
 * · 서버에 닿지도 못한 회는 이 함수가 아니라 **종전 `backendOnline === false`**
 *   갈래가 말한다(문구도 종전 그대로 `NETWORK_FAIL_REASON`). 두 벌로 두지 않는다.
 *
 * ★예외 원문은 한 글자도 안 내보낸다★ `/health` 의 `reason` 에는 Neon 접속 호스트·
 * IPv6 주소·요금제 문구가 통째로 들어 있다(실측). 이 파일은 `reason` 을 아예 안
 * 읽고, `checks.database` 도 **`ok` 인지 아닌지**만 본다.
 *
 * ★새 어휘를 0줄 짓지 않는다★ 아래 문장은 백엔드가 **이 상황에서 이미 고객에게
 * 보내는 말** 그대로다 — `alpha-backend/app/services/db_outage_text.py` 의
 * `_HEAD` + `upstream_error_text.DATA_AUTH_HINT`. 같은 사정을 화면마다 다르게
 * 말하면 둘 중 하나가 곧 거짓이 된다(`requestResend.noResendTimeoutText` 가 PC
 * 원문을 그대로 물고 있는 것과 같은 짜임). 아래 테스트가 글자까지 못 박는다.
 */

/** 로그인 화면이 알아야 하는 것 — 셋뿐이다. */
export type BackendReadyVerdict = 'ready' | 'db-down' | 'unknown'

/**
 * DB 가 답을 못 준 회에 고객이 읽을 말.
 *
 * ★백엔드 원문 한 벌★ `db_outage_text._HEAD` + `upstream_error_text.DATA_AUTH_HINT`.
 * 「연결하지 못했습니다」라고 하지 않는 까닭은 그쪽 주석에 있다 — 이 자리에서
 * 아는 것은 「끝까지 못 갔다」 하나다.
 */
export const BACKEND_DB_DOWN_NOTE =
  '서버가 데이터베이스 작업을 끝내지 못했습니다. ' +
  '고객님 설정 문제가 아닙니다. 잠시 후 다시 시도해 주시고, 계속되면 문의해 주세요.'

/** `checks.database` 가 「됐다」고 말하는 값인가. */
function databaseOk(checks: unknown): boolean | null {
  if (!checks || typeof checks !== 'object') return null
  const v = (checks as Record<string, unknown>).database
  if (typeof v !== 'string') return null
  return v.trim() === 'ok'
}

/**
 * `GET /api/health/ready` 의 답 → 로그인 화면이 할 말.
 *
 * @param status HTTP 상태코드. 닿지 못한 회에는 이 함수를 부르지 않는다.
 * @param body   파싱한 본문. 못 읽었으면 `null`.
 */
export function backendReadyVerdict(status: number, body: unknown): BackendReadyVerdict {
  // 그 라우트가 없는(=구버전) 백엔드. 모른다고 한다.
  if (status === 404 || status === 405) return 'unknown'

  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  const dbOk = databaseOk(b?.checks)

  // ★`ready` 플래그보다 `checks.database` 가 먼저다★ 로그인이 타는 것은 DB 하나다.
  //   서버가 200 을 줬어도 그 칸이 실패면 고객은 못 들어온다.
  if (dbOk === false) return 'db-down'

  // ★`ready` 는 **더 세게** 잡는다★ DB 칸만 보고 「들어올 수 있다」고 단정하지
  //   않는다 — 서버가 스스로 「준비됐다」고 말한 회에만 그렇게 적는다(§178).
  //   `unknown` 과 `ready` 는 화면에서 하는 일이 같으므로(아무 말도 안 한다) 이
  //   엄격함이 고객을 막지 않는다.
  if (dbOk === true && status === 200 && b?.ready === true) return 'ready'

  // 본문을 못 읽었거나 서버가 「준비됐다」고 말하지 않았다 — 무엇이 안 됐는지 모른다.
  return 'unknown'
}

/** 그 판정에 붙는 말. 말할 것이 없으면 `null` — 지어내지 않는다. */
export function backendReadyNote(verdict: BackendReadyVerdict): string | null {
  return verdict === 'db-down' ? BACKEND_DB_DOWN_NOTE : null
}
