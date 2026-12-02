/**
 * 폰 SNIPER 화면의 **「최근 거래」 장부만** 못 읽은 회에 무엇이라고 말할지 — 규칙 한 곳.
 *
 * ★왜 필요한가(2026-09-24 · 소스로 셌다 · 추측 0건)★ 이 화면의 5초 폴링은 서로 다른
 * 두 라우트를 `Promise.all` 로 묶어 불렀다 —
 *   `GET /api/sniper/{id}/status`(봇 스냅샷·마지막 멈춤 사유) ·
 *   `GET /api/sniper/{id}/trades`(청산 장부·승률·누적 PnL).
 * `Promise.all` 은 **하나만 터져도** 통째로 `catch` 로 간다. 그래서 장부만 죽은 회에도
 * `setFetched(false)` 가 되고 스냅샷은 `setSnap` 까지 못 가서, `sniperPanelView` 가
 * `tone:'failed'` 로 떨어졌다 — `showStats`·`showTrades`·`showControl` 이 전부 꺼져
 * **멀쩡히 답한 봇 상태·진행 포지션·마지막 멈춤 사유·[시작]/[정지] 까지 통째로**
 * 「가동 상태를 확인하지 못했습니다.」 하나로 가려졌다(§178 — 못 읽은 것과 읽은 것을
 * 뭉뚱그리지 않는다).
 *
 * ★그래서 두 칸을 갈라 받고, 죽은 칸만 사유를 말한다★ 이 파일은 그 «죽은 칸» 몫이다.
 * 판정·문장은 PC 의 `alpha-desktop/src/lib/sniperTradeLoad.ts` 와 **같은 한 벌**이다.
 *
 * ★규약은 이 화면이 이미 쓰던 것을 그대로 쓴다★
 *   · 사유 뽑기는 `apiErrorText` 한 벌(경로·상태코드·JSON 껍데기를 걷어낸다).
 *     **해석하지 않는다** — 받은 말을 그 자리에 옮길 뿐이다.
 *   · 한 번이라도 읽은 값은 **지우지 않고 언제 것인지 밝힌다.** 지우면 깜빡이고,
 *     고객이 마지막으로 확인된 장부마저 못 보게 된다.
 *   · 한 번도 못 읽었으면 **건수를 사실로 말하지 않는다** — 「0건」·「거래 기록 없음」·
 *     「이 봇은 주문을 내지 않습니다」는 «읽었는데 0건» 일 때만 참이다.
 *
 * ★PC 와 «시각을 적는 방식» 만 다르다★ PC 는 경과 시간(`profitFetchedAtNote` —
 * 「N분 전에 받은 값」)을 쓰는데, 폰에는 그 한 벌이 없고 대신 **벽시계 시각**으로
 * 적는 규약이 이미 서 있다(경과 시간을 쓰면 매초 다시 그려야 해서 저사양 기기에서
 * 값이 비싸다). 그 규약은 그대로 둔다.
 *
 * ★그런데 «어느 벽시계» 인가가 같지 않았다 — 고친 자리다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★
 * 이 줄은 `measuredClockText`(`pendingMeasuredAt.ts`)를 그대로 불렀는데, 그 함수는
 * `getHours()` — 즉 **기기 시간대**이고, 시간대 표기가 **0글자**이며 날짜가 **없다.**
 * 저쪽(`pendingMeasuredAt`)에서는 그것이 맞는다 — 그 줄은 **방금 조회가 성공한 회**에만
 * 서므로(`pendingMeasuredNote` 의 `measured` 가드) 몇 초 전의 사실이다. 그런데 이 줄은
 * **조회가 계속 실패하고 있는 회**에만 서기 위해 만들어진 것이라, 그 값은 **어제 것일
 * 수도 있다**(화면을 열어 장부를 한 번 읽은 뒤 폰을 덮어 두었다가, 다음날 네트워크가
 * 없는 자리에서 다시 여는 회). 그러면 「아래 값은 14:03 에 읽은 것입니다」가 **어제의
 * 승률·누적 실현손익을 오늘 14:03 에 잰 값**으로 읽힌다(§178). 돈이 오간 줄이다.
 *
 * ★그래서 시각을 KST 로 못 박고, «오늘이 아니면 날짜까지» 적는다★ 산술을 이 파일에
 * 사본으로 만들지 않고 폰이 이미 쓰는 한 벌(`kstLabel` — 전략·봇 체결 시각과 예약매매
 * 카드가 이미 그것을 쓴다)을 그대로 부른다. 내는 글자도 그 자리들과 같다
 * (`15:42 KST` · `09/24 15:42 KST`). 경과 시간을 안 쓰니 매초 다시 그리지도 않는다.
 * ★날짜를 가르는 잣대도 같은 한 벌이다★ 시각만 KST 로 적고 「오늘인가」를 기기 날짜로
 * 재면 KST 자정 언저리에 **KST 시각 + 기기 날짜** 라는 섞인 답이 나온다
 * (`instanceFills.instanceFillTimeText` 가 같은 까닭으로 `isSameKstDay` 를 쓴다).
 */

import { apiErrorText } from './apiErrorText';
import { isSameKstDay, kstDayTimeLabel, kstTimeLabel } from './kstLabel';

/** 어느 갈래에서도 참인 관측 사실. 원인을 단정하지 않는다. */
export const SNIPER_TRADES_UNREAD_HEAD = '최근 거래 장부를 읽지 못했습니다';
/** 사유를 한 마디도 못 얻었을 때 할 말 — 봇 상태 쪽과 같은 문장이다. */
export const SNIPER_TRADES_UNREAD_ADVICE = '로그인과 서버 연결을 확인해주세요.';
/** 한 번도 못 읽은 회 — 아래 칸이 **비어 있는 이유**가 이것이다. */
export const SNIPER_TRADES_NEVER_TAIL =
  '아래 건수·승률·누적 실현손익은 확인되지 않았습니다.';
/** 예전 값이 손에 남아 있는데 시각조차 모를 때. */
export const SNIPER_TRADES_STALE_UNKNOWN_TAIL =
  '아래 값은 마지막으로 읽은 시점의 것이며 지금 값이 아닙니다.';

export interface SniperTradeLoadView {
  /** 장부 칸 머리에 세울 한 줄. 잘 읽고 있으면 `null`. */
  note: string | null;
  /**
   * 건수(머리글 `(N)`)·승률·「거래 기록 없음」 사유를 **사실로 말해도 되는가**.
   * 한 번도 못 읽었으면 `false` — 그때 `0` 은 측정값이 아니다.
   */
  counted: boolean;
}

/**
 * 「마지막으로 읽은 시각」 한 칸 — **KST** 로 적고, 오늘이 아니면 **날짜까지** 적는다.
 * 못 읽는 값이면 빈 문자열이다(§178 — 시각을 지어내지 않는다).
 *
 * ★꼴을 새로 만들지 않았다★ 폰 `instanceFills.instanceFillTimeText` 와 **같은 세 줄**이다
 * (`kstTimeLabel` · `isSameKstDay` · `kstDayTimeLabel`).
 */
export function sniperTradesReadAtLabel(readAt: number | null, now?: Date): string {
  if (readAt === null || !Number.isFinite(readAt) || readAt <= 0) return '';
  const iso = new Date(readAt).toISOString();
  const hm = kstTimeLabel(iso);
  if (!hm) return '';
  return isSameKstDay(iso, now || new Date()) ? hm : kstDayTimeLabel(iso);
}

/**
 * @param failed     마지막 장부 요청이 터졌는가
 * @param answered   장부를 **한 번이라도** 성공적으로 읽은 적이 있는가
 * @param readAt     마지막으로 성공적으로 읽은 시각(epoch ms · 폰 시계). 모르면 `null`.
 * @param failError  터졌을 때 던져진 값. ★해석하지 않는다★
 * @param now        「오늘인가」를 가르는 기준 시각. 생략하면 지금(시험이 못박을 수 있게 둔다).
 */
export function sniperTradeLoadView(args: {
  failed: boolean;
  answered: boolean;
  readAt: number | null;
  failError?: unknown;
  now?: Date;
}): SniperTradeLoadView {
  const { failed, answered, readAt } = args;
  if (!failed) return { note: null, counted: answered };

  const why = apiErrorText(args.failError, SNIPER_TRADES_UNREAD_ADVICE).trim();
  const reason = !why || why === SNIPER_TRADES_UNREAD_ADVICE
    ? SNIPER_TRADES_UNREAD_ADVICE
    : why;

  // 한 번도 못 읽었다 — 보여 줄 값 자체가 없다. 건수를 사실로 말하지 않는다.
  if (!answered) {
    return {
      note: `${SNIPER_TRADES_UNREAD_HEAD} — ${reason} ${SNIPER_TRADES_NEVER_TAIL}`,
      counted: false,
    };
  }

  // 예전 값이 손에 남아 있다 — 지우지 않고 **언제 것인지** 밝힌다.
  const at = sniperTradesReadAtLabel(readAt, args.now);
  const tail = at
    ? `아래 값은 ${at} 에 읽은 것입니다. 그 사이 청산이 더 있었을 수 있습니다.`
    : SNIPER_TRADES_STALE_UNKNOWN_TAIL;
  return {
    note: `${SNIPER_TRADES_UNREAD_HEAD} — ${reason} ${tail}`,
    counted: true,
  };
}
