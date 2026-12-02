// 전략마켓 공용 헬퍼 — 데스크톱과 표기/매핑 동일 유지
//   레퍼런스(읽기 전용):
//     alpha-desktop/src/components/marketplace/MarketplacePanel.tsx  (라벨·고지문)
//     alpha-desktop/src/components/marketplace/TemplateDetailModal.tsx (payload 렌더·simulate 매핑)
//     alpha-desktop/src/components/condition/conditionApi.ts          (ruleSummary)
//
// ★ 컴플라이언스: 전략마켓은 회원 간 '설정 공유' — 투자자문·매수추천·수익보장·리딩 아님.
//   '자동매매' 표현 금지(→ 시스템 트레이딩). 백엔드 notice 를 항상 그대로 노출한다.

import type {
  BacktestSimAssetClass,
  BacktestSimEntryType,
  BacktestSimRequest,
  MarketplaceConditionPayload,
  MarketplaceConditionRule,
  MarketplaceStrategyPayload,
  MarketplaceTemplateType,
} from '../api/client';
import { marketplaceEntryLabel, scheduledEntryLabel } from '../api/client';
import { assetClassLabelOrNull } from './assetClassLabel';
import { backtestExchange } from './backtestExchange';
import { dcaTemplateSpecValue, dcaTemplateTotalNote, templateDcaCapNote, templateEntryCapNote } from './dcaPlan';
import { exitSavedTpPctText } from './exitGate';
import { sizeUnitText } from './sizeUnitText';
import { trailingTemplateSpecValue } from './trailingGate';
import { autoHoldApplies, autoHoldNote, autoHoldSpecText } from './autoHoldNote';
import { buyAtCloseRowVerdict } from './marketplaceBuyAtCloseRow';
import { recursiveTemplateRowVerdict } from './recursiveCycleNote';
import { sellAtCloseRowVerdict } from './marketplaceSellAtCloseRow';
import { marketExitRowVerdict } from './marketplaceMarketExitRow';

// 백엔드 notice 미도착(로딩/오류) 시에도 고지문은 비우지 않는다 — 기본 문구 상시.
// (데스크톱 MarketplacePanel.DEFAULT_MARKET_NOTICE 와 동일 문구)
export const DEFAULT_MARKET_NOTICE =
  '전략마켓은 회원이 만든 조건식·전략의 "설정값"을 공유하는 공간입니다. 게시물은 투자자문·매수추천·수익보장이 아니며, '
  + '복제한 설정의 사용(등록·시스템 트레이딩)과 그 결과의 책임은 투자자 본인에게 있습니다.';

// 백테스트 고지 — 데스크톱 BacktestPreviewModal.DISCLAIMER 와 동일 문구
export const BACKTEST_DISCLAIMER =
  '과거 데이터 기준 참고 통계이며 미래 수익을 보장하지 않습니다. 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.';

export const TYPE_LABEL: Record<MarketplaceTemplateType, string> = {
  condition: '조건식',
  strategy: '전략',
};

// 전략마켓에만 있는 값 — 자산군 코드가 아니라 **조건식의 대상(universe)** 이다.
// (`MarketplaceConditionPayload.universe` = 'stock' | 'coin' | 'all')
// 'stock' 은 자산군 표에도 있어 그쪽 이름을 쓴다. 여기 둘은 표에 없는 것만이다.
const CONDITION_UNIVERSE_NAMES: Record<string, string> = {
  coin: '코인',        // 특정 거래소가 아니라 '코인 전반' — 자산군 crypto/spot/futures 와 다른 층위다
  all: '주식+코인',
};

/**
 * 자산군 표기 — 전략(asset_class)과 조건식(universe) 값을 모두 수용.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁵)★ 여기 있던 표가 폰의 **네 번째 어휘**였고,
 * 그중 한 칸은 다른 시장을 가리키고 있었다:
 *   · `futures: '해외선물'` — 이 코드베이스의 `futures` 는 **코인 선물**이다.
 *     백엔드 `app/adapters/unified_registry.py:6,94,310` 이 `futures` 를 CCXT
 *     (탭비트·바이비트·OKX·바이낸스)로 보낸다. CME 같은 해외선물은 취급하지 않는다.
 *     즉 전략마켓 배지가 코인 선물 전략을 「해외선물」이라 부르고 있었다.
 *   · `us_stock: '미국주식'` — 다른 화면은 전부 「해외주식」(`assetClassLabel`).
 *   · `crypto`/`spot` 을 「코인」으로 뭉쳐 국내 거래소(crypto)와 해외 현물(spot)이
 *     같은 글자로 보였다.
 * 새 이름을 지어내지 않고 조각 15(`590a72739`)가 정한 **한 벌**(`assetClassLabel`)에
 * 붙였다. 그 표에 없는 것(조건식 universe)만 여기서 이어 적는다.
 */
export function marketAssetLabel(ac?: string | null): string {
  const id = (ac ?? '').trim();
  if (!id) return '-';
  const key = id.toLowerCase();
  // 모르면 지어내지 않고 서버가 준 값을 그대로 적는다(§178).
  return assetClassLabelOrNull(key) ?? CONDITION_UNIVERSE_NAMES[key] ?? id;
}

// ── 조건식 규칙 1줄 요약 (데스크톱 conditionApi 지표/연산자 메타와 정합) ──────
const INDICATOR_LABELS: Record<string, string> = {
  rsi: 'RSI',
  macd_hist: 'MACD 히스토그램',
  ma_cross: '이동평균 교차(MA fast−slow)',
  bb_pos: '볼린저밴드 위치(0~1)',
  volume_surge: '거래량 급증 배율',
  momentum: '모멘텀(N일 등락률%)',
  price: '현재가',
  change_rate: '전일比 등락률(%)',
};

const OP_LABELS: Record<string, string> = {
  '<': '< 미만',
  '>': '> 초과',
  '<=': '≤ 이하',
  '>=': '≥ 이상',
  cross_up: '상향돌파',
  cross_down: '하향돌파',
};

export function ruleSummary(r: MarketplaceConditionRule): string {
  const p = Object.entries(r.params || {}).map(([k, v]) => `${k}=${v}`).join(',');
  const ind = INDICATOR_LABELS[r.indicator] ?? r.indicator;
  const op = OP_LABELS[r.op] ?? r.op;
  return `${ind}${p ? `(${p})` : ''} ${op} ${r.value}`;
}

// ── strategy payload → 사람이 읽는 요약 행 (데스크톱 strategyRows 와 동일 규칙) ──

export interface StrategyRow {
  label: string;
  value: string;
  /** 그 행 바로 밑에 붙는 사실 고지 — 없으면 렌더하지 않는다(PC 상세의 `note` 와 같은 자리). */
  note?: string;
}

/**
 * 자동보유선 템플릿을 **폰에서** 봤을 때 붙는, 어디에 옮겨 적으면 되는지 한 줄.
 *
 * ★2026-09-03 에 문장이 뒤집혔다★ 이 함수는 원래 「폰 등록 화면에 입력칸이 **없다** —
 * PC 로 가라」 였다. 같은 날 폰 등록 폼에 자동보유선 토글 + 세 칸이 생겨
 * (`app/scheduled-new.tsx` 의 `autoHoldEnabled`/`autoHoldFirst`/`autoHoldStep`/
 * `autoHoldScale` → `auto_hold_*` payload) 그 말이 **거짓이 됐으므로** 같은 회차에서
 * 바꿨다. 없는 화면으로 안내하는 것보다 나쁜 것이 없는 제약을 말하는 것이다(§178).
 *
 * 근거(코드로 확인한 것이다):
 *   - 폰 마켓 상세는 복제 결과를 보여주며 「위 설정값으로 직접 입력하세요」라고 말한다
 *     (`app/marketplace-detail.tsx:354`). 폰에는 프리필이 없으니 **어느 칸인지**를
 *     짚어 주는 것이 이 줄의 일이다.
 *   - 상호배타는 화면이 아니라 엔진이 정한다 — `auto_hold_enabled` 가 켜져 있으면
 *     `scheduled_strategy_engine.py:3002~3030` 이 매 폴링 그 분기에서 `return` 해
 *     보유선(목표가보유선)을 아예 평가하지 않는다. 폼도 PC 와 같이 상호배타로 둔다.
 *
 * 저장된 값은 한 개도 안 고친다(§178) — 어디에 넣는지만 말한다.
 */
export function autoHoldMobileFormNote(s: Parameters<typeof autoHoldNote>[0]): string | null {
  if (!autoHoldApplies(s)) return null;
  return (
    '폰 예약 매매 등록 화면의 [자동보유선] 토글을 켜고 «첫 목표가·상향 스텝·매도비중» '
    + '세 칸에 위 값을 그대로 넣으세요. 자동보유선을 켜면 보유선(손절 대체)은 함께 켜지지 '
    + '않습니다 — 엔진이 자동보유선만 평가하기 때문입니다.'
  );
}

/**
 * 환경설정 「종목당 매수금액 제한」 — 템플릿 상세의 상한 초과 줄에만 쓰인다.
 *
 * ★새 서버 조회가 아니다★ 그 값은 「시스템」 탭이 **기기에** 적어 둔 것이고
 * (`store/settings` · AsyncStorage `alpha_system_settings_v1`) 화면이 한 번 읽어
 * 넘긴다. ★안 넘기면 아무 말도 하지 않는다★ — 쥐지 않은 화면(목록 카드 등)에서
 * 이 함수의 꼴이 한 글자도 안 바뀐다(§178 · 모르면 말하지 않는다).
 */
export interface StrategyRowsCap {
  /** `SystemSettings.perStockCap`(원 · 빈칸·0·숫자 아님 = 무제한). */
  perStockCap?: string | number | null;
  /** 그 설정을 **읽지 못했는가**(`loadSystemSettingsResult().readFailed`). */
  capReadFailed?: boolean;
}

export function strategyRows(p: MarketplaceStrategyPayload, cap?: StrategyRowsCap): StrategyRow[] {
  const rows: StrategyRow[] = [];
  if (p.symbol || p.symbol_name) {
    rows.push({ label: '종목', value: `${p.symbol_name || ''}${p.symbol ? ` (${p.symbol})` : ''}`.trim() });
  }
  if (p.asset_class) rows.push({ label: '자산군', value: marketAssetLabel(p.asset_class) });
  if (p.entry_condition_type) {
    rows.push({ label: '진입', value: marketplaceEntryLabel(p.entry_condition_type, p.entry_value, p.asset_class) });
  }
  if (p.entry_size_value != null) {
    // ★단위는 자산군까지 봐야 한다★ 해외주식도 백엔드 값이 'usdt' 라 타입만
    // 보고 찍으면 미국주식 전략의 투입액이 `USDT`(코인 스테이블코인)로 읽힌다.
    // ★그 한 번이 고객이 적어 둔 상한을 넘는가★ 물타기 없는(1차짜리) 템플릿은
    // 아래 「차수 물타기」 행이 아예 안 그려지므로 그 사실이 이 화면에서 0글자였다 —
    // 받아쓴 뒤 등록 폼에서야 알았다(PC 는 `7b613af0b` 로 같은 구멍을 닫았다).
    // 판정·문장은 폰 목록·폼이 쓰는 그 한 벌(`dcaCapOverrunNote`)이고 `tiers > 1`
    // 이면 `null` 이다(그 회에는 아래 행이 같은 사실을 말한다).
    rows.push({
      label: '1회 투입',
      value: `${Number(p.entry_size_value).toLocaleString()} ${sizeUnitText(p.entry_size_type, p.asset_class)}`,
      note: templateEntryCapNote({
        entrySizeType: p.entry_size_type,
        entrySizeValue: p.entry_size_value,
        assetClass: p.asset_class,
        tiers: p.dca_max_tiers,
        perStockCap: cap?.perStockCap,
        capReadFailed: cap?.capReadFailed,
      }) ?? undefined,
    });
  }
  if (p.take_profit_pct != null) rows.push({ label: '목표선(익절)', value: exitSavedTpPctText({ takeProfitPct: p.take_profit_pct }) });
  // 손절선·보유선 두 행은 엔진 판정(`hold_line > 0` 이면 손절선을 아예 안 본다)을
  // 그대로 쓰는 공용 함수가 만든다 — PC 상세와 같은 말이어야 한다.
  rows.push(...templateCutRows(p));
  if (p.half_sell_pct != null) rows.push({ label: '절반매도', value: `+${p.half_sell_pct}% 도달 시 절반 익절` });
  // ★#8 자동보유선★ 켜져 있으면 엔진이 위의 목표선(익절)·절반매도·트레일링을
  // **평가조차 하지 않는다**(`scheduled_strategy_engine.py:3002~3030` 이 분기에서 반드시 return).
  // PC 상세(`TemplateDetailModal.tsx:79~86`)는 이 행 + note 를 이미 찍는데 폰만 침묵해서,
  // 같은 템플릿을 폰에서 본 고객은 목표선·손절선만 보고 복제했다. 판정·문구는 PC 와 같은
  // 공용 모듈(`autoHoldNote.ts`, parity 대조 4건)이 만든다 — 여기서 새로 적지 않는다.
  // 2026-09-03 이전에 공유된 템플릿에는 이 칸이 payload 에 아예 없어(`undefined`) 행이
  // 안 나온다 — 켜졌는지 모르는 것을 켜졌다고 말하지 않는다(§178).
  const autoHoldIn = {
    enabled: p.auto_hold_enabled,
    firstPct: p.auto_hold_first_pct,
    stepPct: p.auto_hold_step_pct,
    scalePct: p.auto_hold_scale_pct,
  };
  const autoSpec = autoHoldSpecText(autoHoldIn);
  if (autoSpec) {
    // note 두 줄 — ① 엔진이 무엇으로 파는지(PC 와 같은 공용 문구) ② 폰에서는 그 규칙을
    // 등록할 칸이 없다는 사실(폰 전용). ②는 `autoHoldNote.ts` 에 넣지 않는다 — 그 파일은
    // PC 와 parity 4건이 걸려 있고, 이 말은 PC 에서는 **거짓**이다(PC 폼에는 칸이 있다).
    const note = [autoHoldNote(autoHoldIn), autoHoldMobileFormNote(autoHoldIn)]
      .filter((t): t is string => !!t)
      .join('\n');
    rows.push({ label: '자동보유선', value: autoSpec, note: note || undefined });
  }
  // ★안 도는 트레일링을 팔지 않는다★ `!= null` 만 보고 값을 그대로 찍으면 발동이 0 인
  // 템플릿이 `+0% 도달 후 고점 대비 -0.3%` 로 팔린다 — 엔진은 두 값이 모두 0 이 아닐
  // 때만 트레일링을 평가한다(`scheduled_strategy_engine.py:549`). 한쪽만 저장된
  // 템플릿은 행 자체가 없어 영영 침묵이었다. 판정은 등록 폼과 같은 게이트다.
  const trailSpec = trailingTemplateSpecValue({
    armPct: p.trailing_arm_pct,
    distancePct: p.trailing_distance_pct,
  });
  if (trailSpec) rows.push({ label: '트레일링', value: trailSpec });
  if (p.dca_max_tiers != null && Number(p.dca_max_tiers) > 1) {
    const dcaSpec = {
      tiers: p.dca_max_tiers,
      dropPct: p.dca_drop_pct,
      multiplier: p.dca_multiplier,
    };
    // ★이 행은 회차·배수만 말하고 ⟪받아쓰면 얼마가 들어가는가⟫ 는 0곳이었다★
    // 「1회 투입」 행과 이 행을 곱해야 나오는 수를 고객이 머리로 곱할 일이 아니다 —
    // 등록 폼·목록 카드가 쓰는 `dcaPlanNote` 한 벌을 그대로 붙인다(문구 0글자 변동).
    // 금액이 아닌 투입(계약 수·잔고 비율)·1회 투입금 0·하락 트리거 0 에서는 침묵한다.
    const dcaTotal = dcaTemplateTotalNote({
      ...dcaSpec,
      entrySizeType: p.entry_size_type,
      entrySizeValue: p.entry_size_value,
      assetClass: p.asset_class,
    });
    // ★그 총액이 상한을 넘는가★ 총액 줄 바로 다음에 ⟪새로운 사실만⟫ 덧붙는다
    // (같은 총액을 두 줄이 되풀이하지 않는 것이 `dcaCapOverrunNote` 의 약속이다).
    // 하락 트리거가 0 인 회는 총액 줄이 `null` 이라 이 줄이 혼자 서고, 그 회에도
    // 「1차만 실행된다」 는 사실을 그 한 벌이 함께 적는다.
    const dcaCap = templateDcaCapNote({
      ...dcaSpec,
      entrySizeType: p.entry_size_type,
      entrySizeValue: p.entry_size_value,
      assetClass: p.asset_class,
      perStockCap: cap?.perStockCap,
      capReadFailed: cap?.capReadFailed,
    });
    rows.push({
      label: '차수 물타기',
      value: dcaTemplateSpecValue(dcaSpec),
      note: [dcaTotal, dcaCap].filter((t): t is string => !!t).join('\n') || undefined,
    });
  }
  // ★분할매수·분할매도·종가매도★ 백엔드가 이 일곱 칸을 게시본에 담기 시작한 것은
  // 2026-09-26(`ccb05b233`) 이다. PC 상세(`TemplateDetailModal.tsx:116~123`)는 그전부터
  // 이 세 행을 찍도록 적혀 있었는데 폰에는 행 자체가 없었다 — 3회 분할로 사고 종가에
  // 청산하는 전략을 폰에서 본 고객은 **단발·밤샘 보유 전략으로 읽고** 복제했다.
  // 문구·순서·게이트는 PC 와 한 글자도 다르지 않게 둔다(같은 템플릿을 두 기기가 다르게
  // 말하면 어느 쪽이 참인지 고객이 알 길이 없다).
  // `> 1` 게이트도 PC 와 같다 — 1회는 「분할하지 않음」이라 행을 세우지 않는다.
  // 간격이 없는 옛 행은 PC 와 같이 `0초` 로 적는다(엔진이 곧바로 다음 조각을 낸다).
  if (p.split_buy_count != null && Number(p.split_buy_count) > 1) {
    rows.push({ label: '분할매수', value: `${p.split_buy_count}회 · ${p.split_buy_interval_sec ?? 0}초 간격` });
  }
  if (p.split_sell_count != null && Number(p.split_sell_count) > 1) {
    rows.push({ label: '분할매도', value: `${p.split_sell_count}회 · ${p.split_sell_interval_sec ?? 0}초 간격` });
  }
  // ★반복매매 행이 「사용/사용안함」 두 글자뿐이었다★ 몇 바퀴인가(`recursive_max_cycles`)는
  // 게시본에 **실려 오고**(`marketplace.py` `STRATEGY_SETTING_FIELDS:79`) 복제하면 그 한도까지
  // 함께 등록되는데, 표에서는 「3바퀴에서 끝나는 전략」 과 「만료까지 무제한으로 도는 전략」 이
  // 한 글자도 다르지 않았다. 미리보기 고지는 [미리보기] 를 **눌러야** 뜨므로 누르지 않고
  // 복제하는 고객에게 그 수는 0곳이었다. 판정·문구는 PC 와 같은 짝 모듈이 만든다.
  const rec = recursiveTemplateRowVerdict({ recursive: p.recursive, maxCycles: p.recursive_max_cycles });
  if (rec.value) rows.push({ label: '반복매매', value: rec.value, note: rec.note ?? undefined });
  // ★종가매수★ 값은 2026-09-26(`ccb05b233`)부터 게시본에 오는데 PC·폰 **둘 다** 이 행이
  // 없었다 — 종가매수만 켜진 전략은 위 «진입» 행만 보여 **진입 규칙이 빈 것처럼** 읽혔다.
  // 엔진은 종가매수 전략의 진입 조건·진입 가격을 한 번도 평가하지 않으므로, 행을 세우고
  // 그 사실을 note 로 붙인다(§178). 판정·문구는 PC 와 같은 짝 모듈이 만든다.
  const buyClose = buyAtCloseRowVerdict({
    buyAtClose: p.buy_at_close,
    assetClass: p.asset_class,
    closeTimeKst: p.close_time_kst,
    entryLabel: p.entry_condition_type
      ? marketplaceEntryLabel(p.entry_condition_type, p.entry_value, p.asset_class)
      : null,
  });
  if (buyClose.value) rows.push({ label: '종가매수', value: buyClose.value, note: buyClose.note ?? undefined });
  // ★종가매도★ 여태 `'사용 (장 마감 시 청산)'` 고정 문구 한 줄이라 **NXT 20:00 에
  // 청산하는 전략과 KRX 15:20 에 청산하는 전략이 상세에서 한 글자도 다르지 않았다.**
  // 값(`close_time_kst`)은 `ccb05b233` 부터 오고 있었다 — 읽는 자리만 없었다.
  // 판정·문구는 PC 와 같은 짝 모듈이 만든다(갈리면 두 기기가 다른 시각을 말한다).
  const sellClose = sellAtCloseRowVerdict({
    sellAtClose: p.sell_at_close,
    assetClass: p.asset_class,
    closeTimeKst: p.close_time_kst,
    // ★마감 청산도 이 값을 탄다★ 끈 전략은 마감에 지정가로 나간다 — 넘기지 않으면
    // 이 행은 「시장가 청산」 이라 적고 바로 아래 «청산 주문» 행은 「지정가」 라 적는다.
    useMarketExit: p.use_market_exit,
  });
  if (sellClose.value) rows.push({ label: '종가매도', value: sellClose.value, note: sellClose.note ?? undefined });
  // ★청산 주문★ 위의 익절·손절·절반매도·자동보유선·종가매도 행은 전부 ⟪몇 %·몇 시에
  // 파는가⟫ 만 적고 ⟪어떻게 파는가⟫ 는 한 글자도 없었다 — `use_market_exit` grep 이
  // 이 파일에서 ★0건★ 이었다. 그 값은 게시본에 실려 오고(`marketplace.py`
  // `STRATEGY_SETTING_FIELDS:73`) 복제하면 함께 등록되는데, 지정가 청산은 그 시점
  // 조회가에 걸리므로 ★안 채워질 수 있다★(`scheduled_strategy_engine.py:2582`) ⇒
  // 같은 「+2% 익절」 이라도 둘은 다른 전략이다. 판정·문구는 PC 와 같은 짝 모듈이 만든다.
  const mktExit = marketExitRowVerdict({ useMarketExit: p.use_market_exit });
  if (mktExit.value) rows.push({ label: '청산 주문', value: mktExit.value, note: mktExit.note ?? undefined });
  return rows;
}

// ── 백테스트 요청 매핑 (데스크톱 TemplateDetailModal.handlePreview 와 동일) ────
// 템플릿 자산군(+심볼 포맷) → 백테스트 엔진 자산군(stock|crypto|futures)
export function backtestAssetOf(ac: string | undefined, symbol: string): BacktestSimAssetClass {
  if (/^[A-Z]{2,6}-/.test(symbol)) return 'crypto';   // KRW-BTC / USDT-XXX 마켓 포맷
  switch (ac) {
    case 'crypto': case 'spot': case 'coin': return 'crypto';
    case 'futures': case 'kr_futures': case 'kr_options': return 'futures';
    default: return 'stock';
  }
}

/**
 * 과거 성과 미리보기(백테스트) 엔진이 **실제로 계산할 수 있는** 진입 조건 다섯.
 * 백엔드 `app/services/backtest/engine.py:_VALID_ENTRY_TYPES` 와 같은 목록이고,
 * 여기 없는 조건(MACD·MA·볼린저·조건검색식)은 요청을 만들 때 `market` 으로 바뀐다.
 * ★그 사실을 화면에 밝히는 것이 아래 `templateSimApproxNotes` 다★ — 목록만 늘리고
 * 문구를 안 늘리면 고객은 다시 '내 전략의 성과' 라고 믿는다.
 */
export const BACKTEST_SIM_ENTRY_TYPES = ['market', 'price_below', 'price_above', 'rsi_below', 'rsi_above'];

/**
 * 조건식 템플릿 미리보기가 쓰는 **청산 규칙**. 조건식은 살 때를 찾는 검색기라
 * 익절·손절이 없는데, 미리보기는 사고 파는 것을 흉내내야 숫자가 나온다.
 * 백엔드 `engine.py` 기본값(`DEFAULT_TARGET_PROFIT_PCT` 5.0 · `DEFAULT_STOP_LOSS_PCT` 3.0)과
 * 같은 값이고, ★요청에 명시해 보낸다★ — 기본값에 기대면 백엔드 기본값이 바뀌는 날
 * 화면 문구와 실제로 돌아간 규칙이 말없이 갈라진다.
 * ★그 가정을 화면에 밝히는 것이 아래 `templateSimApproxNotes` 의 조건식 분기다★
 */
export const CONDITION_SIM_EXIT = { takeProfitPct: 5, stopLossPct: 3 };

/**
 * 마켓 템플릿 미리보기에 **실어 보낼** 보유선(%). 안 보낼 값이면 0.
 *
 * ★왜 필요한가★ 보유선은 미리보기 엔진이 **이미 계산한다**
 * (`backtest/engine.py` `_hold_line_pct` · `hold_line_pct > 0` 이면 손절선을
 * 배타적으로 대체). 그런데 마켓 상세의 [과거 성과 미리보기]는 그 값을 요청에
 * 안 실어 보내서, 보유선 -5% 로 만든 템플릿의 성과를 **손절 -1.5%** 로 돌린
 * 결과로 보여줬다 — 승률·수익률·MDD 가 전부 다른 전략의 숫자다. 등록 폼
 * 미리보기(`StrategyForm.buildBacktestRequest`)는 이미 싣고 있었다.
 *
 * ★등록할 수 없는 보유선은 안 보낸다★ 범위는 등록 스키마·엔진과 같은 0.1~90 이다.
 * 벗어난 값(구버전 행·직접 DB 수정)을 그대로 보내면 엔진이 `BacktestError` 로
 * 거절해 **미리보기 자체가 안 열린다** — 그 경우 0 을 돌려주고 보유선은 계산에
 * 안 들어갔다고 아래 `templateSimApproxNotes` 가 그대로 말한다(§178).
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateSimHoldLinePct(p: MarketplaceStrategyPayload | null | undefined): number {
  const v = Math.abs(Number(p?.hold_line_pct));
  if (!(v > 0)) return 0;
  if (v < 0.1 || v > 90) return 0;
  return v;
}

/**
 * 마켓 상세의 **아래쪽 선 두 행**(손절선·보유선) — 엔진이 실제로 어느 선에서 끊는지 밝힌다.
 *
 * ★왜 필요한가(2026-08-27 코드 실측)★ 엔진은 보유선이 0보다 크면 손절선을
 * **평가조차 하지 않는다** — `scheduled_strategy_engine.py:541-545`
 *   `if hold_line and hold_line > 0: ...` / `elif change_pct <= -abs(stop_loss_pct or 999)`.
 * 그런데 마켓 상세는 `손절선 -2%` 와 `보유선 -5% (손절선 대체)` 를 **나란히** 찍었다 —
 * 두 행이 똑같이 살아 있는 선처럼 보인다. 예약매매 목록은 `2da07533` 에서 한 줄
 * (`TP +2% / 보유선 -5%`)로 합쳤으므로, 같은 전략을 마켓에서 보는 고객과 목록에서
 * 보는 고객이 **다른 모양**을 본다. 얼마에서 끊기는지를 헷갈리게 하는 자리라 돈이 걸려 있다.
 *
 * ★`!= null` 이 아니라 `> 0` 이다★ 0·음수로 저장된 보유선에서는 엔진이 손절선으로
 * 되돌아간다(구버전 행·직접 DB 수정). 그 행은 안 도는 선이라고 말한다.
 * ★저장된 숫자를 손대지 않는다★ 행을 숨기지도 않는다 — 복제하면 그 값이 폼에 실린다.
 * ★보유선을 안 쓴 템플릿(대부분)은 한 글자도 안 바뀐다★
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateCutRows(p: MarketplaceStrategyPayload): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const holdRuns = Number(p.hold_line_pct) > 0;
  if (p.stop_loss_pct != null) {
    const sl = `-${Math.abs(Number(p.stop_loss_pct))}%`;
    rows.push({ label: '손절선', value: holdRuns ? `${sl} (보유선이 있어 이 선은 쓰이지 않습니다)` : sl });
  }
  if (p.hold_line_pct != null) {
    const hl = `-${Math.abs(Number(p.hold_line_pct))}%`;
    rows.push({ label: '보유선', value: holdRuns ? `${hl} (손절선 대신 이 선에서 끊습니다)` : `${hl} (엔진이 이 선을 쓰지 않습니다 — 손절선으로 끊습니다)` });
  }
  return rows;
}

/**
 * 전략마켓 [📊 과거 성과 미리보기]가 **템플릿과 다르게 돌린 부분**을 사람 말로 낸다.
 *
 * ★왜 필요한가(§178)★ 미리보기는 엔진이 모르는 설정을 **말없이 근사**해 왔다.
 * `macd_cross_up`·`ma_cross_up`·`bb_lower`·`finq_condition` 은 전부 `market`(포지션이
 * 없으면 곧바로 진입)로 떨어지고, 익절·손절이 비면 2%/1.5% 로 채워지고, 트레일링·
 * 절반매도·보유선은 아예 계산에 안 들어간다. 코드 주석에는 "참고 통계" 라고 적혀
 * 있었지만 **화면에는 그 말이 없었다** — 고객은 'MACD 골든크로스 전략의 과거 성과'
 * 를 본다고 믿고 복제한다. 진입 시점이 다르면 승률·손익이 전부 달라진다.
 *
 *
 * ★조건식 템플릿(`templateType==='condition'`)★ 은 살 때를 찾는 검색기라 파는 규칙이
 * 없다. 그래도 미리보기는 사고 파는 것을 흉내내야 숫자가 나오므로 `CONDITION_SIM_EXIT`
 * 를 가정으로 쓴다 — 그 가정을 밝히지 않으면 고객은 '이 조건식의 성과' 로 읽는다.
 * ★숫자는 손대지 않는다★ 백엔드가 준 결과를 그대로 두고 **무엇이 무엇으로 바뀌었는지
 * 사유만** 붙인다. 근사가 없으면 빈 배열이라 화면에 아무것도 안 뜬다.
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function templateSimApproxNotes(
  p: MarketplaceStrategyPayload | null | undefined,
  templateType?: string | null,
): string[] {
  if (templateType === 'condition') {
    return [`조건식은 **살 때를 찾는 검색기** 라 파는 규칙이 없습니다. 미리보기는 조건에 걸린 날 사서 **+${CONDITION_SIM_EXIT.takeProfitPct}% 에 익절 · -${CONDITION_SIM_EXIT.stopLossPct}% 에 손절** 했다고 가정하고 돌렸습니다 — 아래 승률·수익률은 그 가정의 결과이며 조건식 자체의 성과가 아닙니다. 기간이 끝날 때까지 둘 다 안 닿은 매수는 마지막 종가로 청산('기간종료')합니다.`];
  }
  if (!p) return [];
  const notes: string[] = [];
  const t = p.entry_condition_type;
  if (t && !BACKTEST_SIM_ENTRY_TYPES.includes(t)) {
    notes.push(`진입 조건 '${scheduledEntryLabel(t, p.entry_value, p.asset_class)}' 은 미리보기 엔진이 아직 계산하지 못해 **시장가(포지션이 없으면 곧바로 진입)** 로 바꿔 돌렸습니다. 진입 시점이 달라 아래 수치는 이 진입 조건의 성과가 아닙니다.`);
  }
  // 보유선이 실려 가면 엔진이 그 선으로 끊는다 — 손절선은 **아예 쓰이지 않으므로**
  // 손절선이 빈 템플릿이어도 '기본값 -1.5% 로 채웠다' 고 말하지 않는다(안 쓰인 값의
  // 기본값을 말하면 그게 거짓말이다). 등록 폼 미리보기와 같은 규칙이다.
  const holdLineRuns = templateSimHoldLinePct(p) > 0;
  // 목표선이 **음수**로 저장된 템플릿 — 미리보기 요청은 `Math.abs` 로 부호를 떼고 보낸다.
  // 실엔진의 익절에는 `abs` 가 **없어**(`scheduled_strategy_engine.py:536` 의
  // `change_pct >= (take_profit_pct or 999)`) 음수 목표는 평단(0%)에서 이미 참이라
  // **진입 직후** 끊는다. 부호를 그대로 실어 보내도 같아지지 않는다 — 미리보기 엔진은
  // `tp_pct > 0` 일 때만 목표가를 잡아(`backtest/engine.py` `_simulate`) 익절이 아예
  // 안 걸린 결과가 나온다. 그래서 **숫자는 손대지 않고** 무엇으로 바꿔 돌렸는지만 말한다(§178).
  // ★손절선에는 이 말을 붙이지 않는다★ 실엔진이 `-abs(stop_loss_pct or 999)` 로 평가하므로
  // 아래쪽 선에서는 `Math.abs` 가 사실과 같다.
  const tpNum = Number(p.take_profit_pct);
  if (tpNum < 0) notes.push(`목표선이 **${tpNum}%** 로 저장된 템플릿입니다(평단 아래). 미리보기는 부호를 떼고 **+${Math.abs(tpNum)}% 에 익절**한 것으로 돌렸습니다 — 아래 승률·수익률은 이 템플릿의 성과가 아닙니다. 실엔진은 목표선이 음수면 평단(0%)에서 이미 익절 조건을 만족해 **진입 직후 그 자리에서 청산**합니다.`);
  if (!(Math.abs(Number(p.take_profit_pct)) > 0)) notes.push('목표선(익절)이 템플릿에 없어 기본값 +2% 로 채워 돌렸습니다.');
  if (!(Math.abs(Number(p.stop_loss_pct)) > 0) && !holdLineRuns) notes.push('손절선이 템플릿에 없어 기본값 -1.5% 로 채워 돌렸습니다.');
  // #8 자동보유선 — 실엔진은 이 전략에서 목표선(익절)·절반매도·트레일링을 **평가조차 안 한다**
  // (`scheduled_strategy_engine.py:3002~3030` 이 매 폴링 `return` 한다 — 병행하는 것은 하드 손절뿐).
  // 미리보기 엔진은 그 계단식 익절을 아예 모른다(`services/backtest/engine.py` 가 읽는 것은
  // 익절·손절·보유선·DCA 넷뿐이고 `auto_hold` 가 0건이다) — 그래서 **목표선에서 한 번에 전량 청산**한
  // 결과가 나온다. ★숫자는 손대지 않고 무엇으로 바꿔 돌렸는지만 말한다★ 등록 폼(`formSimApproxNotes`)
  // 에는 같은 문장이 이미 있었고 **마켓 상세에만 없었다.** 2026-09-03 이전에 공유된 템플릿은 이 칸이
  // `undefined` 라 침묵한다 — 켜지지 않은 전략을 켜졌다고 하지 않는다(§178).
  const autoHoldTp = Math.abs(Number(p.take_profit_pct)) || 2;
  if (p.auto_hold_enabled === true) notes.push(`보유선 **자동보유선**(고점에서 계단식으로 비중을 줄이며 익절)은 미리보기 엔진에 없습니다 — 목표선 **+${autoHoldTp}% 에서 한 번에 전량 청산**했다고 돌렸습니다. 실엔진은 이 전략에서 그 목표선을 평가하지 않습니다 — 손절만 병행합니다.`);
  const ignored: string[] = [];
  if (p.trailing_arm_pct != null && p.trailing_distance_pct != null) ignored.push('트레일링');
  if (p.half_sell_pct != null) ignored.push('절반매도');
  if (p.hold_line_pct != null && !holdLineRuns) ignored.push('보유선');
  if (ignored.length > 0) notes.push(`${ignored.join(' · ')} 설정은 미리보기 엔진에 없어 계산에 넣지 않았습니다 — 고정 익절·손절로만 돌렸습니다.`);
  // ★분할 매수/매도(TWAP)★ 마켓 상세는 이 네 칸을 **읽어서 표에 찍고 있다**
  // (마켓 상세의 설정 표가 적는 「분할매수 N회 · M초 간격」) — 그런데
  // 같은 창의 미리보기는 그것을 **아예 모른다**(`services/backtest/engine.py` 의
  // `split` 은 홀드아웃 `split_date` 뿐이고 TWAP 분할은 0건 · 미리보기 요청에도
  // 그 네 칸이 없다). ⇒ 분할을 켠 템플릿을 받아 가는 고객이
  // ⟪한 가격에 한 번에 사고 한 번에 판⟫ 승률·수익률을 그 템플릿의 성적으로 읽었다.
  // 등록 폼(`formSimApproxNotes`)에는 같은 문장이 **이미 있었고 마켓 상세에만 없었다**
  // (자동보유선도 같은 꼴로 늦게 따라붙었다).
  // ★실엔진★ `scheduled_strategy_engine.py:3615 _split_buy_tranche()` 가 1회 투입금을
  // `entry_size_value / count` 로 쪼개 사며 조각마다 평단을 가중평균으로 다시 쓰고,
  // 조각이 남은 동안 상태는 `"entering"` 이라 익절·손절·트레일링을 **한 번도 평가하지
  // 않는다**(`:4693` 갈래가 다음 조각만 보고 `return`). 분할매도도 전량 청산 대신
  // `total_qty / remaining_tranches` 를 간격마다 그때의 시장가로 내보낸다(`:3786`·`:3972`).
  // ★침묵하는 회★ 두 칸이 1 이하거나 `undefined` 인 템플릿(2026-09 이전에 공유된
  // 템플릿에는 이 칸이 없다 — 켜지지 않은 것을 켜졌다고 하지 않는다 · §178) ·
  // 조건식 템플릿(맨 앞에서 한 줄만 돌려주고 끝난다).
  // ★간격은 **양수일 때만** 적는다★ 값이 없는 템플릿에 「0초 간격」 이라고 쓰면
  // 모르는 것을 단정하는 것이다 — 설정 표는 칸을 채워야 해서 `?? 0` 을
  // 쓰지만 이 문장은 비워 둔다.
  const splitInterval = (v: unknown) => (Number(v) > 0 ? `(${Number(v)}초 간격)` : '');
  const splits: string[] = [];
  const splitBuy = Number(p.split_buy_count);
  const splitSell = Number(p.split_sell_count);
  if (splitBuy > 1) splits.push(`분할매수 ${splitBuy}회${splitInterval(p.split_buy_interval_sec)}`);
  if (splitSell > 1) splits.push(`분할매도 ${splitSell}회${splitInterval(p.split_sell_interval_sec)}`);
  if (splits.length > 0) {
    // ★켠 쪽만 말한다★ 매도만 나누는 템플릿에 「마지막 조각이 들어가기 전까지…」 를
    // 붙이면 없는 어긋남을 만드는 것이다 — 그 문장은 **매수 분할** 의 사실이다(§178).
    const entering = splitBuy > 1
      ? ' 실엔진은 1회 투입금을 조각으로 나눠 사며 조각마다 평단을 다시 잡고, **마지막 조각이 들어가기 전까지는 익절·손절을 평가하지 않습니다**.'
      : '';
    notes.push(`**${splits.join(' · ')}** 는 미리보기 엔진에 없습니다 — **한 가격에 한 번에 전량 체결**했다고 돌렸습니다. 아래 진입가·청산가·승률은 이 템플릿의 성과가 아닙니다.${entering}`);
  }
  // ★종가매수·종가 청산★ 이 창은 두 칸을 **읽어서 행으로 이미 세우고 있다**
  // (상세의 「종가매수」·「종가매도」 행 — `ccb05b233` 부터 `buy_at_close`·
  // `sell_at_close`·`close_time_kst` 가 게시본에 온다). 그런데 같은 창의 미리보기는
  // 그 개념을 **아예 모른다** — `app/services/backtest/` 의 `at_close`·`close_time`
  // grep 이 ★0건★ 이고(2026-10-14 에 셌다) 미리보기 요청에도 그 칸이 없다.
  // ⇒ 「마감에 전량 청산」 이 규칙의 전부인 데이트레이딩 템플릿을 받아 가는 고객이
  // ⟪며칠이고 들고 있은⟫ 승률·수익률을 그 템플릿의 성적으로 읽었다.
  // 등록 폼(`formSimApproxNotes` 의 `closes` 줄)에는 같은 문장이 **이미 있었고
  // 마켓 상세에만 없었다** — 분할·자동보유선과 같은 꼴로 늦게 따라붙었다.
  // ★실엔진★ 종가 청산은 마감 시각이 지나면 **시장가로 전량 청산**한다
  // (`scheduled_strategy_engine.py:4767` — 익절·손절보다 **먼저** 서고 `return`) ·
  // 종가매수는 **진입 조건을 보지 않고** 마감~+15분 창에서 시장가로 산다(`:4468`).
  // ★도는 회만 말한다★ 판정은 바로 위 행과 **같은 짝 모듈**에 맡긴다 — 꺼짐 ·
  // 옛 게시본의 `undefined` · 국내주식이 아님(엔진의 두 문에 `asset_class == "stock"`
  // 이 있다)은 그 모듈이 이미 가린다. 국내주식이 아닌 템플릿에서는 엔진이 이 값을
  // **무시하므로** 미리보기와 어긋나지 않는다 — 없는 어긋남을 만들지 않는다(§178).
  // 게시본에 자산군이 없는 회(`unknown`)도 침묵한다 — 도는지 모르는 채 다르다고
  // 적으면 모르는 것을 단정하는 것이다(자산군은 두 칸과 **같은** 화이트리스트에
  // 있어 둘이 함께 빠지지 않는다 · `marketplace.py` `STRATEGY_SETTING_FIELDS`).
  // ★시각은 적지 않는다★ 몇 시에 도는가는 바로 위 행이 이미 말한다.
  const closes: string[] = [];
  const closeRow = { assetClass: p.asset_class, closeTimeKst: p.close_time_kst };
  if (buyAtCloseRowVerdict({ ...closeRow, buyAtClose: p.buy_at_close }).kind === 'runs') closes.push('종가매수');
  if (sellAtCloseRowVerdict({ ...closeRow, sellAtClose: p.sell_at_close }).kind === 'runs') closes.push('종가매도');
  if (closes.length > 0) notes.push(`**${closes.join(' · ')}** 는 미리보기 엔진에 없습니다 — 조건에 닿은 날의 가격으로 사고팔았다고 돌렸습니다. 아래 보유기간·승률·수익률은 이 템플릿의 성과가 아닙니다.`);
  // ★최대 반복 횟수★ 이 창은 「반복매매 사용/사용안함」 한 줄만 적고 **몇 바퀴인가는
  // 한 글자도 없다**(상세 설정 표의 반복매매 행) — 그런데 그 수는 게시본에 **실려 온다**
  // (`marketplace.py` `STRATEGY_SETTING_FIELDS:79` 의 `recursive_max_cycles`) 라
  // 복제하면 그 한도까지 함께 등록된다. 그런데 같은 창의 미리보기는 그 한도를
  // **아예 모른다** — `app/services/backtest/` 의 `recursive`·`cycle` grep 이 ★0건★
  // 이다(2026-10-14 에 셌다) ⇒ 조회 구간 안에서 조건을 만날 때마다 ⟪횟수 제한 없이⟫
  // 다시 진입한 성적이다. ⇒ 「3바퀴에서 끝나는 전략」 을 받아 가는 고객이 ⟪수십 바퀴
  // 돈⟫ 거래수·누적 수익률을 그 템플릿의 성적으로 읽었다.
  // ★실엔진★ 청산할 때마다 `cycle_count` 를 올리고
  // `s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles` 면
  // **재무장하지 않는다**(`scheduled_strategy_engine.py:4887`).
  // 등록 폼(`formSimApproxNotes`)에는 같은 문장이 **이미 있었고 마켓 상세에만
  // 없었다** — 분할·종가와 같은 꼴로 늦게 따라붙었다.
  // ★침묵하는 회★ `recursive` 가 `true` 가 아닌 회(`false` 는 첫 갈래가 이미 말하고,
  //   옛 게시본의 `undefined` 는 도는지 모르는 채 다르다고 적지 않는다) ·
  //   0·`undefined`·숫자로 안 읽히는 값(0 은 ⟪만료까지 무제한⟫ 이라 두 쪽이 같은
  //   규칙이다 — 없는 어긋남을 만들지 않는다 · §178) · 조건식 템플릿(맨 앞에서
  //   한 줄만 돌려주고 끝난다).
  // ★1회도 말한다★ 실엔진은 `1 >= 1` 로 첫 청산에서 끝내는데 미리보기는 계속
  //   재진입한다 — 여기서 가장 크게 어긋나는 회다(등록 폼도 `cycSent > 0` 이다).
  // ★게시본의 수를 손대지 않는다★ 서버가 `ge=0, le=100` 으로 받은 값이라 깎거나
  //   반올림할 것이 없다(등록 폼의 `formSentRecursiveMaxCycles` 는 ⟪입력칸⟫ 용이다).
  if (p.recursive === false) {
    notes.push('반복매매를 쓰지 않는 템플릿이지만 미리보기는 조건을 만날 때마다 다시 진입합니다 — 거래수가 실제보다 많습니다.');
  } else if (p.recursive === true) {
    const cyc = Number(p.recursive_max_cycles);
    if (Number.isFinite(cyc) && cyc > 0) notes.push(`**최대 반복 횟수 ${cyc}회** 는 미리보기 엔진에 없습니다 — 미리보기는 조건을 만날 때마다 **횟수 제한 없이** 다시 진입했습니다. 이 템플릿은 **${cyc}번째 청산에서 끝납니다** — 아래 거래수·누적 수익률이 실제보다 많을 수 있습니다.`);
  }
  return notes;
}

/**
 * 템플릿 → POST /api/backtest/simulate 요청 생성.
 * 데스크톱 매핑 그대로:
 *   - condition: rule = { type:'condition', rules:[...] } + 청산 가정(CONDITION_SIM_EXIT) — 규칙 0개면 null
 *   - strategy : entry(엔진 미지원 진입은 시장가 근사) + 익절/손절(abs, 기본 2/1.5) + DCA(tiers>1 && drop>0 만)
 *   - 요청: { symbol, asset_class, interval:'1d', exchange?, rule } (기간은 백엔드 기본 lookback)
 *
 * ★`exchange` 는 2026-09-11 에 더했다(조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᶜ²)★ 그전에는 칸을
 * 비워 보냈고, 비면 백엔드가 `upbit` 으로 둔다 — **빗썸·코인원 계좌 고객의 코인
 * 미리보기가 언제나 업비트 캔들로 돌았다.** 빗썸에만 있는 코인은 0봉이 되어
 * 「종목코드 오타·상장폐지」라는 **거짓 사유**로 돌아왔다(§178). 판정·실측 근거는
 * `lib/backtestExchange.ts` 머리주석이고, PC 와 한 벌이다.
 * `brokerType` 을 안 주면 칸이 비어 **종전 동작 그대로**다.
 */
export function buildTemplateSimRequest(args: {
  templateType: MarketplaceTemplateType;
  assetClass?: string;
  payload: MarketplaceConditionPayload | MarketplaceStrategyPayload | null;
  symbol: string;
  /** 활성 계좌의 `broker_type` — 국내 코인 계좌면 그것이 거래소 id 다. */
  brokerType?: string | null;
}): BacktestSimRequest | null {
  const sym = args.symbol.trim();
  if (!sym) return null;

  let rule: BacktestSimRequest['rule'];
  if (args.templateType === 'condition') {
    const cp = (args.payload ?? {}) as MarketplaceConditionPayload;
    const rules = Array.isArray(cp.rules) ? cp.rules : [];
    if (rules.length === 0) return null;
    rule = {
      // 조건식은 파는 규칙이 없다 — 미리보기 청산 가정을 ★명시해★ 보낸다(백엔드 기본값과
      // 같은 값이지만, 기본값에 기대면 화면 문구와 실제로 돌아간 규칙이 갈라질 수 있다).
      type: 'condition',
      rules: rules.map((r) => ({ indicator: r.indicator, op: r.op, value: r.value, params: r.params })),
      target_profit_pct: CONDITION_SIM_EXIT.takeProfitPct,
      stop_loss_pct: CONDITION_SIM_EXIT.stopLossPct,
    };
  } else {
    const p = (args.payload ?? {}) as MarketplaceStrategyPayload;
    const tiers = Number(p.dca_max_tiers) || 1;
    const drop = Number(p.dca_drop_pct) || 0;
    const dca = tiers > 1 && drop > 0
      ? {
          max_tiers: Math.max(1, Math.min(10, tiers)),
          drop_pct: Math.max(0, Math.min(50, drop)),
          multiplier: Math.max(1, Math.min(10, Number(p.dca_multiplier) || 1)),
        }
      : undefined;
    const et: BacktestSimEntryType = BACKTEST_SIM_ENTRY_TYPES.includes(String(p.entry_condition_type))
      ? (p.entry_condition_type as BacktestSimEntryType)
      : 'market';   // 엔진 미지원 진입(finq_condition 등)은 시장가로 근사 — 참고 통계
    // 보유선은 엔진에서 손절선을 **대체**한다 — 안 실어 보내면 보유선 -5% 짜리
    // 템플릿의 성과가 손절 -1.5% 로 돌아간다(다른 전략의 숫자다). 등록 폼
    // 미리보기는 이미 싣고 있었다. 범위를 벗어난 값은 0 이라 안 실린다.
    const hl = templateSimHoldLinePct(p);
    rule = {
      type: 'strategy',
      entry: et === 'market' ? { type: 'market' } : { type: et, value: Number(p.entry_value) || 0 },
      target_profit_pct: Math.abs(Number(p.take_profit_pct)) || 2,
      stop_loss_pct: Math.abs(Number(p.stop_loss_pct)) || 1.5,
      ...(hl > 0 ? { hold_line_pct: hl } : {}),
      dca,
    };
  }

  const btAsset = backtestAssetOf(args.assetClass, sym);
  const btExchange = backtestExchange(btAsset, args.brokerType);
  return {
    symbol: sym,
    asset_class: btAsset,
    interval: '1d',
    ...(btExchange ? { exchange: btExchange } : {}),
    rule,
  };
}

/**
 * 경고 문구의 `**굵게**` 표시를 화면이 그릴 수 있는 조각으로 자른다.
 *
 * ★왜★ 위 `templateSimApproxNotes` 는 고객이 놓치면 안 되는 부분
 * (**시장가로 바꿔 돌렸습니다** · **+5% 익절 · -3% 손절**)을 마크다운 굵게로
 * 적어 놨는데, 화면은 `<li>{n}</li>` · `<Text>{n}</Text>` 로 **평문**을 찍는다.
 * 그래서 별표 네 개가 고객 눈에 **그대로** 보였다 — 강조는 사라지고 문구만
 * 지저분해졌다(`8cc2d9fb` 가 문구를 만든 첫날부터 그랬다).
 *
 * ★문구도 숫자도 손대지 않는다★ 자르기만 한다. 별표가 없으면 통짜 한 조각이라
 * 화면은 지금과 똑같이 그린다. 짝이 안 맞는 별표(`**` 하나)도 그대로 둔다 —
 * 없는 강조를 지어내지 않는다.
 *
 * ★데스크톱 원본과 갈라지면 안 된다★ `scripts/check_qty_text_parity.py`
 */
export function splitBoldParts(text: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  const re = /\*\*([\s\S]+?)\*\*/g;
  let last = 0;
  let m = re.exec(text);
  while (m !== null) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
    m = re.exec(text);
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  return out.length > 0 ? out : [{ text, bold: false }];
}
