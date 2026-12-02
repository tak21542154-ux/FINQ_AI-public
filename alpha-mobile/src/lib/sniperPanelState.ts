/**
 * SNIPER 탭이 **스냅샷을 받기 전에** 무엇을 그려도 되는지 정한다.
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/sniper.tsx:48` 의 `catch {}` 가
 * `getSniperStatus`/`getSniperTrades` 실패를 통째로 삼켰다. 그래서 `snap` 이
 * `null` 인 채로 남고, 화면은 그 `null` 을 **측정값처럼** 그렸다.
 *  · 상태 알약 — `snap?.running ?? false` → 늘 **「정지」**.
 *    서버를 한 번도 못 봤는데 봇이 멈춰 있다고 단정한다. 실제로 돌고 있는
 *    고객은 정지된 줄 알고, 아래 제어 버튼은 「봇 시작」을 내민다.
 *  · KPI 4박스 — `stats?.pnl_today ?? 0` 등 → 오늘 거래 `0` ·
 *    오늘 PnL **초록 `+0.00 USDT`** · 승률 `0.0%` · 누적 **초록 `+0.00`**.
 *    한 번도 집계한 적이 없는 숫자를 집계 결과로 읽힌다(§178).
 *  · 「진행 중인 포지션이 없습니다」 · 「추적 종목 (0)」 · 「최근 거래 (0)」 —
 *    전부 **계좌 사실**로 쓰인 문장인데 근거가 없다.
 *
 * ★조회 실패와 '아직 가동한 적 없음' 은 다른 것이다★ 라우트는 봇이 등록돼
 * 있지 않으면 **200 으로** `{running:false, snapshot:null}` 을 준다
 * (`alpha-backend/app/api/routes/sniper.py:233`). 그건 진짜 계좌 사실이라
 * 「정지」로 그려도 되고 [봇 시작] 도 내밀어야 한다. 그 둘을 갈라 준다.
 *
 * 이 모듈은 판정만 한다. 시작/정지 호출 경로는 한 줄도 건드리지 않는다.
 */

import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';
import { apiErrorText } from './apiErrorText';
import { measuredClockText } from './pendingMeasuredAt';

export type SniperLoadTone =
  /** 첫 조회가 아직 안 끝났다. */
  | 'loading'
  /** 조회가 실패했다 — 봇이 도는지 아닌지 **모른다**. */
  | 'failed'
  /** 조회는 됐고, 이 인스턴스에 가동 중인 세션이 없다(스냅샷 없음). */
  | 'idle'
  /** 스냅샷을 받았다. 화면의 수치는 이때만 근거가 있다. */
  | 'ready';

export interface SniperPanelInput {
  /**
   * 마지막으로 받은 스냅샷(없으면 `null`).
   * ★`positions` 까지 받는 이유★ 「진행 포지션」 칸의 낡음 줄이 **목록이 비었는지**에 따라
   * 뒷말을 가른다. 세는 일을 화면에 두면 화면이 그리는 수와 줄이 말하는 수가 갈릴 수 있어
   * 여기서 센다 — 배열이 아니면 화면도 「없습니다」 칸을 그리므로 0 으로 본다.
   */
  snapshot?: { running?: boolean; positions?: readonly unknown[] | null } | null;
  /** 마지막 조회가 **성공**했는가(스냅샷이 `null` 이어도 성공일 수 있다). */
  fetched?: boolean;
  /** 조회를 한 번이라도 시도했는가. */
  attempted?: boolean;
  /**
   * 마지막 조회가 **터졌을 때 던져진 값**. 없으면 종전 문구 그대로다.
   * ★해석하지 않는다★ 여기서 하는 일은 받은 말을 그 자리에 옮기는 것뿐이다.
   */
  failError?: unknown;
  /**
   * 스냅샷을 **성공적으로 받은** 시각(epoch ms · 폰 시계). 모르면 `null`.
   * ★서버 시각이 아니라 «폰이 받은 시각» 이다★ `pendingMeasuredAt` 이 세운 규칙 그대로다 —
   * 서버 시계와 폰 시계가 어긋나면 그 오차가 그대로 거짓말이 된다.
   */
  snapAt?: number | null;
}

export interface SniperPanelView {
  tone: SniperLoadTone;
  /** 스냅샷에서 나오는 것(KPI·추적 종목·진행 포지션)을 그려도 되는가. */
  showStats: boolean;
  /** 거래 히스토리를 그려도 되는가 — 지난 체결이라 세션이 없어도 사실이다. */
  showTrades: boolean;
  /** 가동 상태 알약 문구. 모르면 단정하지 않는다. */
  statusText: string;
  /** 알약을 '가동' 색으로 칠할지. **모르면 칠하지 않는다.** */
  statusOn: boolean;
  /** 시작/정지 버튼을 내밀어도 되는가 — 상태를 모를 때는 내밀지 않는다. */
  showControl: boolean;
  /** 수치 대신 놓을 한 줄(있을 때만). 무엇을 해야 값이 나오는지 말한다. */
  notice: string | null;
  /**
   * 손에 남은 스냅샷을 그리는 중인데 **마지막 조회가 터진** 회에 알약 아래 세울 한 줄.
   * 값을 지우지 않는 대신 «언제 것인지» 를 밝힌다. 잘 읽고 있으면 `null`.
   */
  staleNote: string | null;
  /**
   * 같은 회에 **수치 칸 바로 위**에 세울 짧은 줄(KPI 4박스·추적 종목·진행 포지션).
   * 위 `staleNote` 와 같은 회에만 서고, 사유는 반복하지 않는다. 잘 읽고 있으면 `null`.
   */
  staleValuesNote: string | null;
  /**
   * 같은 회에 **「진행 포지션」 칸 바로 위**에 세울 짧은 줄. KPI 위의 줄에서 한 화면쯤
   * 아래라, 거기까지 내려온 고객에게는 위 두 줄이 이미 스크롤 밖이다. 잘 읽고 있으면 `null`.
   */
  stalePositionsNote: string | null;
}

const NOTICE_LOADING = '가동 상태를 불러오는 중입니다.';
/** 사유를 한 마디도 못 얻었을 때 남길 종전 문구 — 그때는 이 말이 맞다. */
const NOTICE_FAILED = '가동 상태를 확인하지 못했습니다 — 아래로 당겨 다시 시도해주세요.';
const NOTICE_IDLE = '아직 가동한 세션이 없습니다 — [봇 시작] 을 누르면 스캐너가 켜집니다.';

/**
 * 조회가 **터졌을 때** 그 자리에 적을 안내문 (조각 ㊳¹³ᵈ).
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/sniper.tsx` 의 `poll()` 이
 * `} catch { setFetched(false) }` 로 예외를 **인자로 받지도 않고** 버렸다.
 * 그래서 위 `NOTICE_FAILED` 한 줄이 갈래를 가리지 않고 찍혔는데,
 * `src/api/client.ts` 가 던지는 값은 그 말과 다르다:
 *   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패한 뒤라 **당겨도 안 풀린다.**
 *     고객은 다시 로그인해야 하는데 통신을 의심하며 계속 당긴다.
 *   · `API Error: {status} — {detail}`(`:173`) — 백엔드가 고객에게 하라고 지은 말.
 *   · `서버가 응답하지 않습니다 (110초 대기) … 절전에서 깨어나는 중`(`:95`)
 *     — 기다리면 풀린다.
 * 이 갈래는 `showControl:false` 라 **[봇 시작]·[봇 정지] 가 사라지는 자리**이기도
 * 하다. 왜 버튼이 없는지 한 마디도 없으면 고객이 할 수 있는 일이 없다(§178).
 *
 * ★새 표기 규칙 0개★ 사유 문장은 `quoteFailNote` 한 벌 그대로고, 새로 지은
 * 글자는 라우트 한 줄뿐이다. **사유를 해석하지 않는다** — 받은 말을 그대로 전한다.
 */

/** 가동 상태를 두드리는 라우트(`src/api/client.ts` `getSniperStatus`). */
export const SNIPER_STATUS_ROUTE: QuoteRoute = {
  label: 'SNIPER 가동 상태',
  path: '/api/sniper/{인스턴스}/status',
};

/** 첫 줄 — 어느 갈래에서도 참인 관측 사실이다. 원인을 단정하지 않는다. */
export const SNIPER_FAIL_HEAD = '가동 상태를 확인하지 못했습니다.';

/** 사유를 얻었을 때 덧붙이는 '다음에 할 일' — 갈래를 가리지 않고 참이다. */
const RETRY_HINT = '아래로 당겨 다시 시도할 수 있습니다.';

export function sniperFailNote(err: unknown): string {
  const body = quoteFailNote(SNIPER_STATUS_ROUTE, err);
  // 사유가 없으면 `quoteFailNote` 는 자기 기본 문구(`백엔드 연결을 확인해 주세요.`)를
  // 앞세운다. 이 탭은 '당겨서 새로고침' 이라는 제 동작이 있어 그 문구를 쓰면 할 일이
  // 안 읽힌다 — 그때만 종전 문구로 갈아 끼우고 뒤(라우트·기술 문자열)는 그대로 둔다.
  return body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? NOTICE_FAILED + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : `${SNIPER_FAIL_HEAD}
${body}
${RETRY_HINT}`;
}

// ── 손에 남은 스냅샷을 그리는 회 ───────────────────────────────────────────────
//
// ★왜 이 한 줄이 필요한가(2026-09-24 · 소스로 셌다 · 추측 0건)★ 바로 아래
// `sniperPanelView` 는 「스냅샷을 이미 받아 놓았으면 마지막 폴링이 실패했어도 그것으로
// 그린다」고 못 박는다 — 그 규칙 자체는 맞다(폴링 한 번이 끊겼다고 도는 봇을 숨기지
// 않는다). 그런데 **그 회에 「지금 값이 아니다」를 말하는 자리가 폰에 0곳**이었다:
// `sniperStaleNote` grep 0건 · 스냅샷을 언제 받았나 칸도 0개. 그래서 폰 고객은 5분 전
// 「가동」 알약과 그때의 포지션·PnL 을 **지금 값으로** 읽었다(§178 — 낡은 값을
// 현재값처럼 말하지 않는다). PC 에는 이 말이 이미 있다
// (`alpha-desktop/src/lib/sniperPanelState.ts` `sniperStaleNote`).
//
// ★값을 지우지 않는다. 언제 것인지 밝힌다★ 같은 화면의 장부 칸(`sniperTradeLoad.ts`)이
// 세운 그 꼴을 **그대로** 쓴다 — 「머리말 — {사유} {언제 것인가}」. 한 화면에서 같은
// 성질의 일을 두 모양으로 말하지 않는다.
//
// ★PC 와 «시각 적는 방식» 만 다르고 그 이유도 같다★ PC 는 경과 시간
// (`profitFetchedAtNote` — 「N분 전에 받은 값」)을 쓰는데 폰에는 그 한 벌이 없고,
// 경과 시간은 매초 다시 그려야 뜻이 살아 저사양 기기에서 비싸다(`pendingMeasuredAt.ts`
// 머리말이 세운 규약). 그 `measuredClockText` 를 **가져다 쓴다**(사본 0개).

/** 어느 갈래에서도 참인 관측 사실. 원인을 단정하지 않는다. */
export const SNIPER_STALE_HEAD = '봇 상태를 지금 읽지 못하고 있습니다';
/** 사유를 한 마디도 못 얻었을 때 할 말 — 장부 칸과 같은 문장이다. */
export const SNIPER_STALE_ADVICE = '로그인과 서버 연결을 확인해주세요.';
/** 받은 시각조차 모를 때(구버전 상태에서 넘어온 경우). 그래도 '지금 값이 아니다' 는 참이다. */
export const SNIPER_STALE_UNKNOWN_TAIL =
  '아래 값은 마지막으로 읽은 시점의 것이며 지금 값이 아닙니다.';

/**
 * @param failed      마지막 상태 요청이 터졌는가
 * @param hasSnapshot 손에 남아 있는 스냅샷이 있는가(없으면 `sniperFailNote` 가 이미 말한다)
 * @param snapAt      스냅샷을 **성공적으로 받은** 시각(epoch ms · 폰 시계). 모르면 `null`.
 * @param failError   터졌을 때 던져진 값. ★해석하지 않는다★
 */
export function sniperStaleNote(args: {
  failed: boolean;
  hasSnapshot: boolean;
  snapAt: number | null;
  failError?: unknown;
}): string | null {
  const { failed, hasSnapshot, snapAt } = args;
  // 잘 읽고 있거나, 애초에 보여 줄 값이 없으면 이 줄은 필요 없다
  // (값이 없을 때는 `sniperFailNote` 가 이미 사유를 말한다).
  if (!failed || !hasSnapshot) return null;

  const why = apiErrorText(args.failError, SNIPER_STALE_ADVICE).trim();
  const reason = !why || why === SNIPER_STALE_ADVICE ? SNIPER_STALE_ADVICE : why;

  const at = measuredClockText(snapAt);
  const tail = at
    ? `아래 값은 ${at} 에 읽은 것입니다. 그 사이 포지션·손익이 바뀌었을 수 있습니다.`
    : SNIPER_STALE_UNKNOWN_TAIL;
  return `${SNIPER_STALE_HEAD} — ${reason} ${tail}`;
}

// ── 수치 칸 바로 위 ──────────────────────────────────────────────────────────
//
// ★왜 한 줄 더 필요한가(2026-09-24 · BACKLOG ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ² · 소스로 셌다)★
// 위 `sniperStaleNote` 는 **알약 바로 아래** 한 줄이다. 그 아래로 정지 배너 · 설정 표
// (행 여섯) · [봇 시작] · 법적 안내가 서고 **그 다음**에 KPI 4박스가 온다 — 폰 화면은
// 좁아 고객이 조금만 내리면 그 한 줄이 위로 사라지고, 남는 것은 초록 `+0.00 USDT`
// 같은 낡은 수치뿐이다. 고객은 그 수를 보고 실거래소에 주문을 내는 봇을 끌지 정한다
// (§178 — 낡은 값을 현재값처럼 두지 않는다).
//
// ★PC 도 같은 결함이었고, 같은 두 줄로 닫혔다(2026-09-24 · BACKLOG ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ¹)★
// 이 줄을 열 때는 «PC 는 사이에 끼는 것이 적고 화면이 높아 상단 한 줄이 같이 보인다» 고
// 적었는데, 그 뒤 소스로 다시 재니 **거짓이었다** — `WildSniperPanel.tsx` 는 본문이
// `flex-1 overflow-auto` 라 상단 한 줄도 내용과 같이 밀려 올라간다. 그래서 PC 의 같은 이름
// 파일(`alpha-desktop/src/lib/sniperPanelState.ts`)에도 아래 두 함수가 **같은 문구로** 있다.
// ★문구를 고치려면 두 파일을 같이 고쳐라★ 같은 계좌를 PC 와 폰에서 볼 때 같은 말을 해야 한다.
//
// ★새 표기 규칙을 짓지 않는다★ 「값은 지우지 않고, 낡았다는 사실을 그 값 **바로 위**에
// 한 줄로 세운다」는 규약은 이 앱에 이미 있다 — `cryptoHomeSections.ts` 의
// `cryptoTickerReloadStaleNotice`·`cryptoStrategyReloadStaleNotice` 가 코인 홈에서
// **같은 이유로**(탭에 돌아온 고객이 몇 분 전 가격을 최신으로 읽는다) 목록 위에 선다.
// 그 꼴을 그대로 쓴다: 경고색 한 줄 · 다음 조회가 성공하면 사라진다.
//
// ★사유는 여기서 반복하지 않는다★ 사유 문장은 위 한 줄이 이미 말한다. 같은 화면에서
// 같은 사유를 두 번 적으면 정작 이 자리에서 중요한 사실(「지금 값이 아니다」)이 긴
// 문장 뒤로 묻힌다 — `cryptoHomeSections.ts` 머리말이 두 줄로 가른 그 이유 그대로다.

/** 앞세우는 사실 — 어느 갈래에서도 참이고, 줄이 잘려도 이것만은 남는다. */
export const SNIPER_STALE_VALUES_HEAD = '아래 수치는 지금 값이 아닙니다';

/**
 * 수치 칸 바로 위에 세울 짧은 줄. 잘 읽고 있거나 그릴 수치가 없으면 `null`.
 *
 * @param failed      마지막 상태 요청이 터졌는가
 * @param hasSnapshot 손에 남아 있는 스냅샷이 있는가(없으면 수치 칸 자체가 안 그려진다)
 * @param snapAt      스냅샷을 **성공적으로 받은** 시각(epoch ms · 폰 시계). 모르면 `null`.
 */
export function sniperStaleValuesNote(args: {
  failed: boolean;
  hasSnapshot: boolean;
  snapAt: number | null;
}): string | null {
  const { failed, hasSnapshot, snapAt } = args;
  if (!failed || !hasSnapshot) return null;
  return `${SNIPER_STALE_VALUES_HEAD}${staleReadAtClause(snapAt)}`;
}

/**
 * 「언제 읽은 것인지」 한 마디. 낡음 줄이 둘 이상이어도 이 말은 **한 벌**이다.
 *
 * ★시각을 지어내지 않는다(§178)★ 못 읽는 값이면 시각 없이 사실만 말한다.
 */
function staleReadAtClause(snapAt: number | null): string {
  const at = measuredClockText(snapAt);
  return at ? ` — ${at} 에 읽은 것입니다.` : ' — 마지막으로 읽은 시점의 것입니다.';
}

/** 「진행 포지션」 칸 바로 위에 세우는 첫 마디 — 줄이 잘려도 이것만은 남는다. */
export const SNIPER_STALE_POSITIONS_HEAD = '아래 포지션은 지금 상태가 아닙니다';

/**
 * 「진행 포지션」 칸 바로 위에 세울 짧은 줄 (조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ).
 *
 * ★왜 KPI 위의 줄로는 모자라나★ 그 줄과 이 칸 사이에 KPI 4박스와 「추적 종목」 칩
 * 묶음(최대 24개)이 서므로, 포지션까지 내려온 고객에게는 위 두 줄이 **이미 스크롤 밖**이다.
 * 그런데 이 칸이 말하는 것은 `TP`·`SL`·`HIGH`·경과 시간이다 — 낡은 회에 그것을 지금 값으로
 * 읽으면 고객은 **손절이 아직 살아 있다고 믿는다**.
 *
 * ★사유는 여기서도 반복하지 않는다★ 위 `staleNote` 몫이다(`sniperStaleValuesNote` 머리말).
 *
 * ★꼴을 새로 짓지 않는다★ 같은 화면의 두 자리에 **같은 꼴을 두 번** 세우는 것은 이 앱의
 * 선례다 — 코인 홈의 `cryptoTickerReloadStaleNotice`·`cryptoStrategyReloadStaleNotice` 가
 * 한 화면의 두 목록 위에 그렇게 선다(`cryptoHomeSections.ts`). 거기서와 같이 **뒷말은 그
 * 자리에서 실제로 달라질 수 있는 것**을 짚는다.
 *
 * ★목록이 빈 회도 그냥 두지 않는다★ 그 회의 「진행 중인 포지션이 없습니다.」 는 **지금에
 * 대한 단정**인데 근거는 몇 분 전 것이다(§178). 그래서 뒷말만 갈라 같은 줄을 세운다.
 *
 * @param count 지금 그려지는 포지션 수. 0 이면 화면은 「없습니다」 칸을 그린다.
 */
export function sniperStalePositionsNote(args: {
  failed: boolean;
  hasSnapshot: boolean;
  snapAt: number | null;
  count: number;
}): string | null {
  const { failed, hasSnapshot, snapAt, count } = args;
  if (!failed || !hasSnapshot) return null;
  const tail = count > 0
    ? ' 그 뒤 TP·SL 이 닿았을 수 있습니다.'
    : ' 그 뒤 새로 잡힌 포지션이 있을 수 있습니다.';
  return `${SNIPER_STALE_POSITIONS_HEAD}${staleReadAtClause(snapAt)}${tail}`;
}

/**
 * ★'모른다' 를 '정지' 로도 '가동' 으로도 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 스냅샷을 이미 받아 놓았으면 마지막 폴링이 실패했어도
 * 그것으로 그린다 — 폴링 한 번이 끊겼다고 실제로 도는 봇을 '모름' 으로 숨기지 않는다.
 */
export function sniperPanelView(input: SniperPanelInput): SniperPanelView {
  const snapshot = input.snapshot ?? null;

  if (snapshot) {
    const running = snapshot.running === true;
    return {
      tone: 'ready',
      showStats: true,
      showTrades: true,
      statusText: running ? '가동' : '정지',
      statusOn: running,
      showControl: true,
      notice: null,
      // ★값은 그대로 그리되 «언제 것인지» 를 밝힌다★ 마지막 조회가 터진 회에만 선다.
      staleNote: sniperStaleNote({
        failed: input.attempted === true && input.fetched !== true,
        hasSnapshot: true,
        snapAt: input.snapAt ?? null,
        failError: input.failError,
      }),
      // 같은 회에 수치 칸 바로 위에도 한 줄 — 위 줄이 스크롤 밖으로 나가도 근거가 남는다.
      staleValuesNote: sniperStaleValuesNote({
        failed: input.attempted === true && input.fetched !== true,
        hasSnapshot: true,
        snapAt: input.snapAt ?? null,
      }),
      // 「진행 포지션」 칸은 그 줄에서 다시 한 화면쯤 아래다 — 거기에도 같은 꼴로 한 줄.
      stalePositionsNote: sniperStalePositionsNote({
        failed: input.attempted === true && input.fetched !== true,
        hasSnapshot: true,
        snapAt: input.snapAt ?? null,
        count: Array.isArray(snapshot.positions) ? snapshot.positions.length : 0,
      }),
    };
  }

  if (input.fetched === true) {
    return {
      tone: 'idle',
      showStats: false,
      showTrades: true,
      statusText: '정지',
      statusOn: false,
      showControl: true,
      notice: NOTICE_IDLE,
      staleNote: null,
      staleValuesNote: null,
      stalePositionsNote: null,
    };
  }

  const failed = input.attempted === true;
  return {
    tone: failed ? 'failed' : 'loading',
    showStats: false,
    showTrades: false,
    statusText: '확인 못함',
    statusOn: false,
    showControl: false,
    // ★'모른다' 를 그리는 규칙은 그대로다★ 바뀌는 것은 **무엇을 말하는가** 뿐이다.
    notice: failed ? sniperFailNote(input.failError) : NOTICE_LOADING,
    // 보여 줄 값 자체가 없는 갈래다 — 낡은 값을 말할 것이 없다.
    staleNote: null,
    staleValuesNote: null,
    stalePositionsNote: null,
  };
}
