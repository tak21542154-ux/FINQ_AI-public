// SNIPER 시그널 거래내역 — 봇이 남긴 `exit_reason` 을 **고객 말**로 바꾼다.
//
// ★두 기기가 내부 이름을 그대로 찍고 있었다(2026-09-26 · 소스로 셌다 · 추측 0건)★
// 폰 `app/(tabs)/sniper.tsx:575` 과 PC `WildSniperPanel.tsx:604` 의 거래내역 줄이
// **한 글자도 같은** `… → … · {t.exit_reason}` 이라, 청산된 거래마다
// `take_profit`·`stop_loss`·`trailing_stop`·`timeout`·`shutdown` 을 **영문 내부
// 이름 그대로** 고객에게 보여 줬다. 폰은 「시스템」 탭에서 닿고
// (`system.tsx:428` — 탭줄에는 없지만 버튼이 있다) PC 는 트레이딩 화면의 메인 탭
// 넷 중 하나다(`TradingScreen.tsx:77` · 등급 게이트가 없다) — 돈을 낸 고객이 보는 자리다.
// 같은 병을 예약매매 청산 사유가 앓던 것을 고친 것이 `scheduledBestWorst.ts` 의
// `scheduledExitReasonLabel` 이다.
//
// ★예약매매 표(`scheduledExitReasonLabel`)와 왜 따로 두는가★ 사유를 쓰는 엔진이
// 다르다 — 이쪽은 `app/engine/wild_sniper.py` 라 `timeout`·`shutdown` 이 있고
// 예약매매 사유(`hold_line_stop`·`circuit_breaker`·`auto_hold_*`·`close_time`·
// `expired`)는 **없다.** 게다가 그 표는 `scripts/check_qty_text_parity.py` 로 PC
// 사본과 묶여 있어 여기 필요한 줄을 더하면 그쪽이 갈라진다. 미리보기 표와 실전
// 표를 따로 두는 그 규약을 그대로 따른다.
//
// ★이 표는 PC 사본과 «한 글자도» 같아야 한다★ `scripts/check_qty_text_parity.py` 의
// 「SNIPER 청산 사유 표」 짝이 이 파일과 PC `sniperExitReasonLabel.ts` 를 견준다.
// 고칠 때는 두 파일을 같이 고쳐라.
//
// ★한글은 지어내지 않았다 — 봇 설정칸의 뜻을 그대로 옮겼다(§178)★
// `WildSniperConfig`(`wild_sniper.py:117~121`) 가 스스로 적어 둔 것이 근거다 ::
//  · `take_profit_pct` 「목표 수익률」 · `stop_loss_pct` 「손절률」
//  · `trailing_arm_pct`·`trailing_distance_pct` 「고점 대비 -N% 떨어지면 매도」
//  · `position_timeout_sec: 600` 「**10분 내 미청산 시 시장가 정리**」 → `timeout`
//  · `_liquidate_all()`(`:879~881`) 「모든 포지션 시장가 정리 (Ctrl+C / stop
//    liquidate)」 이 `_close_position(symbol, "shutdown")` 을 부른다 → `shutdown`
// 익절·손절·트레일링 세 줄은 예약매매 표와 **같은 낱말**을 쓴다 — 같은 고객이
// 두 화면에서 같은 청산을 다른 말로 읽을 이유가 없다.
//
// ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로
// 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178). `exit_reason` 칸의
// 기본값은 빈 문자열이라(`models.py:525` `default=""`) 빈 값도 실제로 온다 —
// 그때는 빈 문자열을 돌려주고 **부르는 쪽이 구분점(`·`)째 뺀다.**
const EXIT_LABELS: Record<string, string> = {
  take_profit: '목표가 도달(TP)',
  stop_loss: '손절가 도달(SL)',
  trailing_stop: '트레일링 스탑',
  timeout: '보유시간 초과(시장가 정리)',
  shutdown: '봇 정지 시 정리',
};

/**
 * SNIPER 거래의 청산 사유 한 줄. 사유가 비면 **빈 문자열**이라
 * 부르는 쪽이 구분점을 안 그릴 수 있다.
 */
export function sniperExitReasonLabel(reason?: string | null): string {
  const r = (reason ?? '').trim();
  if (!r) return '';
  return EXIT_LABELS[r] ?? r;
}
