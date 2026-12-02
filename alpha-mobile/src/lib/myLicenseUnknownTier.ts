/**
 * ★폰 「내 라이선스」가 돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는다 (2026-10-01)★
 *
 * ── 왜 생겼나 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²` ㈒) ────────────────────────────────
 * 커밋 `fab6f9924` 는 **인스턴스 생성 거부 사유**에서, `12a166c08` 은 **PC 「내
 * 라이선스」**에서 「유료 등급 (스타터 이상) 으로 업그레이드하세요」를 없앴다.
 * ★폰만 그 말을 그대로 하고 있었다★ — `app/my-license.tsx` 는 `limits.mock_only`
 * 한 가지만 보고 `liveUpgradeHint`(「실계좌 매매가 되는 등급 — …」)를 그렸다.
 * 월요금을 **이미 낸** 회원(`License.type="paid"`)은 그 등급이 권한표
 * (`LICENSE_TIERS`)에 없어 `mock_only=true` 로 떨어진 것이라, 그 고객이 읽는 것은
 * ★낸 돈을 또 내라는 말★ 이고 왜 막혔는지는 한 글자도 없었다.
 *
 * ── ★두 칸을 섞지 않는다★ ────────────────────────────────────────────────
 * `limits.order_limits.unknown_grade*`(`src/lib/myLicenseOrderLimits.ts`)는 주문
 * **금액** 한도표(`DEFAULT_LIMITS`)고, 이 파일이 읽는 `limits.unknown_grade*` 는
 * **권한표**(`LICENSE_TIERS`)다. 한쪽을 다른 쪽의 근거로 쓰면 두 표가 갈라지는 날
 * 거짓이 된다 — PC `lib/myLicenseView.licenseUnknownTierNote` 와 같은 규율이다.
 *
 * ── §178 — 서버가 안 준 칸은 아무 말도 만들지 않는다 ───────────────────────
 * `limits.unknown_grade_note` 는 2026-10-01 에 생긴 칸이라 낡은 백엔드는 주지
 * 않는다. 그때 이 화면은 **고침 전과 글자 하나까지 같다**(종전 갈래로 간다).
 * 문장도 우리가 짓지 않는다 — 서버가 거부 사유에 쓰는 그 문장
 * (`instance_manager.unknown_grade_tier_note`)을 그대로 싣는다.
 *
 * ── ★권한을 한 개도 열어 주지 않는다★ ────────────────────────────────────
 * `"paid"` 가 어느 권한인가는 실자금이 걸린 «사람이 정할 몫» 이라
 * `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹` 이 쥐고 있다. 이 파일이 하는 일은 **지금 걸려 있는 것을 보이게**
 * 하는 것뿐이고, 「올려·상향·즉시·업그레이드」는 0글자다.
 */

/** 이 판정이 읽는 `limits` 의 최소 꼴. 낡은 백엔드는 두 칸을 안 준다. */
export interface LicenseUnknownTierHolder {
  /** 문자열이면 «그 등급이 권한표에 없어 체험 기준이 걸려 있다». */
  unknown_grade?: string | null;
  unknown_grade_note?: string | null;
}

/**
 * «내 등급이 **권한표**에 없어 체험 기준이 걸려 있다»를 알리는 문장.
 * 없으면 `null` — 제 등급의 권한을 그대로 받은 회차에는 아무 말도 하지 않는다.
 *
 * `unknown_grade` 만 오고 문장이 없으면 우리가 지어 붙이지 않는다(§178).
 */
export function licenseUnknownTierNote(
  limits: LicenseUnknownTierHolder | null | undefined,
): string | null {
  if (!limits || typeof limits !== 'object') return null;
  const note = limits.unknown_grade_note;
  if (typeof note !== 'string') return null;
  const text = note.trim();
  return text.length > 0 ? text : null;
}
