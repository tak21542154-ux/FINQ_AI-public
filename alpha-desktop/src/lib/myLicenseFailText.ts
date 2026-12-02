// 「🔑 내 라이선스」 창이 라이선스를 못 읽은 회에 **무슨 말을 할까** (2026-09-23, 조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★ `api/backend.ts` 의 `fetchMyLicense` 가
// `catch { return null }` 로 사유를 통째로 삼켰고, 창은 `null` 이면 갈래를 가리지 않고
// 늘 「라이선스 정보를 불러오지 못했습니다. **잠시 후 다시 열어 주세요.**」 한 줄만
// 띄웠다(`MyLicenseModal.tsx` — `loaded && !head`). 이 라우트는 로그인이 필요해
// 401(세션 만료) 갈래가 실제로 오는데, 그때 저 말은 **고객을 틀린 길로 보낸다** —
// 창을 몇 번 다시 열어도 풀리지 않고, 할 일은 다시 로그인하는 것이다(§178).
//
// ★새 어휘를 짓지 않는다★ 사유를 뽑는 것(`lib/apiErrorText`)도, 사유가 없을 때 쓸
// 문장(아래 상수 — 화면이 여태 쓰던 **그 글자 그대로**)도 이미 있다. 이 파일이 더하는
// 것은 **고르는 규칙** 하나뿐이다. `lib/aiScanLoadState.ts` 의 `aiScanFailHint` 와 같은 짜임이다.
import { apiErrorText, isNetworkFailMessage } from './apiErrorText'

/** 사유를 모르는 회에 할 말 — 종전 화면 문구 **그대로**다. 시험이 이 전문을 못 박는다. */
export const MY_LICENSE_FAIL_NO_REASON =
  '라이선스 정보를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.'

/** 사유를 아는 회의 머리말. 뒤에 서버가 준 말을 잇는다. */
export const MY_LICENSE_FAIL_HEAD = '라이선스 정보를 불러오지 못했습니다'

/** 사유가 비었을 때 `apiErrorText` 에 넘기는 자리표시자 — 커뮤니티 쪽과 같은 말이다. */
const NO_REASON = '알 수 없는 오류'

/**
 * 라이선스 조회 실패 → 창에 실을 한 문장.
 *
 * ⑴ 던져진 것이 없다(토큰이 없거나 2xx 로 빈 본문) → 종전 문구. 잰 것이 없으므로
 *    없는 사유를 지어내지 않는다.
 * ⑵ 서버에 **닿지도 못했다**(`Failed to fetch` 꼴) → 종전 문구. 이 갈래에서는
 *    「잠시 후 다시」가 참이고, 여기서 다른 말을 지으면 어휘가 두 벌이 된다.
 * ⑶ 서버가 답했다 → **서버가 준 그 문장**. 401·403 의 한국어화는 `apiErrorText` 몫이다.
 */
export function myLicenseFailText(err?: unknown): string {
  if (err === undefined || err === null) return MY_LICENSE_FAIL_NO_REASON
  const anyErr = err as { message?: unknown }
  const msg = String((typeof anyErr === 'object' ? anyErr.message : err) ?? '').trim()
  if (!msg || isNetworkFailMessage(msg)) return MY_LICENSE_FAIL_NO_REASON
  const reason = apiErrorText(err, NO_REASON)
  if (!reason.trim()) return MY_LICENSE_FAIL_NO_REASON
  return `${MY_LICENSE_FAIL_HEAD}: ${reason}`
}
