// 「청산」 한 칸 — 이 포지션이 **언제 끝났는가**. (2026-10-16 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁` · 폰)
//
// ★PC 는 2026-10-15 에 두 화면이 적기 시작했고 ⟪폰은 0곳이었다⟫(소스로 셌다 · 추측 0건)★
// 서버는 조회마다 `exit_filled_at` 을 내려준다(`routes/scheduled_strategy.py`
// `_to_dict`:290 · 스키마 :182) · 폰 DTO 도 그 칸을 들고 있다
// (`src/api/client.ts:2219` — `exit_filled_at: string | null`). 그런데
// `grep -rn exit_filled_at alpha-mobile` 은 ★타입 선언 하나와 주석 하나뿐★ 이었고
// ⟪그리는 자리가 0곳⟫ 이었다. PC 한 벌은 `alpha-desktop/src/lib/scheduledFailAt.ts` 의
// `scheduledExitFilledAtLabel` 이고 PC 목록(`StrategyRunList:1160`)·전략 상세
// (`StrategyPanel:1464`)가 그것으로 「청산」 줄을 적는다.
// ⇒ 같은 전략을 PC 로 보면 ⟪언제 팔렸는가⟫ 가 적혀 있고 ★폰으로 보면 0글자★ 였다.
//
// ★이 카드는 그 한 칸만 비워 두었다★ 폰 예약매매 「종료」 탭 카드는 청산된 줄에
// 「청산 사유」·「실현손익」·⚠ 미확정 고지를 적고, 2026-10-16 부터 「청산가」
// (`lib/scheduledExitFillPrice`)까지 적는다 — ⟪몇 시에 팔렸는가⟫ 만 없었다.
// 증권사 명세서·거래 내역과 대사할 때 고객이 먼저 찾는 수이고, 「청산가」 와 짝을
// 이뤄야 ⟪언제 얼마에 팔렸는가⟫ 가 한 줄로 닫힌다.
//
// ★꼴·폴백은 PC 와 ⟪글자까지⟫ 같다 — 새 포맷 규칙 0개★ PC 의 `kstStampOrRaw` 는
// 「없으면 빈 문자열(0픽셀) · 읽히면 `09/30 15:30 KST` · 값이 있는데 날짜로 못 읽히면
// 원문 그대로」 셋이다. 폰에도 그 셋을 내는 한 벌이 이미 있다 —
// `scheduledFailAtLabel`(= `kstLabel.kstDayTimeLabel`)이 같은 꼴을 내고, 같은 카드의
// 「만료」 칸(`scheduledExpiresText`)이 ★같은 폴백★ 을 쓴다. 이 파일은 그것을 부르기만
// 한다(산술 사본 0줄 · `Intl` 0회 — 폰은 고정 +09:00 으로 잰다).
//
// ★「만료」 와 ⟪다른 한 자리⟫ 를 적어 둔다(§178)★ 「만료」 는 고정 칸이라 값이 없으면
// `-` 를 찍는데, 이 줄은 값이 없으면 ★줄째 0픽셀★ 이다 — 아직 청산 전인 전략에 「-」 를
// 찍으면 「청산한 적 없다」 가 아니라 ⟪모른다⟫ 로 읽힌다(PC 두 화면이 둔 그 규약이다).
//
// ★상태로 거를 필요가 0줄이다 — 엔진이 제 손으로 비운다★ 반복매매가 재무장하는 자리
// (`scheduled_strategy_engine.py:4919` `s.exit_filled_at = None`)에서 이 칸이 `None` 으로
// 돌아간다 ⇒ 다시 도는 전략에 지난 사이클의 청산 시각이 남아 서는 회가 없다.
// PC 가 `scheduledGroup` 으로 가르지 **않는** 그 까닭 그대로다(가르면 되레 청산된 줄에서
// 사라진다 — 형제 「청산가」 줄이 같은 판단이다).
//
// ★체결 확정 여부로 가리지 않는다 — 시각은 재확정돼도 바뀌지 않는다★ 매도가 접수만 된
// 회(`exit_fill_confirmed === false`)의 **가격** 은 그 시점 현재가라 「약 」 을 끼우지만
// (`lib/scheduledExitFillPrice`), 시각은 엔진이 그때 적은 것으로 참이다
// (`scheduled_strategy_engine.py:2689`·`:3539`·`:3955`) — `_sync_strategy_fill:958` 은
// 가격만 되쓴다. 그 회의 실현손익에는 같은 카드의 `exitPnlUnconfirmedNote` 가 따로 말한다.
//
// ★「청산」 은 새 낱말이 아니다★ 이 카드가 「청산 사유」 로 이미 쓰는 그 글자이고
// PC 두 화면의 칸 이름도 그 글자다(새 어휘 0자).

import { scheduledFailAtLabel } from './scheduledFailAt';

/** 칸 이름 — PC 두 화면과 **같은 글자**다(새 낱말 0개). */
export const EXIT_FILLED_AT_LABEL = '청산';

/**
 * 서버가 준 청산 체결 시각 → 카드에 찍을 한 칸.
 *
 * 없으면 **빈 문자열**(줄째 0픽셀 · 「-」 로 덮지 않는다) · 읽히면 `09/30 15:30 KST` ·
 * 값이 있는데 날짜로 못 읽히면 **원문 그대로**(덮으면 언제 끝난 매매인지 영영 못 본다).
 * ★PC `kstStampOrRaw` 와 판정이 글자까지 같다★ (`alpha-desktop/src/lib/scheduledFailAt.ts`)
 */
export function exitFilledAtText(iso?: string | null): string {
  const raw = typeof iso === 'string' ? iso.trim() : '';
  if (!raw) return '';
  return scheduledFailAtLabel(raw) || raw;
}
