// 폰 「예약 매매 등록」 — 진입 조건이 **무엇으로 판정하는가**
// (조각 `ᵈʳᵛ-ᵉⁿᵗʰⁱⁿᵗᵖʰⁿ` · PC 짝 `alpha-desktop/src/lib/scheduledEntry.ts` 의
//  `SCHEDULED_ENTRY_TYPES[].hint`)
//
// ★폰에는 그 말이 0곳이었다 — 소스로 셌다★ 폰 표(`app/scheduled-new.tsx` 의
// `ENTRY_TYPES`)는 `label`·`needsValue`·`valueLabel`·`valueDefault` 넷뿐이고
// `hint` 칸이 ★아예 없다★. 그래서 폰 고객이 「MACD골든」·「볼린저하단」 을 누르면
// ⑴ 값 칸이 사라지고 ⑵ 그 자리에 ★아무 글자도 서지 않았다★ — 무엇을 보고 사는지,
// 입력할 값이 없는 것이 맞는지 알 자리가 0곳이었다(PC 는
// `ScheduledStrategyPanel.tsx:1620` 이 같은 자리에 그 문장을 적는다).
// 「MA골든」 은 값 칸이 있지만 라벨이 「장기 MA(5~120)」 뿐이라 ★그 장기선을
// ⟪무엇이⟫ 돌파해야 사는지⟫ 를 말하는 자리가 없었다.
//
// ★엔진과 대조한 수다 — 지어내지 않았다(§178)★ 세 문장의 괄호 안 수는
// `app/engine/scheduled_strategy_engine.py:_entry_met` 와 `app/engine/indicators.py`
// 를 열어 확인했다 ::
//   · `macd_cross_up` → `macd(closes)` 기본값 `fast=12, slow=26, signal=9`
//     (`indicators.py:67`) · 판정은 `p_m <= p_s and c_m > c_s`(최근 봉 상향 돌파).
//   · `ma_cross_up`   → 단기는 `_sma(closes, 5)` ★고정★ 이고 장기는 `entry_value`
//     (5~120 밖이면 20)다(`engine:593~601`).
//   · `bb_lower`      → `bollinger_bands(closes, 20, 2.0)` 의 하단에 현재가가 닿으면
//     참이다(`engine:603` · `indicators.py:95`).
//   · `rsi_below`     → `_rsi(closes)` 는 인자 없이 호출되어 `indicators.py:24`
//     `rsi(prices, period=14)` 의 기본값 14 를 그대로 쓴다(`scheduled_strategy_engine.py:587`·
//     `scheduled_preview.py:299` 둘 다 같다) — 값 칸(임계값)이 있어도 ⟪어느 기간 RSI 인가⟫
//     는 그 칸 라벨만으로는 안 보여 별개로 적었다.
//
// ★네 번째 문장은 PC 짝과 ⟪같은 글자⟫ 이다★ 사본이 갈리면 같은 조건을 PC 와 폰에서
// 다른 말로 설명하게 된다(그 대조는 `scheduledEntryHint.test.ts` 가 소스로 한다).
//
// ★줄 높이 한 벌이 필요 없다★ 이 줄은 `styles.hintText`(fontSize 11 · `lineHeight`
// ★없음★)로 적는다 — 형제 ⚠️ 상자들(`dcaGateNote` 꼴)이 `lineHeight` 를 StyleSheet 에
// 박아 두어 큰글씨 배율에서 안 늘던 그 병이 이 줄에는 없다(RN 은 `lineHeight` 가
// 없으면 글꼴 크기로 줄상자를 잡는다).

/**
 * 이 진입 조건을 **무엇으로 판정하는가**. 적을 말이 없으면 `null`.
 *
 * ★없는 조건에 말을 붙이지 않는다(§178)★ 가격이하·가격이상은 값 칸의 라벨·단위가
 * 이미 전부를 말하고(`entryPriceUnit`), 「즉시」 는 라벨이 곧 판정이다. 「조건검색식」 은
 * 이 화면이 제 글자를 따로 들고 있다(고를 목록이 같이 서기 때문이다) — 겹쳐 적으면
 * 같은 말이 두 줄이 된다.
 */
export function scheduledEntryHint(entryType: string | null | undefined): string | null {
  switch ((entryType ?? '').trim()) {
    case 'macd_cross_up':
      return 'MACD(12·26·9) 가 시그널선을 상향 돌파하는 봉에 진입합니다. 입력값이 없습니다.';
    case 'ma_cross_up':
      return '단기 5일선이 아래 장기선을 상향 돌파하면 진입합니다.';
    case 'bb_lower':
      return '볼린저밴드(20·2σ) 하단을 터치하면 진입합니다. 입력값이 없습니다.';
    case 'rsi_below':
      return '14일 기준 RSI 가 이 값 밑으로 내려가면 진입합니다.';
    default:
      return null;
  }
}
