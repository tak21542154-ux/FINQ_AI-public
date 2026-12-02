// 차수 물타기(DCA) 총 투입금 고지 — 모바일 예약매매 등록 폼 (2026-08-27)
//
// ★고객이 넣는 숫자와 실제로 나가는 돈이 다르다★ 폼의 '진입 사이즈' 는
// **1차 투입금**이다. 차수 물타기를 켜면 엔진은 차수마다
// `entry_size_value × 배수^(차수-1)` 을 **추가로** 매수한다. 그래서
// 1회 100,000원 · 3차 · 배수2 로 등록하면 실제로는 **700,000원**이 들어간다
// (100,000 + 200,000 + 400,000). 폰 등록 폼에는 그 총액이 한 줄도 없었다 —
// 고객은 100,000원짜리 전략을 건다고 믿고 7배를 걸었다.
//
// 데스크톱 등록 폼에는 예상 테이블과 '예상필요금액' 이 있다
// (`alpha-desktop/src/lib/dcaPreview.ts`). 폰에는 그 짝이 없어 여기에 둔다.
//
// ★계산은 데스크톱 `dcaPlannedTotal` 과 같은 식·같은 클램프다★ 두 화면이 같은
// 전략에 서로 다른 총액을 말하면 안 된다(회차 1~10 · 배수 최소 1).
//
// ★금액이 아닌 입력에는 총액을 적지 않는다★ 1회 투입이 계약 수(`shares` —
// 국내 선물·옵션)거나 잔고 비율(`percent_balance` — 웹훅)이면 그 값은 금액이
// 아니다. 승수·증거금률·잔고가 이 화면에 없으므로 총액을 지어내지 않고
// 아무 말도 하지 않는다(§178).
//
// ★조용히 고치지 않는다★ 고객이 고른 회차·배수를 이 파일이 바꾸지 않는다.
// 얼마가 들어가는지 사실만 보여 주고 판단은 고객이 한다.

/** 1회 투입이 **금액**인 입력 타입인가 — 계약 수·잔고 비율이면 아니다. */
export function dcaAmountKnown(entrySizeType?: string | null): boolean {
  const st = (entrySizeType || '').toLowerCase();
  return st === 'krw' || st === 'usdt';
}

/**
 * 등록된 회차를 **다 채웠을 때 들어가는 총 투입금** — Σ perTier × 배수^(차수-1).
 *
 * ★데스크톱 `alpha-desktop/src/lib/dcaPreview.ts`의 `dcaPlannedTotal` 과 같은
 * 함수다★ 클램프(회차 1~10 정수 · 배수 최소 1)까지 같다 — 갈라지면 같은 전략을
 * PC 와 폰으로 보는 고객이 다른 금액을 읽는다.
 */
export function dcaPlannedTotal(input: {
  perTierAmount: number;
  multiplier: number;
  tiers: number;
}): number {
  const n = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  const perTier = Number(input.perTierAmount) || 0;
  if (perTier <= 0) return 0;
  const mult = Math.max(1, Number(input.multiplier) || 1);
  let cum = 0;
  for (let i = 1; i <= n; i++) cum += perTier * Math.pow(mult, i - 1);
  return cum;
}

/**
 * 금액 표기 — 모의투자 `paperMoney`(`src/api/client.ts`)와 **같은 규약**이다.
 *
 * ★왜 부르지 않고 다시 쓰는가★ `src/lib` 는 import 0개의 순수 모듈만 두는
 * 곳이다(`vitest.config.mts`). `client.ts` 는 `lib/config` 를 거쳐 Metro 전역
 * `__DEV__` 를 읽으므로 node 러너에서 그대로 못 읽는다. 대신 아래 테스트가
 * `paperMoney` 와 같은 출력을 문자열로 못박는다 — 갈라지면 테스트가 깨진다.
 */
function planMoneyText(value: number, assetClass?: string | null): string {
  const ac = (assetClass || '').toLowerCase();
  const usd = ac === 'us_stock' || ac === 'spot' || ac === 'futures';
  return usd
    ? `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(value).toLocaleString('ko-KR')}원`;
}

export interface DcaPlanInput {
  /** 'krw' | 'usdt' | 'shares' | 'percent_balance' */
  entrySizeType?: string | null;
  /** 1차 투입금(=폼의 '진입 사이즈'). */
  entrySizeValue?: number | null;
  /** 최대 차수(`dca_max_tiers`). */
  tiers?: number | null;
  /** 차수 배수(`dca_multiplier`). */
  multiplier?: number | null;
  /**
   * 다음 차수 진입 트리거 — 직전 차수 체결가 대비 하락%(`dca_drop_pct`).
   *
   * ★0 이면 엔진은 2차 이후를 **영원히 사지 않는다**★
   * (`scheduled_strategy_engine.py`: `if (dca_max_tiers or 1) <= 1 or
   * (dca_drop_pct or 0) <= 0: return`). 회차만 3차로 남아 있어도 실제로 들어가는
   * 돈은 1차뿐이다 — 그때 "최대 700,000원" 이라고 적으면 없는 지출을 지어내는
   * 것이다(§178). 모르는 경우(구버전 서버 등)는 `undefined` 로 두면 종전대로
   * 판단하지 않는다.
   */
  dropPct?: number | null;
  assetClass?: string | null;
}

/**
 * 차수 물타기를 켠 채 등록하면 **최대 얼마가 들어가는지** 한 줄로.
 * 붙일 수 없으면 `null`(= 화면에 아무 말도 하지 않는다).
 *
 * `null` 인 경우:
 *   · 1차 투입금이 비었거나 0 이하 — 아직 고객이 안 넣었다
 *   · 회차가 1 이하 — 총액이 곧 1차 투입금이라 새 정보가 없다
 *   · 하락 트리거가 0 — 엔진이 2차 이후를 사지 않는다(들어갈 돈이 1차뿐)
 *   · 1회 투입이 금액이 아니다(계약 수·잔고 비율) — 금액을 모른다(§178)
 */
export function dcaPlanNote(input: DcaPlanInput): string | null {
  const perTier = Number(input.entrySizeValue) || 0;
  if (perTier <= 0) return null;
  if (!dcaAmountKnown(input.entrySizeType)) return null;

  const tiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  if (tiers <= 1) return null;

  // 하락 트리거가 0 이면 엔진이 2차를 아예 안 산다 — 총액은 1차뿐이므로 침묵한다.
  if (input.dropPct !== undefined && input.dropPct !== null && !(Number(input.dropPct) > 0)) {
    return null;
  }

  const mult = Math.max(1, Number(input.multiplier) || 1);
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers });
  const totalText = planMoneyText(total, input.assetClass);
  const perTierText = planMoneyText(perTier, input.assetClass);
  const multText =
    mult > 1
      ? `차수마다 ×${mult.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
      : '차수마다 같은 금액';
  return `${tiers}차까지 다 채우면 최대 ${totalText}이 들어갑니다 — 1차 ${perTierText} · ${multText}`;
}

/**
 * 환경설정의 **종목당 매수금액 제한**(원)과 견줄 수 있는 전략인가.
 *
 * ★환율을 지어내지 않는다★ 그 설정은 원 금액이다(「시스템」 탭 입력칸 단위도
 * 「원」 — `app/(tabs)/system.tsx:396`). 미국주식·글로벌 현물·선물 계좌는 달러
 * 정산이라 그 수를 그대로 견주면 500,000원 상한이 **$500,000 상한**으로 읽힌다.
 * 원을 달러로 바꾸려면 환율이 있어야 하고 이 모듈에 없다 — 견주지 않고 침묵한다.
 * ★데스크톱 `dcaPreviewText.dcaCapComparable` 과 같은 잣대다★ (그쪽은 공용
 * `scheduledCurrency` 를 부르고, 이 파일은 `src/lib` 규약상 import 0개라 같은
 * 식을 그대로 둔다 — `planMoneyText` 가 이미 쓰는 그 세 자산군이다.)
 */
export function dcaCapComparable(
  entrySizeType?: string | null,
  assetClass?: string | null,
): boolean {
  if (!dcaAmountKnown(entrySizeType)) return false;
  const ac = (assetClass || '').toLowerCase();
  return !(ac === 'us_stock' || ac === 'spot' || ac === 'futures');
}

/**
 * 상한 안에 들어가는 회차 수 — 1차부터 이미 넘으면 0. (PC `dcaTiersUnderCap` 과 같은 식)
 *
 * ★`export` 인 사유(2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`)★ 같은 셈을 ⟪매수가능 금액⟫
 * 자리에 그대로 쓰는 형제 한 벌(`strategyCashNote`)이 생겼다 — 거기서 다시 쓰면
 * 두 줄이 ⟪몇 차까지 들어가는가⟫ 를 서로 다르게 말할 수 있다.
 */
export function dcaTiersUnderCap(perTier: number, mult: number, tiers: number, cap: number): number {
  let cum = 0;
  let fit = 0;
  for (let i = 1; i <= tiers; i++) {
    const per = perTier * Math.pow(mult, i - 1);
    // 균등분할로 만든 1차 투입금은 합이 상한과 부동소수 오차만큼 어긋난다 —
    // 그 오차로 마지막 차수를 잘라내지 않도록 상대 오차를 허용한다(PC 와 같은 값).
    if (cum + per > cap * (1 + 1e-9)) break;
    cum += per;
    fit = i;
  }
  return fit;
}

/**
 * 폰 예약매매 등록 폼에서 `dca_max_tiers` 를 계산한다.
 *
 * ★PC `StrategyForm` 과 같은 잣대다★ 상한이 켜져 있고 원화/코인원화 정산 계좌에서만
 * 상한 안에 들어가는 회차 수로 깎는다. 계약 수·달러 정산 계좌·상한 무제한에서는
 * 고객이 고른 회차 그대로 싣는다(§178 — 환율을 지어내지 않는다).
 */
export function scheduledFormDcaMaxTiers(input: {
  dcaEnabled: boolean;
  dcaMaxTiers: string;
  dcaMultiplier: string;
  entrySizeType: string;
  entrySizeValue: string;
  perStockCap: string;
  assetClass: string;
}): number {
  const raw = input.dcaEnabled
    ? Math.max(1, Math.min(10, Math.round(Number(input.dcaMaxTiers) || 1)))
    : 1;
  const cap = Number(input.perStockCap) || 0;
  if (cap <= 0 || !input.dcaEnabled) return raw;
  if (!dcaCapComparable(input.entrySizeType, input.assetClass)) return raw;
  const perTier = Number(input.entrySizeValue) || 0;
  if (perTier <= 0) return raw;
  const mult = Math.max(1, Number(input.dcaMultiplier) || 1);
  const fit = dcaTiersUnderCap(perTier, mult, raw, cap);
  return Math.max(1, Math.min(10, fit));
}

export interface DcaCapOverrunInput extends DcaPlanInput {
  /**
   * 환경설정 「종목당 매수금액 제한」(원) — `store/settings.SystemSettings.perStockCap`.
   * 빈칸·0·숫자가 아니면 **무제한**이라 `null`(= 아무 말도 하지 않는다).
   */
  perStockCap?: string | number | null;
  /**
   * 그 설정을 **읽지 못했는가**(`loadSystemSettingsResult().readFailed`).
   *
   * ★모르면 말하지 않는다(§178)★ 읽기가 거절된 회에 기본값 `''`(무제한)로 떨어뜨리면
   * 상한을 적어 둔 고객에게 ⟪넘지 않는다⟫ 고 말하는 것이 된다 — 침묵이 맞다.
   */
  capReadFailed?: boolean;
  /**
   * 이 줄이 **어느 화면에 서는가**. 기본은 `'list'`(= 이미 등록된 전략 카드).
   *
   * ★판정은 한 벌이고 ⟪고칠 수 있는 길⟫ 만 다르다(2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ`)★
   * 목록 카드는 **이미 등록된** 전략이라 고치는 길이 ⟪취소 후 재등록⟫ 하나뿐이다.
   * 등록 폼(`app/scheduled-new.tsx`)은 아직 [등록] 을 누르기 전이라 **그 화면에서
   * 바로** 1회 투입금·차수를 고칠 수 있다 — 거기에 「취소 후 다시 등록하세요」 를
   * 적으면 ⟪없는 취소⟫ 를 가리키는 거짓말이 된다(§178).
   * 판정(상한·회차·침묵 다섯 갈래)은 ★한 글자도 갈리지 않는다★.
   *
   * ★`'template'` — 전략마켓 템플릿 상세(2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᵖʰⁿ`)★
   * 거기 적힌 수는 ⟪남이 공유한 템플릿⟫ 의 것이라 이 화면에서 고칠 칸이 0개다 —
   * 「취소 후 재등록」(아직 등록한 적이 없다)도 「이 화면에서 줄여라」(칸이 없다)도
   * 거짓이다. 고칠 수 있는 길은 ⟪상한을 올리는 것⟫ 과 ⟪받아쓴 뒤 폼에서 줄이는 것⟫
   * 둘이고, 그 둘만 적는다.
   */
  where?: 'list' | 'form' | 'template';
}

/** 이미 등록된 전략에서 고칠 수 있는 길 — 취소 후 재등록뿐이다. */
export const DCA_CAP_FIX_REGISTERED = '줄이려면 취소 후 다시 등록하세요.';
/** 등록 폼에서 고칠 수 있는 길 — 아직 누르기 전이라 이 화면에서 고친다. */
export const DCA_CAP_FIX_FORM = '1회 투입금·차수를 줄이거나 그 상한을 올린 뒤 등록해 주세요.';
/** 전략마켓 템플릿 상세에서 고칠 수 있는 길 — 이 화면엔 고칠 칸이 없다(남의 템플릿이다). */
export const DCA_CAP_FIX_TEMPLATE = '그 상한을 올리거나, 받아쓴 뒤 등록 폼에서 1회 투입금·차수를 줄여 주세요.';

/**
 * 등록된 차수 물타기 전략이 **환경설정 상한을 넘기는지** — 넘기면 한 줄, 아니면 `null`.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건 · 2026-10-16)★
 *  · PC 는 이 사실을 **두 자리**에서 말한다(`dcaPreviewText.dcaCapOverrunNote` ·
 *    `dcaCapOverrunShort` → `ScheduledStrategyPanel.tsx:245`·`:261` ·
 *    `StrategyPanel.tsx:537`).
 *  · 폰은 `dcaPlanNote` 로 **총액만** 적고 상한과 견주는 자리가 ★0곳★ 이었다 —
 *    `git grep perStockCap -- alpha-mobile` 의 읽는 자리는 「시스템」 탭 폼과
 *    서버 동기화(`settingsSync`)뿐이고, `sectionHelp.ts:35` 도 그 칸을
 *    「폰 전수 grep 으로 ⟪읽는 자리 0곳⟫」 으로 적어 두었다.
 *  · 그래서 ★같은 전략을 PC 로 보면 「상한을 넘습니다」 고, 폰으로 보면 그 한 줄이
 *    없었다★. 상한은 클라이언트 쪽 설정이고 **엔진은 총액을 막지 않는다** — 폰만
 *    쓰는 고객은 자기가 적어 둔 상한이 지켜지고 있다고 믿을 근거가 있었다.
 *
 * ★조용히 고치지 않는다★ 고객이 건 전략의 회차·배수를 한 글자도 바꾸지 않는다.
 * 사실(회차·총액·상한·상한 안 회차)만 적고 판단은 고객이 한다 — PC 와 같은 약속이다.
 *
 * ★문장이 PC 와 갈리는 자리와 그 사유★ 회차가 2 이상인 회에는 이 줄 **바로 위**에
 * `dcaPlanNote` 가 총액을 이미 적는다(폰 목록). 거기서 PC 의 긴 문구를 그대로 쓰면
 * 같은 총액을 두 줄이 되풀이한다 — 그 회에는 ⟪새로운 사실⟫(상한·상한 안 회차)만
 * 적는다. 회차가 1 로 셈해지는 회(단발 · 하락 트리거 0)는 `dcaPlanNote` 가 `null`
 * 이라 위에 총액이 **없으므로** PC 와 같은 꼴로 총액까지 적는다.
 *
 * `null` 인 경우:
 *   · 상한을 못 읽었다(`capReadFailed`) — 모르면 말하지 않는다
 *   · 상한이 빈칸·0·숫자 아님 — 무제한이다
 *   · 1차 투입금이 0 이하 · 금액이 아니다 · 원화 정산이 아니다 — 견줄 수 없다
 *   · 총액이 상한 안이다 — 넘지 않는다
 */
export function dcaCapOverrunNote(input: DcaCapOverrunInput): string | null {
  if (input.capReadFailed) return null;
  const cap = Number(String(input.perStockCap ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(cap) || cap <= 0) return null;

  const perTier = Number(input.entrySizeValue) || 0;
  if (perTier <= 0) return null;
  if (!dcaCapComparable(input.entrySizeType, input.assetClass)) return null;

  const requestedTiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  // ★들어가지 않을 돈으로 경고를 만들지 않는다★ 하락 트리거가 0 이면 엔진은 2차
  // 이후를 평가조차 하지 않으므로 실행되는 회차는 1차뿐이다(`dcaPlanNote` 와 같은
  // 게이트). 모르면(구버전 서버 응답) 종전 판단을 바꾸지 않는다.
  const dcaOff =
    requestedTiers > 1 &&
    input.dropPct !== undefined &&
    input.dropPct !== null &&
    !(Number(input.dropPct) > 0);
  const tiers = dcaOff ? 1 : requestedTiers;
  const mult = Math.max(1, Number(input.multiplier) || 1);
  const total = dcaPlannedTotal({ perTierAmount: perTier, multiplier: mult, tiers });
  if (total <= cap * (1 + 1e-9)) return null;

  const capText = planMoneyText(cap, input.assetClass);
  const fix = input.where === 'form'
    ? DCA_CAP_FIX_FORM
    : input.where === 'template'
      ? DCA_CAP_FIX_TEMPLATE
      : DCA_CAP_FIX_REGISTERED;
  if (tiers <= 1) {
    // 위에 총액 줄이 없는 회다 — PC 와 같은 꼴로 총액까지 적는다.
    const tail = dcaOff
      ? ` 하락 트리거가 0 이라 ${requestedTiers}회차로 등록돼 있어도 2차 이후는 실행되지 않습니다.`
      : '';
    return `이 전략은 1차 매수 ${planMoneyText(total, input.assetClass)} 만으로 환경설정의 종목당 매수금액 제한 ${capText}을 넘습니다.${tail} ${fix}`;
  }
  const fit = dcaTiersUnderCap(perTier, mult, tiers, cap);
  const fitText = fit > 0
    ? `${tiers}회차 중 ${fit}회차까지가 상한 안입니다`
    : '1회차부터 이미 상한을 넘습니다';
  return `그 금액은 환경설정의 종목당 매수금액 제한 ${capText}을 넘습니다(${fitText}) — 엔진은 총액을 막지 않습니다. ${fix}`;
}

/**
 * 전략마켓 **템플릿 상세**의 「차수 물타기」 행에 붙는 **상한 초과 한 줄**.
 *
 * ★왜 있나 — 받아쓴 뒤에야 알았다★ 그 행의 꼬리말(`dcaTemplateTotalNote`)은
 * 「3차까지 다 채우면 최대 1,400,000원이 들어갑니다」 까지 적어 주지만, 그 금액이
 * **고객이 「시스템」 탭에 적어 둔 「종목당 매수금액 제한」을 넘는가**는 폰 템플릿
 * 상세에서 ★0글자★ 였다. PC 상세는 2026-10-16(`5bf2efebb`·`7b613af0b`)에 이 두 줄을
 * 세웠고, 폰은 같은 템플릿을 ⟪상한을 넘지 않는 것처럼⟫ 보여 주었다.
 *
 * ★판정을 두 벌로 만들지 않는다★ 이 함수는 폰 목록·등록 폼이 쓰는 그 한 벌
 * (`dcaCapOverrunNote`)을 ⟪고치는 길만 바꿔⟫(`where: 'template'`) 부른다 —
 * 상한·회차·침묵 다섯 갈래가 한 글자도 갈리지 않는다.
 *
 * ★PC 와 ⟪문장⟫ 이 다른 사유는 이 모듈이 이미 적어 두었다★ `dcaCapOverrunNote`
 * 머리말 — 폰 목록은 이 줄 바로 위에 총액 줄이 서므로 같은 총액을 두 줄이 되풀이
 * 하지 않게 ⟪새로운 사실만⟫ 적는다. 템플릿 상세도 같은 꼴(총액 note + 이 줄)이다.
 *
 * ★그 행이 안 그려지는 템플릿에는 `null`★ 「차수 물타기」 행은 `dca_max_tiers > 1`
 * 일 때만 선다(`marketplace.strategyRows`) — 1차짜리 템플릿의 몫은 형제
 * `templateEntryCapNote` 가 「1회 투입」 행에서 말한다. 판정은 그 행을 그리는 식과
 * **같은 꼴**(`Number(tiers) > 1`)이다(갈리면 두 줄이 동시에 서거나 동시에 사라진다).
 */
export function templateDcaCapNote(input: DcaCapOverrunInput): string | null {
  if (!(Number(input.tiers) > 1)) return null;
  return dcaCapOverrunNote({ ...input, where: 'template' });
}

/**
 * 전략마켓 **템플릿 상세**의 「1회 투입」 행에 붙는 **상한 초과 한 줄**.
 *
 * ★왜 따로 있나 — ⟪차수 물타기⟫ 행은 1차짜리 템플릿에 아예 안 그려진다★
 * 형제 `templateDcaCapNote` 가 내는 줄은 그 행의 꼬리말이고, 그 행은
 * `dca_max_tiers > 1` 일 때만 그려진다 ⇒ **물타기 없는(1차짜리) 템플릿의 1회
 * 투입금이 상한을 넘어도 0픽셀**이었다. PC 는 같은 구멍을 `7b613af0b` 로 닫았다.
 *
 * ★셈·문장을 새로 짓지 않는다★ 형제를 ⟪1차⟫ 로 그대로 부른다 — 침묵하는 자리
 * (못 읽은 상한 · 무제한 · 투입금 0 · 금액 아닌 투입 · 해외 정산 · 상한 안)도
 * 전부 그 한 벌에서 온다.
 *
 * ★같은 말을 두 번 적지 않는다★ `tiers > 1` 이면 `null` 이다 — 그 회에는
 * 「차수 물타기」 행의 꼬리말이 같은 사실을 말하고(하락 트리거가 0 인 회에도
 * ⟪1차가 상한을 넘는 사실⟫ 까지 적는다), 겹쳐 적으면 고객은 ⟪다른 두 초과⟫ 로 읽는다.
 */
export function templateEntryCapNote(input: DcaCapOverrunInput): string | null {
  if (Number(input.tiers) > 1) return null;
  return dcaCapOverrunNote({ ...input, tiers: 1, multiplier: 1, dropPct: 0, where: 'template' });
}

/**
 * 마켓플레이스 템플릿 상세의 **'차수 물타기' 값 한 줄**.
 *
 * ★데스크톱 `alpha-desktop/src/lib/dcaPreviewText.ts` 의 `dcaTemplateSpecValue`
 * 와 같은 함수·같은 문구다★ 같은 템플릿을 PC 와 폰이 다르게 설명하면 안 된다.
 *
 * 하락 트리거가 0 이면 엔진은 2차 이후를 평가조차 하지 않는다
 * (`scheduled_strategy_engine.py:2097`). 그런데 폰 템플릿 상세는
 * "최대 3차 · 하락 -0% 마다 · 2배수" 라고 적어, 받아 쓰는 고객이 3차 물타기
 * 전략인 줄 알고 1차짜리를 받았다. 회차는 숨기지 않고 그대로 말하되
 * 실행되지 않는다는 사실을 함께 적는다.
 */
export function dcaTemplateSpecValue(input: {
  tiers: number | null | undefined;
  dropPct: number | null | undefined;
  multiplier: number | null | undefined;
}): string {
  const tiers = Math.max(1, Math.round(Number(input.tiers) || 1));
  const drop = Number(input.dropPct) || 0;
  const mult = Number(input.multiplier) || 1;
  if (drop <= 0) {
    return `1차만 실행 — 하락 트리거가 0% 이라 ${tiers}차로 저장돼 있어도 2차 이후는 매수되지 않습니다`;
  }
  return `최대 ${tiers}차 · 하락 -${drop}% 마다 · ${mult}배수`;
}

/**
 * 마켓플레이스 템플릿 상세의 '차수 물타기' 행 **바로 아래** 붙는,
 * ⟪이 템플릿을 받아쓰면 최대 얼마가 들어가는가⟫ 한 줄. 없으면 `null`.
 *
 * ★왜 필요한가 — 그 행은 ⟪회차·배수⟫ 만 말했다(2026-10-16 · 소스로 셌다)★
 * 폰 전략마켓 상세는 「1회 투입 200,000 원」 과 「최대 3차 · 하락 -5% 마다 ·
 * 2배수」 를 **따로** 적어 두고, 그 둘을 곱해 실제로 나가는 1,400,000원은
 * ★0곳★ 이었다(`strategyRows` 의 `note` 가 0건 · `git grep dcaPlanNote --
 * alpha-mobile` 의 자리는 등록 폼과 목록 카드뿐). 그래서 복제를 누르기 전의
 * 고객은 ⟪20만원짜리 전략⟫ 으로 읽고 받아쓴 뒤, **등록 폼에 와서야** 같은
 * 함수가 적어 주는 총액을 읽었다 — 같은 사실을 가장 필요한 자리에서만 안 했다.
 *
 * ★문장을 새로 짓지 않는다★ 등록 폼·목록 카드와 ⟪같은 `dcaPlanNote` 한 벌⟫ 이다.
 * 같은 전략의 총액을 세 자리가 다르게 말하면 어느 쪽이 참인지 알 길이 없다.
 *
 * ★게이트는 ⟪행 값⟫ 과 맞춘다 — 여기서 갈리면 한 행이 서로를 부정한다★
 * `dcaTemplateSpecValue` 는 하락 트리거가 비었으면(`null`/`undefined`) 0 으로
 * 셈해 「1차만 실행 … 2차 이후는 매수되지 않습니다」 라고 적는다. 반면
 * `dcaPlanNote` 는 **모르는 값으로 판단하지 않아**(구버전 서버 응답을 위해)
 * 그 회에도 총액을 적는다. 그대로 이으면 같은 행이 「2차 이후는 매수되지
 * 않습니다」 와 「3차까지 다 채우면 최대 1,400,000원」 을 나란히 말한다 —
 * 게시본에 그 칸이 없는 옛 템플릿에서 ★없는 지출을 지어내는 것★ 이다(§178).
 * 그래서 이 함수는 행 값과 **같은 잣대**(`Number(dropPct) || 0 > 0`)로 침묵한다.
 */
export function dcaTemplateTotalNote(input: DcaPlanInput): string | null {
  if (!((Number(input.dropPct) || 0) > 0)) return null;
  return dcaPlanNote(input);
}

/**
 * 등록 폼에서 **하락 트리거가 0 이라 2차 이후가 아예 실행되지 않는가.**
 *
 * ★`dcaPlanNote` 가 침묵하는 이유를 화면이 되물을 수 있어야 한다★
 * 하락 트리거를 0(또는 빈칸)으로 둔 채 3차를 켜면 `dcaPlanNote` 는 총액을 적지
 * 않는다 — 엔진이 2차 이후를 사지 않으므로 들어가는 돈이 1차뿐이기 때문이다
 * (`scheduled_strategy_engine.py:2097`). 그런데 폰 등록 폼은 그때 **아무 말도
 * 하지 않아서**, 고객은 3차 물타기를 켠 줄 알고 1차짜리를 등록했다.
 * 데스크톱 등록 폼은 같은 자리에서 `dcaDropGateNote` 를 띄운다
 * (`alpha-desktop/src/lib/dcaPreviewText.ts`) — 두 화면이 갈리면 안 된다.
 *
 * 모르면(`undefined`/`null` — 구버전) 판단하지 않는다.
 */
export function dcaDropGateApplies(input: {
  tiers?: number | null;
  dropPct?: number | null;
}): boolean {
  const tiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  if (tiers <= 1) return false;
  if (input.dropPct === undefined || input.dropPct === null) return false;
  return !(Number(input.dropPct) > 0);
}

/**
 * 폰 등록 폼에서 **왜 총 투입금이 안 붙는지** 그 자리에서 말한다.
 *
 * ★조용히 사라지면 안 된다★ 하락 트리거를 지운 순간 총액 줄이 없어지면 고객은
 * "총액이 없구나" 가 아니라 "화면이 안 뜨네" 로 읽는다. 회차는 숨기지 않고 그대로
 * 말하되(고객이 3차를 눌렀다는 사실은 그대로다) 실행되지 않는다는 사실과
 * **어디를 고치면 2차가 도는지**를 같이 적는다.
 *
 * 문구 규약은 `dcaTemplateSpecValue`(마켓플레이스)와 같은 말이다 —
 * '하락 트리거가 0% 이라 … 2차 이후는 매수되지 않습니다'.
 */
export function dcaDropGateNote(requestedTiers: number): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)));
  return `하락 트리거가 0% 이라 2차 이후는 매수되지 않습니다 — ${n}차로 등록해도 실제로 들어가는 돈은 1차 투입금뿐입니다. 2차 이후를 받으려면 하락 트리거를 0보다 크게 입력하세요.`;
}

/**
 * **이미 등록된 전략** 목록에서, 하락 트리거가 0 이라 2차 이후가 실행되지 않는 사실.
 *
 * ★등록 폼(`dcaDropGateNote`)과 문장을 나눠 쓰는 이유★ 폼에서는 아직 입력 중이라
 * "하락 트리거를 0보다 크게 입력하세요" 로 그 자리를 고칠 수 있다. 목록에 뜬 전략은
 * **이미 서버에 저장돼 있어** 그 칸이 없다 — 데스크톱이 같은 상황에서 쓰는 안내
 * (`dcaPreviewText.dcaCapOverrunNote`: '줄이려면 취소 후 다시 등록하세요')와 같이
 * 취소·재등록을 가리켜야 고객이 실제로 고칠 수 있다.
 *
 * ★금액을 말하지 않는다★ 1회 투입이 계약 수(`shares`)거나 잔고 비율
 * (`percent_balance`)이면 이 화면에 금액이 없다(§178). 회차만으로 참인 사실
 * — '실행되는 것은 1차뿐' — 만 적으므로 입력 타입을 가리지 않고 쓸 수 있다.
 *
 * 사실 문장('하락 트리거가 0% 이라 … 2차 이후는 매수되지 않습니다')은
 * `dcaDropGateNote`·`dcaTemplateSpecValue` 와 같은 규약이다.
 */
export function dcaDropGateListNote(requestedTiers: number): string {
  const n = Math.max(2, Math.min(10, Math.round(Number(requestedTiers) || 2)));
  return `하락 트리거가 0% 이라 ${n}차로 등록돼 있어도 2차 이후는 매수되지 않습니다 — 실제로 실행되는 것은 1차뿐입니다. 2차 이후를 받으려면 취소하고 하락 트리거를 0보다 크게 넣어 다시 등록하세요.`;
}

/**
 * **이미 몇 차까지 들어갔는가** — 목록 카드의 물타기 진행 한 줄.
 *
 * ★무엇이 없었나(2026-09-27 · 소스로 셌다)★ 백엔드 `_to_dict` 는 런타임 칸
 * `dca_current_tier`(체결된 차수 수)를 이미 내려주는데
 * (`scheduled_strategy.py:263`) 그 칸을 읽는 자리가 **폰에 0곳**이었다
 * (`git grep dca_current_tier alpha-mobile` → 0건). 데스크톱은 같은 칸을
 * 목록·패널 양쪽에서 `{tier}/{tiers}` 로 이미 그린다
 * (`StrategyRunList.tsx:112`·`StrategyPanel.tsx:112`).
 * 그래서 폰 고객은 3차 물타기 전략이 **1차만 산 상태인지 3차까지 다 산 상태인지**
 * 를 볼 곳이 한 군데도 없었다 — 폰에는 전략 상세 화면도 없다. 이미 들어간 돈이
 * 얼마인지 모르면 `dcaPlanNote` 의 '최대 70만원' 은 계획일 뿐 지금이 아니다.
 *
 * ★모르면 말하지 않는다(§178)★ 구버전 서버가 이 칸을 안 주면(`undefined`)
 * '0차' 라고 단정하지 않고 침묵한다. 아직 1차도 체결되지 않은 줄(`0`)도
 * 침묵한다 — 그 사실은 카드의 상태 뱃지(진입 대기)가 이미 말한다.
 *
 * ★회차가 1 이하면 물타기가 아니다★ 단발 진입에 '1/1차' 는 새 사실이 0개다.
 *
 * ★하락 트리거가 0 인 전략에는 «남은 차수» 를 말하지 않는다★ 엔진이 2차 이후를
 * 평가조차 하지 않으므로(`scheduled_strategy_engine.py:2097`) 남은 차수는
 * 들어올 돈이 아니다 — 그 사실은 바로 아래 `dcaDropGateListNote` 가 말한다.
 * 같은 자리에서 두 줄이 서로 다른 말을 하지 않는다(`dcaPlanNote` 와 같은 잣대).
 *
 * ★남은 차수가 0 인 것은 사실이다★ 엔진은 `dca_current_tier >= dca_max_tiers`
 * 이면 물타기를 멈춘다(`scheduled_strategy_engine.py:2956`) — 그 전략에는
 * 더 들어갈 돈이 없다.
 *
 * ★분할매수가 도는 중(`entering`)에는 「체결」이라고 말하지 않는다★
 * (2026-09-27 · 조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵ · 엔진 소스로 셌다 · 추측 0건)
 * 엔진은 분할 **조각마다** `dca_current_tier = 1` 로 쓴다
 * (`_split_buy_tranche` — `scheduled_strategy_engine.py:3567`). 3조각짜리
 * 분할매수가 1조각만 나간 회에도 그 칸은 이미 `1` 이다 — 곧 그 구간의 `1` 은
 * 「1차가 다 들어갔다」가 아니라 **「1차가 들어가는 중」**이다. 「1/3차 체결」로
 * 적으면 아직 안 나간 돈을 나갔다고 말하는 것이다(§178).
 * 그리고 그 구간에는 **2차가 들어올 수 없다** — 물타기 판정
 * (`_dca_should_add` · `:4610`)은 `status == "entered"` 갈래(`:4555`) 안에만 있고
 * `entering` 갈래(`:4473`)는 조각만 굴리고 되돌아간다. 그래서 「2차가 남았습니다」
 * 대신 **언제부터 그 2차를 보는지**를 적는다.
 *
 * ★청산 중(`exiting`)에는 차수를 적고 «앞으로» 를 세지 않는다★
 * (2026-09-27 · 조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵ⁱⁱ · 엔진 소스로 갈랐다 · 추측 0건)
 * ⑴ 그 구간의 차수는 **정말 체결된** 차수다 — 분할매도는 `entered` 갈래에서만
 *   시작되므로(`_split_sell_tranche` 를 부르는 자리는 `:4668`(전량 조건 충족) ·
 *   `:4550`(다음 조각)뿐이고 앞쪽은 `status == "entered"` 안이다) `exiting` 에는
 *   `entered` 를 거쳐서만 닿는다. 「들어가는 중」인 `entering` 과 다르다.
 * ⑵ 그런데 더 들어갈 돈은 **0원**이다 — `exiting` 갈래(`:4526`)는 분할매도만 굴리고
 *   상태가 `entered` 로 되돌아오지 않는다(`:3800` — `exited` 거나 `exiting` 그대로).
 *   그래서 「N차가 남았습니다」는 지금 기다리는 것처럼 읽혀 거짓이다(§178).
 * ⑶ 하락 트리거가 0 인지 여부도 이 구간에서는 갈라 봐야 할 것이 없다 — 트리거가
 *   5% 든 0% 든 청산 중에는 추가 매수가 안 나간다. 게다가 카드의 게이트 줄
 *   (`dcaDropGateListNote`)은 이 상태에 **0픽셀**이라, 차수만 적고 말면 왜 멈췄는지를
 *   말하는 자리가 다시 0곳이 된다. 그래서 하락과 무관하게 같은 꼬리를 붙인다.
 * ★새 어휘를 0글자 지었다★ 「분할매도」는 상태 배지의 글자
 * (`scheduledStatusLabel('exiting')` → 「분할매도중」)이고 「추가 매수」는 등록 폼이
 * 쓰는 말이다(`app/scheduled-new.tsx:1480`).
 */
export function dcaTierProgressNote(input: {
  /** 최대 차수(`dca_max_tiers`). */
  tiers?: number | null;
  /** 지금까지 체결된 차수 수(`dca_current_tier`). 모르면 `undefined`. */
  currentTier?: number | null;
  /** 하락 트리거(`dca_drop_pct`). 0 이면 2차 이후가 안 돈다. */
  dropPct?: number | null;
  /**
   * 전략 상태(`status`). 모르면 `undefined` — 종전대로 「체결」로 적는다
   * (`pending_entry`·`entered` 만 이 줄을 그렸으므로 그 둘의 문장이다).
   * `entering` 은 「진행 중」 · `exiting` 은 「체결」 + 추가 매수가 없다는 꼬리다.
   */
  status?: string | null;
}): string | null {
  const tiers = Math.max(1, Math.min(10, Math.round(Number(input.tiers) || 1)));
  if (tiers <= 1) return null;
  if (input.currentTier === undefined || input.currentTier === null) return null;
  const tier = Math.max(0, Math.min(tiers, Math.round(Number(input.currentTier) || 0)));
  if (tier <= 0) return null;

  const st = String(input.status ?? '').trim();
  const entering = st === 'entering';
  const head = `물타기 ${tier}/${tiers}차 ${entering ? '진행 중' : '체결'}`;
  // ★청산 중은 «앞으로» 를 세지 않는다 — 더 들어갈 돈이 0원이다(위 주석 ⑵·⑶).★
  if (st === 'exiting') return `${head} — 분할매도 중이라 추가 매수는 없습니다`;
  // 2차 이후가 아예 안 도는 전략에는 남은 차수를 세지 않는다 — 아래 게이트 줄이 말한다.
  if (dcaDropGateApplies({ tiers, dropPct: input.dropPct })) return head;
  if (tier >= tiers) return `${head} — 남은 차수가 없습니다`;
  if (entering) return `${head} — ${tier + 1}차 이후는 분할매수가 끝난 뒤부터 매수됩니다`;
  return `${head} — ${tiers - tier}차가 남았습니다`;
}
