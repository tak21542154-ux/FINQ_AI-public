/**
 * ★PC 사본이다 — 정본은 폰이고 두 벌이 갈리지 않게 못박아 두었다★
 * `alpha-mobile/src/lib/scheduledPerfState.ts` 와 **같은 글자**여야 한다
 * (`scripts/check_qty_text_parity.py` 의 짝 「예약매매 성과 카드 갈래 판정」).
 *
 * ★왜 PC 에 생겼나(2026-10-08 · 조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᵖᵉʳᶠ`)★ 서버는 2026-09 부터
 * `GET /api/strategies/scheduled/performance` 로 예약매매 누적 성과를 내려주는데
 * **PC 는 그 호출이 0건**이었다(`grep -rn 'scheduled/performance' alpha-desktop/src`
 * → 0건). 폰 쪽 `scheduledCycleSummary.ts` 머리말이 「★PC 짝은 없다★ … 데스크톱에
 * 같은 카드를 만드는 회차가 오면 **이 모듈을 옮겨서** 쓰고 두 벌로 적지 마라」 고
 * 적어 둔 그 자리다 — 이 회차가 옮겼고, 갈림은 파서가 막는다.
 *
 * 아래 머리말은 폰 정본 그대로다(판정 규칙의 근거라 깎지 않는다).
 */
/**
 * 예약 매매 탭의 **'전략 성과' 카드**가 무엇을 그려도 되는지 정한다.
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/scheduled.tsx:74` 의 `load()` 끝자락:
 *
 * ```ts
 * try { const p = await api.getScheduledPerformance(); setPerf(p.data); }
 * catch { setPerf(null); }
 * ```
 *
 * 조회가 실패하면 **손에 들고 있던 성과까지 버렸고**, 카드는
 * `perf && perf.closed_trades > 0` 조건에서 떨어져 **통째로 사라졌다.**
 * 이 탭은 `useFocusInterval(load, 15000)` 로 15초마다 다시 부른다 — 즉
 * 폴링 한 번이 끊기면 잘 보이던 「전략 성과 · 총 실현손익 · 승률」이
 * **아무 말 없이 없어진다.** 고객이 읽는 뜻은 둘 중 하나다.
 *  · 성과가 초기화됐다(청산 기록이 날아갔다)
 *  · 원래 볼 것이 없었다
 * 둘 다 사실이 아니다. 서버는 실패를 말했는데 화면은 그 말을 버렸다(§178).
 *
 * ★거짓을 말하지는 않았다★ 옛 코드도 못 받은 것을 「실현손익 0원」으로 찍지는
 * 않았다(`closed_trades > 0` 가 막았다). 여기서 고치는 것은 **말하지 않은 것** —
 * 왜 카드가 없어졌는지 고객이 알 방법이 하나도 없던 것이다.
 *
 * ★목록은 이미 갈랐는데 성과만 안 갈랐다★ 같은 화면의 목록은 `3f9998a7`
 * (`scheduledListState.ts`)에서 `failed`/`stale`/`empty` 로 갈라 놓았다.
 * 이 모듈은 그 갈래를 **성과 카드에 같은 모양으로** 붙인다.
 *
 * 이 모듈은 판정만 한다. 조회·등록·취소 호출 경로는 한 줄도 건드리지 않는다.
 */

export type ScheduledPerfTone =
  /** 첫 조회가 아직 안 끝났다. */
  | 'loading'
  /** 조회가 실패했고 보여 줄 성과가 하나도 없다 — 성과가 있는지 **모른다**. */
  | 'failed'
  /** 조회는 실패했지만 직전 응답이 손에 있다 — 낡았을 수 있다. */
  | 'stale'
  /** 조회는 됐고, 청산된 거래가 정말 하나도 없다. */
  | 'empty'
  /** 조회가 됐고 그릴 성과가 있다. */
  | 'ready';

/**
 * 카드가 실제로 읽는 것은 `closed_trades` 하나다(그 값이 0 이면 나머지 수치는
 * 집계할 것이 없다). 순수 모듈로 두기 위해 `ScheduledPerformance` 전체를
 * 끌어오지 않고 이만큼만 받는다.
 */
export interface ScheduledPerfLike {
  closed_trades?: number | null;
}

export interface ScheduledPerfInput {
  /** 성과 조회를 한 번이라도 **끝냈는가**(성공·실패 무관). */
  attempted?: boolean;
  /** 마지막 성과 조회가 **성공**했는가(청산 0건이어도 성공일 수 있다). */
  fetched?: boolean;
  /** 마지막 조회 실패 사유(서버가 준 문장). 없으면 붙이지 않는다. */
  errorText?: string | null;
  /** 지금 화면이 들고 있는 성과(직전 성공 응답). 없으면 `null`. */
  perf?: ScheduledPerfLike | null;
}

export interface ScheduledPerfView {
  tone: ScheduledPerfTone;
  /** 카드 상자를 그려도 되는가. */
  showCard: boolean;
  /** 실현손익·승률 **수치**를 그려도 되는가. */
  showStats: boolean;
  /** 수치 대신, 또는 수치 밑에 놓을 한 줄. 없으면 `null`. */
  notice: string | null;
}

const NOTICE_FAILED = '전략 성과를 불러오지 못했습니다 — 아래로 당겨 다시 시도해주세요.';
const NOTICE_STALE = '마지막으로 받은 성과입니다 · 최신 값을 받지 못했습니다';

/** 사유가 있으면 괄호로 덧붙인다. 지어내지 않는다. */
function withReason(base: string, errorText?: string | null): string {
  const reason = (errorText ?? '').trim();
  return reason ? `${base} (${reason})` : base;
}

/** `closed_trades` 를 정수로 읽는다. 숫자가 아니면 0 으로 본다(수치를 안 그린다). */
function closedTrades(perf?: ScheduledPerfLike | null): number {
  if (!perf) return 0;
  const n = Number(perf.closed_trades ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

/**
 * ★'모른다' 를 '없다' 로도 '0' 으로도 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 직전 성과를 들고 있으면 마지막 조회가 실패해도
 * 카드를 숨기지 않는다 — 폴링 한 번이 끊겼다고 실제로 있는 청산 기록을
 * 지우지 않는다. 대신 낡았을 수 있다는 말을 카드 안에 붙인다.
 */
export function scheduledPerfView(input: ScheduledPerfInput): ScheduledPerfView {
  const attempted = input.attempted === true;
  const fetched = input.fetched === true;
  const closed = closedTrades(input.perf);

  if (closed > 0) {
    if (attempted && !fetched) {
      return {
        tone: 'stale',
        showCard: true,
        showStats: true,
        notice: withReason(NOTICE_STALE, input.errorText),
      };
    }
    return { tone: 'ready', showCard: true, showStats: true, notice: null };
  }

  // 조회는 됐는데 청산이 0 건이다 — 진짜 계좌 사실이다.
  // 옛 화면처럼 카드를 안 그린다(진행중 목록·빈 상태가 이미 그 자리를 말한다).
  if (fetched) {
    return { tone: 'empty', showCard: false, showStats: false, notice: null };
  }

  // ★여기가 이 조각이 고치는 자리★ 못 받았으면 사라지지 말고 사유를 말한다.
  if (attempted) {
    return {
      tone: 'failed',
      showCard: true,
      showStats: false,
      notice: withReason(NOTICE_FAILED, input.errorText),
    };
  }

  return { tone: 'loading', showCard: false, showStats: false, notice: null };
}
