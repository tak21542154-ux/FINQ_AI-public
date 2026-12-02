/**
 * assetSupportMatrix(폰) — 「자산군마다 무엇이 되고 무엇이 안 되는가」 한 표 (순수)
 *
 * ★왜 있나 — BACKLOG ⓐ-3′(2026-09-07)★ PC 는 직전 회차(`a3bf010db`)에 이 표를
 * 붙였는데 **폰에는 없다.** 폰 「인스턴스 추가」가 지금 하는 말은 전부 **고른 뒤에**
 * 나온다:
 *   · 모의가 어디에 붙는지        → 자산군·증권사를 고르고 토글을 켠 뒤 `paperFieldPlan`
 *   · HTS(OCX) 는 PC 가 있어야 함 → 국내주식을 고르고 **연결 방식을 OCX 로 바꾼 뒤**
 *     `kisHelp` 배너(기본값은 OpenAPI 라 그 전에는 안 보인다)
 * 즉 **고르기 전에 자산군끼리 견주어 볼 자리가 폰에는 한 곳도 없었다.**
 *
 * ★규칙을 두 벌로 만들지 않는다★ 이 파일은 판정을 새로 짓지 않는다.
 *   · 모의 칸 = `paperMode.paperModeInfo()` 의 `kind` 를 그대로 읽는다(2026-09-06 실측).
 *   · 이름    = `assetClassLabel.ASSET_CLASS_NAMES`.
 *   · 줄 목록 = 화면이 실제로 고르게 하는 자산군을 **인자로 받는다**(폰의 탭 목록을
 *              여기 베껴 두면 탭이 늘 때 표가 조용히 틀린다).
 * 새로 적는 것은 **실전 주문이 어디서 나가는가** 한 칸뿐이고, 근거는 아래와 같다.
 *
 * ★실전 칸의 근거 — 2026-09-07 백엔드 소스 실측(PC 표와 같은 근거)★
 *   · `stock` + `ocx` → `UnifiedRegistry.execution_location()` 이 **local-bridge**
 *     (`ct=="ocx" and bt in BRIDGE_OCX_BROKERS and ac=="stock"`). 주문이 서버가 아니라
 *     **고객 PC 의 브리지(localhost:5000)** 를 거친다 → PC 가 꺼져 있으면 안 나간다.
 *     ★폰에서 특히 중요하다★ 폰으로 등록해도 주문을 내보내는 것은 **PC** 다.
 *   · 그 밖의 자산군 → 같은 함수가 **server**. 서버 엔진이 직접 전송한다.
 *   · 국내 선물·옵션(`_LIVE_ORDER_ENABLED=False`)은 폰이 고르게 하지 않아 줄이 없다.
 *     ★그래도 'no' 갈래를 남겨 둔다★ 폰 탭이 늘면 표가 저절로 사실을 말해야 한다.
 *
 * ★§178 — 「검증됐다」고 말하지 않는다★ 이 표가 말하는 것은 **주문이 전송되는 경로가
 * 있는가**이지, 그 경로로 실제 체결까지 확인했다는 뜻이 아니다.
 * ★모르는 자산군은 줄을 만들지 않는다★ `paperModeInfo` 가 모르는 값이면 지어내지 않고
 * 표에서 뺀다 — 빈칸을 '준비 중'으로 채우면 없는 사실을 주장하는 것이 된다.
 */
import type { AssetClass, QuoteSourceRow } from '../api/client';
import { paperModeInfo, type PaperKind } from './paperMode';
import { ASSET_CLASS_NAMES } from './assetClassLabel';

export type CellState = 'ok' | 'limited' | 'no';

export interface MatrixCell {
  state: CellState;
  /** 표 칸에 들어가는 짧은 말 */
  text: string;
}

export interface MatrixRow {
  /** 표에서 이 줄을 가리키는 키 */
  id: string;
  assetClass: AssetClass;
  /** '국내주식 · HTS 로그인' 처럼 자산군 + (갈리면) 연결 방식 */
  label: string;
  paper: MatrixCell;
  live: MatrixCell;
  /**
   * 시세를 어디서 받아오는가 — **서버가 답해 준 줄에만** 있다.
   * 서버를 못 불렀거나 그 자산군을 서버가 모르면 `undefined` 다(§178: 빈 칸으로 둔다).
   */
  quote?: MatrixCell;
}

/** 모의가 어디에 붙는지 — `paperModeInfo().kind` 를 표 칸 한 줄로. */
const PAPER_CELL: Record<PaperKind, MatrixCell> = {
  builtin: { state: 'ok', text: '핀큐AI 안에서 가상 체결 · 연결 키 불필요' },
  'broker-demo': { state: 'ok', text: '증권사 모의투자 서버 · 모의 전용 앱키 필요' },
  'exchange-testnet': { state: 'limited', text: '거래소 테스트넷 · 테스트넷 키 필요' },
};

const LIVE_SERVER: MatrixCell = { state: 'ok', text: '핀큐AI 서버가 전송 · 24시간 가동' };
const LIVE_BRIDGE: MatrixCell = {
  state: 'limited',
  text: '내 PC 의 브리지를 거쳐 전송 · PC 가 켜져 있어야 합니다',
};
const LIVE_BLOCKED: MatrixCell = {
  state: 'no',
  text: '전송되지 않습니다 · 체결내역에도 남지 않습니다',
};

type ConnectionType = 'openapi' | 'ocx' | '';

interface RowSeed {
  connectionType: ConnectionType;
  /** 자산군 이름 뒤에 붙는 단서 — 같은 자산군이 두 줄일 때만 */
  qualifier?: string;
}

/**
 * 자산군 하나가 표에서 몇 줄이 되는가.
 *
 * ★줄을 자산군이 아니라 「고객이 겪는 결과」로 가른다★ 국내주식은 연결 방식
 * (HTS/앱키)에 따라 모의도 실전도 **다른 곳**으로 간다 — 한 줄로 뭉치면 거짓이 된다.
 */
function seedsFor(assetClass: AssetClass): RowSeed[] {
  if (assetClass === 'stock') {
    return [
      { connectionType: 'ocx', qualifier: 'HTS 로그인' },
      { connectionType: 'openapi', qualifier: '앱키(OpenAPI)' },
    ];
  }
  return [{ connectionType: '' }];
}

/** 실전 주문이 어디서 나가는가 — 위 독스트링의 실측표 그대로. */
function liveCell(assetClass: AssetClass, connectionType: ConnectionType): MatrixCell {
  // 폰의 `AssetClass` 에는 국내 선물·옵션이 없다(고르게 하지 않는다). 탭이 늘 때를 위해
  // 갈래만 남겨 둔다 — 문자열로 비교하는 것은 그 때문이지 다른 뜻이 없다.
  const ac: string = assetClass;
  if (ac === 'kr_futures' || ac === 'kr_options') return LIVE_BLOCKED;
  if (ac === 'stock' && connectionType === 'ocx') return LIVE_BRIDGE;
  return LIVE_SERVER;
}

/**
 * 자산군 × (모의 / 실전 주문) 표.
 *
 * @param assetClasses 화면이 실제로 고르게 하는 자산군(폰의 탭 순서 그대로)
 */
export function assetSupportMatrix(assetClasses: readonly AssetClass[]): MatrixRow[] {
  const rows: MatrixRow[] = [];
  for (const ac of assetClasses) {
    for (const seed of seedsFor(ac)) {
      const info = paperModeInfo(ac, seed.connectionType || undefined);
      // 모의가 무엇에 붙는지 모르는 자산군 — 지어내지 않고 표에서 뺀다(§178).
      if (!info) continue;
      const name = ASSET_CLASS_NAMES[ac];
      if (!name) continue;
      rows.push({
        id: `${ac}:${seed.connectionType || 'none'}`,
        assetClass: ac,
        label: seed.qualifier ? `${name} · ${seed.qualifier}` : name,
        paper: PAPER_CELL[info.kind],
        live: liveCell(ac, seed.connectionType),
      });
    }
  }
  return rows;
}

/**
 * 표 위에 적는 경고 줄 — **실전 주문이 서버에서 그냥 나가지 않는 줄이 있을 때만** 말한다.
 * 하나도 없으면 빈 배열이다(없는 경고를 만들지 않는다).
 */
export function liveWarningLines(rows: readonly MatrixRow[]): string[] {
  const lines: string[] = [];
  const blocked = rows.filter((r) => r.live.state === 'no').map((r) => r.label);
  if (blocked.length > 0) {
    lines.push(
      `${blocked.join(' · ')} 은(는) 전략을 켜도 실전 주문이 전송되지 않습니다 — ` +
        '시세·잔고 조회와 전략 가동까지만 됩니다.',
    );
  }
  const bridged = rows.filter((r) => r.live.state === 'limited' && r.live.text === LIVE_BRIDGE.text);
  if (bridged.length > 0) {
    lines.push(
      `${bridged.map((r) => r.label).join(' · ')} 은(는) 주문이 내 PC 의 브리지를 거쳐 ` +
        '나갑니다 — 폰으로 등록하셔도 PC 가 꺼져 있으면 실전 주문이 전송되지 않습니다.',
    );
  }
  return lines;
}

/** 서버가 말한 실시간성 → 표 칸 색. `near`(지연될 수 있음)는 조건부(노랑)다. */
const QUOTE_STATE_CELL: Record<QuoteSourceRow['state'], CellState> = {
  realtime: 'ok',
  near: 'limited',
  delayed: 'no',
};

/**
 * 서버가 준 자산군별 시세 출처를 표의 '시세' 칸으로 붙인다.
 *
 * ★왜 서버가 필요한가 — BACKLOG ⓐ-3⁗★ 국내주식 시세가 장중 실시간(KIS)인지
 * 전일 종가(FDR 일봉)인지는 **운영 환경변수**가 정한다. 폰 코드에서는 뽑을 수 없어
 * 이 칸이 통째로 비어 있었다(PC 는 조각 24 `65ea6b0ae` 에서 이미 붙였다).
 *
 * ★§178 — 모르면 칸을 만들지 않는다★
 *   · `sources` 가 `null`(서버를 못 불렀다) → 어느 줄에도 칸을 붙이지 않는다.
 *   · 서버가 그 자산군을 모른다 → 그 줄만 칸이 없다.
 *   빈 칸을 '확인 중' 같은 말로 채우면 없는 사실을 주장하는 것이 된다.
 *
 * ★판정이 두 벌이 되지 않게 한다★ 모의·실전 칸은 서버 응답에 흔들리지 않는다.
 * 이 함수는 **시세 칸만** 얹는다.
 */
export function withQuoteSources(
  rows: readonly MatrixRow[],
  sources: readonly QuoteSourceRow[] | null | undefined,
): MatrixRow[] {
  if (!sources || sources.length === 0) return rows.slice();
  const byAsset = new Map<string, QuoteSourceRow>();
  for (const s of sources) {
    if (s?.asset_class) byAsset.set(s.asset_class, s);
  }
  return rows.map((r) => {
    const src = byAsset.get(r.assetClass);
    if (!src) return r;
    const state = QUOTE_STATE_CELL[src.state];
    // 서버가 모르는 state 를 보내면 색을 지어내지 않고 칸을 만들지 않는다.
    if (!state) return r;
    return { ...r, quote: { state, text: src.text } };
  });
}

/**
 * 표 위에 적는 한 줄 — **실시간이 아닌 시세로 도는 자산군이 있을 때만** 말한다.
 * 하나도 없으면 `null`(없는 경고를 만들지 않는다).
 */
export function delayedQuoteSummary(rows: readonly MatrixRow[]): string | null {
  const delayed = rows.filter((r) => r.quote?.state === 'no').map((r) => r.label);
  if (delayed.length === 0) return null;
  return (
    `${delayed.join(' · ')} 은(는) 지금 실시간이 아닌 시세로 돕니다 — ` +
    '전략 판단과 모의 체결이 그 값을 씁니다.'
  );
}

// ── 시세 칸을 '못 물어봤을 때' 무엇이라 말하는가 (BACKLOG ①ᶜ′ · 폰) ───────────
/**
 * ★왜 필요한가 — 2026-09-09 실측★ 위 `withQuoteSources` 는 서버를 못 부르면
 * 어느 줄에도 칸을 안 붙이고, 화면은 그러면 **「시세」 칸을 한 줄도 안 그렸다.**
 * 그래서 고객이 보는 그림에서 두 가지가 **똑같이** 생겼다:
 *   ⑴ 서버가 답했고 전부 실시간이다 → 칸이 있고 초록이다.
 *   ⑵ 서버에 **묻지 못했다** → 칸이 통째로 사라진다. 아무 말도 없다.
 * 게다가 `delayedQuoteSummary` 의 「지금 실시간이 아닌 시세로 돕니다」 경고도
 * 같이 사라진다 — 실제로 국내주식이 전일 종가로 돌고 있어도 화면은 조용하다.
 * `/api/market/quote-sources` 는 **로그인이 필요한** 경로라(401 도 null 이 된다)
 * 이 실패는 가정이 아니다. PC 는 `cd0d6729c` 에서 이미 고쳤고 폰만 남아 있었다.
 * ★§178 — 빈 상태에는 사유를 붙인다★ 값을 지어내지 않되, **모른다는 사실은
 * 말한다.** 이 함수는 그 한 줄만 정하고 값은 한 글자도 만들지 않는다.
 * ★문구는 PC 와 한 벌이다★ 같은 사실을 기기마다 다르게 말하지 않는다.
 */
export type QuoteFetchState = 'idle' | 'loading' | 'ok' | 'failed';

export interface QuoteColumnNotice {
  /** 안내(회색)인가 경고(노랑)인가 */
  tone: 'info' | 'warn';
  text: string;
  /** 「다시 시도」를 권할 자리인가 — 기다리면 되는 상태에는 권하지 않는다 */
  retry: boolean;
}

export function quoteColumnNotice(
  state: QuoteFetchState,
  rows: readonly MatrixRow[],
): QuoteColumnNotice | null {
  // 아직 묻지도 않았다(표를 안 펼쳤다) — 할 말이 없다.
  if (state === 'idle') return null;
  if (state === 'loading') {
    return {
      tone: 'info',
      text: '시세 출처를 서버에 확인하는 중입니다 — 답이 오기 전까지 「시세」 칸은 그리지 않습니다.',
      retry: false,
    };
  }
  if (state === 'failed') {
    return {
      tone: 'warn',
      text:
        '시세 출처를 불러오지 못했습니다 — 지금 이 표는 어느 자산군이 실시간 시세로 도는지 ' +
        '말할 수 없습니다. 모의 체결과 전략 판단이 쓰는 값도 함께 모르는 상태입니다.',
      retry: true,
    };
  }
  // 서버가 답은 했는데 이 표의 자산군을 하나도 모르는 경우 — 칸이 없는 이유를 적는다.
  if (!rows.some((r) => r.quote)) {
    return {
      tone: 'warn',
      text: '서버가 이 표의 자산군에 대한 시세 출처를 하나도 알려 주지 않았습니다 — 「시세」 칸은 비워 둡니다.',
      retry: true,
    };
  }
  // 칸이 그려졌다면 표가 스스로 말한다 — 덧붙일 말이 없다.
  return null;
}
