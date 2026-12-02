/**
 * PC 'AI 포착종목' 스트립의 '값이 없다' 갈래.
 *
 * 왜 필요한가(2026-09-02 실측, `AIRecommendations.tsx` 수정 전 소스):
 * `fetchAIScan()` 은 세 경우에 모두 `null` 을 준다(`api/backend.ts`) —
 *   · `timedFetch` 가 던졌다(백엔드에 못 닿았다)
 *   · `!res.ok`(4xx/5xx)
 *   · 본문 파싱 실패
 * 그런데 화면은 `if (r?.items)` 로 그 `null` 을 삼키고 `setLoading(false)` 만 했다.
 * 그러면 렌더가 `!loading && shownItems.length === 0` 가지로 떨어져
 *   「이 코인 계좌에 맞는 포착 후보가 아직 없습니다.」
 * 를 찍는다 — **스캔이 돌아서 0건이 나왔다는 말**이다. 실제로는 스캔 결과를
 * 받아 본 적이 없다(§178). 고객은 스캐너가 정상인 줄 알고 기다린다.
 *
 * 갱신 실패도 같은 자리에서 갈라야 한다. 한 번 받아 둔 뒤 1분 폴링이 실패하면
 * 종전 코드는 옛 목록과 옛 시각을 그대로 두고 아무 말도 하지 않았다 —
 * 낡은 값을 보여 주는 것 자체는 빈 화면보다 낫지만(`ProfitTrendChart` 와 같은
 * 판단), **낡았다는 사실을 말하지 않는 것**은 다른 문제다.
 *
 * ── 왜 사유를 받게 됐나 (2026-09-23, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ`) ─────────────────────
 * 위 세 갈래를 하나로 접은 대가로, 이 파일은 **서버가 답한 회**에도
 * 「백엔드에 연결하지 못했습니다. 연결을 확인해주세요.」라고 말했다. 백엔드는
 * 스캐너가 터지면 `503 {"detail":"신호 스캐너 데이터 연결 안 됨"}` 으로 **제 말을**
 * **보낸다**(`app/api/routes/ai.py:148`). 서버에 닿았는데 「연결을 확인해주세요」는
 * 거짓이고, 고객이 할 일도 다르다(자기 인터넷이 아니라 기다리는 것이다).
 * 그래서 `fetchAIScan` 이 `onError` 로 사유를 올려 주고, 여기서 **사유가 있을 때만**
 * 그 문장으로 갈아 끼운다. 닿지 못한 회는 종전 문구 그대로다.
 */
import { apiErrorText, isNetworkFailMessage } from './apiErrorText'

export type AiScanLoad =
  /** 아직 첫 응답을 기다리는 중 — 화면은 자리를 차지하지 않는다 */
  | { kind: 'loading' }
  /** 응답을 받았다. 목록이 비어 있으면 그건 스캔 결과가 0건이라는 뜻이다 */
  | { kind: 'ok' }
  /** 한 번도 응답을 못 받았다 — '후보 없음' 이라고 말하면 안 된다 */
  | { kind: 'unreachable'; note: string; hint: string }
  /**
   * 받아 둔 목록은 있는데 갱신이 실패했다 — 목록은 두되 낡았다고 말한다.
   * `hint` 는 **사유를 실제로 받은 회에만** 채워진다. 못 받았으면 빈 문자열이고,
   * 그때 화면은 종전 문장 한 줄만 말한다(§178 — 없는 사유를 지어내지 않는다).
   */
  | { kind: 'stale'; note: string; hint: string }

/** 사유를 못 받은 회에 할 말 — 시장개요·등락상위(`moversEmptyState`)와 **같은 어휘**다. */
export const AI_SCAN_UNREACHABLE_HINT = '서버에 연결하지 못했습니다. 연결을 확인해주세요.'

/**
 * 마지막 실패에 **무슨 말을 실을까**.
 *
 * ★새 어휘를 짓지 않는다(§178)★ 사유를 뽑는 것도, 없을 때 쓸 말도 이미 한 벌이 있다
 * (`lib/apiErrorText` · 위 상수). 이 함수가 더하는 것은 **고르는 규칙** 하나뿐이다.
 *
 * ⑴ 사유 자체가 없다(`fetchAIScan` 이 `onError` 없이 불렸다) → 종전 문구.
 * ⑵ 서버에 **닿지도 못했다**(`Failed to fetch` 꼴) → 종전 문구. 이 갈래에서는
 *    종전 문장이 참이고, 여기서 다른 말을 지으면 등락상위와 어휘가 갈린다.
 * ⑶ 서버가 답했다 → **서버가 준 그 문장**. 401·403 의 한국어화까지 `apiErrorText`
 *    가 이미 한 벌로 정해 두었다.
 */
function failMessage(err: unknown): string {
  const anyErr = err as { message?: unknown }
  return String((typeof anyErr === 'object' ? anyErr.message : err) ?? '').trim()
}

export function aiScanFailHint(err?: unknown): string {
  if (err === undefined || err === null) return AI_SCAN_UNREACHABLE_HINT
  const msg = failMessage(err)
  if (!msg || isNetworkFailMessage(msg)) return AI_SCAN_UNREACHABLE_HINT
  return apiErrorText(err, AI_SCAN_UNREACHABLE_HINT)
}

/**
 * 「낡았다」 배지 툴팁에 **덧붙일 사유**.
 *
 * `unreachable` 과 규칙이 **한 가지만** 다르다 — 사유를 못 받은 회에 종전 문구
 * (`AI_SCAN_UNREACHABLE_HINT`)로 떨어지지 **않는다.** `unreachable` 에서는 그 문장이
 * 화면이 여태 쓰던 말이지만, `stale` 의 종전 문장은 원인을 한 글자도 말하지 않았다.
 * 거기에 「백엔드에 연결하지 못했습니다」를 채우면 **우리가 모르는 것을 단정하는 것**
 * 이다(2xx 인데 형식이 다른 회도 여기로 온다). 그래서 빈 문자열을 준다.
 *
 * 사유가 있는 회는 `aiScanFailHint` 그대로다 — 닿지 못한 회의 한국어도, 서버가 준
 * 문장도, 401·403 의 한국어화도 이미 한 벌이 정해 두었다(새 어휘 0줄).
 */
export function aiScanStaleHint(err?: unknown): string {
  if (err === undefined || err === null) return ''
  if (!failMessage(err)) return ''
  return aiScanFailHint(err)
}

/**
 * @param pending    조회가 아직 도는 중인가
 * @param everLoaded 한 번이라도 스캔 응답을 받아 화면에 그렸는가
 * @param lastFailed 마지막 조회가 `null` 로 끝났는가
 * @param failErr    그 실패가 던진 것(있으면). 없으면 종전 문구를 쓴다 — 지어내지 않는다.
 *
 * 판정 순서에 뜻이 있다 — `everLoaded` 가 `lastFailed` 보다 앞선다.
 * 이미 받아 둔 것이 있으면 실패했다고 화면을 비우지 않는다.
 */
export function aiScanLoadView(
  pending: boolean,
  everLoaded: boolean,
  lastFailed: boolean,
  failErr?: unknown,
): AiScanLoad {
  if (!everLoaded) {
    // ★`lastFailed` 가 `pending` 보다 앞선다★ [다시 시도] 를 누른 동안 사유 카드가
    //   사라졌다 다시 나타나면 고객은 눌렀는지조차 알 수 없다. 카드는 그대로 두고
    //   버튼 문구만 화면이 바꾼다.
    if (lastFailed) {
      return {
        kind: 'unreachable',
        note: 'AI 포착 결과를 불러오지 못했습니다.',
        hint: aiScanFailHint(failErr),
      }
    }
    if (pending) return { kind: 'loading' }
    // 여기까지 오면 조회가 끝났는데 실패도 아니고 받은 적도 없다는 뜻이다.
    // 화면 코드상 나올 수 없는 조합이지만, 나오더라도 없는 장애를 말하지 않는다.
    return { kind: 'ok' }
  }
  if (lastFailed) {
    return {
      kind: 'stale',
      note: '갱신하지 못했습니다 — 아래는 마지막으로 받은 목록입니다.',
      hint: aiScanStaleHint(failErr),
    }
  }
  return { kind: 'ok' }
}
