/**
 * ★PC 창 맨 위가 «내 주문 한도가 체험판으로 걸려 있다»를 말한다 (2026-10-01)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ³` ㈓) ───────────────────────────────
 * 돈을 낸 고객의 등급이 `"paid"` 처럼 **한도표에 없는 낱말**로 적혀 있으면 서버는
 * 체험판 한도(종목당 50만원)를 걸고 실계좌 주문을 막는다. 그 사실이 적힌 자리는 ::
 *   ⑴ 주문 **거부 사유**(`7d52c115f`) — 막힌 **뒤에야** 읽는 자리
 *   ⑵ PC 「내 라이선스」(`4d55935d1`) — ★배지를 눌러 창을 열어야 닿는 자리★
 *   ⑶ 폰 「내 라이선스」(`c9c17885e`) · ⑷ 폰 홈 첫 화면(`7f753b542`)
 * 폰은 이제 앱을 켜면 바로 말한다. ★PC 는 여전히 창을 열어야 했다★ — 2026-10-01 에
 * 센 결과다(`grep -rn "unknown_grade" alpha-desktop/src` → `myLicenseView.ts` ·
 * `MyLicenseModal.tsx` 둘뿐). 그래서 PC 고객은 ⓐ 주문을 내고 ⓑ 막힌 뒤에 알았다.
 *
 * ── 왜 타이틀바인가 ────────────────────────────────────────────────────────
 * PC 에서 «고객이 찾아 들어가지 않아도 보는 자리» 는 창 맨 위 띠다 — 탭을 무엇으로
 * 바꾸든 `screen === 'main'` 내내 그려진다(`components/TitleBar.tsx`). 그리고 그 띠는
 * **이미** `GET /api/account/license` 를 1분마다 받아 손에 들고 있다(만료 배지).
 * ★새 조회 0건·새 라우트 0개★ — 그 응답에서 칸 하나를 더 읽을 뿐이다.
 *
 * ── §178 — 문장을 우리가 짓지 않는다 ───────────────────────────────────────
 * 판정과 전문(툴팁)은 **이미 있는 한 벌**(`myLicenseView.licenseUnknownGradeNote`)에서
 * 그대로 온다. 그 한 벌은 서버가 **주문 거부 사유에 쓰는 같은 문장**을 싣는다
 * (`order_validator.unknown_grade_text`). 즉 거부 사유·PC 「내 라이선스」·폰 두 자리·
 * 이 띠가 **한 문장**을 말한다 — 상담이 갈라질 수 없다.
 * 서버가 문장을 안 주면(낡은 백엔드 · 표에 있는 일곱 등급) **아무것도 그리지 않는다.**
 *
 * ── ★한도를 올려 준다는 약속은 0글자다★ ──────────────────────────────────
 * `"paid"` 가 어느 등급의 한도인가는 실자금이 걸린 «사람이 정할 몫» 이라
 * `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹` 이 쥐고 있다. 이 파일이 하는 일은 **지금 걸려 있는 것을 찾아
 * 들어가지 않고 보이게** 하는 것뿐이고, 한도 값도 이 파일에 **0곳**이다.
 */
import { licenseUnknownGradeNote, type MyLicenseViewDto } from './myLicenseView'

/**
 * 띠에 적는 짧은 글자.
 *
 * ★새 낱말을 짓지 않았다★ 서버 `unknown_grade_text` 가 이미 쓰는 구절
 * (「… 체험판 한도가 적용된 상태입니다. …」)을 그대로 잘라 쓴다. 계약 시험이
 * `order_validator.py` 를 읽어 이 글자가 그 안에 있는 것을 견주므로, 서버 문구가
 * 바뀌는 날 시험이 먼저 빨강이 된다.
 */
export const TITLEBAR_UNKNOWN_GRADE_LABEL = '체험판 한도'

/** 눌렀을 때 읽는 곳 — 네 줄(종목당·일일·동시보유·일일손실)이 적힌 「내 라이선스」. */
const TITLEBAR_UNKNOWN_GRADE_CTA = '눌러서 주문 한도 보기'

export interface TitleBarGradeUnknownChip {
  /** 띠에 그대로 보이는 글자(짧다 — 창이 좁아도 밀려 나가지 않는다). */
  label: string
  /** 마우스를 올리면 읽는 전문 — ★서버가 준 문장 그대로★ + 어디로 가는지. */
  title: string
}

/**
 * 창 맨 위에 이 칩을 그릴지, 그린다면 무슨 말을 할지 정한다.
 *
 * 아무것도 그리지 않는 경우(전부 §178):
 *   · 응답이 없다(폴링이 한 번 실패한 회 — 띠는 지난 값을 그대로 둔다) · `ok:false`
 *   · 서버가 `order_limits` 를 안 준다(낡은 백엔드 = 모름)
 *   · `unknown_grade_note` 가 없다 = 제 등급의 한도를 그대로 받았다
 */
export function titleBarGradeUnknownChip(
  dto: MyLicenseViewDto | null | undefined,
): TitleBarGradeUnknownChip | null {
  if (!dto) return null
  if (dto.ok === false) return null

  const note = licenseUnknownGradeNote(dto)
  if (!note) return null

  return {
    label: TITLEBAR_UNKNOWN_GRADE_LABEL,
    title: `${note} — ${TITLEBAR_UNKNOWN_GRADE_CTA}`,
  }
}
