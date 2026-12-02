// 「실전 전환 준비」의 **라이선스 줄에서 어디로 갈 수 있는가** (조각 ᵈʳᵛ-h⁴ᵐ⁶²ᵉ¹⑴)
//
// ★근거(2026-09-25 · 소스로 셌다 · 추측 0건)★
//   · 백엔드 `go_live_service._license_requirement` 는 라이선스 준비물에
//     **`action=""`** 을 넣는다(`_req` 의 기본값). 그 칸의 뜻은 머리말에 적혀 있다 —
//     「화면이 그 자리에서 열어 줄 수 있는 곳. 빈 문자열이면 열어 줄 곳이 없다」.
//     서버가 그렇게 적은 까닭은 **서버가 각 앱의 창 이름을 모르기 때문**이고,
//     `PaperGoLive` 의 `ACTION_LABEL` 도 서버가 아는 둘(`connect_broker` ·
//     `connect_exchange`)만 안다. 그래서 라이선스 줄에는 버튼이 **0곳**이었다.
//   · 그런데 준비물 순서는 `[lic_req, conn_req, practice_req]` 라
//     **라이선스가 첫 줄**이고, 만료되면 자산군 다섯 줄 전부에 그 줄이 선다.
//     고객이 읽는 것은 「라이선스가 만료됐습니다(만료일 …). 갱신 후 실전 거래를
//     연결할 수 있습니다.」 한 문장뿐이고, **어디서 갱신하는지는 이 화면에 없다.**
//   · PC 에서 「그래서 어디서 어떻게 사나」를 말하는 자리는 `licensePurchaseGuide`
//     를 부르는 두 곳이다(`git grep` 으로 셌다) — 「🔑 내 라이선스」 창
//     (`MyLicenseModal:275`)과 증권사 추가 결제창(`PaymentModal:195`). 라이선스
//     갱신을 말하는 쪽은 앞의 하나다. 즉 **열어 줄 창은 PC 에 있었고, 이 화면만
//     그 창을 몰랐다** — 폰에서 하루 전에 메운 같은 구멍이다(`37716fcf5`).
//
// ★서버 계약을 뒤집지 않는다★ 서버가 준 `action` 이 있으면 그것이 이긴다.
//   이 규칙은 서버가 **「모른다」고 말한 자리**에서만, 그리고 **PC 에 실재하는
//   창 하나**에 대해서만 참이다. 모르는 `key` 에는 아무 말도 하지 않는다.

/** 라이선스 줄의 버튼에 적는 말. 「사세요」가 아니라 **어디로 가는지**만 적는다. */
export const GO_LIVE_LICENSE_ACTION_LABEL = '내 라이선스 보기'

/** 이 규칙이 보는 칸만. 전부 없을 수 있다(옛 서버·부분 응답). */
export interface GoLiveLicenseActionInput {
  key?: string | null
  done?: boolean | null
  /** 서버가 준 행동 지점. 있으면 그쪽이 이긴다. */
  action?: string | null
}

/**
 * 이 준비물 줄에서 「🔑 내 라이선스」 창을 열어 줄 수 있는가.
 *
 * 참인 회는 셋이 모두 맞을 때뿐이다 ::
 *   · `key === 'license'` — PC 에 그 창이 실재하는 유일한 준비물이다.
 *   · 아직 안 갖춰졌다 — 갖춰진 줄에 「갱신하러 가라」를 붙이면 권유가 된다.
 *   · 서버가 열 곳을 **안 줬다** — 줬으면 서버 쪽이 주인이다(계약을 뒤집지 않는다).
 */
export function goLiveOpensLicenseWindow(req: GoLiveLicenseActionInput | null | undefined): boolean {
  if (!req) return false
  if (req.key !== 'license') return false
  if (req.done === true) return false
  return !(req.action ?? '').trim()
}
