// 폰 예약매매 등록 폼 — 조건검색식 진입에서 **등록할 그 종목 하나**를 지금 판정한다 (2026-08-27)
//
// ★고객이 오해하던 것★ 조건검색식을 진입에 걸면 '조건식이 잡는 종목을 사 준다' 로
// 읽힌다. 엔진은 그렇게 하지 않는다 — `_finq_condition_met`(엔진 `:436`)은
// `_s9_symbol_candles(strategy.asset_class, strategy.symbol, ...)` 로 **등록한 종목
// 하나의 일봉만** 받아 `condition_engine.evaluate_symbol(rules, closes, volumes)` 로
// 그 종목이 조건에 맞는지만 본다. 조건식이 잡는 다른 종목은 쳐다보지도 않는다.
// PC 등록 화면도 이 사실을 말하지 않는다.
//
// 그래서 고객은 두 가지로 헛돈을 수 있었다:
//  1. 조건식이 잡는 종목을 사 줄 줄 알고 아무 종목이나 적어 둔다 → 그 종목이 조건에
//     맞을 일이 없어 영영 진입하지 않는다. 화면에는 '감시중' 만 뜬다.
//  2. 조건검색이 **일봉 소스를 못 대는 종목**을 적는다 → 엔진은 캔들 조회 불가로
//     매번 진입 보류 로그만 남긴다. 등록은 성공하고, 아무 일도 일어나지 않는다.
//
// ★확인은 엔진과 같은 길로 한다★ `POST /api/condition/scan` 에 `symbols` 로 그 종목
// **하나만** 실어 보내면 서버는 `get_symbol_candles` → `evaluate_symbol` 을 탄다 —
// 엔진이 장중에 하는 것과 같은 평가다(`condition_engine.scan` 의 `symbols` 분기).
// 그래서 여기서 나온 답은 '지금 이 순간 엔진이 보면 이렇다' 로 믿을 수 있다.
//
// ★셀룰러·저사양 폰★ 이 확인은 **고객이 버튼을 눌렀을 때만** 1회 돈다. 종목을
// 칠 때마다 자동으로 쏘지 않는다(등록 폼은 이미 종목 대조를 600ms 디바운스로 돈다).

import { apiErrorText } from './apiErrorText';

/** `ConditionScanResp` 중 판정에 쓰는 칸만 — 화면·테스트가 이만큼만 알면 된다. */
export interface FinqSymbolScanLite {
  scanned?: number | null;
  excluded?: number | null;
  matched?: number | null;
  items?: { code: string; name?: string; evidence?: Record<string, number> | null }[] | null;
  unsupported?: { code: string; name?: string; reason: string }[] | null;
}

export type FinqSymbolVerdictKind =
  /** 지금 이 종목이 조건을 충족한다. */
  | 'matched'
  /** 지금은 미충족 — 조건이 맞는 순간을 기다린다. 정상이다. */
  | 'not_matched'
  /** 조건검색이 이 종목의 일봉을 못 댄다 — 등록해도 판정 자체가 안 된다. */
  | 'unsupported'
  /** 봉이 모자라 지표를 못 낸다 — 엔진도 같은 이유로 진입을 보류한다. */
  | 'no_data'
  /** 이번엔 판정하지 못했다. '안 맞는다' 가 아니다(§178). */
  | 'unknown';

export interface FinqSymbolVerdict {
  kind: FinqSymbolVerdictKind;
  /**
   * 이 종목에 이 조건식을 걸어 두면 **언젠가 판정되기는 하는가.**
   * `false` 면 등록해도 엔진이 매번 보류만 한다 — 화면은 이걸 경고로 띄운다.
   */
  workable: boolean;
  text: string;
}

/** 근거값을 한 줄로 — `{rsi: 28.43}` → `rsi 28.43`. 없으면 빈 문자열. */
function evidenceText(evidence?: Record<string, number> | null): string {
  const entries = Object.entries(evidence || {});
  if (!entries.length) return '';
  return entries
    .map(([k, v]) => `${k} ${Number.isFinite(Number(v)) ? Number(v) : v}`)
    .join(' · ');
}

/**
 * 종목 1건 스캔 응답 → 고객에게 할 말.
 *
 * ★못 판정한 것을 '안 맞는다' 로 쓰지 않는다(§178)★ 일봉을 못 받은 것 · 봉이
 * 모자란 것 · 지금 조건이 안 맞는 것은 서로 다른 사실이고, 고칠 자리도 다르다.
 */
export function finqConditionSymbolVerdict(
  symbol: string,
  resp: FinqSymbolScanLite | null | undefined,
): FinqSymbolVerdict {
  const code = String(symbol || '').trim().toUpperCase() || '이 종목';
  if (!resp) {
    return {
      kind: 'unknown',
      workable: true,
      text: '아직 확인하지 않았습니다.',
    };
  }

  const unsupported = (resp.unsupported || [])[0];
  if (unsupported) {
    return {
      kind: 'unsupported',
      workable: false,
      text:
        `${code} 은(는) 조건검색이 판정할 수 없는 종목입니다 — ${unsupported.reason} ` +
        '이대로 등록하면 매번 진입이 보류되어 영영 매수되지 않습니다.',
    };
  }

  if (!Number(resp.scanned || 0)) {
    return {
      kind: 'unknown',
      workable: true,
      text:
        `이번에는 ${code} 의 일봉을 받지 못해 판정하지 못했습니다. ` +
        '조건에 맞지 않는다는 뜻이 아닙니다 — 잠시 뒤 다시 확인해 주세요.',
    };
  }

  if (Number(resp.excluded || 0) > 0) {
    return {
      kind: 'no_data',
      workable: false,
      text:
        `${code} 은(는) 일봉이 21개보다 적어 지표를 낼 수 없습니다. ` +
        '엔진도 같은 이유로 진입을 보류합니다 — 봉이 쌓일 때까지 진입하지 않습니다.',
    };
  }

  const hit = (resp.items || [])[0];
  if (Number(resp.matched || 0) > 0 && hit) {
    const ev = evidenceText(hit.evidence);
    return {
      kind: 'matched',
      workable: true,
      text:
        `지금 ${code} 은(는) 이 조건식을 충족합니다${ev ? ` (${ev})` : ''}. ` +
        '등록하면 다음 감시 주기에 매수될 수 있습니다.',
    };
  }

  return {
    kind: 'not_matched',
    workable: true,
    text:
      `지금 ${code} 은(는) 이 조건식을 충족하지 않습니다. ` +
      '등록해 두면 충족되는 순간에 매수합니다 — 정상입니다.',
  };
}

/**
 * ★조건검색식은 등록한 종목 하나에만 걸린다★ 는 고정 고지.
 *
 * 등록 폼이 종목을 따로 받는 이유이자, 고객이 가장 자주 오해하는 지점이다.
 * 엔진이 실제로 무엇을 보는지(`_s9_symbol_candles` 는 등록 종목 하나) 그대로 적는다.
 */
export function finqConditionSymbolScopeNote(): string {
  return (
    '조건검색식은 아래에 적은 종목 하나에만 적용됩니다 — 조건식이 잡는 다른 종목을 ' +
    '대신 사지 않습니다. 종목마다 전략을 따로 등록해 주세요.'
  );
}

/**
 * 로그인 없이 조건검색식 진입을 쓸 수 없는 이유.
 *
 * ★PC(`alpha-desktop/src/lib/finqConditionSymbolCheck.ts`)와 한 글자도 다르면 안 된다★
 * 같은 전략을 두 기기로 등록하는 고객이 읽는 말이다.
 *
 * ★지어낸 문제가 아니다★ 목록(`GET /api/condition`)도 판정(`POST /api/condition/scan`)도
 * 백엔드가 `Depends(get_current_user)` 로 막는다(`condition_search.py:194~198`). 폰은
 * PC 와 달리 401 본문을 그대로 띄우지는 않지만(`src/api/client.ts:143·146` 이
 * `인증 만료` 로 바꿔 던진다), 로그아웃 고객에게 실제로 일어나던 일은 이랬다:
 *   ① 목록 조회가 실패해 `조건식 목록을 읽지 못했습니다: 인증 만료` 가 뜬다 —
 *      **한 번도 로그인한 적 없는 고객에게 「만료」는 틀린 말**이고, 무엇을 하라는
 *      말도 아니다(§178: 사실이 아닌 안내를 고객 화면에 두지 않는다).
 *   ② `[지금 이 종목으로 확인]` 은 `disabled={finqSymChecking}` 뿐이라 **멀쩡히 눌린다.**
 *      눌러도 같은 문장이 `Alert` 로 한 번 더 나올 뿐, 로그인하라는 말은 어디에도 없다.
 */
export const FINQ_CONDITION_LOGIN_NOTE =
  '로그인이 필요합니다 — 조건검색식은 내 계정에 저장된 것을 쓰고, 판정도 서버에서 합니다.';

/**
 * 조건검색식 요청이 실패했을 때 **고객이 읽을 문장**. 목록 조회·판정 둘 다 이것을 쓴다.
 *
 * ★PC/폰 한 글자도 다르면 안 된다★ 같은 전략을 두 기기로 등록하는 고객이 읽는 말이다.
 *
 * ★지어낸 문제가 아니다★ 로그아웃은 앞 조각들이 이미 갈랐지만(`loggedIn` 이 먼저
 * `FINQ_CONDITION_LOGIN_NOTE` 를 낸다), **토큰이 있는데 서버가 401 을 주는 구간**
 * (만료·서버 재시작) 은 그 갈래를 통과해 실패 상자까지 온다. 그때 화면에 실리던 것은
 * 폰이 `판정하지 못했습니다: 인증 만료`(`src/api/client.ts:146`), PC 가
 * `판정하지 못했습니다: 401: {"detail":"Not authenticated"}` 였다 — 둘 다 무엇을 하라는
 * 말이 아니고, PC 쪽은 고객이 읽을 말도 아니다.
 *
 * ★새 어휘를 만들지 않는다★ 401 은 이 파일이 이미 가진 `FINQ_CONDITION_LOGIN_NOTE` 로
 * 되돌린다(같은 화면의 게이트 문구와 한 벌이라 두 말이 같이 뜨지 않는다). 503·404·400 은
 * 폰 조건검색 화면(`app/condition-search.tsx` 의 `humanError`)이 쓰던 문장을 그대로 쓴다.
 *
 * ★실패를 '조건 미충족' 으로 옮기지 않는다★(§178) 모르는 사유는 **지어내지 않고**
 * 서버가 준 말을 그대로 싣는다.
 */
export function finqConditionRequestFailNote(err: unknown): string {
  // ★`[object Object]` 를 고객 화면에 싣지 않는다★ 메시지 없는 객체로 거절되는
  // 경로가 있다(`{ status: 500 }` 등) — 그때는 아래 마지막 줄로 떨어뜨린다.
  const anyErr = err as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err;
  const msg = String(raw ?? '').trim();
  if (msg.includes('401') || msg.includes('인증') || msg.includes('Not authenticated')) {
    return FINQ_CONDITION_LOGIN_NOTE;
  }
  if (msg.includes('503')) {
    return '조건검색에 필요한 시세(일봉)를 서버가 받지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (msg.includes('404')) return '조건식을 찾을 수 없습니다. 목록을 새로고침해 주세요.';
  if (msg.includes('400')) return '조건식이 서버 검증을 통과하지 못했습니다.';
  // ★마지막 갈래에 날것을 싣지 않는다(조각 ⓜ-1ᵇ⁗)★ 위 분기는 전부 상태코드·인증
  // 문구만 본다 — **서버에 닿지도 못한** 실패에는 그 어느 것도 없어 여기로 떨어졌고,
  // 고객은 `src/api/client.ts` 의 `timedFetch` 가 그대로 올린
  // 「Network request failed」라는 영어를 읽었다. 사유가 딸리지 않은
  // `API Error: 500` 도 접두사째 실렸다.
  // ★규칙을 베끼지 않는다★ 판정도 문장도 `apiErrorText` 한 벌뿐이다.
  return apiErrorText(err, '서버 응답을 읽지 못했습니다.');
}


export type FinqConditionCheckGate = {
  disabled: boolean;
  /** 왜 못 누르는지. `null` 이면 새로 띄울 것이 없다(누를 수 있거나, 판정 중이다). */
  reason: string | null;
};

/**
 * [지금 이 종목으로 확인] 을 누를 수 있는가, 없으면 왜인가.
 *
 * ★판정은 [등록]이 아니라 [미리보기] 쪽이다★ 이 확인은 조건식 스캔(읽기 전용)만 부르고
 * 계좌 연결(`backendId`)을 한 번도 읽지 않는다 — 계좌를 아직 안 붙인 고객의 확인까지
 * 막으면 과잉 차단이다. 여기서 보는 것은 로그인 하나뿐이다.
 *
 * ★종목 미입력·조건식 미선택은 여기서 보지 않는다★ 그건 막힌 상태가 아니라 고객이 지금
 * 채우는 중인 값이고, `finqConditionSymbolCheckBlock` 의 `Alert` 가 어디를 고칠지 말해 준다.
 */
export function finqConditionCheckGate(input: {
  loggedIn: boolean;
  /** 판정 요청이 나가는 중인가 */
  checking: boolean;
  /**
   * 로그인 사유가 화면에 **이미 떠 있나**(조건식 목록 상자). 떠 있으면 `reason` 을
   * `null` 로 둔다 — 좁은 폰 화면에서 같은 문장을 위아래로 두 번 읽히지 않게 한다.
   */
  loginNoteShown?: boolean;
}): FinqConditionCheckGate {
  if (!input.loggedIn) {
    return { disabled: true, reason: input.loginNoteShown ? null : FINQ_CONDITION_LOGIN_NOTE };
  }
  return { disabled: input.checking, reason: null };
}

/**
 * [지금 확인] 을 누를 수 있는가. 누를 수 없으면 그 사유(버튼 밑에 그대로 띄운다).
 *
 * ★조건식 쪽 사유는 이미 `finqConditionEntryBlockNote` 가 낸다★ 여기서는 그 결과를
 * 받아 앞세우고, 확인에만 필요한 것(종목 코드)을 더 본다.
 */
export function finqConditionSymbolCheckBlock(input: {
  symbol: string;
  /** `finqConditionEntryBlockNote` 의 결과 — 자산군·조건식 선택·규칙 유무. */
  entryBlockNote?: string | null;
  /**
   * 로그인 상태. `undefined` 면 이 함수는 로그인을 보지 않는다 — 아직 로그인 개념을
   * 넘기지 않는 호출부를 그대로 두기 위해서다(PC 와 같은 규약).
   */
  loggedIn?: boolean;
}): string | null {
  // ★로그인이 첫 관문이다★ 로그아웃이면 `entryBlockNote` 자체가 `인증 만료` 를 실은
  // 문장이라(위 상수 주석 참고) 그것을 앞세우면 고객이 틀린 안내를 읽는다.
  if (input.loggedIn === false) return FINQ_CONDITION_LOGIN_NOTE;
  if (input.entryBlockNote) return input.entryBlockNote;
  if (!String(input.symbol || '').trim()) {
    return '먼저 종목 코드를 입력해 주세요 — 조건식은 그 종목 하나로 판정합니다.';
  }
  return null;
}
