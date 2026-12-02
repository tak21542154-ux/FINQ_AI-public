// 「실전 전환 준비 상태」의 **준비물 한 줄에 무엇을 적는가** (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁸⁾)
//
// ★근거(2026-09-26 · 소스로 셌다 · 추측 0건)★
//   · 백엔드 `go_live_service._req` 는 준비물마다 칸을 둘 준다 —
//     `detail`(지금 상태) 와 `how`(갖추려면 무엇을 하는가). `_license_requirement`
//     `_connection_requirement` `_practice_requirement` 셋 **전부** 미달일 때
//     `how` 를 실어 보낸다(예: 「계좌번호와 실전 API 키(앱키·시크릿)를 등록합니다.」).
//   · PC `PaperGoLive.RequirementLine` 은 그 두 칸을 다 그린다 —
//     본문은 `done ? detail : (detail || how)` 이고, 미달인데 둘이 다르면
//     `how` 를 **아랫줄에** 따로 적는다.
//   · 그런데 폰 `PaperGoLivePanel.RequirementRow` 는 `detail` 만 그렸다 —
//     `how` 를 읽는 자리가 **0곳**이었다. 서버가 보내는데 아무도 안 읽는,
//     이 저장소가 되풀이 고쳐 온 그 부류다.
//   · 「다음 할 일」 상자가 대신 말해 주지 않는다. 그 칸은 서버가
//     **남은 준비물 중 첫 줄 하나**만 고른 것이고(`go_live_service:271`),
//     이미 전환 표시를 해 둔 회에는 아예 빈 문자열이다(`show_next`).
//     라이선스가 만료된 고객은 첫 줄이 라이선스라, 증권사 연결의
//     `how` 를 폰에서 읽을 자리가 없었다.
//
// ★새 문구를 0줄 지었다★ 여기서 짓는 문장은 없고, 서버가 준 두 칸을 고르기만 한다.

/** 이 규칙이 보는 칸만. 옛 서버·부분 응답이면 전부 없을 수 있다. */
export interface GoLiveRequirementLineInput {
  done?: boolean | null;
  /** 지금 상태를 사실대로 적은 문장(서버 문구 그대로). */
  detail?: string | null;
  /** 갖추려면 무엇을 해야 하는지(서버 문구 그대로). */
  how?: string | null;
}

const text = (v: string | null | undefined): string => (v ?? '').trim();

/**
 * 준비물 줄의 **본문**. 갖춰졌으면 상태를, 아직이면 상태 또는(없으면) 방법을.
 *
 * ★갖춰진 줄에 방법을 적지 않는다★ 이미 연결된 고객에게 「등록하세요」를
 * 다시 들이밀면 무엇이 남았는지 더 헷갈린다 — PC 와 같은 규칙이다.
 */
export function goLiveReqBodyText(req: GoLiveRequirementLineInput | null | undefined): string {
  if (!req) return '';
  if (req.done === true) return text(req.detail);
  return text(req.detail) || text(req.how);
}

/**
 * 본문 아래에 **따로 적는 방법 줄**. 없으면 빈 문자열(그리지 않는다).
 *
 * 참인 회는 셋이 모두 맞을 때뿐이다 ::
 *   · 아직 안 갖춰졌다 — 갖춰진 줄에는 방법을 적지 않는다.
 *   · 방법이 있다 — 서버가 안 줬으면 지어내지 않는다(§178).
 *   · 본문이 그 방법을 이미 말하고 있지 않다 — `detail` 이 비어 본문이
 *     `how` 로 채워진 회에 같은 문장을 두 번 적으면 안 된다.
 */
export function goLiveReqHowLine(req: GoLiveRequirementLineInput | null | undefined): string {
  if (!req) return '';
  if (req.done === true) return '';
  const how = text(req.how);
  if (!how) return '';
  return text(req.detail) ? how : '';
}
