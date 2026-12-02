// PC 예약매매 「종료」 목록 — 실전 엔진이 남긴 `exit_reason` 을 **고객 말**로 바꾼다.
//
// ★PC 는 내부 이름을 그대로 찍고 있었다(2026-09-26 · 소스로 셌다 · 추측 0건)★
// `ScheduledStrategyPanel` 의 종료 내역 줄은 `{s.exit_reason || STATUS_LABEL[s.status]}`
// 한 줄이라, 청산된 전략마다 `take_profit`·`stop_loss`·`hold_line_stop`·
// `circuit_breaker`·`auto_hold_done`·`close_time`·`trailing_stop` 을 **영문 내부
// 이름 그대로** 고객에게 보여 줬다. 폰은 같은 값을 한글로 적는다
// (`alpha-mobile/src/lib/scheduledBestWorst.ts` `scheduledExitReasonLabel`) —
// 같은 계좌를 두 기기로 보는 고객이 같은 청산을 다른 말로 읽고 있었다.
// 같은 병을 폰이 미리보기 표에서 앓던 것을 PC 가 고쳐 준 적이 있다
// (`scheduledEntry.scheduledPreviewExitLabel` 머리말) — 이번엔 방향이 반대였다.
//
// ★미리보기 표(`scheduledPreviewExitLabel`)와 왜 따로 두는가★ 그쪽은 30일 미리보기
// 엔진(`app/engine/scheduled_preview.py`)의 사유라 `open_position` 이 있고 실전 사유
// (`hold_line_stop`·`circuit_breaker`·`auto_hold_done`·`close_time`)는 **없다.**
// 게다가 그 함수는 `scripts/check_qty_text_parity.py` 로 폰 사본과 묶여 있어
// 여기 필요한 줄을 더하면 미리보기 쪽이 갈라진다. 폰도 같은 이유로 표를 둘로 나눠
// 들고 있다 — 그 규약을 그대로 따른다.
//
// ★이 표는 폰 사본과 «한 글자도» 같아야 한다★ `scripts/check_qty_text_parity.py` 의
// 「예약매매 청산 사유 표기」 짝이 이 파일과 폰 `scheduledBestWorst.ts` 를 견준다.
// 고칠 때는 두 파일을 같이 고쳐라.
//
// ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로
// 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178).
//
// ★표가 엔진보다 두 줄 모자랐다(2026-09-26 · 백엔드 소스로 셌다 · 추측 0건)★
// `s.exit_reason` 에 실제로 적히는 값은 `scheduled_strategy_engine.py` 기준 열이다 ::
// `_check_exit_condition` 넷(`take_profit`·`stop_loss`·`hold_line_stop`·
// `trailing_stop`) · `close_time`(:4453) · `auto_hold_done`(:3269) ·
// `circuit_breaker`(:1503) · `expired`(`license_service.py:273`) ·
// **`auto_hold_final`(:3154)** · **`auto_hold_floor`(:4487)**.
// 뒤의 둘은 `_execute_exit(..., reason)` 으로 들어가 `:2453` 이 그대로 행에 적는데
// 이 표에 없어서 **자동보유선(#8) 을 쓴 고객만** 청산 사유를 `auto_hold_floor` ·
// `auto_hold_final` 이라는 영문 내부 이름으로 읽었다. 한글은 백엔드가 이미 제
// `_EXIT_REASON_LABELS`(:1206) 에 들고 있던 말(「자동보유선 플로어」·「자동보유선
// 마무리」)을 그대로 쓴다 — 알림 본문·서버 로그와 같은 낱말이어야 고객이 고객센터에
// 물을 때 말이 어긋나지 않는다.
// ★`split_exit` 은 일부러 안 넣었다★ `:4408` 이 그 값을 쓰는 자리는 `first=False`
// 인데 `_split_sell_tranche` 는 `if first` 일 때만 `s.exit_reason` 을 적는다
// (`:3681`) — 그러니 이 문자열은 행에 닿지 않는다. 표에 없는 것이 맞다.
// ★`circuit_breaker` 는 ⟪급락⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
// 이 표는 그 사유를 「급락 안전장치」 라고 적어 왔다. ★방향이 정반대인 오독★ 이었다 ::
//  ⑴ ★그 사유를 적는 자리가 엔진에 «1곳» 이다★
//    `grep -rn 'exit_reason = "circuit_breaker"' alpha-backend/app/` → 1건
//    (`engine/scheduled_strategy_engine.py:1652`) · 그 블록은
//    `if s.consecutive_failures >= CB_MAX_CONSECUTIVE_FAILURES` 안이고, note 에
//    「주문 연속 N회 최종실패 → 자동 정지」 라고 적는다. ⟪가격⟫ 을 보는 줄이 0줄이다.
//  ⑵ ★진짜 「급락 안전장치」 는 «다른 사유» 를 쓴다★ 엔진에서 그 말이 붙은 자리는
//    `:4813`(자동보유 중 하드 스탑로스)이고 거기가 내는 사유는 `stop_loss` 다
//    ⇒ 이 표가 ★두 사유를 맞바꿔★ 적고 있었다.
//  ⑶ ★「급락 안전장치」 는 화면이 지어낸 말이었다★ 백엔드 `_EXIT_REASON_LABELS`
//    (`:1243`)에 `circuit_breaker` 가 0건이고, 서버 알림 제목은 「⛔ 서킷브레이커 발동」 이다.
// ★새 어휘를 짓지 않았다★ 「서킷브레이커」 는 알림 제목의 그 말 · 「주문 연속 실패」·
//  「정지」 는 note 의 그 말이다 — 고객이 알림을 들고 고객지원에 물을 때 말이 어긋나지 않는다.
/**
 * ★`expired` 는 ⟪이 전략의 유효기간⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
 * 이 표는 그 사유를 「유효기간 만료」 라고 적어 왔다. ★가리키는 사건이 아예 다른 오독★ 이었다 ::
 *  ⑴ ★그 사유를 적는 자리가 백엔드에 «1곳» 이다★
 *    `grep -rn 'exit_reason = "expired"' alpha-backend/app/` → 1건
 *    (`services/license_service.py:273` · `stop_user_trading` 안)이고, 그 블록은
 *    같은 줄에서 `s.status = "cancelled"` 로 전략을 ★취소★ 한다.
 *  ⑵ ★그 함수를 부르는 세 자리는 전부 «계정» 사정이다★ `license_service.py:468`
 *    (라이선스 만료) · `trial_expiry_scheduler.py:166`(무료체험 만료) ·
 *    `admin_members.py:199`(어드민 계정 정지) — ⟪전략의 `expires_at`⟫ 을 보는 줄이 0줄이다.
 *  ⑶ ★전략의 유효기간은 «이 사유를 안 쓴다»★ 엔진의 그 자리
 *    (`scheduled_strategy_engine.py:4301`)는 `s.status = "expired"` 만 적고
 *    `exit_reason` 은 ★한 글자도 안 적는다★ ⇒ 화면은 상태 글자 「만료」 로 되돌아간다.
 *    즉 「유효기간 만료」 는 ★한 번도 그 사건을 가리킨 적이 없다★.
 *  ⑷ ★왜 돈이 걸리나★ 이 갈래는 ⟪보유 중(`entered`)인 전략까지⟫ 끊는다
 *    (`license_service.py:101` `ACTIVE_STRATEGY_STATUSES`). 고객은 「유효기간 만료」 를
 *    ⟪내가 정한 날짜가 와서 끝난 것⟫ 으로 읽어 ★할 일이 없다고 믿었다★ — 실제로는
 *    ⟪결제·계정을 되살려야 다시 도는 것⟫ 이고, 전략은 재개가 아니라 ★새로 등록★ 해야 한다.
 * ★새 어휘를 짓지 않았다★ 「라이선스가 만료되었거나 계정이 정지되어」 는 서버가 같은
 *  사건에 붙이는 그 문장이다(`instance_manager._account_locked_stop_notice:164`) —
 *  고객이 그 안내를 들고 고객센터에 물을 때 말이 어긋나지 않는다.
 */
const EXIT_LABELS: Record<string, string> = {
  take_profit: '목표가 도달(TP)',
  stop_loss: '손절가 도달(SL)',
  trailing_stop: '트레일링 스탑',
  hold_line_stop: '자동보유선 이탈',
  circuit_breaker: '서킷브레이커 정지(주문 연속 실패)',
  auto_hold_done: '자동보유 종료',
  auto_hold_floor: '자동보유선 플로어',
  auto_hold_final: '자동보유선 마무리',
  close_time: '종가 청산',
  expired: '라이선스 만료·계정 정지',
}

/**
 * 실전 엔진의 청산 사유 한 줄. 사유가 비면 **빈 문자열**이라 부르는 쪽이
 * 종전처럼 상태 이름으로 되돌아갈 수 있다(`s.exit_reason || STATUS_LABEL[...]`).
 */
export function scheduledExitReasonLabel(reason?: string | null): string {
  const r = (reason ?? '').trim()
  if (!r) return ''
  return EXIT_LABELS[r] ?? r
}
