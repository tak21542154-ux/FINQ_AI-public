// 조건검색 '내 보유종목' 스캔 대상 — 모의투자 보유 + 서버가 아는 계좌 보유를 합친다.
//
// ★왜 합치는가★ 조건검색의 '내 보유종목'은 "지금 들고 있는 것 가운데 조건에
//   걸린 게 있나"(청산 판단)를 묻는 자리다. 그런데 폰은 `/api/paper-trading/
//   holdings-symbols` 만 봤다 — 모의투자 시뮬레이터 보유뿐이다. **실제 돈이
//   들어간 인스턴스 보유**는 통째로 빠져 있어서, 실계좌로 거래하는 고객에게는
//   이 기능이 비어 있었다(칩이 '내 보유종목 0' 으로 뜬다).
//
// ★폰은 키움 브리지에 닿을 수 없다★ 데스크톱은 로컬 OCX 브리지(`localhost:5000`)
//   에서 실계좌 보유를 받지만 폰에는 그 경로가 없다. 폰이 쓸 수 있는 서버측
//   원본은 `/api/account/holdings` 하나뿐이고, 그것이 v18 부터 보유마다
//   `source`·`is_mock` 을 함께 준다 — 그래서 이제 합칠 수 있다.
//
// ★합치되 섞지 않는다★ 숫자만 늘리면 고객은 모의 보유를 실계좌로 읽는다.
//   종목마다 **어느 계좌의 보유인지**를 함께 들고 다니다가 화면에 그대로 낸다.
//   같은 종목을 양쪽에서 들고 있으면 스캔은 한 번만 하되 출처는 둘 다 적는다.
//
// ★모르는 것은 모른다고 둔다(§178)★ DB 누적분(`source='account'`)과
//   `is_mock` 이 없는 보유는 실계좌라고 단정하지 않는다 — '출처 불명' 으로
//   따로 세고 따로 적는다. 백엔드가 같은 이유로 `is_mock=None` 을 준다.
import type { PaperHoldingSymbol, PaperHoldingUnsupported } from '../api/client';

/** 이 보유가 어느 계좌의 것인가. */
export type HoldingOrigin = 'paper' | 'live' | 'unknown';

export const ORIGIN_LABEL: Record<HoldingOrigin, string> = {
  paper: '모의',
  live: '실계좌',
  unknown: '출처 불명',
};

/** 표시 순서는 늘 모의 → 실계좌 → 출처 불명. 줄마다 순서가 달라 보이지 않게. */
const ORIGIN_ORDER: HoldingOrigin[] = ['paper', 'live', 'unknown'];

export function originLabel(origins: HoldingOrigin[]): string {
  return ORIGIN_ORDER.filter((o) => origins.includes(o))
    .map((o) => ORIGIN_LABEL[o])
    .join('·');
}

/** `/api/account/holdings` 한 줄 중 여기서 보는 것만. */
export interface ServerHolding {
  stock_code?: string | null;
  stock_name?: string | null;
  quantity?: number | null;
  source?: string | null;
  is_mock?: boolean | null;
  instance_name?: string | null;
}

export interface ScanHolding {
  code: string;
  name: string;
  origins: HoldingOrigin[];
}

/** 훑을 수 없는 보유 — 빼지 않고 사유와 함께 낸다(§178). */
export interface UnscannableHolding {
  code: string;
  name: string;
  /** 자산군·숏 여부 등 부연. 없으면 생략한다. */
  detail?: string;
  reason: string;
}

export interface MergedHoldings {
  /** 스캔 요청에 실어 보낼 종목(코드 중복 없음). */
  symbols: ScanHolding[];
  /** 훑을 수 있는 모의 보유 종목 수(합치기 전). */
  paperCount: number;
  /** 훑을 수 있는 실계좌 보유 종목 수(합치기 전). */
  liveCount: number;
  /** 훑을 수 있지만 어느 계좌인지 모르는 보유 종목 수(합치기 전). */
  unknownCount: number;
  unscannable: UnscannableHolding[];
}

// 조건검색 엔진이 일봉을 받을 수 있는 종목 표기 — 백엔드
// `app/ai/condition_engine.classify_symbol` 과 **같은 규칙**이다. 화면이 다른
// 기준으로 보내면 '보냈는데 안 훑힌' 종목이 조용히 생긴다.
const COIN_MARKET_RE = /^KRW-[A-Z0-9]{2,20}$/;
const KR_CODE_RE = /^\d{6}$/;
const US_TICKER_RE = /^[A-Z]{1,5}$/;

export function isScannableCode(code: string): boolean {
  const c = (code || '').trim().toUpperCase();
  return COIN_MARKET_RE.test(c) || KR_CODE_RE.test(c) || US_TICKER_RE.test(c);
}

function originOf(h: ServerHolding): HoldingOrigin {
  // 인스턴스 보유만 모의/실계좌를 단정할 수 있다. 나머지는 모른다.
  if (h.source === 'instance' && h.is_mock === false) return 'live';
  if (h.source === 'instance' && h.is_mock === true) return 'paper';
  return 'unknown';
}

/**
 * 모의투자 보유 + 서버 계좌 보유를 하나의 스캔 대상으로 합친다.
 *
 * @param paper       `/api/paper-trading/holdings-symbols` 의 `symbols`
 *                    (백엔드가 이미 훑을 수 있는 것만 걸러서 준다).
 * @param paperUnsup  같은 응답의 `unsupported`(글로벌 현물·선물 등).
 * @param server      `/api/account/holdings` 전체. 못 받았으면 빈 배열을 준다 —
 *                    ★없는 보유를 지어내지 않는다(§178)★
 * @param nameOf      코드로 종목명을 찾는 함수(모의 보유는 코드만 온다).
 */
export function mergeHoldingScope(
  paper: PaperHoldingSymbol[],
  paperUnsup: PaperHoldingUnsupported[],
  server: ServerHolding[],
  nameOf: (code: string) => string,
): MergedHoldings {
  const symbols: ScanHolding[] = [];
  const indexByCode = new Map<string, number>();
  const unscannable: UnscannableHolding[] = paperUnsup.map((u) => ({
    code: u.code,
    name: nameOf(u.code),
    detail: u.short ? `${u.label} · 매도(숏)` : u.label,
    reason: u.reason,
  }));

  const add = (code: string, name: string, origin: HoldingOrigin) => {
    const at = indexByCode.get(code);
    if (at != null) {
      if (!symbols[at].origins.includes(origin)) symbols[at].origins.push(origin);
      // 종목명은 증권사가 주는 실명을 우선한다(모의 쪽은 코드표 조회라 없을 수 있다).
      if (name && name !== code) symbols[at].name = name;
      return;
    }
    indexByCode.set(code, symbols.length);
    symbols.push({ code, name: name || code, origins: [origin] });
  };

  for (const h of paper) {
    if (!h.code) continue;
    add(h.code.toUpperCase(), nameOf(h.code), 'paper');
  }

  for (const h of server) {
    const code = (h.stock_code || '').trim().toUpperCase();
    // 수량 0 은 보유가 아니다(청산된 종목이 잔고에 0 으로 남아 오는 경우가 있다).
    if (!code || !h.quantity) continue;
    const name = h.stock_name || nameOf(code);
    if (!isScannableCode(code)) {
      if (!unscannable.some((u) => u.code === code)) {
        unscannable.push({
          code,
          name,
          detail: h.instance_name || undefined,
          reason: '조건검색이 일봉을 받을 수 있는 종목 표기가 아닙니다(국내 6자리·해외 티커·KRW 마켓만)',
        });
      }
      continue;
    }
    add(code, name, originOf(h));
  }

  // 계좌별 수는 **합친 뒤 종목 단위로** 센다. 같은 종목을 모의·실계좌 양쪽에서
  // 들고 있으면 양쪽에 한 번씩 잡히고(그게 사실이다), 스캔은 한 번만 나간다.
  const countOf = (o: HoldingOrigin) => symbols.filter((s) => s.origins.includes(o)).length;

  return {
    symbols,
    paperCount: countOf('paper'),
    liveCount: countOf('live'),
    unknownCount: countOf('unknown'),
    unscannable,
  };
}

/** 칩 아래 안내 문구 — 무엇을 몇 개 훑는지 계좌별로 나눠 말한다. */
export function holdingScopeBreakdown(m: MergedHoldings): string {
  const parts: string[] = [];
  if (m.paperCount > 0) parts.push(`모의 ${m.paperCount}종목`);
  if (m.liveCount > 0) parts.push(`실계좌 ${m.liveCount}종목`);
  if (m.unknownCount > 0) parts.push(`출처 불명 ${m.unknownCount}종목`);
  return parts.join(' · ');
}

// ── 서버가 «묻지도 않은» 실계좌 ─────────────────────────────────────────────
//
// ★재 본 것(추측 0건)★ `/api/account/holdings`
//   (`alpha-backend/app/api/routes/account.py` `get_holdings`)는
//   `TradingInstance.status == "running"` 인 인스턴스에만 `broker.get_holdings()` 를
//   묻는다. 멈춰 둔 실계좌는 **묻지 않으므로** 응답에 한 줄도 없고, 응답은 그래도
//   200 + 배열이다. 그래서 폰 화면에는 「그 계좌를 안 물어봤다」는 근거가 0건이었고,
//   칩은 모의 보유만 세면서 「모의투자·실계좌 어느 쪽에도 보유종목이 없습니다」라고
//   **단언**했다(§178 — 없는 것이 아니라 묻지 않은 것이다).
//
// ★새 요청을 만들지 않는다★ 인스턴스 목록(`GET /api/instances`)은 폰이 이미 쓰는
//   경로이고 `status`·`is_mock` 이 거기 그대로 있다 — 지어내는 값이 0개다.
//
// ★모의 계좌는 세지 않는다★ 모의 보유는 `/api/paper-trading/holdings-symbols` 가
//   따로 주므로 인스턴스가 멈춰 있어도 이번 스캔에서 빠지지 않는다.
//
// ★`is_mock` 을 모르는 줄은 세지 않는다★ 실계좌라고 단정하면 모의 계좌를 멈춘
//   고객에게 없는 걱정을 만든다.

/** 인스턴스 목록에서 이 판정이 읽는 칸만. `InstanceDto` 가 이 모양을 만족한다. */
export interface ScanInstanceStatus {
  id: number;
  name?: string | null;
  is_mock?: boolean | null;
  status?: string | null;
  /**
   * 서버가 그 계좌에 적어 둔 «왜 멈췄는가» 한 줄(`GET /api/instances` 의
   * `stop_notice` — 백엔드 `instance_stop_notice()`). 고객이 직접 누른 정지에는
   * 빈 문자열이다.
   */
  stop_notice?: string | null;
}

export interface UnaskedLiveInstance {
  id: number;
  /** 이름이 비어 있으면 지어내지 않고 계좌 번호로 부른다. */
  name: string;
  /** 고객이 읽을 상태 말. 모르는 상태값이면 빈 문자열(괄호를 그리지 않는다). */
  statusLabel: string;
  /**
   * 서버가 적어 둔 정지 사유 한 줄. **없으면 빈 문자열**이다 —
   * 그때는 사유를 지어내지 않는다(§178).
   */
  stopNotice: string;
}

const STATUS_LABEL: Record<string, string> = {
  paused: '일시정지',
  stopped: '중지',
  error: '오류',
};

/**
 * 백엔드가 이번 `/api/account/holdings` 응답에서 **묻지 않은** 실계좌 인스턴스.
 *
 * @param instances `GET /api/instances` 결과. **아직 못 읽었으면 `null`** 을 넘긴다 —
 *                  그때는 빈 배열이다(모르는 것을 말하지 않는다, §178).
 */
export function unaskedLiveInstances(
  instances: ScanInstanceStatus[] | null | undefined,
): UnaskedLiveInstance[] {
  if (!instances) return [];
  const out: UnaskedLiveInstance[] = [];
  for (const inst of instances) {
    // 실계좌라고 **밝혀진** 것만. `null`/`undefined` 는 모르는 것이다.
    if (inst.is_mock !== false) continue;
    const status = (inst.status ?? '').trim();
    if (status === 'running') continue;
    out.push({
      id: inst.id,
      name: (inst.name ?? '').trim() || `계좌 #${inst.id}`,
      statusLabel: STATUS_LABEL[status] ?? '',
      stopNotice: (inst.stop_notice ?? '').trim(),
    });
  }
  return out;
}

/** 「'A'(중지) · 'B'」 — 이름 목록 한 토막. 상태를 모르면 괄호를 안 붙인다. */
function nameList(rows: UnaskedLiveInstance[]): string {
  return rows
    .map((r) => `'${r.name}'${r.statusLabel ? `(${r.statusLabel})` : ''}`)
    .join(' · ');
}

/**
 * 칩 아래 한 줄 — **스캔 전**. 없으면 `null`(0픽셀).
 *
 * ★넓혀 말하지 않는다★ 우리가 아는 것은 「서버가 그 계좌에 묻지 않았다」는 것뿐이다.
 * 그 계좌에 보유가 있는지 없는지는 모른다 — 「보유가 빠졌다」가 아니라 「알 수 없다」다.
 */
export function unaskedLiveScopeNote(rows: UnaskedLiveInstance[]): string | null {
  if (rows.length === 0) return null;
  const who = rows.length === 1
    ? `실계좌 ${nameList(rows)}이(가)`
    : `실계좌 ${rows.length}개(${nameList(rows)})가`;
  return (
    `${who} 가동 중이 아닙니다 — 서버는 가동 중인 계좌에만 보유를 묻기 때문에,`
    + ' 지금 칩에 보이는 수에는 그 계좌의 보유가 들어 있지 않습니다.'
    + ' 계좌를 시작한 뒤 이 화면을 다시 열면 함께 훑습니다.'
  );
}

/**
 * 결과칸 한 줄 — **스캔 시점에 잡아 둔 것**. 스캔 뒤 계좌를 시작해도 이 결과의
 * 설명은 그대로여야 한다(그 결과는 정말 그 계좌 없이 나온 것이다).
 */
export function unaskedLiveResultNote(rows: UnaskedLiveInstance[]): string | null {
  if (rows.length === 0) return null;
  const who = rows.length === 1
    ? `실계좌 ${nameList(rows)}`
    : `실계좌 ${rows.length}개(${nameList(rows)})`;
  return (
    `이번 스캔은 ${who}의 보유를 훑지 않았습니다 — 가동 중이 아니어서 서버가 그`
    + ' 계좌에는 보유를 묻지 않습니다.'
  );
}

/**
 * 「모의투자·실계좌 어느 쪽에도 보유가 없다」고 **말해도 되는가**.
 *
 * 묻지 않은 실계좌가 하나라도 있으면 그 말은 거짓이다 — 없는 것이 아니라
 * 확인하지 않은 것이다.
 *
 * @param unreachable 물어보려다 **터진** 계좌 수(`unreachableHoldingAccounts`).
 *                    그 계좌도 확인하지 못한 것이라 같은 이유로 단정을 막는다.
 *                    헤더를 안 읽는 자리는 넘기지 않아도 된다(종전과 같은 판정).
 * @param accountsKnown 계좌 목록을 **한 번이라도 읽어 봤는가**. `false` 면 계좌가
 *                    몇 개인지조차 모르는 회라 `rows` 가 비어 있는 것이 「없다」의
 *                    근거가 못 된다. 넘기지 않으면 종전과 같은 판정이다(읽은 것으로 본다).
 */
export function canClaimNoHoldingsAnywhere(
  rows: UnaskedLiveInstance[],
  unreachable?: number | null,
  accountsKnown: boolean = true,
): boolean {
  if (!accountsKnown) return false;
  if (unreachable != null && unreachable > 0) return false;
  return rows.length === 0;
}

// ── 계좌 목록 «자체» 를 못 읽은 회 ──────────────────────────────────────────
//
// ★재 본 것(2026-09-24 · 소스로 셌다 · 추측 0건)★ 위 `unaskedLiveInstances` 는
//   「아직 못 읽었으면 `null` 을 넘긴다」고 적어 뒀고, 폰 화면은 **제대로 넘긴다**
//   (`app/condition-search.tsx` — `instancesError` 거나 아직 받는 중이면 `null`).
//   그런데 `unaskedLiveInstances(null)` 의 결과도 `[]` 라, 그 회에도
//   `canClaimNoHoldingsAnywhere` 가 참이 되어 화면이 「모의투자·실계좌 어느 쪽에도
//   보유종목이 없어…」라고 **단언**했다 — 계좌가 몇 개인지 물어본 적조차 없는 회에
//   한 말이다(§178 — 없는 것이 아니라 확인하지 않은 것이다).
//   PC 에 난 같은 거짓은 `e72eb0a55` 에서 고쳤고, 이 칸이 그 쌍둥이다.
//
// ★넓혀 말하지 않는다★ 아는 것은 「계좌 목록을 못 읽었다」는 것뿐이다. 실계좌가
//   있는지조차 모르므로 「실계좌 보유가 빠졌다」가 아니라 「알 수 없다」다.

/**
 * 칩 아래 한 줄 — 계좌 목록을 못 읽은 회. 읽었으면 `null`(0픽셀).
 *
 * @param accountsKnown `!instancesError && !(instancesLoading && 목록이 비어 있음)`.
 * @param reason 스토어가 적어 둔 실패 사유(`instancesError`). 없으면 생략한다 —
 *   아직 받는 중인 회에는 사유가 없다(§178 — 지어내지 않는다).
 */
export const LIVE_ACCOUNTS_UNREAD_LEAD = '계좌 목록을 아직 읽지 못했습니다';

/** 위 머리말 + 아는 사유. 사유를 모르면 머리말만 — 지어내지 않는다(§178). */
export function liveAccountsUnreadLead(reason?: string | null): string {
  const why = (reason ?? '').trim();
  return `${LIVE_ACCOUNTS_UNREAD_LEAD}${why ? ` — ${why}` : ''}`;
}

export function liveAccountsUnknownNote(
  accountsKnown: boolean,
  reason?: string | null,
): string | null {
  if (accountsKnown) return null;
  return (
    liveAccountsUnreadLead(reason)
    + ' — 실계좌가 있는지, 그 계좌에 보유가 있는지 없는지는 알 수 없습니다.'
  );
}

/**
 * 결과칸 한 줄 — **스캔 시점에** 계좌 목록을 못 읽고 있었던 회.
 * 다른 갈래(`unaskedLiveResultNote`·`unreachableLiveResultNote`)와 같은 꼴이다.
 */
export function liveAccountsUnknownResultNote(
  accountsKnown: boolean,
  reason?: string | null,
): string | null {
  if (accountsKnown) return null;
  const why = (reason ?? '').trim();
  return (
    `이번 스캔은 계좌 목록을 읽지 못한 상태에서 돌았습니다${why ? ` — ${why}` : ''}.`
    + ' 실계좌 보유가 이 결과에 들어 있는지 없는지 알 수 없습니다 —'
    + ' 조건에 걸리지 않았다는 뜻이 아닙니다.'
  );
}

// ── 그 계좌가 «왜» 멈춰 있는가 ──────────────────────────────────────────────
//
// ★재 본 것(추측 0건)★ 위 안내는 「가동 중이 아닙니다」까지만 말했다. 그런데
//   백엔드는 **왜 멈췄는지를 이미 적어 두고 있다** —
//   `GET /api/instances` 의 `stop_notice`(`instance_manager.instance_stop_notice()`
//   = 정지실패 / 시작실패 / 시스템정정 셋 중 나중 것). 계좌 목록 화면은 그 문장을
//   그대로 띄우는데(`app/(tabs)/instances.tsx`), 조건검색 쪽 이 줄은 같은 응답을
//   손에 들고도 읽지 않았다. 그래서 고객은 「내 보유종목」에서 계좌 하나가 빠진 것을
//   보고도, 그 계좌가 **자기가 멈춘 것인지 서버가 못 붙어 못 뜬 것인지** 알려면
//   계좌 화면까지 따로 가 봐야 했다.
//
// ★문구를 폰에서 만들지 않는다★ 서버가 준 문장을 그대로 옮긴다. 이 자리에서
//   요약하거나 바꿔 적으면 계좌 목록과 다른 말이 된다.
//
// ★없으면 아무 말도 하지 않는다(§178)★ `stop_notice` 가 비어 있다는 것은
//   「사유가 없다」가 아니라 **고객이 직접 눌러 멈춘 것**(서버가 정정한 적 없음)이다.
//   거기에 사유를 붙이면 없는 사고를 지어내는 것이다.

/** 한 계좌 몫의 「왜 멈췄는가」. 화면은 이 줄을 그대로 그린다. */
export interface UnaskedLiveStopReason {
  id: number;
  /** `'계좌명'(오류)` — 위 목록과 같은 방식으로 부른다. */
  who: string;
  /** 서버가 준 문장 그대로. 절대 비어 있지 않다. */
  notice: string;
}

/**
 * 묻지 않은 실계좌 중 **서버가 사유를 적어 둔 것만**.
 *
 * 사유가 없는 계좌는 목록에서 빠진다 — 그 계좌는 위 안내가 이미 말한
 * 「가동 중이 아닙니다」가 아는 것의 전부다.
 */
export function unaskedLiveStopReasons(
  rows: UnaskedLiveInstance[],
): UnaskedLiveStopReason[] {
  const out: UnaskedLiveStopReason[] = [];
  for (const r of rows) {
    const notice = (r.stopNotice ?? '').trim();
    if (!notice) continue;
    out.push({
      id: r.id,
      who: `'${r.name}'${r.statusLabel ? `(${r.statusLabel})` : ''}`,
      notice,
    });
  }
  return out;
}

// ── 보유 «두 원본» 중 못 읽은 쪽을 적는 줄 ──────────────────────────────────
//
// ★재 본 것(2026-09-22 · 조각 ᵈʳᵛ-h⁴ᶜ · 소스로 셌다 · 추측 0건)★ 화면
//   (`app/condition-search.tsx`)의 `loadHoldings` 는 모의·계좌 두 원본을 함께 읽는데,
//   **둘 다 실패한 회**에 계좌 쪽 사유를 `''` 로 비웠다. 그래서 화면에는 「모의투자
//   보유를 불러오지 못했습니다 — 사유」 한 줄만 서고, **계좌 보유도 못 읽었다는
//   사실은 한 글자도 안 떴다.** 고객은 계좌 쪽은 멀쩡히 읽혔다고 읽는다(§178).
//
// ★꼬리말은 «한쪽만» 실패한 회의 말이다★ 「지금 칩에 보이는 수에는 실계좌 보유가
//   빠져 있습니다」는 칩에 **모의 쪽 수가 남아 있는** 회에만 참이다. 둘 다 실패한
//   회의 칩은 0 이라, 그 말을 그대로 쓰면 「0 에서 실계좌만 빠졌다」로 읽힌다.
//   그래서 꼬리말만 가른다 — **문장은 화면이 쓰던 그대로이고 새 어휘는 0줄이다.**

/** 모의투자 보유를 못 읽은 회의 머리말. 화면이 쓰던 말 그대로. */
export const PAPER_HOLDINGS_FAIL_LEAD = '모의투자 보유를 불러오지 못했습니다';

/** 계좌 보유를 못 읽은 회의 머리말. 화면이 쓰던 말 그대로. */
export const LIVE_HOLDINGS_FAIL_LEAD = '계좌 보유를 불러오지 못했습니다';

/** 계좌 쪽«만» 못 읽은 회의 꼬리말 — 칩의 수가 모의뿐임을 적는다. */
export const LIVE_ONLY_CHIP_TAIL = '지금 칩에 보이는 수에는 실계좌 보유가 빠져 있습니다.';

/**
 * 칩 아래에 설 사유 줄들. 못 읽은 쪽마다 한 줄씩, 읽힌 쪽은 0픽셀.
 *
 * @param paperError 모의투자 보유 실패 사유. 읽혔으면 `''`.
 * @param liveError  계좌 보유 실패 사유. 읽혔으면 `''`.
 */
export function holdingsScopeFailNotes(paperError: string, liveError: string): string[] {
  const paper = (paperError ?? '').trim();
  const live = (liveError ?? '').trim();
  const out: string[] = [];
  if (paper) out.push(`${PAPER_HOLDINGS_FAIL_LEAD} — ${paper}`);
  if (live) {
    // 모의 쪽도 못 읽었으면 칩에 남은 수가 없다 — 꼬리말을 붙이지 않는다.
    out.push(
      paper
        ? `${LIVE_HOLDINGS_FAIL_LEAD} — ${live}`
        : `${LIVE_HOLDINGS_FAIL_LEAD} — ${live} · ${LIVE_ONLY_CHIP_TAIL}`,
    );
  }
  return out;
}

// ── 그 계좌를 «물어보려다 터진» 회 ──────────────────────────────────────────
//
// ★재 본 것(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ²ᵇ · 소스로 셌다 · 추측 0건)★ 위 두 줄은
//   「가동 중이 아니라 **묻지 않았다**」만 말한다. 그런데 `/api/account/holdings`
//   (`app/api/routes/account.py`)에는 갈래가 하나 더 있다 — 가동 중이라 **묻긴
//   물었는데** 런타임이 안 붙었거나 `broker.get_holdings()` 가 터진 계좌다. 그 계좌도
//   `continue` 로 건너뛰므로 응답에 한 줄도 없고, 응답은 그래도 200 + 배열이다.
//   서버는 그 수를 헤더(`X-Holdings-Unreachable`)로 실어 보내는데, 이 화면은
//   `getHoldings()` 응답의 `headers` 를 통째로 버렸다. 그래서 그 계좌의 종목은
//   **스캔에서 조용히 빠지고도** 화면에는 한 글자도 안 떴다(§178).
//
// ★위 «묻지 않은» 갈래와 한 벌로 둔다★ 두 모듈로 가르면 한 화면이 같은 뜻을 두
//   말로 적게 된다. 다만 **문장은 갈라야 한다** — 고객이 할 일이 정반대다
//   (멈춘 계좌는 시작하면 되고, 터진 계좌는 다시 열거나 연동을 봐야 한다).
//
// ★계좌 «이름» 은 모른다★ 헤더에는 수만 온다(한글이라 HTTP 헤더에 못 싣는다).
//   이름을 지어내지 않는다 — 위 «묻지 않은» 줄이 이름을 부르는 것과 여기가
//   갈리는 까닭이 이것뿐이다.
//
// ★수를 세는 일은 새로 안 짓는다★ 판정은 `lib/holdingsCoverage` 의
//   `unreachableHoldingAccounts` 한 벌을 그대로 부른다(헤더 없음/0/비정수 = `null`).

export { unreachableHoldingAccounts } from './holdingsCoverage';

/**
 * 칩 아래 한 줄 — **스캔 전**. 말할 것이 없으면 `null`(0픽셀).
 *
 * @param unreachable `unreachableHoldingAccounts(headers)` 의 결과. 모르면 `null`.
 */
export function unreachableLiveScopeNote(unreachable: number | null | undefined): string | null {
  if (unreachable == null || unreachable <= 0) return null;
  return (
    `계좌 ${unreachable}개의 보유 종목을 불러오지 못했습니다 — 가동 중이 아니어서가 아니라`
    + ' 조회가 실패한 것입니다. 지금 칩에 보이는 수에는 그 계좌의 보유가 들어 있지 않습니다.'
  );
}

/**
 * 결과칸 한 줄 — **스캔 시점에 잡아 둔 것**. 뒤에 다시 조회해 닿더라도 이 결과의
 * 설명은 그대로여야 한다(그 결과는 정말 그 계좌 없이 나온 것이다).
 */
export function unreachableLiveResultNote(unreachable: number | null | undefined): string | null {
  if (unreachable == null || unreachable <= 0) return null;
  return (
    `이번 스캔은 계좌 ${unreachable}개의 보유를 훑지 않았습니다 — 서버가 그 계좌에 보유를`
    + ' 물어보려다 실패했습니다. 다시 조회한 뒤 스캔하면 함께 훑습니다.'
  );
}

// ── 모의투자 보유를 못 읽고 «계좌 보유만» 훑은 스캔 ─────────────────────────
//
// ★재 본 것(2026-09-26 · `pair-sentences.py --locals` 의 `runScan` 쌍을 읽다 났다 ·
//   소스로 셌다 · 추측 0건)★ 결과칸에는 빠진 범위를 말하는 줄이 **넷** 있는데
//   (`실계좌 보유가 빠져 있습니다` · `unaskedLiveResultNote` ·
//   `unreachableLiveResultNote` · `scannedAccountsUnknown`) **모의투자 쪽만 0줄**이었다.
//   `loadHoldings()` 는 모의만 터진 회를 `ok:true` + `paperError` 로 돌려주는데
//   (`condition-search.tsx` — `Promise.allSettled` 라 한쪽 실패로 안 막는다) 화면은
//   그 값을 결과칸에 한 번도 싣지 않았다. 그래서 모의투자 보유를 들고 있는 고객이
//   「보유종목 N종목을 보냈고 N종목을 훑었습니다」만 읽고, **모의 보유는 조건에 안
//   걸린 것**으로 읽었다(§178 — 처음부터 대상에서 빠진 것이다).
//
// ★칩 아래 줄로는 못 메운다★ `holdingsScopeFailNotes` 는 **지금** 상태를 말해서,
//   화면에 다시 들어와 `loadHoldings()` 가 이번엔 성공하면 그 줄이 사라진다 —
//   그런데 표는 아까 훑은 그 표 그대로다. 결과칸 줄은 **스캔 시점에 잡아 둔 것**이라
//   나중에 읽혀도 이 결과의 설명이 바뀌지 않는다(위 `unreachableLiveResultNote` 와 같은 규약).
//
// ★PC 는 이 갈래를 이미 가른다★ `holdingsScanScope.paperHoldingsGapNotice`
//   (`ConditionSearchPanel.tsx:586`). 이 칸이 그 쌍둥이고, 말도 그 문장을 그대로 쓴다 —
//   새 어휘를 짓지 않는다.

/**
 * 결과칸 한 줄 — 모의투자 보유가 이번 스캔에서 빠진 사실. 읽혔으면 `null`(0픽셀).
 *
 * @param paperError 모의투자 보유 실패 사유. 읽혔으면 `''`.
 * @param liveCount  그 대신 훑은 계좌 보유 수. ★모르면 0 을 넘긴다★ — 0 인 자리에서
 *   「N종목만 훑았다」고 적으면 없는 근거가 된다(PC 와 같은 갈림).
 */
export function paperMissingScanResultNote(
  paperError: string,
  liveCount: number,
): string | null {
  const why = (paperError ?? '').trim();
  if (!why) return null;
  const scanned = liveCount > 0
    ? `계좌 보유 ${liveCount}종목만 훑었습니다.`
    : '계좌 보유만 훑었습니다.';
  return (
    `이번 스캔에는 모의투자 보유가 빠져 있습니다 — ${why}.`
    + ` ${scanned} 모의 보유는 조건에 안 걸린 것이 아니라 처음부터 훑지 못했습니다.`
  );
}

// ── 훑을 보유가 «0종목» 인데 한쪽을 못 읽은 회 ───────────────────────────────
//
// ★재 본 것(2026-09-25 · `pair-sentences.py` 가 낸 `holdingsScanScope` 쌍을 읽다
//   났다 · 소스로 셌다 · 추측 0건)★ 칩 아래 고지는 못 읽은 회를 **제대로 가린다**
//   (`condition-search.tsx` — `!holdingsError && !liveHoldingsError` 일 때만 「없다」고
//   적는다). 그런데 [내 보유종목] 을 눌러 **스캔을 실행하는** 갈래는 그 가림이 없어,
//   `loadHoldings()` 가 `ok:true` 로 돌아온 회 중 **한쪽만 터진 회**에도
//   「모의투자·계좌 어느 쪽에도 보유종목이 없습니다. 매수한 뒤 다시 시도해 주세요」
//   를 그대로 세웠다. `canClaimNoHoldingsAnywhere` 는 «묻지 않은 계좌»·«물어보려다
//   터진 계좌»·«계좌 목록을 못 읽은 회» 는 막지만, **보유 요청 자체가 거절된 회**
//   는 인자로 받지도 않는다.
//   즉 계좌 보유 조회가 500·타임아웃으로 떨어진 회에, 실계좌에 종목을 들고 있는
//   고객이 「어느 쪽에도 보유가 없다 — 매수해라」는 말을 듣는다(§178).
//
// ★PC 는 이 갈래를 이미 가른다★ `ConditionSearchPanel.tsx:614` 가
//   「모의투자 보유가 없고, 실계좌 보유는 읽지 못해 이번 스캔을 실행하지
//   않았습니다 — <사유>」 를 세운다. 이 칸이 그 쌍둥이다.
//
// ★읽힌 쪽을 두고는 아무 말도 하지 않는다★ 0종목이 「보유가 없다」인지
//   「훑을 수 있는 표기가 아니다」인지는 부르는 쪽이 `unscannable` 로 이미 가른다.
//   여기서 겹쳐 말하면 두 문장이 서로를 부정한다.

/**
 * 훑을 보유가 0종목인 회에, **못 읽은 쪽이 있으면** 그 사실을 적는다.
 * 양쪽 다 읽혔으면 `null` — 그때만 부르는 쪽이 「없다」고 말해도 된다.
 *
 * @param paperError 모의투자 보유 실패 사유. 읽혔으면 `''`.
 * @param liveError  계좌 보유 실패 사유. 읽혔으면 `''`.
 */
export function zeroHoldingsUnreadNote(paperError: string, liveError: string): string | null {
  const paper = (paperError ?? '').trim();
  const live = (liveError ?? '').trim();
  if (paper && live) {
    return (
      '모의투자 보유도 계좌 보유도 읽지 못해 이번 스캔을 실행하지 않았습니다'
      + ` — 모의투자: ${paper} · 계좌: ${live}`
    );
  }
  if (live) {
    return (
      `${LIVE_HOLDINGS_FAIL_LEAD} — ${live} · 계좌에 보유가 있는지 없는지 알 수 없어`
      + ' 이번 스캔을 실행하지 않았습니다.'
    );
  }
  if (paper) {
    return (
      `${PAPER_HOLDINGS_FAIL_LEAD} — ${paper} · 모의투자에 보유가 있는지 없는지 알 수 없어`
      + ' 이번 스캔을 실행하지 않았습니다.'
    );
  }
  return null;
}
