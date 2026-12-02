/**
 * ★홈 첫 화면이 «내 주문 한도가 체험판으로 걸려 있다»를 말한다 (2026-10-01)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ²`) ────────────────────────────────────
 * 돈을 낸 고객의 등급이 `"paid"` 처럼 **한도표에 없는 낱말**로 적혀 있으면 서버는
 * 체험판 한도(종목당 50만원)를 걸고 실계좌 주문을 막는다. 앞 세 조각이 고친 자리는
 *   ⑴ 주문 **거부 사유**(`7d52c115f`) — 막힌 **뒤에야** 읽는 자리
 *   ⑵ PC 「내 라이선스」(`4d55935d1`) — 창을 두 번 들어가야 닿는 자리
 *   ⑶ 폰 「내 라이선스」(`c9c17885e`) — ★설정 → 「내 라이선스 현황」 두 걸음★
 * 셋 다 **고객이 찾아 들어가야** 보이는 자리다. 앱을 켜서 처음 보는 홈에는 이 사실이
 * **0곳**이었다 — 그래서 돈을 낸 고객은 여전히 ⓐ 주문을 내고 ⓑ 막힌 뒤에 알았다.
 *
 * ★이 결함은 이 앱이 이미 적어 둔 것이다★ `lib/licenseExpiryBanner.ts` 머리말이
 * 바로 이 꼴을 근거로 생겼다 — 「어느 날 갑자기 **등급 한도에 막히고 나서야** 알게
 * 된다」. 그 배너는 «만료»만 말하고 «한도»는 말하지 않았다. 이 파일이 그 한 자리다.
 *
 * ── 새 조회 0건 ────────────────────────────────────────────────────────────
 * 홈은 이미 `GET /api/account/license` 를 받아 손에 들고 있다
 * (`app/(tabs)/index.tsx` — 만료 배너가 쓰는 그 응답). 요청을 늘리지 않는다.
 *
 * ── §178 — 문장을 우리가 짓지 않는다 ───────────────────────────────────────
 * 판정과 문장은 **이미 있는 한 벌**(`lib/myLicenseOrderLimits.licenseUnknownGradeNote`)
 * 에서 그대로 온다. 그 한 벌은 서버가 **주문 거부 사유에 쓰는 같은 문장**을 싣는다
 * (`order_validator.unknown_grade_text`). 즉 거부 사유·「내 라이선스」·홈 셋이
 * **한 문장**을 말한다 — 상담이 갈라질 수 없다.
 * 서버가 문장을 안 주면(낡은 백엔드 · 표에 있는 등급) 카드를 **그리지 않는다.**
 *
 * ── ★한도를 올려 준다는 약속은 0글자다★ ───────────────────────────────────
 * `"paid"` 가 어느 등급의 한도인가는 실자금이 걸린 «사람이 정할 몫» 이라
 * `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹` 이 쥐고 있다. 이 파일이 하는 일은 **지금 걸려 있는 것을 첫
 * 화면에서 보이게** 하는 것뿐이고, 한도 값도 이 파일에 **0곳**이다.
 */
import {
  licenseUnknownGradeNote,
  type LicenseOrderLimitsHolder,
} from './myLicenseOrderLimits';

/** `GET /api/account/license` 응답 중 이 규칙이 읽는 칸만. 전부 없을 수 있다. */
export interface HomeGradeUnknownDto {
  ok?: boolean;
  limits?: LicenseOrderLimitsHolder | null;
}

export interface HomeGradeUnknownNotice {
  /** 카드 머리 — ★서버 문장에 그대로 들어 있는 구절이다(시험이 견준다)★ */
  title: string;
  /** 서버가 준 문장 그대로 + 어디로 가는지. */
  sub: string;
}

/**
 * 카드 머리에 적을 구절.
 *
 * ★새 낱말을 짓지 않았다★ 서버 `unknown_grade_text` 가 이미 쓰는 **둘째 문장
 * 그대로**다. 계약 시험이 `order_validator.py` 를 읽어 이 글자가 그 안에 있는 것을
 * 견주므로, 서버 문구가 바뀌는 날 시험이 먼저 빨강이 된다.
 */
export const HOME_UNKNOWN_GRADE_TITLE = '체험판 한도가 적용된 상태입니다';

/** 눌렀을 때 가는 곳 — 네 줄(종목당·일일·동시보유·일일손실)이 적힌 그 화면. */
export const HOME_UNKNOWN_GRADE_ROUTE = '/my-license';

const HOME_UNKNOWN_GRADE_CTA = '눌러서 주문 한도 보기';

/**
 * 홈에 이 카드를 그릴지, 그린다면 무슨 말을 할지 정한다.
 *
 * 아무것도 그리지 않는 경우(전부 §178):
 *   · 응답이 없다(요청 실패 — 홈은 실패를 조용히 넘긴다) · `ok:false`
 *   · 서버가 `order_limits` 를 안 준다(낡은 백엔드 = 모름)
 *   · `unknown_grade_note` 가 없다 = 제 등급의 한도를 그대로 받았다
 */
export function homeGradeUnknownNotice(
  dto: HomeGradeUnknownDto | null | undefined,
): HomeGradeUnknownNotice | null {
  if (!dto) return null;
  if (dto.ok === false) return null;

  const note = licenseUnknownGradeNote(dto.limits);
  if (!note) return null;

  return {
    title: HOME_UNKNOWN_GRADE_TITLE,
    sub: `${note} · ${HOME_UNKNOWN_GRADE_CTA}`,
  };
}
