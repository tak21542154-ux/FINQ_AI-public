// 폰 「예약 매매 등록」 30일 미리보기가 ⟪반복매매를 아예 모른 채⟫ 돌린 성적이라는
// 사실을 결과 상자 위에 한 줄로 적는다 (2026-10-14 · 조각 ᵈʳᵛ-ᵖʳᵛʰⁿʳᶜʸᶜ)
//
// ★폰 전용이다 — PC 와 ⟪어긋나는 방향이 반대⟫ 라 문구를 공유할 수 없다★
//  · PC 「➕ 새 전략 등록」 의 미리보기는 백테스트 서비스(`app/services/backtest/`)로
//    돌아 조회 구간 안에서 조건을 만날 때마다 ⟪횟수 제한 없이⟫ 재진입한다
//    ⇒ 거래수가 실제보다 **많다**(`alpha-desktop/src/lib/scheduledEntry.ts` 의
//    `formSimApproxNotes` · `611d17bcf`).
//  · 폰의 미리보기는 `alpha-backend/app/engine/scheduled_preview.py` 다 —
//    `simulate()` 의 상태기계가 waiting → entered → exited ★한 번★ 으로 끝난다
//    (진입 분기는 `if not result.entry_hit:` · 청산 분기는 `if result.entry_hit and
//    not result.exited:` 라 ★청산한 뒤에는 둘 다 건너뛴다★) ⇒ 재진입이 ★0번★ 이고
//    거래수가 실제보다 **적다**. PC 문구를 그대로 옮기면 그게 거짓말이 된다(§178).
//    그래서 `check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 없다 —
//    형제 `splitRecursiveEntry.ts` 가 같은 이유로 폰 전용이다).
//
// ★근거(2026-10-14 코드 실측 · 추측 0건)★
//  ⑴ 미리보기 엔진에 반복매매가 ★0건★ — `scheduled_preview.py` 의 `recursive`
//    grep ★0건★ · `cycle` grep ★0건★.
//  ⑵ 실엔진은 전량 청산마다 재무장한다 — `scheduled_strategy_engine.py:4865`
//    `_maybe_recurse()` 가 `s.cycle_count = (s.cycle_count or 0) + 1` 뒤
//    `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: … return`
//    ⇒ 0 이면 ⟪만료일까지⟫ 무제한, N 이면 ★N 번째 청산에서 끝난다★.
//  ⑶ 그 칸은 이 폼에 있고 등록에 실린다 — `app/scheduled-new.tsx`
//    `recursive_max_cycles: recursive ? Math.max(0, Number(recursiveMax) || 0) : 0`.
//  ⑷ 그런데 미리보기 결과 상자에 그 말이 ★0곳★ 이었다 — 그 상자가 그리는 것은
//    `exitMismatchNote`(목표·손절·보유선·절반익절·자동보유선) · 결과 줄 · 차트 ·
//    `data.note`(실시세로 돌린 것인가) ★넷★ 이고 그 안에 「반복」 은 ★한 글자도★
//    없었다. 같은 폼의 `recursiveEntryNote`(`splitRecursiveEntry.ts`)는
//    ⟪등록되는 값이 범위 안인가⟫ 만 보는 다른 판정이고, 폼 칸 아래에 선다.
//
// ★한 바퀴와 ⟪정확히 같은⟫ 회는 침묵한다★ 「최대 반복 횟수 1회」 는 실엔진도
//   `1 >= 1` 이라 ★재무장하지 않는다★ ⇒ 미리보기와 같은 규칙이다. 없는 어긋남을
//   만들면 그게 거짓말이 된다(§178).
// ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) ★0픽셀★ —
//   형제 `exitGate.ts` 의 `halfSellPct`·`autoHoldEnabled` 와 같은 규칙이다.
// ★고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 이 파일은 문구만 만든다.
// ★금액·수익률을 한 글자도 말하지 않는다★ 몇 바퀴를 도는가만 적는다.
// ★마크다운을 쓰지 않는다★ 이 화면은 `**` 를 그릴 수 있는 자리가 0곳이다
//   (`splitBoldParts` 는 마켓플레이스 화면 전용이다) — 평문으로 적는다.

export interface PreviewRecursiveInput {
  /** 반복매매 토글(`recursive`). 꺼져 있으면 폼이 0 을 고정으로 싣는다. */
  enabled: boolean;
  /**
   * 「최대 반복 횟수」 입력칸(`recursiveMax` · 숫자 입력칸이라 문자열이다).
   * ★안 넘기면 침묵한다★ `undefined` 는 ⟪고객이 0 을 적었다⟫ 가 아니라
   * ⟪부르는 쪽이 이 칸을 안 넘겼다⟫ 다.
   */
  maxCycles?: number | string | null;
}

/**
 * 폼이 **실제로 싣는 값** 그대로 — `Math.max(0, Number(raw) || 0)`.
 *
 * ★PC 의 `formSentRecursiveMaxCycles` 와 다르다 — 이름을 따로 둔 이유다★
 * 폰 폼에는 `Math.round` 도 상한 `Math.min(100, …)` 도 ★0개★ 다. 「101」·「2.5」 는
 * 그대로 나가 서버가 422 로 거절하고, 그 갈래는 [등록] 전에 `recursiveEntryVerdict`
 * 가 막는다(`splitRecursiveEntry.ts`). 문구에 찍는 수는 ⟪실리는 수⟫ 여야 하므로
 * 여기서도 깎거나 반올림하지 않는다.
 */
export function sentRecursiveMaxCycles(raw: number | string | null | undefined): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  return Math.max(0, n || 0);
}

/**
 * 30일 미리보기 결과 위에 띄울 고지. 어긋나지 않으면 `null` — ★그때 화면은 0픽셀★.
 *
 * 형제 `exitPreviewMismatchNote` 와 ★다른 사실★ 을 말한다(그쪽은 ⟪청산 규칙⟫,
 * 이쪽은 ⟪몇 바퀴⟫) — 그래서 둘은 동시에 설 수 있고, 한쪽이 다른 쪽을 지우지 않는다.
 */
export function previewRecursiveNote(input: PreviewRecursiveInput): string | null {
  if (!input.enabled) return null;
  if (input.maxCycles === undefined || input.maxCycles === null) return null;
  const sent = sentRecursiveMaxCycles(input.maxCycles);
  //: 「1회」 는 실엔진도 재무장하지 않는다 — 미리보기와 같은 규칙이라 침묵한다.
  if (sent === 1) return null;
  const limit =
    sent === 0
      ? '반복매매를 「최대 반복 횟수 0회(청산 후 만료까지 무제한)」 로 둔'
      : `반복매매를 「최대 반복 횟수 ${sent}회」 로 둔`;
  const engine =
    sent === 0
      ? '실제 엔진은 전량 청산한 뒤에도 만료일 전이면 진입 조건을 다시 만날 때마다 재진입을 반복합니다.'
      : `실제 엔진은 전량 청산할 때마다 재진입해 최대 ${sent}바퀴를 돌고 ${sent}번째 청산에서 끝납니다.`;
  return `${limit} 전략인데 이 미리보기는 반복매매를 아예 모릅니다 — 첫 청산 한 번까지만 돌리고 거기서 멈췄습니다. ${engine} 아래 청산 시점·손익·보유일수는 그 첫 바퀴 하나의 것이고, 등록될 전략 전체의 성적이 아닙니다.`;
}
