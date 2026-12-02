// 폰 예약매매 폼의 **마감 시각(KST) 칸**이 등록되는 값인지 판정한다 (2026-08-27)
//
// ★폰 전용이다★ PC 폼은 `close_time_kst` 를 **아예 보내지 않아**
// (`alpha-desktop/src/api/backend.ts:1155` 에 선택 필드로만 있고 폼이 안 싣는다)
// 백엔드 기본값 `'15:20'` 으로 들어간다 — 이 결함이 없다.
// 폰만 `close_time_kst: closeTime` 으로 **입력칸 문자열을 그대로** 보낸다
// (`app/scheduled-new.tsx:347`). 그래서 `exitGate.ts` 처럼 PC 와 글자 대조하는
// 파일에 넣지 않는다 — 짝이 없는 판정이라 `check_qty_text_parity.py` 의 쌍을
// 늘리면 거짓 대조가 된다(`holdLineEntry.ts`·`halfSellEntry.ts` 와 같은 판단).
//
// 근거(2026-08-27 pydantic 실측 — 폰이 보내는 몸통 그대로 넣어 봤다):
//  - 백엔드는 `close_time_kst: str = Field(default="15:20",`
//    `pattern="^([01]?[0-9]|2[0-3]):[0-5][0-9]$")`
//    (`app/api/routes/scheduled_strategy.py:122`).
//  - 실측: `'15:20'`·`'9:05'`·`'23:59'`·`'0:00'`·`'00:00'` → OK ·
//    `'9:5'`·`'1520'`·`'15시20분'`·`'15-20'`·`''`·`'15:20 '`·`' 15:20'`·
//    `'24:00'`·`'15:60'`·`'15:2'` → **422** `String should match pattern ...`.
//  - 폰 `onSubmit` 의 입력 검사에는 이 칸이 **없다**.
//  - 이 칸은 숫자 키패드도, 길이 제한도, 형식 검사도 없는 **맨 텍스트 입력**이다
//    (`app/scheduled-new.tsx:892`). `1520`·`15시20분` 은 자연스럽게 닿는다.
//
// ★가장 나쁜 경우 — 칸이 화면에 없는데 등록이 막힌다★
// 폼은 이 값을 **조건 없이 항상** 싣는다(`close_time_kst: closeTime`). 그런데 칸은
// `국내주식 && (종가 청산 | 종가매수) ON` 일 때만 보인다. 즉 종가 청산을 켜서
// 시각을 잘못 적어 두고 토글을 끄거나 다른 자산군 인스턴스로 바꾸면,
// **보이지도 않는 칸 때문에 등록 전체가 422** 로 막히고 고객은 서버 원문이 담긴
// 영어 '등록 실패' 알림만 본다. 어느 칸인지 화면에서 알 길이 없다.
//
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ `15:20` 으로 되돌려
// 보내지 않는다 — 화면과 다른 마감 시각이 등록되면 청산이 다른 시각에 돈다
// (`scheduled_strategy_engine.py:2953,2979`). 무엇이 잘못됐고 무엇을 하면 되는지
// **같은 화면에서 말하고**, 그대로면 막는다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 백엔드 `Field(pattern=...)` 원문. 이 밖은 서버가 422 로 거부한다. */
export const CLOSE_TIME_PATTERN = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;

export type CloseTimeEntryKind =
  /** 백엔드 패턴에 맞는다 — 그대로 등록되고 이 시각에 돈다(정상). */
  | 'runs'
  /** 칸이 비었다 → `''` → 서버가 422 로 거부한다. */
  | 'empty'
  /** 앞뒤 공백만 붙었다 → 패턴이 공백을 안 받아 422. */
  | 'spaced'
  /** `HH:MM` 모양이지만 24시·60분처럼 없는 시각 → 422. */
  | 'out_of_range'
  /** `1520`·`15시20분`처럼 `HH:MM` 모양이 아니다 → 422. */
  | 'bad_format';

/** 칸이 지금 화면에 보이는가 — 안 보이면 고칠 길부터 알려 줘야 한다. */
export type CloseTimeReach =
  /** 국내주식 + 종가 청산(또는 종가매수) ON — 칸이 화면에 있다. */
  | 'visible'
  /** 국내주식인데 두 토글이 다 꺼져 칸이 접혀 있다. */
  | 'toggle_off'
  /** 국내주식이 아니라 종가 청산 묶음 자체가 화면에 없다. */
  | 'not_stock';

export interface CloseTimeEntryInput {
  /** 인스턴스 자산군(`assetClass`). 종가 청산 묶음은 `'stock'` 에서만 보인다. */
  assetClass: string;
  /** 종가 청산 토글(`sellAtClose`). */
  sellAtClose: boolean;
  /**
   * 종가매수 토글(`buyAtClose`). 이 칸은 종가매수의 **매수 시각**이기도 해서
   * (`engine:2825` 의 `_within_close_window(close_time_kst)`) 종가매수만 켜도
   * 화면에 나온다 — 그때는 '어디로 가서 고치라' 는 말을 붙이면 안 된다.
   */
  buyAtClose?: boolean;
  /** 마감 시각 입력칸(`closeTime`) — 맨 텍스트 입력이라 무엇이든 들어온다. */
  closeTime: string | null | undefined;
}

export interface CloseTimeEntryVerdict {
  kind: CloseTimeEntryKind;
  reach: CloseTimeReach;
  /** 이대로 등록하면 서버가 받는가. */
  ok: boolean;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

/** 칸이 안 보일 때 어디로 가야 고칠 수 있는지. 보일 때는 빈 문자열. */
function reachHint(reach: CloseTimeReach): string {
  if (reach === 'toggle_off') {
    return (
      ' 이 칸은 지금 접혀 있지만 등록에는 그대로 실립니다 — ' +
      "'종가 청산'(또는 '종가매수') 을 켜면 '마감 시각' 칸이 나옵니다."
    );
  }
  if (reach === 'not_stock') {
    return (
      ' 이 값은 국내주식 인스턴스에서만 보이는 칸에 남은 것인데 등록에는 그대로 ' +
      "실립니다 — 국내주식 인스턴스로 바꿔 '종가 청산' 을 켜고 고친 뒤 되돌리세요."
    );
  }
  return '';
}

/** 마감 시각 칸이 지금 화면에 보이는가 — 판정과 고지가 **같은 한 줄**을 쓴다. */
export function closeTimeReachOf(input: {
  assetClass: string;
  sellAtClose: boolean;
  buyAtClose?: boolean;
}): CloseTimeReach {
  if (input.assetClass !== 'stock') return 'not_stock';
  return input.sellAtClose || input.buyAtClose ? 'visible' : 'toggle_off';
}

/**
 * ★이 칸에 적은 시각은 ⟪그 날 실제 마감⟫ 을 따르지 않는다★ (2026-10-09)
 *
 * 엔진이 보는 것은 **시각 문자열뿐**이다 — 종가청산은
 * `_is_past_close_kst` → `_past_close_time_only(close_time_kst)` ·
 * 종가매수는 `_within_close_window` → `_within_close_time_only(close_time_kst)` 가
 * `HH:MM` 을 그대로 쪼개 쓰고, 그 앞의 `_kr_closed_reason()` 은 **주말·휴장일만**
 * 거른다(`app/engine/scheduled_strategy_engine.py`). 그 파일이 그 날만 다른
 * 시간표(`market_holidays.special_hours`)를 부르는 자리는 ★0곳★ 이다
 * (2026-10-09 소스로 셌다 — 시험이 엔진 소스를 읽어 그 0을 센다).
 *
 * ★등록된 뒤에는 이미 말하고 있었다★ 예약매매 목록·전략마켓 상세가
 * `buyAtCloseSaved`·`sellAtCloseSaved`·`marketplace*AtCloseRow` 의 같은 문장을
 * 단다(`baa514053`·`da632a853`·`c92c8de62`). ★등록 폼만 0글자였다★ — 그런데
 * **시각을 고르는 칸은 이 폼에만 있다**(PC 폼은 `close_time_kst` 를 아예 보내지
 * 않아 백엔드 기본값 `15:20` 으로 들어간다). 고를 수 있는 자리에서 말해야
 * 고객이 그 자리에서 다른 시각을 고를 수 있다.
 *
 * ★그 여덟 상수와 한 글자도 다르지 않다★ 같은 사실을 두 말로 하면 상담이
 * 갈라진다 — 시험이 맞댄다. 그래도 **상수는 따로 둔다**(이 칸은 매수·청산
 * 둘 다의 시각이라 한쪽 문구에 묶이면 안 된다).
 *
 * ★날짜·시각을 이 화면이 세지 않는다(§178)★ 어느 날이 그 날인지는 달력을 가진
 * 백엔드만 안다 — 이 문장에는 숫자가 ★0개★ 다.
 * ★「언제 걸리는가」 밖의 말을 하지 않는다★ 금액·손익 ★0글자★.
 */
export const CLOSE_TIME_ENTRY_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.';

/**
 * 마감 시각 칸 아래에 띄울 고지. 칸이 화면에 **보일 때만** 말한다.
 *
 * ★접힌 칸·다른 자산군에는 말하지 않는다★ 그때 이 칸의 값은 돌지 않는다
 * (국내주식 + 두 토글 중 하나가 켜져야 엔진이 이 시각을 본다) — 돌지도 않는
 * 시각을 두고 「그대로입니다」 라 적으면 거짓이다(§178).
 */
export function closeTimeEntryFixedTimeNote(input: {
  assetClass: string;
  sellAtClose: boolean;
  buyAtClose?: boolean;
}): string | null {
  return closeTimeReachOf(input) === 'visible' ? CLOSE_TIME_ENTRY_FIXED_TIME_NOTE : null;
}

/**
 * 마감 시각 칸이 등록되는 값인지 판정한다.
 *
 * ★토글을 꺼도 봐준다★ 폼이 이 값을 **조건 없이 항상** 싣기 때문이다
 * (보유선·절반익절은 토글이 꺼지면 `null` 로 실려 안 봐도 됐다 — 여기는 다르다).
 */
export function closeTimeEntryVerdict(input: CloseTimeEntryInput): CloseTimeEntryVerdict {
  const reach: CloseTimeReach = closeTimeReachOf(input);

  const raw = input.closeTime ?? '';
  const hint = reachHint(reach);

  if (CLOSE_TIME_PATTERN.test(raw)) {
    return { kind: 'runs', reach, ok: true, note: null };
  }

  if (raw.trim() === '') {
    return {
      kind: 'empty',
      reach,
      ok: false,
      note:
        '마감 시각 칸이 비어 있습니다. 이대로 등록하면 서버가 등록 전체를 거부합니다 ' +
        "(`15:20` 처럼 시:분 으로 적어야 합니다)." + hint,
    };
  }

  if (CLOSE_TIME_PATTERN.test(raw.trim())) {
    return {
      kind: 'spaced',
      reach,
      ok: false,
      note:
        `마감 시각 "${raw}" 앞뒤에 공백이 붙어 있습니다. 서버는 공백을 받지 않아 ` +
        `등록 전체가 거부됩니다. 공백을 지우고 "${raw.trim()}" 로 두세요.` + hint,
    };
  }

  const shaped = /^(\d{1,2}):(\d{1,2})$/.exec(raw.trim());
  if (shaped && shaped[2].length === 2) {
    return {
      kind: 'out_of_range',
      reach,
      ok: false,
      note:
        `마감 시각 "${raw}" 는 없는 시각입니다. 시는 0~23, 분은 00~59 만 등록됩니다 ` +
        '(국내 정규장 마감은 15:20 입니다). 이대로 등록하면 서버가 등록 전체를 ' +
        '거부합니다.' + hint,
    };
  }

  return {
    kind: 'bad_format',
    reach,
    ok: false,
    note:
      `마감 시각 "${raw}" 를 시각으로 읽을 수 없습니다. "15:20" 처럼 ` +
      '시:분(분은 두 자리) 으로 적어야 하고, 이대로 등록하면 서버가 등록 전체를 ' +
      '거부합니다.' + hint,
  };
}

/** 폼에 그대로 띄울 고지. 정상이면 `null`. */
export function closeTimeEntryNote(input: CloseTimeEntryInput): string | null {
  return closeTimeEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function closeTimeEntryBlocks(input: CloseTimeEntryInput): boolean {
  return !closeTimeEntryVerdict(input).ok;
}
