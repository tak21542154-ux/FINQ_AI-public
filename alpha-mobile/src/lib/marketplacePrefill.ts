/**
 * 전략마켓 «내 것으로 복제» → 예약 매매 등록 폼 프리필 (순수 모듈).
 *
 * 왜 있나 — 폰만 손으로 옮겨 적었다:
 *   PC 는 `TemplateDetailModal.tsx:194~207` 이 복제 payload 를 `pendingStrategyTemplate`
 *   으로 넘기고 `StrategyForm.tsx:272~330` 이 20여 칸을 채운다. 폰은 같은 payload 를
 *   카드로 **보여만 주고** 「전략 등록은 시스템 탭에서 직접 입력하세요」 라고 시켰다.
 *   등록 폼에는 프리필 배선(`preset_*`)이 이미 있었고 조건검색·실시간신호가 그 길을
 *   쓰고 있었다 — 없던 것은 마켓 상세에서 그 길로 보내는 버튼 하나였다.
 *
 * ★못 옮기는 것은 «옮겼다» 고 뭉뚱그리지 않는다(§178)★
 *   PC 가 트레일링을 못 옮길 때 `trailingTemplateCloneShort` 로 그 사실을 말하는 것과
 *   같은 판단이다. 이 모듈은 옮긴 칸과 **못 옮긴 칸의 이유**를 함께 돌려주고,
 *   화면이 그것을 그대로 찍는다.
 */
import type { MarketplaceStrategyPayload } from '../api/client';
import { CLOSE_TIME_PATTERN } from './closeTimeEntry';
import { SCHEDULED_FORM_TITLE, SCHEDULED_WHERE } from './scheduledResumeGuide';
import { trailingSavedGateReason } from './trailingGate';

/** 등록 폼(`app/scheduled-new.tsx`)이 실제로 가진 진입 조건. */
export type PrefillEntryType =
  | 'price_below' | 'price_above' | 'rsi_below'
  | 'macd_cross_up' | 'ma_cross_up' | 'bb_lower' | 'market';

const ENTRY_TYPES: PrefillEntryType[] = [
  'price_below', 'price_above', 'rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower', 'market',
];
/** 값 칸을 쓰는 진입 — 나머지는 `entry_value` 가 의미 없다. */
const ENTRY_NEEDS_VALUE: PrefillEntryType[] = ['price_below', 'price_above', 'rsi_below', 'ma_cross_up'];

/** 등록 폼 상태에 그대로 넣을 값들. 없는 키는 **모르는 것**이라 폼 기본값을 건드리지 않는다. */
export interface MarketplaceFormPrefill {
  symbol?: string;
  symbolName?: string;
  entryType?: PrefillEntryType;
  entryValue?: string;
  tpPct?: string;
  slPct?: string;
  useTrailing?: boolean;
  trailArm?: string;
  trailDist?: string;
  marketExit?: boolean;
  dcaEnabled?: boolean;
  dcaMaxTiers?: string;
  dcaDropPct?: string;
  dcaMultiplier?: string;
  halfSellEnabled?: boolean;
  halfSellPct?: string;
  recursive?: boolean;
  recursiveMax?: string;
  holdLineEnabled?: boolean;
  holdLinePct?: string;
  autoHoldEnabled?: boolean;
  autoHoldFirst?: string;
  autoHoldStep?: string;
  autoHoldScale?: string;
  /** 분할 묶음 토글 — 폰 폼에만 있다(PC 는 토글 없이 항상 횟수를 싣는다). */
  splitEnabled?: boolean;
  splitBuyCount?: string;
  splitBuyInterval?: string;
  splitSellCount?: string;
  splitSellInterval?: string;
  sellAtClose?: boolean;
  buyAtClose?: boolean;
  closeTime?: string;
}

export interface MarketplacePrefillResult {
  fields: MarketplaceFormPrefill;
  /** 값이 **있는데** 폼으로 못 옮긴 것들. 이유까지 적힌 사람 말이다. */
  skipped: string[];
}

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** 소수점 뒤 0 을 남기지 않는다 — `2.0` 은 폼 기본값과 같은 모양이라 그대로 둔다. */
const text = (n: number): string => String(n);

/**
 * 부호가 뒤집힌 트레일링을 **안 옮겼다**는 사실. 왜 이 갈래만 말하는지는 아래
 * 프리필의 주석에 있다. PC 의 `trailingTemplateCloneShort` 와 같은 자리다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★(§178) — 옮겼는가 / 무엇을 하면 되는가만 적는다.
 */
export const TRAILING_SIGN_SKIPPED =
  '트레일링 — 저장된 발동·거리에 음수가 있어 옮기지 않았습니다. 트레일링을 쓰려면 두 값을 모두 0보다 크게 직접 넣으세요';

/**
 * 복제 payload → 폼 프리필.
 *
 * ★엔진이 정한 상호배타를 화면보다 먼저 따른다★ `auto_hold_enabled` 가 켜져 있으면
 * 엔진(`scheduled_strategy_engine.py:3002~3030`)이 그 분기에서 곧바로 return 해
 * 보유선·목표선·절반매도를 평가조차 하지 않는다. 그래서 보유선은 **끈다** —
 * PC 프리필(`StrategyForm.tsx:302~309`)이 자동보유선을 보유선 뒤에 두는 것과 같다.
 */
export function marketplaceFormPrefill(p: MarketplaceStrategyPayload | null | undefined): MarketplacePrefillResult {
  const fields: MarketplaceFormPrefill = {};
  const skipped: string[] = [];
  if (!p) return { fields, skipped };

  if (p.symbol) fields.symbol = String(p.symbol);
  if (p.symbol_name) fields.symbolName = String(p.symbol_name);

  // ── 진입 ────────────────────────────────────────────────────────────────
  // ★조건검색식 진입은 절대 안 옮긴다★ 그 `entry_value` 는 가격이 아니라 **공유자의**
  // 조건식 ID 다. 내 계정에는 그 ID 가 없거나 다른 조건식이라, 옮기면 영영 진입하지
  // 않거나 엉뚱한 조건으로 산다.
  if (p.entry_condition_type === 'finq_condition') {
    skipped.push('조건검색식 진입 — 공유자의 조건식 번호라 옮기지 않습니다. 내 조건식을 직접 고르세요');
  } else if (p.entry_condition_type && (ENTRY_TYPES as string[]).includes(p.entry_condition_type)) {
    const t = p.entry_condition_type as PrefillEntryType;
    fields.entryType = t;
    const v = num(p.entry_value);
    if (ENTRY_NEEDS_VALUE.includes(t)) {
      if (v != null && v > 0) fields.entryValue = text(v);
    } else {
      fields.entryValue = '';   // 값 칸을 안 쓰는 진입 — 남은 숫자를 들고 가지 않는다
    }
  } else if (p.entry_condition_type) {
    skipped.push(`진입 조건 '${p.entry_condition_type}' — 폰 등록 폼에 없는 조건입니다`);
  }

  /* ★1회 투입액은 여기서 판정하지 않는다★ 폰 폼의 투입 단위는 **고른 계좌의
     자산군**이 정하는데(USDT/원/계약), 마켓 복제는 계좌 목록이 도착한 뒤에야
     자산군이 맞춰진다 — 이 함수는 마운트 때 한 번 도는 프리필이라 그 시점의
     단위는 아직 기본값이다. 그래서 판정을 `lib/marketplaceSizePrefill` 로 넘기고
     화면이 **단위가 바뀔 때마다** 다시 부른다. 단위가 같으면 넣고, 다르면 무엇이
     달라서 안 넣었는지 그 칸 아래에서 말한다(PC 와 같은 판단이다).
     ★여기서 «못 옮겼다» 고 말하지 않는 이유★ 이 문장은 복제 직후 알림에 실리는데,
     그때는 아직 넣을지 말지 모른다. 모르는 것을 못 옮겼다고 하면 거짓이다(§178). */

  // ── 매도 ────────────────────────────────────────────────────────────────
  const tp = num(p.take_profit_pct);
  if (tp != null) fields.tpPct = text(tp);
  const sl = num(p.stop_loss_pct);
  if (sl != null) fields.slPct = text(sl);

  const arm = num(p.trailing_arm_pct);
  const dist = num(p.trailing_distance_pct);
  if (arm != null && arm > 0 && dist != null && dist > 0) {
    fields.useTrailing = true;
    fields.trailArm = text(arm);
    fields.trailDist = text(dist);
  } else {
    /* ★상세가 «돈다» 고 말한 트레일링을 말없이 버리지 않는다(§178)★
       템플릿 상세의 「트레일링」 행(`trailingTemplateSpecValue`)은 부호가 뒤집힌
       설정도 **실행된다**고 적는다 — 「발동 -5% (음수) — 진입 직후부터 발동해 …」·
       「거리 -2% (음수) — … 곧바로 청산됩니다」. 엔진이 실제로 그렇게 돌기 때문이다
       (`scheduled_strategy_engine.py:549` 의 `and` 게이트는 0 만 막는다).
       그런데 위 프리필은 **0 초과만** 옮긴다 — 음수를 그대로 넣으면 등록한 순간
       거꾸로 도는 전략이 서기 때문이고, 그 판단은 그대로 둔다. 문제는 **말을 안 한
       것**이다: 복제 안내(`marketplacePrefillAppliedText`)가 「복사된 설정을 등록 폼에
       넣었습니다」 한 줄만 내서, 상세에서 트레일링을 읽고 온 고객은 그것이 함께
       들어간 줄 알고 등록했다. PC 는 같은 사실을 `trailingTemplateCloneShort` 로
       말한다 — 폰만 침묵이었다.
       ★`off`(한쪽이 0·빈칸)에는 아무 말도 안 한다★ 그 템플릿의 상세는 이미
       「이 템플릿을 그대로 등록해도 익절·손절만 적용됩니다」라고 적었으므로, 안 옮긴
       것이 고객이 읽은 것과 어긋나지 않는다. */
    const signReason = trailingSavedGateReason({ armPct: arm, distancePct: dist });
    if (signReason === 'inverted_distance' || signReason === 'negative_arm') {
      skipped.push(TRAILING_SIGN_SKIPPED);
    }
  }
  if (typeof p.use_market_exit === 'boolean') fields.marketExit = p.use_market_exit;

  // ── 차수 물타기 ──────────────────────────────────────────────────────────
  const tiers = num(p.dca_max_tiers);
  const drop = num(p.dca_drop_pct);
  const mult = num(p.dca_multiplier);
  if (tiers != null && tiers > 1 && drop != null && drop > 0) {
    fields.dcaEnabled = true;
    fields.dcaMaxTiers = text(Math.round(tiers));
    fields.dcaDropPct = text(drop);
    if (mult != null && mult > 0) fields.dcaMultiplier = text(mult);
  }

  // ── 절반매도 ────────────────────────────────────────────────────────────
  const half = num(p.half_sell_pct);
  if (half != null && half > 0) {
    fields.halfSellEnabled = true;
    fields.halfSellPct = text(half);
  } else if (p.half_sell_pct === null) {
    fields.halfSellEnabled = false;   // 명시적 null = 전량매도
  }

  // ── 반복매매 ────────────────────────────────────────────────────────────
  if (typeof p.recursive === 'boolean') {
    fields.recursive = p.recursive;
    const cyc = num(p.recursive_max_cycles);
    if (p.recursive && cyc != null && cyc >= 0) fields.recursiveMax = text(Math.round(cyc));
  }

  // ── 보유선 / 자동보유선 (상호배타 — 엔진이 정한다) ──────────────────────
  const hold = num(p.hold_line_pct);
  if (hold != null && hold > 0) {
    fields.holdLineEnabled = true;
    fields.holdLinePct = text(hold);
  }
  if (p.auto_hold_enabled === true) {
    fields.autoHoldEnabled = true;
    fields.holdLineEnabled = false;
    const f = num(p.auto_hold_first_pct);
    const s = num(p.auto_hold_step_pct);
    const sc = num(p.auto_hold_scale_pct);
    if (f != null && f > 0) fields.autoHoldFirst = text(f);
    if (s != null && s > 0) fields.autoHoldStep = text(s);
    if (sc != null && sc > 0) fields.autoHoldScale = text(sc);
  }

  // ── 분할매수 / 분할매도 ──────────────────────────────────────────────────
  /* ★폰에는 «분할» 묶음 토글이 있다★ 폼은 토글이 꺼져 있으면 횟수를 **1로 덮어**
     보낸다(`scheduled-new.tsx:837~840`). 그래서 횟수만 넣으면 칸은 3회인데 등록되는
     전략은 1회다 — 켜는 것까지가 «옮겼다» 다.
     게이트는 마켓 상세의 행(`marketplace.strategyRows`)과 같은 `> 1` 이다.
     ★간격은 횟수가 1회여도 옮긴다★ 폼 기본 30초와 원본이 다를 수 있고, 고객이
     나중에 토글을 켜면 그 값으로 돈다. 범위는 폼·백엔드와 같은 1 이상이다. */
  const bcnt = num(p.split_buy_count);
  const scnt = num(p.split_sell_count);
  const bsec = num(p.split_buy_interval_sec);
  const ssec = num(p.split_sell_interval_sec);
  if ((bcnt != null && bcnt > 1) || (scnt != null && scnt > 1)) fields.splitEnabled = true;
  if (bcnt != null && bcnt >= 1) fields.splitBuyCount = text(Math.round(Math.min(20, bcnt)));
  if (scnt != null && scnt >= 1) fields.splitSellCount = text(Math.round(Math.min(20, scnt)));
  if (bsec != null && bsec >= 1) fields.splitBuyInterval = text(Math.round(bsec));
  if (ssec != null && ssec >= 1) fields.splitSellInterval = text(Math.round(ssec));

  // ── 종가매수 / 종가매도 (국내주식 전용) ─────────────────────────────────
  /* ★폼이 국내주식이 아니면 두 칸을 버린다★ `sell_at_close: assetClass === 'stock'
     ? sellAtClose : false` · `scheduledBuyAtClose(...)`. 그러니 국내주식이 아닌
     템플릿에서 켜져 있으면 **넣지 않고 그 사실을 말한다** — 칸이 화면에도 없어
     켜 둔 토글을 고객이 볼 수 없다(§178). */
  const closeOn = p.sell_at_close === true || p.buy_at_close === true;
  const acKnown = typeof p.asset_class === 'string' && !!p.asset_class;
  if (closeOn && acKnown && p.asset_class !== 'stock') {
    skipped.push('종가 청산 — 국내주식 전략에서만 등록할 수 있어 옮기지 않았습니다');
  } else {
    if (typeof p.sell_at_close === 'boolean') fields.sellAtClose = p.sell_at_close;
    if (typeof p.buy_at_close === 'boolean') fields.buyAtClose = p.buy_at_close;
    /* 마감 시각은 **종가 청산이 켜진 때만** 옮긴다. 폼은 이 값을 토글과 무관하게
       항상 싣지만, 꺼진 전략의 시각까지 덮으면 아무 일도 안 하는 칸을 바꾼 것이 된다.
       ★NXT(20:00) 로 만든 전략을 기본값 15:20 으로 등록하지 않는다★ 그러면 청산이
       네 시간 이르게 돈다. 모양이 서버 패턴(`CLOSE_TIME_PATTERN`)을 벗어나면 넣지
       않는다 — 넣으면 등록 전체가 422 로 막힌다. */
    if (closeOn) {
      const t = typeof p.close_time_kst === 'string' ? p.close_time_kst.trim() : '';
      if (t && CLOSE_TIME_PATTERN.test(t)) fields.closeTime = t;
      else skipped.push('종가 청산 마감 시각 — 공유본에 담기지 않아 폼 기본값(15:20)을 그대로 둡니다. 원본과 다를 수 있으니 확인하세요');
    }
  }

  return { fields, skipped };
}

/** 못 옮긴 칸을 화면에 말한다. 없으면 `''` — 그때는 아무 말도 하지 않는다. */
export function marketplacePrefillSkippedText(skipped: string[]): string {
  if (!skipped.length) return '';
  return `옮기지 못한 설정이 있습니다 — ${skipped.join(' / ')}.`;
}

/** 프리필을 마친 뒤 화면이 띄우는 안내. 등록은 여전히 고객이 직접 누른다. */
export function marketplacePrefillAppliedText(skipped: string[]): string {
  const base = '복사된 설정을 등록 폼에 넣었습니다. 값을 확인한 뒤 직접 [등록]하세요.';
  const lost = marketplacePrefillSkippedText(skipped);
  return lost ? `${base}\n\n${lost}` : base;
}

/** 라우터 파라미터(문자열)로 실어 보낸 payload 를 되읽는다. 못 읽으면 `null`(침묵). */
export function parseMarketplacePrefill(raw: unknown): MarketplaceStrategyPayload | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    return v as MarketplaceStrategyPayload;
  } catch {
    return null;
  }
}

/* ────────────────────────────────────────────────────────────────────────────
   ★안내만 «죽은 폼» 을 가리킨 채 남아 있었다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ¹⁰)★

   이 모듈 머리말이 스스로 적어 둔 그 문장(「전략 등록은 시스템 탭에서 직접
   입력하세요」)은 **버튼이 생긴 뒤에도 화면에 그대로 남아 있었다** —
   `app/marketplace-detail.tsx` 의 두 자리(복제 직후 알림 · [내 것으로 복제]
   아래 한 줄)다.

   ★그 자리가 왜 거짓인가(소스로 셌다 · 추측 0건)★ 「시스템」 탭 맨 위의 그 폼은
   값이 `AsyncStorage` 에만 남고 매매 엔진으로 가지 않는다 —
   `src/lib/systemFormScope.ts` 가 그 사실을 실측으로 적어 두었고, 그 화면 스스로도
   「이 설정은 아직 매매에 적용되지 않습니다」 라고 맨 위에 띄운다
   (`app/(tabs)/system.tsx` 의 `SYSTEM_FORM_NOTICE_TITLE`). 즉 안내대로 따라간
   고객은 복사된 값을 손으로 옮겨 적고 [적용] 을 누른 뒤에야 «아무 데도 안 갔다» 를
   알게 된다 — 그 사이 같은 화면에는 한 번에 넣어 주는 버튼이 서 있었다.

   ★«가서 찾아라» 가 아니라 «여기서 눌러라» 로 맺는다(`ᵈʳᵛ-o¹ᵇ⁶`·`ᵇ⁷`·`ᵇ⁸` 의 갈래)★
   고객은 이미 복사된 설정값 카드를 보고 있다. 나중에 다시 찾아올 자리 이름은
   `SCHEDULED_WHERE` 한 벌을 그대로 쓴다 — 새 이름을 짓지 않는다(§178).
   ──────────────────────────────────────────────────────────────────────────── */

/**
 * 마켓 상세가 **실제로 그리는** 프리필 버튼 글자.
 * 화면과 안내가 이 상수를 같이 쓰므로 글자를 고치면 안내도 따라온다.
 */
export const MARKETPLACE_PREFILL_BUTTON_LABEL = '이 설정으로 등록 폼 열기';

/** [내 것으로 복제] 버튼 아래 한 줄 — 누르기 «전» 에 무슨 일이 일어나는지. */
export const MARKETPLACE_STRATEGY_CLONE_SUB =
  `설정값만 받아옵니다 — 복제한 뒤 [${MARKETPLACE_PREFILL_BUTTON_LABEL}] 로 `
  + '등록 화면에 값을 넣어 드립니다 (자동 등록 없음).';

/**
 * 복제 직후 알림 본문.
 *
 * ★자동 등록하지 않는다는 말은 종전 그대로다★ 바뀐 것은 «그 다음에 할 일» 하나뿐이다.
 */
export function marketplaceStrategyClonedText(): string {
  return (
    '아래에 전략 설정값을 표시했습니다.\n'
    + `자동으로 등록되지 않습니다 — [${MARKETPLACE_PREFILL_BUTTON_LABEL}] 를 누르면 `
    + `${SCHEDULED_FORM_TITLE} 화면에 값이 채워집니다. 값을 확인한 뒤 그 화면에서 `
    + `직접 [등록] 하세요. 나중에는 ${SCHEDULED_WHERE} 에서도 들어갈 수 있습니다.`
  );
}
