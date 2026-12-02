/**
 * 폰 「예약 매매」 진행중 탭의 **요약 세 칸**(감시중 · 보유중 · 총 투입)과
 * 그 아래 일시정지 고지를 정한다.
 *
 * ★고치기 전에 있던 것 — 소스로 셌다★ PC 매매화면 '전략' 탭
 * (`alpha-desktop/src/components/trading/StrategyRunList.tsx:264~`)에는 이 세 칸이
 * 있는데 폰 `app/(tabs)/scheduled.tsx` 에는 **집계 칸 자체가 없었다.** 폰은
 * 「진행중 (12)」라는 건수 하나만 적었다. 그래서 폰만 들고 있는 고객은
 *  · 지금 몇 개가 **보유 중**(이미 진입해 실자금이 들어가 있는 것)이고 몇 개가
 *    아직 **감시 중**인지,
 *  · 그 전략들에 **얼마를 넣어 뒀는지**
 * 를 목록을 끝까지 손으로 훑기 전에는 알 수 없었다.
 *
 * ★같은 잣대를 새로 만들지 않는다★ 판정 규칙은 전부 PC·백엔드에 이미 있는 것을
 * 그대로 쓴다. 통화 구분은 PC `scheduledCurrency`(`alpha-desktop/src/api/backend.ts`)
 * 와 같은 규칙이고, 정지 전 상태(`[paused_from=X]`)는 폰이 이미 전략마다 쓰고 있는
 * `scheduledPausedView` 한 벌을 그대로 부른다 — 요약이 배지·[재개] 힌트와 다른
 * 말을 하면 안 된다.
 *
 * 이 모듈은 **세기만** 한다. 등록·취소·재개 호출 경로는 한 줄도 건드리지 않는다.
 */
import { scheduledPausedView } from './scheduledPausedView';

/** 이 모듈이 보는 최소한의 칸(`ScheduledStrategyDto` 의 부분집합). */
export interface ScheduledRunSummaryRow {
  status?: string | null;
  note?: string | null;
  exit_reason?: string | null;
  entry_size_type?: string | null;
  entry_size_value?: number | null;
  asset_class?: string | null;
  /** 진입 체결 수량 — 마커가 복귀 status 를 말해 주지 않을 때 서버가 보는 그 칸. */
  entry_fill_qty?: number | null;
}

export interface ScheduledRunPausedNote {
  /** 일시정지 건수. 0 이면 고지 자체를 그리지 않는다. */
  count: number;
  /** 그중 **보유 중이던**(`paused_from=entered`) 건수. */
  heldCount: number;
  /** 정지 전 상태가 기록에 없어 **모르는** 건수. */
  unknownCount: number;
  /** 그중 연속실패 자동정지 건수. */
  circuitCount: number;
  headline: string;
  heldLine: string | null;
  unknownLine: string | null;
  heldAmountLine: string | null;
}

export interface ScheduledRunSummary {
  /** 감시중(`pending_entry`) 건수. */
  watching: number;
  /** 보유중(`entered`) 건수. */
  holding: number;
  investedKrw: number;
  investedUsd: number;
  /**
   * 「총 투입」 칸에 찍을 줄. 셀 수 있는 금액이 하나도 없으면 빈 배열이고,
   * 그때 화면은 '—' 를 찍는다 — 0원이라고 말하지 않는다(§178).
   */
  investedLines: string[];
  /** 금액이 아닌 크기(계약 수·잔고 비율)로 등록해 합계에 못 넣은 건수. */
  nonMoneyCount: number;
  /** 그 건수를 밝히는 한 줄(없으면 null). */
  nonMoneyNote: string | null;
  /**
   * 분할매수·분할매도가 도는 중인 전략 고지(`splitProgressLines`).
   * 0건이면 빈 배열이고, 그때 화면은 줄 자체를 그리지 않는다.
   */
  splitLines: string[];
  paused: ScheduledRunPausedNote;
}

/**
 * 예약매매 정산 통화 — 자산군이 정한다.
 * ★PC `scheduledCurrency` 와 같은 규칙이다★ 미국주식·글로벌 현물/선물=USD,
 * 나머지(국내주식·코인 원화마켓·국내선물옵션·모르는 자산군)=KRW.
 */
export function scheduledCurrency(assetClass?: string | null): 'KRW' | 'USD' {
  const ac = String(assetClass || '').toLowerCase();
  return ac === 'us_stock' || ac === 'spot' || ac === 'futures' ? 'USD' : 'KRW';
}

/**
 * 투입금이 '금액' 인가 — `entry_size_type` 이 **무엇을 세는지** 본다.
 * krw/usdt(·미지정)=정산 통화 금액 · shares=계약·주 수 · percent_balance=잔고 비율.
 * ★금액이 아닌 것을 합계에 더하면 안 된다★ 3계약 + 20% + 100,000원 = 100,023 은
 * 없는 숫자다(PC `isMoneySize` 와 같은 잣대).
 */
function isMoneySize(row: ScheduledRunSummaryRow): boolean {
  const st = String(row.entry_size_type || '').toLowerCase();
  return st !== 'shares' && st !== 'percent_balance';
}

/** 원화 표기 — PC 요약 '총 투입' 과 같은 벌('만'). */
function krwShort(v: number): string {
  return `${(v / 10000).toFixed(1)}만`;
}

function usdShort(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * 금액 합계에 못 들어간 건수를 밝히는 토막.
 *
 * ★PC 짝이 이 말을 안 하고 있었다(2026-09-26 · 소스로 셌다)★
 * `alpha-desktop/src/lib/strategyRunPausedSummary.ts` 는 합계가 있는 회에
 * `… 50.0만원 · 외 1건` 이라고만 적어 **그 1건이 무엇인지도 왜 빠졌는지도**
 * 어디에도 없었다. 같은 계좌를 두 기기에서 본 고객이 같은 사실을 두 가지 말로
 * 읽으면 안 되므로, 이 문장을 이름 있는 한 벌로 내려 두 쪽이 같은 것을 부른다
 * (`scripts/check_qty_text_parity.py` 가 갈라지는 것을 막는다).
 */
export function pausedNonMoneyTail(count: number): string {
  return `계약 수·잔고 비율로 등록한 ${count}건은 금액이 아니라서 넣지 않았습니다`;
}

/**
 * 분할매수·분할매도가 **도는 중인** 전략을 밝히는 고지.
 *
 * ★고치기 전에 있던 것 — 소스로 셌다(2026-09-27)★ 위 요약 세 칸(감시중·보유중·
 * 총 투입)은 `pending_entry`/`entered` 만 센다. 그런데 분할매수는 **첫 조각이
 * 체결된 뒤** 상태가 `entering` 이 되고(`scheduled_strategy_engine.py:3584`),
 * 분할매도는 남은 수량이 있는 동안 `exiting` 이다(`:3798`). 즉 그 전략들은
 * **돈이 이미 들어가 있는데** 「보유중」에도 「총 투입」에도 안 들어가, 분할매수
 * 3회로 하나만 걸어 둔 고객은 첫 조각이 체결되는 순간 요약이
 *   감시중 0개 · 보유중 0개 · 총 투입 —
 * 가 된다. 조각 사이는 휴장·연휴를 건너 **며칠**이라(`:4470`) 지나가는 순간이
 * 아니다 — 일시정지가 그랬던 것과 **같은 부류**다.
 *
 * ★세 칸의 뜻은 안 바꾼다★ 일시정지 고지가 세운 선례를 그대로 따른다 — 세 칸은
 * 지금 «감시» 와 «진입 완료» 만 세는 자리로 두고, 빠진 만큼을 아래 줄로 덧붙인다.
 * ★금액을 늘려 적지 않는다(§178)★ `entry_size_value` 는 **등록 금액**이라
 * 분할이 도는 중에는 그만큼이 아직 다 나가지 않았다. 그래서 「총 투입」에
 * 더하지 않고, 등록 금액으로만 밝히며 아직 전부 투입되지 않았다고 적는다.
 */
export function splitProgressLines(
  buyCount: number,
  sellCount: number,
  amounts: string[],
  nonMoneyCount: number,
): string[] {
  const total = buyCount + sellCount;
  if (total <= 0) return [];
  const kinds: string[] = [];
  if (buyCount > 0) kinds.push(`분할매수 중 ${buyCount}개`);
  if (sellCount > 0) kinds.push(`분할매도 중 ${sellCount}개`);
  const lines = [
    `⏳ 분할 진행중 ${total}개 (${kinds.join(' · ')}) — 위 감시중·보유중 집계에 들어 있지 않습니다`,
    '이미 체결된 앞 조각만큼 포지션이 남아 있습니다 — 남은 조각은 다음 점검에서 이어집니다(휴장이면 개장 뒤).',
  ];
  let amountLine: string | null = null;
  if (amounts.length > 0) {
    amountLine = `분할 진행중 전략의 등록 금액 ${amounts.join(' · ')} — 아직 전부 투입되지는 않았습니다`;
  }
  if (nonMoneyCount > 0) {
    const tail = pausedNonMoneyTail(nonMoneyCount);
    amountLine = amountLine ? `${amountLine} (${tail})` : tail;
  }
  if (amountLine) lines.push(amountLine);
  return lines;
}

/**
 * 분할 진행 배지에 붙는 「체결한 조각 / 전체 조각」 토막 — 없으면 빈 문자열.
 *
 * ★고치기 전에 있던 것(2026-09-27 · 소스로 셌다 · 추측 0건)★ 배지는
 * 「분할매수 중」·「분할매도 중」이라고만 적었다(조각 `ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ` 가 세운 글자).
 * 그런데 엔진은 조각을 체결할 때마다 `split_buy_done`·`split_sell_done` 을 올리고
 * (`scheduled_strategy_engine._split_buy_tranche:3566` · `_split_sell_tranche:3764`),
 * 텔레그램·체결기록에는 **「분할매수 2/3번째 조각」이라고 이미 적고 있었다**(`:3474`).
 * 그 수가 목록 응답에 실리지 않아 화면만 못 읽었다 — 그래서 3회로 걸어 둔 고객이
 * 「지금 몇 조각이 나갔나」를 목록에서 알 길이 없었다. 조각 사이는 휴장·연휴를
 * 건너 **며칠**이라(`:4470`) 그동안 내내 같은 배지만 떠 있었다.
 *
 * ★모르는 회에는 한 글자도 안 적는다(§178)★
 * · 분할이 아닌 전략(`count <= 1`)에는 안 붙인다 — 「1/1」은 뜻이 없다.
 * · 서버가 진행분을 안 실어 보낸 회(구버전 백엔드 → `undefined`)에는 안 붙인다.
 *   0 으로 가정하면 «아직 한 조각도 안 나갔다» 는 거짓을 적게 된다.
 * · 서버가 준 수를 손보지 않는다(자르거나 채우지 않는다).
 *
 * @param status 전략 상태. `entering`(분할매수 중)·`exiting`(분할매도 중)만 본다.
 * @returns `"2/3"` 꼴, 또는 적을 것이 없으면 `''`.
 */
export function splitTrancheProgressText(
  status: string | null | undefined,
  buyDone: number | null | undefined,
  buyCount: number | null | undefined,
  sellDone: number | null | undefined,
  sellCount: number | null | undefined,
): string {
  const st = String(status ?? '').trim();
  const isBuy = st === 'entering';
  const isSell = st === 'exiting';
  if (!isBuy && !isSell) return '';
  const rawDone = isBuy ? buyDone : sellDone;
  const rawCount = isBuy ? buyCount : sellCount;
  if (rawDone === null || rawDone === undefined) return '';
  const done = Number(rawDone);
  const count = Number(rawCount);
  if (!Number.isFinite(done) || !Number.isFinite(count)) return '';
  if (done < 0 || count <= 1) return '';
  return `${Math.trunc(done)}/${Math.trunc(count)}`;
}

/**
 * 이 전략은 **분할 조각이 도는 중**인가(`entering`·`exiting`).
 *
 * ★왜 필요한가(2026-09-27 · 소스로 셌다 · 추측 0건)★ 엔진은 분할 조각이 못 나가는
 * 회마다 «언제 이어지는지» 를 제 손으로 적어 둔다 ::
 *   `휴장(추석연휴) — 남은 분할매수 조각은 10/02(목) 09:00 부터 이어집니다.`
 *   (`scheduled_strategy_engine.py:4474`·`:4510` — 분할매도도 같은 자리)
 *   `접수 시간대 밖 …` (`_kr_offhours_note` · `_us_stock_closed`)
 * 그 문장은 `last_check_note` 로 목록 응답에 **이미 실려 온다.**
 * ★그런데 그것을 그리는 조건에서 이 두 상태가 빠져 있었다★
 *   · PC `StrategyRunList:773` — `isPaused && (…)` 라 **일시정지에만** 그렸다.
 *   · 폰 `app/(tabs)/scheduled.tsx:1441` — `isActive`(`pending_entry`·`entered`)만.
 * 즉 분할매수가 도는 전략은 두 화면 **어디에서도** 그 문장을 못 봤다. 조각 사이는
 * 휴장·연휴를 건너 **며칠**이라, 고객은 그동안 「고장인가 대기인가」를 물을 곳이
 * 0곳이었다 — 바로 위 배지가 「분할매수 중 1/3」 까지 말하게 된 뒤에도 그랬다.
 *
 * ★새 문장을 한 줄도 짓지 않는다(§178)★ 화면은 엔진이 적은 그 문장을 그대로 그린다.
 * 그려야 하는가만 여기서 가른다 — 두 화면이 갈리면 한쪽 기기만 사유를 못 본다.
 */
export function splitTrancheRunning(status: string | null | undefined): boolean {
  const st = String(status ?? '').trim();
  return st === 'entering' || st === 'exiting';
}

/**
 * 「🔍 점검 진단」을 그려도 되는 상태인가 — **엔진이 아직 이 줄을 보고 있는가**.
 *
 * ★왜 필요한가(2026-09-27 · 소스로 셌다 · 추측 0건)★ 엔진은 30초마다 평가하고 그
 * 결과를 `last_check_note` 에 다시 쓴다(`throttle_sec=300` 이라 같은 문장은 5분까지
 * 안 고친다). 그 문장이 「지금 무슨 일이 일어나는가」로 읽히는 것은 엔진이 **아직 그
 * 전략을 보고 있는 동안**뿐이다.
 *   · `pending_entry`·`entered` — 감시중·보유중. 30초마다 다시 쓴다.
 *   · `entering`·`exiting` — 분할 조각이 도는 중. 조각 사이는 며칠이다(`engine:4470`).
 * 끝난 전략(`exited`·`expired`·`cancelled`)에 그리면 며칠 전 「조건 충족 대기」를
 * 지금 상태처럼 적는 거짓이 된다(§178) — 그래서 종료 상태는 뺀다.
 *
 * ★`paused` 는 여기 없다★ 멈춘 전략은 엔진이 더 보지 않아 이 문장이 그 자리에서
 * 굳는다. PC 는 그 상태를 일시정지 사유 상자가 따로 맡고(그 상자 안에 이 줄이 딸려
 * 나온다), 이 판정은 «엔진이 도는 중» 만 가른다.
 *
 * ★어디가 비어 있었나★ PC 매매화면 '전략' 탭(`StrategyRunList:780`)은 이 상자를
 * `isPaused || splitTrancheRunning` 에만 그려 **감시중·보유중 전략의 사유를 숨겼다** —
 * 폰(`scheduled.tsx:1447`)과 PC 예약매매 패널(`ScheduledStrategyPanel:1545`)은 그린다.
 * 즉 같은 계정을 어느 화면으로 보느냐에 따라 사유가 보이거나 안 보였다.
 */
export function checkNoteWhileWatching(status: string | null | undefined): boolean {
  const st = String(status ?? '').trim();
  return st === 'pending_entry' || st === 'entered' || splitTrancheRunning(st);
}

/** 매수정지 배지 문구 — PC `StrategyRunList` 가 쓰던 그 글자 그대로다(새 어휘 0글자). */
export const BUY_HALTED_BADGE = '⏸ 매수정지';
/** 그 배지의 풀이 — PC 가 `title`(마우스 툴팁)로만 주던 원문 그대로다. */
export const BUY_HALTED_HINT = '매수정지 — 신규매수만 차단, 매도(청산)는 계속됩니다';
/**
 * 툴팁이 없는 화면(폰)이 그 풀이를 **보이게** 적는 한 줄. 위 두 벌을 잇는 것뿐이다.
 * 폰에는 hover 가 없어 `title` 로 숨기면 아무도 못 읽는다.
 */
export const BUY_HALTED_LINE = `⏸ ${BUY_HALTED_HINT}`;

/**
 * 멈춰 둔 전략의 풀이 — **지금 무엇이 멈췄고, 재개하면 무엇이 그대로인가.**
 *
 * ★왜 문구를 갈랐나(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ · 소스로 셌다 · 추측 0건)★
 * 위 `BUY_HALTED_HINT`(「신규매수만 차단, 매도는 계속됩니다」)를 `paused` 줄에
 * 그대로 걸면 거짓이다 — 그 전략은 매도까지 멈춰 있다(§178). 그래서 2026-09-27 부터
 * 이 배지·줄은 `paused` 를 **빼** 두었는데, 그 결과 멈춰 둔 전략에서는 매수가 막혀
 * 있다는 사실이 폰·PC 어디에도 0곳이 됐다.
 *
 * ★그 사실은 재개해도 남는다 — 백엔드를 셌다★ `/pause`
 * (`routes/scheduled_strategy.py:1444`)도 `/resume`(`:1495`)도 `buy_halted` 를
 * 건드리지 않고, 복귀 규칙 한 벌인 `scheduled_strategy_engine.resume_strategy_row`
 * (`:1957`)도 그 칸을 **안 지운다**(status·서킷브레이커 카운터·마커만 손댄다).
 * `False` 로 되돌리는 곳은 `/resume-buy`(`:1557`) 하나뿐이다. 즉 매수정지해 둔
 * 전략을 일시정지했다가 [전략 재개] 를 누르면 **신규매수는 계속 막힌 채로 돌아온다** —
 * 조건이 맞아도 안 사고, 물타기도 남은 분할 조각도 안 나가는데 화면은 여태 그것을
 * 한 글자도 안 적었다.
 *
 * ★앞날의 일로 적는다 — 지금 막혀 있다고 말하지 않는다★ 지금은 매수·매도가 둘 다
 * 멈춘 것이 맞으므로 「신규매수만」이라고 쓰지 않는다. 적는 것은 재개 뒤의 상태다.
 */
export const BUY_HALTED_PAUSED_HINT =
  '매수정지 — 지금은 전체 정지(일시정지)입니다. 재개하면 매도는 돌아오지만 신규매수는 계속 막혀 있습니다';

/**
 * 「⏸ 매수정지」 배지·줄에 붙일 **풀이 한 줄** — 상태에 맞는 것을 고른다.
 *
 * 판정을 새로 짓지 않았다 :: 엔진이 이 칸을 보는 넷
 * (`checkNoteWhileWatching`)이면 종전 문구, 되돌릴 수 있는 `paused` 면 위의
 * 재개 고지, 끝난 셋에는 종전과 같이 `''`(0픽셀)이다.
 *
 * @returns 풀이 한 줄, 또는 적을 것이 없으면 `''`.
 */
export function buyHaltedHintText(
  status: string | null | undefined,
  buyHalted: boolean | null | undefined,
): string {
  if (buyHalted !== true) return '';
  const st = String(status ?? '').trim();
  if (st === 'paused') return BUY_HALTED_PAUSED_HINT;
  return checkNoteWhileWatching(st) ? BUY_HALTED_HINT : '';
}

/**
 * 툴팁이 없는 화면(폰·PC 예약매매 카드)이 그 풀이를 **보이게** 적는 한 줄.
 * `BUY_HALTED_LINE` 을 상태별로 고르는 것뿐이다 — 새 어휘 0글자.
 */
export function buyHaltedLineText(
  status: string | null | undefined,
  buyHalted: boolean | null | undefined,
): string {
  const hint = buyHaltedHintText(status, buyHalted);
  return hint ? `⏸ ${hint}` : '';
}

/**
 * 「⏸ 매수정지」를 적어도 되는가 — 이 전략은 **신규매수만** 막혀 있는가.
 *
 * ★무엇이 비어 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ 백엔드에 매수정지
 * 라우트가 두 벌 있고(`scheduled_strategy.py:1536` `/halt-buy` · `:1557` `/resume-buy`)
 * 목록·상세 응답은 `buy_halted` 를 진작부터 실어 보낸다(`:308`). 그런데 그 칸을 읽는
 * 자리는 **PC 매매화면 '전략' 탭 하나**뿐이었다 — 폰(`app/(tabs)/scheduled.tsx`)과
 * PC 예약매매 패널(`ScheduledStrategyPanel`)은 `git grep buy_halted` 로 **0곳**이다.
 * 그래서 PC 에서 매수정지를 켜 둔 고객이 폰으로 같은 전략을 보면 그냥 「감시중」·
 * 「보유중」이고, 조건이 맞아도 안 사는 까닭 · 물타기가 안 나가는 까닭 · 남은 분할
 * 조각이 안 나가는 까닭을 물을 곳이 없었다.
 *
 * ★엔진이 실제로 하는 일만 적는다(§178)★ `scheduled_strategy_engine` 이 이 칸을
 * 보는 자리는 셋이다 :: `pending_entry` 진입 보류(`:4282`) · `entering` 남은 분할매수
 * 조각 보류(`:4474`) · `entered` 물타기 건너뛰기(`:4589`). **매도(청산)는 어느
 * 갈래에서도 막지 않는다** — 그래서 「신규매수만 차단」이라고 적는다.
 *
 * ★끝난 전략에는 안 적는다★ 이 칸은 청산 뒤에도 그대로 남는다(`False` 로 되돌리는
 * 곳은 `/resume-buy` 하나뿐이고 엔진·청산 경로에는 0곳이다). 그런데 엔진은 종료
 * 상태를 더 보지 않으므로, 청산완료·만료·취소 줄에 「매수정지」를 적으면 지금
 * 무언가 막혀 있다는 거짓이 된다 — PC 가 2026-09-27 까지 실제로 그랬다.
 * `paused` 는 **문구를 갈라** 적는다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ) — 그 전략은
 * 매수·매도가 **둘 다** 멈춘 것이라 「신규매수만 차단」은 거짓이지만, 그 칸은 재개해도
 * 지워지지 않는다(`resume_strategy_row` — 근거는 위 `BUY_HALTED_PAUSED_HINT`).
 * 2026-09-27〜28 에는 그 거짓을 피하려고 아예 **버렸고**, 그 결과 멈춰 둔 전략에서는
 * 매수가 막혀 있다는 사실이 폰·PC 어느 쪽에도 0곳이었다.
 *
 * ★그래서 판정을 새로 짓지 않았다★ 배지 글자는 `buyHaltedHintText` 가 무엇이라도
 * 적는가로만 갈라진다 — 엔진이 이 칸을 보는 넷(`checkNoteWhileWatching`) + 되돌릴 수
 * 있는 `paused`. 끝난 셋은 종전과 같이 0픽셀이다.
 *
 * @returns `'⏸ 매수정지'`, 또는 적을 것이 없으면 `''`.
 */
export function buyHaltedBadgeText(
  status: string | null | undefined,
  buyHalted: boolean | null | undefined,
): string {
  return buyHaltedHintText(status, buyHalted) ? BUY_HALTED_BADGE : '';
}

/** 매수정지를 **되돌리는** 버튼 글자 — PC `StrategyRunList` 원문 그대로다(새 어휘 0글자). */
export const BUY_RESUME_BUTTON_LABEL = '▶ 매수 재개';
/**
 * 멈춰 둔 전략에서 같은 일을 하는 버튼 글자 — **지금 매수가 열리지는 않는다.**
 *
 * ★글자를 가른 근거(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)★ 위 `BUY_RESUME_BUTTON_LABEL`
 * (「▶ 매수 재개」)을 일시정지 카드에 그대로 걸면 두 가지가 한꺼번에 어긋난다 ::
 * ⑴ 그 전략은 매도까지 멈춰 있어 눌러도 **지금은 아무것도 안 산다** — 「재개」라고
 *   적으면 거짓이다(§178). 이 버튼이 하는 일은 `buy_halted` 칸을 내리는 것뿐이고,
 *   그 효과는 [▶ 재개] 를 누른 뒤에 나타난다.
 * ⑵ 같은 카드에 이미 [▶ 재개](전략 자체를 되살리는 버튼)가 서 있다 — PC 는 한 줄에
 *   나란히 선다(`StrategyRunList` 액션 행). 「▶ 매수 재개」를 그 옆에 세우면
 *   **누를 뜻이 갈리는 버튼 두 개**가 글자 두 자 차이로 붙는다.
 * 그래서 「재개」라는 말을 안 쓰고 이 버튼이 실제로 하는 일(해제)만 적는다.
 */
export const BUY_RESUME_PAUSED_LABEL = '🔓 매수정지 해제';
/** 그 버튼의 풀이 — 언제 효력이 생기는지(재개 뒤)를 적는다. */
export const BUY_RESUME_PAUSED_HINT =
  '매수정지만 풉니다 — 전략은 멈춘 채 그대로이고, [▶ 재개] 를 누르면 신규매수가 열립니다';
/** 눌러서 매수정지가 됐을 때 알리는 글자 — PC 토스트 원문 그대로다. */
export const BUY_HALT_DONE_TEXT = '매수정지됨 (매도는 계속)';
/** 눌러서 매수가 다시 열렸을 때 알리는 글자 — PC 토스트 원문 그대로다. */
export const BUY_RESUME_DONE_TEXT = '매수 재개됨';
/**
 * 멈춰 둔 전략에서 풀었을 때 알리는 글자 — **지금 매수가 열린 것이 아니다(§178).**
 * 위 `BUY_RESUME_DONE_TEXT`(「매수 재개됨」)를 `paused` 에 그대로 띄우면, 매도까지
 * 멈춰 있어 한 주도 안 사는 전략에 「재개됐다」고 말하는 것이 된다.
 */
export const BUY_RESUME_PAUSED_DONE_TEXT = '매수정지 해제됨 — 전략은 멈춘 채 그대로입니다';
/**
 * 매수정지를 **푼 뒤** 띄울 글자 — 상태에 맞는 것을 고른다(새 어휘 0글자).
 *
 * 판정을 새로 짓지 않았다 :: 되돌릴 수 있는 `paused` 면 위의 해제 고지, 그 밖에는
 * 종전 글자 그대로다. 두 기기가 같은 전략을 풀고 **다른 말을 읽지 않게** 한 벌이다.
 */
export function buyResumeDoneText(status?: string | null): string {
  return String(status ?? '').trim() === 'paused' ? BUY_RESUME_PAUSED_DONE_TEXT : BUY_RESUME_DONE_TEXT;
}

/**
 * 「⏸ 매수정지」/「▶ 매수 재개」 **손잡이**를 내도 되는가 — 그리고 어느 글자인가.
 *
 * ★무엇이 비어 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★ `git grep 'halt-buy|
 * resume-buy|haltBuy'` 로 부르는 자리를 전수로 세면 **PC 매매화면 '전략' 탭 하나**
 * 뿐이었다(`backend.ts:2015`·`:2019` → `StrategyRunList:869`). 폰에는 클라이언트
 * 함수조차 0곳이라, 직전 조각(ᵈʳᵛ-ᵇʰᵃˡᵗ)이 폰 카드에 「⏸ 매수정지」 한 줄을 세운
 * 뒤에도 고객은 **폰만 들고 있으면 그것을 끌 수 없었다** — PC 를 켜야 했다.
 *
 * ★문은 셋이다 — 배지(넷)보다 하나 좁다(2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑸)★
 * `pending_entry`·`entered`·`entering` 에 낸다. 종전에는 앞의 둘뿐이라 **분할매수가
 * 도는 전략(`entering`)은 「⏸ 매수정지」를 읽을 수만 있고 걸거나 풀 수 없었다** —
 * 3회 분할 중 1회만 나간 전략의 남은 조각을 멈추려면 [전략 취소](익절·손절 감시까지
 * 사라진다)나 [일시정지](매도까지 멈춘다)밖에 없었다. 엔진은 그 상태에서 이 칸을
 * 실제로 보고(`scheduled_strategy_engine:4474` — 남은 조각 보류) 「남은 분할매수
 * 조각을 보류했습니다」까지 적는데(조각 ⑶) 그 줄을 읽은 고객이 손댈 버튼이 0곳이었다.
 * 라우트는 상태를 검사하지 않으므로(`scheduled_strategy.py:1536`·`:1557` — 소유권만
 * 본다) 서버는 이미 받는다.
 *
 * ★`exiting` 은 **일부러** 뺐다 — 눌러도 아무것도 안 막힌다(§178)★ 배지는 넷에
 * 적지만 엔진의 `exiting` 갈래에는 `buy_halted` 를 보는 자리가 **0곳**이고
 * (`buy_halted` 는 `:4282` `pending_entry` · `:4474` `entering` · `:4610` 물타기
 * 세 곳에만 있다) 그 갈래는 분할매도만 돈다. 상태도 되돌아오지 않는다 —
 * `exiting` → `exited`(종료)거나 `exiting` 그대로다(`:3800`). 즉 청산 중 전략에
 * 이 손잡이를 내면 **막히는 것이 없는데 막았다고 말하는 버튼**이 된다.
 * ★`paused` 는 **끄는 쪽만** 낸다 — 글자도 가른다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)★
 * 2026-09-27〜28 에는 상태 자체가 빠져 걸러졌다. 그런데 직전 조각(ⓚ)이 같은 카드에
 * 「⏸ 매수정지 — … 재개하면 … 신규매수는 계속 막혀 있습니다」 한 줄을 세웠고,
 * 그 칸은 재개해도 지워지지 않는다(`resume_strategy_row` 가 안 건드린다 — 되돌리는
 * 곳은 `/resume-buy` 하나뿐이다). 즉 고객은 **막혀 있다는 것을 읽고도 끄는 버튼이
 * 0곳**이어서, 전략을 먼저 재개해 도는 상태로 만든 뒤에야 풀 수 있었다 — 그 사이
 * 엔진 한 바퀴(30초)는 매수가 막힌 채로 돈다. 라우트는 상태를 안 본다
 * (`scheduled_strategy.py:1557` — 소유권만 본다) 즉 서버는 이미 받는다.
 * ★거는 쪽(`buyHalted !== true`)은 **일부러** 안 낸다(§178)★ 멈춰 둔 전략은 이미
 * 매수·매도가 둘 다 서 있어 지금 막을 것이 0개다 — 그 자리에 「⏸ 매수정지」를 세우면
 * 바로 위 일시정지 상자와 뜻이 겹치는 ⏸ 버튼이 둘이 된다. 끄는 쪽만 «읽은 것을
 * 손댈 수 있게» 하는 데 필요하다.
 *
 * @returns 누르면 매수정지가 되면 `'⏸ 매수정지'`, 해제가 되면 `'▶ 매수 재개'`
 *          (멈춰 둔 전략이면 `'🔓 매수정지 해제'`), 손잡이를 낼 자리가 아니면 `''`.
 */
export function buyHaltToggleLabel(
  status: string | null | undefined,
  buyHalted: boolean | null | undefined,
): string {
  const st = String(status ?? '').trim();
  if (st === 'paused') return buyHalted === true ? BUY_RESUME_PAUSED_LABEL : '';
  if (st !== 'pending_entry' && st !== 'entered' && st !== 'entering') return '';
  return buyHalted === true ? BUY_RESUME_BUTTON_LABEL : BUY_HALTED_BADGE;
}

const EMPTY_PAUSED: ScheduledRunPausedNote = {
  count: 0,
  heldCount: 0,
  unknownCount: 0,
  circuitCount: 0,
  headline: '',
  heldLine: null,
  unknownLine: null,
  heldAmountLine: null,
};

/** 일시정지 고지 — 위 세 칸에서 **빠진 만큼**을 사실대로 말한다. */
function pausedNote(rows: ScheduledRunSummaryRow[]): ScheduledRunPausedNote {
  const paused = rows.filter((r) => String(r?.status || '').trim() === 'paused');
  if (paused.length === 0) return EMPTY_PAUSED;

  let heldCount = 0;
  let unknownCount = 0;
  let circuitCount = 0;
  let heldKrw = 0;
  let heldUsd = 0;
  let heldNonMoney = 0;

  for (const r of paused) {
    const view = scheduledPausedView({
      status: r.status,
      note: r.note,
      exitReason: r.exit_reason,
      // 분할매수·분할매도 중에 멈춘 회(`[paused_from=entering|exiting]`)를 서버와 같이 가린다.
      entryFillQty: r.entry_fill_qty,
    });
    if (view.cause === 'circuit_breaker') circuitCount += 1;
    if (view.resumeTo === 'entered') {
      heldCount += 1;
      if (!isMoneySize(r)) {
        // 계약 수·잔고 비율은 금액이 아니다 — 어느 합계에도 못 넣는다(건수로만).
        heldNonMoney += 1;
      } else {
        const v = Number(r.entry_size_value ?? 0);
        if (Number.isFinite(v) && v > 0) {
          if (scheduledCurrency(r.asset_class) === 'KRW') heldKrw += v;
          else heldUsd += v;
        }
      }
    } else if (view.resumeTo !== 'pending_entry') {
      // 마커가 없으면 보유였는지 감시였는지 **모른다** — 어느 쪽으로도 세지 않는다.
      unknownCount += 1;
    }
  }

  const amounts: string[] = [];
  if (heldKrw > 0) amounts.push(`${krwShort(heldKrw)}원`);
  if (heldUsd > 0) amounts.push(usdShort(heldUsd));
  let heldAmountLine: string | null =
    amounts.length > 0 ? `보유 중이던 전략의 등록 금액 ${amounts.join(' · ')}` : null;
  if (heldNonMoney > 0) {
    const tail = pausedNonMoneyTail(heldNonMoney);
    heldAmountLine = heldAmountLine ? `${heldAmountLine} (${tail})` : tail;
  }

  return {
    count: paused.length,
    heldCount,
    unknownCount,
    circuitCount,
    headline:
      `⏸ 일시정지 ${paused.length}개 — 위 감시중·보유중 집계에 들어 있지 않습니다` +
      (circuitCount > 0 ? ` (연속실패 자동정지 ${circuitCount}개 포함)` : ''),
    heldLine:
      heldCount > 0
        ? `그중 ${heldCount}개는 보유 중이던 전략입니다 — 일시정지는 청산이 아니라서 포지션이 그대로 남아 있습니다.`
        : null,
    unknownLine:
      unknownCount > 0
        ? `${unknownCount}개는 정지 전 상태가 기록에 없어 보유 여부를 알 수 없습니다 — 증권사·거래소에서 직접 확인하세요.`
        : null,
    heldAmountLine,
  };
}

/**
 * @param rows 화면이 들고 있는 전체 전략(상태 무관 — 여기서 갈라 센다).
 *
 * ★세어 본 적이 없으면 부르지 마라★ 목록 조회가 아직 성공한 적이 없는 구간에서는
 * 화면이 이 요약을 **그리지 않는다**(`scheduledListView().showCounts` 와 같은 잣대).
 * 0 은 '없다' 가 아니라 '모른다' 일 수 있다.
 */
export function scheduledRunSummary(
  rows: ScheduledRunSummaryRow[] | null | undefined,
): ScheduledRunSummary {
  const list = (rows ?? []).filter(Boolean);
  const watching = list.filter((s) => s.status === 'pending_entry').length;
  const holding = list.filter((s) => s.status === 'entered').length;

  // ★통화·단위를 섞어 더하지 않는다★ 원화는 원화끼리, 달러는 달러끼리 센다.
  const activeItems = list.filter((s) => s.status === 'pending_entry' || s.status === 'entered');
  const sumBy = (cur: 'KRW' | 'USD') =>
    activeItems
      .filter((s) => isMoneySize(s) && scheduledCurrency(s.asset_class) === cur)
      .reduce((acc, s) => {
        const v = Number(s.entry_size_value ?? 0);
        return acc + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0);

  const investedKrw = sumBy('KRW');
  const investedUsd = sumBy('USD');
  const investedLines: string[] = [];
  if (investedKrw > 0) investedLines.push(krwShort(investedKrw));
  if (investedUsd > 0) investedLines.push(usdShort(investedUsd));

  const nonMoneyCount = activeItems.filter((s) => !isMoneySize(s)).length;

  // ★분할이 도는 중인 전략은 위 세 칸 어디에도 안 들어간다★ 상태가 `entering`·
  //   `exiting` 이면 «첫 조각이 이미 체결된» 뒤라 포지션이 있는데도 빠진다.
  //   세 칸의 뜻은 그대로 두고 빠진 만큼을 아래 줄로 덧붙인다(일시정지와 같은 선례).
  const splitBuyRows = list.filter((s) => s.status === 'entering');
  const splitSellRows = list.filter((s) => s.status === 'exiting');
  const splitRows = [...splitBuyRows, ...splitSellRows];
  const splitSumBy = (cur: 'KRW' | 'USD') =>
    splitRows
      .filter((s) => isMoneySize(s) && scheduledCurrency(s.asset_class) === cur)
      .reduce((acc, s) => {
        const v = Number(s.entry_size_value ?? 0);
        return acc + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0);
  const splitKrw = splitSumBy('KRW');
  const splitUsd = splitSumBy('USD');
  const splitAmounts: string[] = [];
  if (splitKrw > 0) splitAmounts.push(`${krwShort(splitKrw)}원`);
  if (splitUsd > 0) splitAmounts.push(usdShort(splitUsd));
  const splitNonMoney = splitRows.filter((s) => !isMoneySize(s)).length;

  return {
    watching,
    holding,
    investedKrw,
    investedUsd,
    investedLines,
    nonMoneyCount,
    nonMoneyNote:
      nonMoneyCount > 0
        ? `외 ${nonMoneyCount}건 — 계약 수·잔고 비율로 등록해 금액 합계에 넣지 않았습니다`
        : null,
    splitLines: splitProgressLines(
      splitBuyRows.length,
      splitSellRows.length,
      splitAmounts,
      splitNonMoney,
    ),
    paused: pausedNote(list),
  };
}
