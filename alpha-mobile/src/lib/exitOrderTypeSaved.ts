/**
 * 「이 전략은 **어떻게** 파는가」 — 돌고 있는 전략의 «청산 주문(`use_market_exit`)»
 * 을 예약매매 카드에서 읽는 한 줄 — 폰 (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵖʰⁿ)
 *
 * ★없던 사실이 아니다 — 등록한 뒤 그 값을 폰에서 읽는 자리가 0곳이었다(소스로 셌다)★
 * ⑴ ★엔진의 문(gate)이다★ 청산 네 자리가 **전부** 이 값으로 주문 종류를 가른다
 *   (`app/engine/scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847` —
 *   `"market" if strategy.use_market_exit else "limit"`). 지정가 쪽은 한도가격이
 *   그 시점의 `current_price` 라, 가격이 그 아래로 지나가면 **체결되지 않고 보유가
 *   그대로 남는다.** 시장가는 즉시 나간다. 빠지는 자산군은 0개다.
 * ⑵ ★조회 응답은 진작부터 싣는다★ `routes/scheduled_strategy.py:247`
 *   (`"use_market_exit": s.use_market_exit`) · 폰 DTO `src/api/client.ts:2188`
 *   (`ScheduledStrategyDto` 의 **필수** 칸이다).
 * ⑶ ★그런데 폰에서 `use_market_exit` 를 그리는 자리가 0곳이었다★ 2026-10-15 에
 *   `git grep use_market_exit alpha-mobile` 으로 셌다 — 4건이 전부 API 타입 선언
 *   (`client.ts`)이거나 **보내는 쪽**(`app/scheduled-new.tsx:1275`·`:1453` ·
 *   `app/ai-picks.tsx:397`)이고, 돌고 있는 전략을 그리는 `app/(tabs)/scheduled.tsx`
 *   에는 **한 건도** 없었다. ★폰에는 전략 상세 화면이 아예 없다★ — 그래서 폰만 쓰는
 *   고객은 지정가 청산으로 등록한 전략을 다시 볼 자리가 **영영 0곳**이었다.
 *   PC 는 2026-10-15 부터 상세(`561035cce`)·목록·예약매매 패널(`77be26166`)
 *   세 자리에 이 줄을 적는다 — 같은 계정을 두 기기로 본 고객이 폰에서만
 *   「왜 익절선에 닿았는데 아직 보유 중인가」를 물을 자리가 없었다.
 *
 * ★어휘를 0글자 새로 짓지 않았다★ 값·고지는 전략마켓 상세 표가 쓰는 그 한 벌
 * (`marketplaceMarketExitRow` → `marketExitRowVerdict`)에서 꺼내 온다 — 그 파일은
 * `scripts/check_qty_text_parity.py` 가 PC 사본과 대조하는 자리라, 이 줄은 PC 상세가
 * 적는 말과 **같은 글자**가 된다. 갈라지면 마켓에서 「지정가 (체결되지 않을 수 있음)」
 * 을 읽고 복제한 고객이 제 전략 카드에서 **다른 말**을 읽는다.
 *
 * ★이 파일은 PC(`alpha-desktop/src/lib/exitOrderTypeSaved.ts`)의 짝이다★
 * 좁은 목록 행에 넣는 배지(`EXIT_ORDER_TYPE_BADGE`)는 **옮기지 않았다** — 폰은
 * 목록 자체가 카드라 문단을 그대로 적고(hover 가 없어 툴팁이 영영 안 열린다),
 * 이웃 줄(`creditStrategyNote`·`sellAtCloseSavedNote`)도 같은 이유로 문단을 적는다.
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버가 이 칸을 안 주면(`undefined`) **0픽셀** 이다 —
 * 서버 기본값이 `True`(`models.py` · `scheduled_strategy.py:119`)라는 사실로
 * 「시장가다」 라고 단정하면 그 기본값이 바뀌는 날 화면이 거짓말을 한다.
 * `'false'`·`0`·`{}` 꼴도 ⟪모름⟫ 으로 센다 — boolean 만 서버가 준 값으로 본다.
 *
 * ★시장가(기본값)에도 0픽셀이다★ 마켓 상세 표는 둘 다 행을 세우지만(표는 ⟪침묵⟫ 을
 * 시장가로 읽을 길이 없다) 이 자리는 **경고 줄**이고 이웃 줄들과 같은 규칙이다 —
 * ⟪위험한 쪽이 켜진 회만⟫ 적는다. 그러므로 **거의 모든 고객 화면은 0픽셀도 안 바뀐다.**
 *
 * ★끝난 전략에는 0픽셀★ 더 팔 것이 없는 전략에 「어떻게 팔린다」를 앞날의 이야기로
 * 적으면 거짓이다. 문은 같은 카드 이웃들이 쓰는 그 한 벌(`scheduledGroup(...) === 'active'`)
 * 이고, ★`paused` 는 안 막는다★ — 멈춰 둬도 이미 산 보유분은 그대로 남아 재개하면
 * 그 방식으로 팔린다(`creditStrategyNote` 가 문을 넓힌 그 근거와 같다).
 *
 * ★바꾸기 칸 0개★ 읽기 한 줄뿐이다 — 저장된 값 0글자 바뀜 · 실자금 주문 경로 0줄.
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */

import { marketExitRowVerdict } from './marketplaceMarketExitRow';
import { scheduledGroup } from './scheduledPausedView';

/** 전략마켓 상세 표의 그 행 이름 그대로 — PC `exitOrderTypeSaved.ts` 와 한 벌. */
export const EXIT_ORDER_TYPE_LABEL = '청산 주문';

export type ExitOrderTypeSavedKind =
  /** 끝난 전략(청산완료·만료·취소) — 앞날의 이야기를 적지 않는다. */
  | 'closed'
  /** 서버가 이 칸을 안 줬다(구버전) — 단정하지 않는다. */
  | 'absent'
  /** 시장가 청산(기본값·권장) — 적을 위험이 없다. */
  | 'market'
  /** 지정가 청산 — 체결되지 않고 보유가 남을 수 있다. 이 회에만 적는다. */
  | 'limit';

export interface ExitOrderTypeSavedInput {
  /** 조회 응답의 `use_market_exit`. 구버전 서버는 안 준다(`undefined` = 모름). */
  useMarketExit?: unknown;
  /** 그 전략의 상태(`pending_entry`·`entered`·… ). */
  status?: string | null;
}

export interface ExitOrderTypeSavedVerdict {
  kind: ExitOrderTypeSavedKind;
  /** 카드에 적을 한 줄. 적을 것이 없으면 `null`(0픽셀). */
  note: string | null;
}

/**
 * 돌고 있는 이 전략의 청산 주문을 카드에 적어야 하는가 — 그리고 어느 글자인가.
 *
 * 판정과 글자가 **같은 함수**에서 나온다 — 갈라지면 화면이 거짓말을 한다.
 */
export function exitOrderTypeSavedVerdict(
  input: ExitOrderTypeSavedInput,
): ExitOrderTypeSavedVerdict {
  if (scheduledGroup(input.status) !== 'active') return { kind: 'closed', note: null };
  // `true`/`false`(boolean)만 서버가 준 값으로 본다 — `'false'`·`0`·`{}` 는 모름이다.
  const row = marketExitRowVerdict({
    useMarketExit:
      input.useMarketExit === true ? true : input.useMarketExit === false ? false : undefined,
  });
  if (row.kind !== 'limit' || !row.value || !row.note) {
    return { kind: row.kind === 'market' ? 'market' : 'absent', note: null };
  }
  return { kind: 'limit', note: `${EXIT_ORDER_TYPE_LABEL} — ${row.value}. ${row.note}` };
}

/** 카드에 이 줄을 세워야 하는가. */
export function exitOrderTypeSavedApplies(input: ExitOrderTypeSavedInput): boolean {
  return exitOrderTypeSavedVerdict(input).kind === 'limit';
}

/** 카드에 적는 한 줄. 적을 것이 없으면 `null`. */
export function exitOrderTypeSavedNote(input: ExitOrderTypeSavedInput): string | null {
  return exitOrderTypeSavedVerdict(input).note;
}
