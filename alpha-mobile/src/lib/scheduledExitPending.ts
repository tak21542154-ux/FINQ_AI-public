// 폰 예약매매 「종료」 목록 — **청산이 아직 확인되지 않은 회**에 실현손익을 어떻게 말할까.
//
// ★버려지던 칸(2026-09-26 · 기계로 세고 소스로 따라갔다 · 추측 0건)★
// `GET /api/strategies/scheduled` 는 줄마다 `exit_fill_confirmed` 를 실어 보낸다
// (`app/api/routes/scheduled_strategy.py:275~276` 이 `exit_fill_source` 와 함께 싣는다).
// 그런데 그 칸을 **화면에서 읽는 자리가 PC·폰 통틀어 0곳**이었다 — 두 `api` 타입
// 선언(`alpha-desktop/src/api/backend.ts:1745` · `alpha-mobile/src/api/client.ts:1875`)
// 에만 적혀 있고 그리는 자리가 없었다.
//
// ★그 회에 고객이 읽던 것★ 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도
// 행을 청산으로 닫는다(`scheduled_strategy_engine.py:2421~2450`) ::
//   · `status = 'exited'` · `exit_fill_price = <그 시점 현재가>` (체결가가 아니다)
//   · `realized_pnl`·`realized_pnl_pct` 를 **그 가정 가격으로** 계산한다
//   · `exit_fill_confirmed = False` · `exit_fill_source = 'assumed_ack'`
//     (`_fill_confirmation:885` — 「접수 응답만 온 경우」)
// 즉 서버는 「이 손익은 확정이 아니다」를 칸으로 또박또박 적어 보내는데, 종료 내역은
// 그 수를 **확정된 실현손익처럼** 찍었다. 나중에 S3 재폴링·재기동 대사가 진짜 체결가로
// 되쓰면(`_sync_strategy_fill:943~948` 이 `realized_pnl` 을 다시 계산한다) 고객이 이미
// 읽은 수가 **말없이 바뀐다.**
//
// ★진입 쪽은 이미 정직하다 — 그 잣대를 청산에 그대로 옮긴 것이 전부다★
// `app/(tabs)/scheduled.tsx` 의 진입 줄은 `entry_fill_confirmed === false` 를 보고
// 「접수됨 … @ 약 … (체결 확인 중)」이라 적는다. 새 어휘를 짓지 않고 그 규약을 쓴다.
//
// ★구버전 서버는 이 칸을 안 준다★ `undefined` 인 회는 **아무 말도 안 한다** —
// 진입 줄이 적어 둔 그 까닭 그대로다(「0개」와 「모른다」를 가를 근거가 없다).
//
// ★PC 사본과 «한 글자도» 같아야 한다★ `alpha-desktop/src/lib/scheduledExitPending.ts` ·
// `scripts/check_qty_text_parity.py` 가 묶고 있다. 갈라지면 같은 매매를 두 기기로 본
// 고객이 한쪽에서만 「확인 중」을 읽고, 어느 손익이 확정인지 고를 수 없다.

/** 종료 줄의 실현손익이 «확정 전» 임을 말하는 한 문장. */
export const EXIT_PNL_UNCONFIRMED_NOTE =
  '청산 체결 확인 중 — 확정되면 이 실현손익이 바뀔 수 있습니다.';

/**
 * 종료 줄에 붙일 고지. 확정이거나 **모르는 회**에는 `null`(아무 말도 안 한다).
 * ★매도는 체결됐고 가격만 모르는 회는 **다른 문장**이다★ — 아래
 * `exitFillPriceOnlyPending` 머리말의 갈래 둘(`broker`·`reconcile`).
 * @param exitFillConfirmed 서버가 준 `exit_fill_confirmed` 그대로.
 * @param exitFillSource 서버가 준 `exit_fill_source` 그대로(구버전 서버는 `undefined`).
 */
export function exitPnlUnconfirmedNote(
  exitFillConfirmed?: boolean,
  exitFillSource?: string,
): string | null {
  if (exitFillConfirmed !== false) return null;
  return exitFillPriceOnlyPending(exitFillConfirmed, exitFillSource)
    ? EXIT_PRICE_ONLY_UNCONFIRMED_NOTE
    : EXIT_PNL_UNCONFIRMED_NOTE;
}

// ────────────────────────────────────────────────────────────────────────────
// 「청산 체결 확인 중」 은 ⟪아직 안 팔렸을 수 있다⟫ 로 읽힌다 — 그런데 **이미 팔린 것을
// 아는 회**가 있다
//
// ★왜 붙었나(2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡˢʳᶜ · 소스로 세었다 · 추측 0건)★
// 위 한 벌은 `exit_fill_confirmed === false` 하나로 「청산 체결 확인 중」 을 적는다.
// 그 전제는 ⟪확정이 아니면 체결 사실도 모른다⟫ 였는데 **엔진에는 그렇지 않은 갈래가 둘**
// 있다. 서버는 그 갈림을 `exit_fill_source` 로 **진작부터 내려주고 있었다**
// (`routes/scheduled_strategy.py:300` · DTO `src/api/client.ts:2223`) ·
// ★그 칸을 읽는 화면이 PC·폰 합쳐 0곳이었다★(`grep exit_fill_source` — 컴포넌트 0건).
//
// ★확정 못 한 것이 ⟪가격뿐⟫ 인 갈래 둘 — 전부 엔진 소스다★
//   ⑴ `broker` :: 체결 폴링이 **수량은 받고 가격은 못 받은** 회(`fq > 0` · `fp <= 0` ·
//      `full`)도 `row.status = 'filled'` 로 적고 `_sync_strategy_fill` 을
//      `fill_price=fp(=0)` 으로 부른다(`scheduled_strategy_engine.py:1451`~`:1465`).
//      그 함수의 `price_known = fill_price > 0` 이 거짓이라 `exit_fill_confirmed` 는
//      **올라가지 않고 출처만 남는다**(`:933`·`:956`).
//   ⑵ `reconcile` :: 재기동 대사는 ★`status == 'filled'` 일 때만★ 그 함수를 부르고
//      (`:5022`~`:5024`) 가격은 `float(fill_price or 0)` 이라 0 일 수 있다.
//   ⟹ 둘 다 ⟪주식은 실제로 나갔고, 모르는 것은 체결가 하나⟫ 다.
//      (`assumed_ack` 만 ⟪접수만 됐다⟫ 다 — `_fill_confirmation` 이 그 회에만 그 글자를
//       돌려준다(`:887`~`:912`) · `broker`·`paper` 를 그 함수가 돌려줄 때는 언제나
//       `confirmed=true` 와 짝이라 이 갈래에 못 온다 · `balance`(잔고 교차확인)는
//       ★`BUY` + `boundary=='entry'` 에만★ 걸려(`:1477`~`:1480`) 청산에는 **0회**다.)
//
// ★무엇이 거짓인가 — 진입 쪽이 겪은 그 사고의 ⟪반대 방향⟫ 이다★
// 그 둘에서 화면은 「청산 체결 확인 중」 을 적었다 — 고객은 ⟪아직 안 팔렸다⟫ 로 읽는다.
// 그런데 포지션은 **이미 나갔다**.
//   · 안 팔렸다고 읽은 고객이 증권사 앱에서 손으로 한 번 더 팔면, 없는 수량을 파는
//     주문이거나(국내주식) **반대 포지션이 열린다**(코인·선물) — 진입 쪽
//     `entryFillPending` 머리말이 적어 둔 ⟪실자금 이중주문⟫ 의 청산 방향 짝이다.
//   · 반대로 ⟪아직 보유 중⟫ 으로 읽고 기다리는 고객은 이미 닫힌 매매의 손절·익절을
//     계속 지켜본다.
//
// ★새 낱말은 0개다★ 「청산 체결가 확인 중」 은 형제 한 벌
// (`scheduledExitFillPrice.EXIT_FILL_PRICE_PENDING_NOTE`)이 쓰는 **그 글자**이고,
// 뒷토막 「확정되면 이 실현손익이 바뀔 수 있습니다.」 는 위
// `EXIT_PNL_UNCONFIRMED_NOTE` 의 **그 글자 그대로**다 — 바뀌는 것은 앞토막 하나이고,
// 모르는 것을 **이름으로** 부른다(「체결」 → 「체결가」).
//
// ★모르면 종전 그대로다(§178)★ 구버전 서버는 `exit_fill_source` 를 안 준다 —
// 그 회는 ⟪팔린 사실을 아는지⟫ 를 가를 근거가 0개라 종전 문장을 지킨다.
// ★폰 사본과 «한 글자도» 같아야 한다★ 위 머리말의 그 까닭 그대로다.

/** 확정 전인데도 ⟪매도 체결 사실은 확인된⟫ 출처. 둘 다 `OrderExecution.status='filled'` 를 거친다. */
export const EXIT_FILL_QTY_CONFIRMED_SOURCES = ['broker', 'reconcile'] as const;

/** 매도는 체결됐고 **가격만** 모르는 회의 한 문장. 모르는 것을 이름으로 부른다. */
export const EXIT_PRICE_ONLY_UNCONFIRMED_NOTE =
  '청산 체결가 확인 중 — 매도는 체결됐습니다. 확정되면 이 실현손익이 바뀔 수 있습니다.';

/**
 * 「확정은 아직인데, **팔린 것은 안다**」 인 회인가.
 * `exit_fill_source` 를 안 주는 구버전 서버는 `false` — 종전 문장을 지킨다.
 */
export function exitFillPriceOnlyPending(
  exitFillConfirmed?: boolean,
  exitFillSource?: string,
): boolean {
  if (exitFillConfirmed !== false) return false;
  const src = (exitFillSource || '').trim();
  return (EXIT_FILL_QTY_CONFIRMED_SOURCES as readonly string[]).includes(src);
}
