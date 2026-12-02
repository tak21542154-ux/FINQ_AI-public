// 폰 예약매매 **등록 폼**의 조건검색식 진입(`finq_condition`) 판정 (2026-08-27)
//
// ★폰 등록 화면에는 이 진입이 아예 없었다★ 백엔드 스키마가 받고
// (`scheduled_strategy.py:87` 의 `pattern=...|finq_condition$`), 엔진이 평가하고
// (`scheduled_strategy_engine._finq_condition_met`), PC 폼에는 신호원 드롭다운이 있는데
// (`alpha-desktop/src/components/trading/StrategyForm.tsx:613`), 폰 폼의 `ENTRY_TYPES`
// 에는 이 항목이 **0건**이었다. 직전 회차(`555fc42e`)가 폰에 '다시 지정'을 붙여
// 지워진 조건식을 되살릴 수 있게 됐지만, 정작 **폰으로는 그 전략을 만들 수 없는**
// 비대칭이 남아 있었다 — PC 로 만든 전략만 폰에서 고칠 수 있었다.
//
// ★여기 있는 판정은 서버 가드와 같은 잣대다★ 갈라지면 고객은 다 채우고 [등록] 을
// 누른 뒤에야 400 을 본다. 서버 `_finq_condition_guard`(`scheduled_strategy.py:717`)
// 와 `_entry_value_guard`(`:679`) 가 보는 것과 같은 것만, 같은 순서로 본다:
//  1. 자산군 — `stock`·`us_stock`·`crypto` 만. 엔진 `_s9_symbol_candles` 가 나머지
//     자산군의 캔들을 못 받아 **등록은 되는데 영원히 발동하지 않는다**(`:711-714`).
//  2. 조건식 선택 — `entry_value` 는 가격이 아니라 조건식 ID 다. 0 이면
//     "조건검색식(entry_value)이 필요합니다" 로 400(`:701`).
//  3. 규칙 — 규칙이 하나도 없는 조건식은 판정할 것이 없어 400(`:750-754`).
//
// ★소유권은 여기서 못 본다★ 목록(`fetchConditions`)이 내려주는 것은 이미 내
// 조건식뿐이라 화면이 볼 수 있는 것은 '내 목록에 있는가' 까지다. 서버가 마지막에
// 다시 본다 — 그 사이에 지워졌으면 400 이 뜨고, 그 사유를 그대로 띄운다(§178).

/** 조건검색식 진입을 **실제로 평가할 수 있는** 자산군. 서버 `_FINQ_CONDITION_ASSET_CLASSES`. */
export const FINQ_CONDITION_ASSET_CLASSES = ['stock', 'us_stock', 'crypto'] as const;

/**
 * 자산군 라벨 — 서버 `_ASSET_CLASS_LABEL` 과 같은 말을 쓴다.
 *
 * ★국내 선물·옵션이 빠져 있었다(2026-09-26 · 소스로 셌다 · 추측 0건)★
 * 폰은 `kr_futures`·`kr_options` 계좌를 **만들지는** 못하지만 PC 에서 만든 그 계좌가
 * 폰 목록에 그대로 뜨고(`store/instances.tsx:228`), 예약매매 등록 폼은 그 계좌를
 * 고르게 한 뒤 `selected?.asset_class` 원값을 여기로 넘긴다
 * (`app/scheduled-new.tsx:255` 가 같은 함정을 이미 적어 뒀다 — union 캐스팅은
 * 런타임 값을 안 바꾼다). 그래서 그 계좌로 조건검색식 진입을 고르면 막는 문구가
 * 「조건검색식 진입은 **kr_futures** 자산군에서는…」로 **내부 코드를 그대로** 적었다.
 * PC 는 같은 자리에서 이미 「국내 선물」이라고 적는다
 * (`alpha-desktop/src/lib/finqConditionEntryScope.ts:33-34`) — 한 벌이 갈라져 있었다.
 * 이름은 PC·`assetClassLabel.ts` 와 **한 글자도 다르지 않게** 옮겼다(새 말을 지어내면
 * 같은 계좌를 두 기기가 다르게 부른다).
 */
const ASSET_CLASS_LABEL: Record<string, string> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인',
  spot: '글로벌 현물',
  futures: '글로벌 선물',
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
};

/** 이 자산군에서 조건검색식 진입을 고를 수 있는가. */
export function finqConditionEntryAvailable(assetClass: string): boolean {
  return (FINQ_CONDITION_ASSET_CLASSES as readonly string[]).includes(assetClass);
}

/** 판정에 쓰는 조건식 한 건 — `MyCondition` 중 화면이 보는 두 칸만. */
export interface FinqConditionLite {
  id: number;
  name: string;
  rules?: unknown[] | null;
}

export interface FinqConditionEntryInput {
  /** 인스턴스 자산군. */
  assetClass: string;
  /** 고른 조건식 ID. 아직 안 골랐으면 0/`null`. */
  conditionId?: number | null;
  /** 내 조건식 목록. `null` 은 **아직 안 읽었다** — '없다' 와 다르다(§178). */
  conditions?: FinqConditionLite[] | null;
  /** 목록 조회가 실패했으면 그 사유. 못 읽은 것을 '없다' 로 단정하지 않는다. */
  loadError?: string | null;
}

/**
 * 등록을 막아야 하는 이유. 막을 것이 없으면 `null`.
 *
 * ★서버가 낼 400 을 **누르기 전에** 같은 말로 낸다★ 문구는 서버 사유와 같은 사실을
 * 가리키되, 폰에서 어디를 고쳐야 하는지까지 적는다.
 */
export function finqConditionEntryBlockNote(input: FinqConditionEntryInput): string | null {
  if (!finqConditionEntryAvailable(input.assetClass)) {
    const label = ASSET_CLASS_LABEL[input.assetClass] ?? input.assetClass;
    return (
      `조건검색식 진입은 ${label} 자산군에서는 아직 지원하지 않습니다 ` +
      '(국내주식·해외주식·코인만 가능). 그대로 등록하면 시세를 못 받아 조건이 ' +
      '영원히 발동하지 않습니다 — 다른 진입 조건을 고르거나 인스턴스를 바꿔 주세요.'
    );
  }

  if (input.loadError) {
    return `조건식 목록을 읽지 못했습니다: ${input.loadError}`;
  }
  if (input.conditions == null) {
    return '조건식 목록을 아직 읽는 중입니다 — 잠시 뒤에 다시 눌러 주세요.';
  }
  if (input.conditions.length === 0) {
    // ★「조건검색 탭」은 없다★ 탭은 홈·시스템·계좌·정보·마켓 다섯이고, 조건검색은
    //   정보 탭 안에 묻힌 화면이다. 없는 곳을 가리키지 않는다 — 바로 아래 칸으로 보낸다
    //   (`finqConditionBuilderCta`).
    return '저장된 조건식이 없습니다 — 아래 [조건검색 열기] 로 조건식을 먼저 만들어 주세요.';
  }

  const id = Number(input.conditionId) || 0;
  if (id <= 0) {
    return '진입에 쓸 조건검색식을 선택해 주세요.';
  }

  const picked = input.conditions.find((c) => c.id === id);
  if (!picked) {
    // 목록에 없는 ID — 고르고 나서 목록이 새로 읽힌 경우다. 서버도 400 을 낸다.
    return '선택한 조건검색식을 찾을 수 없습니다. 조건식을 다시 골라 주세요.';
  }
  if (!(picked.rules || []).length) {
    return (
      `조건검색식 '${picked.name}' 에 규칙이 없습니다. ` +
      '규칙을 하나 이상 넣어야 진입 조건을 판정할 수 있습니다.'
    );
  }
  return null;
}

/**
 * 등록 몸통에 실을 `entry_value` — 조건검색식 진입이면 **조건식 ID** 다.
 *
 * ★가격이 아니다★ 엔진은 이 칸을 `int(float(entry_value))` 로 읽어 조건식을 찾는다
 * (`_finq_condition_met`). 가격을 실으면 없는 조건식을 가리켜 영영 진입하지 않는다.
 */
export function finqConditionEntryValue(conditionId?: number | null): number {
  const id = Number(conditionId) || 0;
  return id > 0 ? id : 0;
}

/**
 * 미리보기를 낼 수 있는가에 대한 고지. 낼 수 있으면 `null`.
 *
 * ★미리보기 엔진은 조건검색식을 못 받는다★ `/api/strategies/scheduled/preview` 의
 * `entry_condition_type` 은 가격·시장가·지표 4종만 받는다 — PC 등록 화면에
 * 미리보기가 없는 것도 같은 이유다(`scheduled_strategy.py:832-833`). 눌러서
 * 실패시키는 대신 왜 못 내는지 먼저 말한다(§178).
 */
export function finqConditionPreviewNote(entryConditionType: string): string | null {
  if (entryConditionType !== 'finq_condition') return null;
  return (
    '조건검색식 진입은 미리보기를 낼 수 없습니다 — 미리보기 엔진이 받는 진입 조건은 ' +
    '가격·즉시·지표(RSI·MACD·MA·볼린저)까지입니다. 등록은 그대로 됩니다.'
  );
}

/**
 * 「조건식을 만들러 갈 칸을 지금 보여야 하는가」 — 보여야 하면 `true`.
 *
 * ★실측 — 지어낸 문제가 아니다(2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹)★
 * 위 `finqConditionEntryBlockNote` 는 조건식이 0건일 때 등록을 막으면서 고객에게
 * "조건검색 **탭**에서 만들어 오라" 고 시켰다. 그런데 **이 앱에 조건검색 탭은 없다** —
 * 탭은 홈·시스템·계좌·정보·마켓 다섯이고(`app/(tabs)/_layout.tsx`), 조건검색은
 * 정보 탭 목록 안에 묻힌 스택 화면이다(`app/(tabs)/info.tsx:380` →
 * `app/condition-search.tsx`). 즉 **막아 놓고 없는 곳을 가리켰다.**
 * 그래서 판정만 고치지 않고 갈 칸을 준다 — 화면이 이 값이 참일 때만 그린다.
 *
 * ★막힌 이유가 그것일 때만이다★ 자산군이 아예 안 되거나(고쳐도 못 만든다) ·
 * 로그인이 아니거나(목록도 못 읽는다) · 못 읽은 것(있는데 못 본 것일 수 있다)에는
 * 안 그린다. 만들러 보내 봐야 돌아와서 또 막히는 길은 주지 않는다.
 * 아직 안 읽었으면(`conditions == null`) 침묵한다 — '없다' 가 아니다(§178).
 */
export function finqConditionBuilderCta(input: {
  assetClass: string;
  loggedIn: boolean;
  conditions?: FinqConditionLite[] | null;
  loadError?: string | null;
}): boolean {
  if (!finqConditionEntryAvailable(input.assetClass)) return false;
  if (!input.loggedIn) return false;
  if (input.loadError) return false;
  if (input.conditions == null) return false;
  return input.conditions.length === 0;
}
