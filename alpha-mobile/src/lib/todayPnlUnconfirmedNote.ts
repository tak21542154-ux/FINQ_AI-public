/**
 * todayPnlUnconfirmedNote — 폰 「통합 포트폴리오」 총평가 카드의 ★「오늘 ▲ …」
 * 줄★ 이 ⟪증권사가 체결을 아직 확인해 주지 않은 청산의 손익⟫ 을 확정된 수처럼
 * 그리지 않게 하는 한 벌 (2026-10-08 · 조각 ᵈʳᵛ-ᵉˣᵗᵘⁿᶜˢᵘᵐ ㊀).
 *
 * ★무엇이 잘못이었나 — 소스로 따라갔다(추측 0건)★
 *   실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
 *   `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다
 *   (`scheduled_strategy_engine:2698~2732` · `exit_fill_confirmed = False` ·
 *   `exit_fill_source = 'assumed_ack'`). 뒤에 재폴링·대사가 **진짜 체결가로
 *   되쓰면**(`_sync_strategy_fill:958~963`) 그 수가 ★말없이 바뀐다★.
 *
 * ★그래서 전략 ⟪한 줄⟫ 은 2026-09-26 부터 그것을 적고 있었다★ PC·폰 둘 다
 *   `lib/scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE` 로 「청산 체결 확인 중 —
 *   확정되면 이 실현손익이 바뀔 수 있습니다.」 를 적는다. 그런데 ★그 줄들을
 *   더한 수★(`summary.today_pnl_krw`)를 그리는 자리는 네 곳 모두 0글자였다 ::
 *   폰 「통합 포트폴리오」 · 텔레그램 `/잔고` · `/수익` · AI 코파일럿 컨텍스트.
 *   백엔드 세 자리는 `92e5b5ad8` 이 닫았고 ★폰이 넷째 자리★ 다.
 *
 * ★글자를 폰에서 짓지 않는다★ 집계가 문장까지 `summary.today_pnl_notice` 로
 *   내려준다(한 벌: 백엔드 `services/portfolio_pnl_text.today_pnl_unconfirmed_note`
 *   · 뒷토막은 위 PC·폰 한 벌과 ★글자까지 같다★). 이 화면은 그 문장을 ⟪그대로⟫
 *   그린다 — `instance_notice`·`entry_condition_notice` 가 쓰는 그 규약이고,
 *   폰이 제 글자를 따로 지으면 같은 매매를 두고 봇과 화면이 다른 말을 한다.
 *
 * ★판정도 폰에서 다시 하지 않는다★ 건수(`unconfirmed_exits`)는 집계가 라우트
 *   `_to_dict` 와 ★같은 잣대★(`bool(getattr(s,'exit_fill_confirmed',False))`)로
 *   센 수다. 이 한 벌은 ⟪문장이 왔는가⟫ 만 본다.
 *
 * ★합계는 한 원도 바꾸지 않는다★ 확정 전 손익을 **빼 버리는 것도 거짓**이다 —
 *   수는 종전과 한 글자도 같게 적고 사실을 아래에 덧붙인다(§178).
 *
 * ★모르면 침묵한다★ 0건인 고객·이 칸을 모르는 **구버전 서버**는 `null` 이라
 *   ★0픽셀★ 이다(종전 화면과 한 픽셀도 다르지 않다). 「확정됐습니다」 라고
 *   바꿔 적지도 않는다 — 그것은 서버가 말하지 않은 말이다.
 *
 * ★새 어휘 0단어 · 새 색 0개★ 그리는 쪽은 이 화면이 이미 쓰는 `heroNotice`
 *   (총평가 `notice` 줄) 꼴을 그대로 쓴다.
 */

/** 이 판정이 실제로 읽는 칸만 요구한다 — ★한 칸뿐이다★(건수는 안 본다). */
export type TodayPnlConfirmMetric = {
  /** 집계가 지은 한 문장. 0건이면 `""` · 구버전 서버는 칸이 없다. */
  today_pnl_notice?: string;
};

/**
 * 「오늘 ▲ …」 줄 아래에 붙일 고지. **말할 것이 없으면 `null`**(침묵한다).
 *
 * @param s `summary` 그대로.
 */
export function todayPnlUnconfirmedNote(
  s: TodayPnlConfirmMetric | null | undefined,
): string | null {
  // ★문장이 온 회에만 말한다★ 건수만 보고 폰이 글자를 지으면 봇과 갈린다 —
  //   집계가 입을 다문 회에는 침묵이 정직하다(§178).
  const note = typeof s?.today_pnl_notice === 'string' ? s.today_pnl_notice.trim() : '';
  return note ? note : null;
}
