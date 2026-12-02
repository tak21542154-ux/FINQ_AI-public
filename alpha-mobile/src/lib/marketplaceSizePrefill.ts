/**
 * marketplaceSizePrefill — 전략마켓 «내 것으로 복제» 가 넘긴 **1회 투입금**을
 * 폰 등록 폼에 넣어도 되는지 판정한다.
 *
 * ★데스크톱 `alpha-desktop/src/lib/marketplaceSizePrefill.ts` 와 같은 판단이다★
 * 같은 전략을 PC 와 폰이 다르게 다루면 안 된다.
 *
 * ★왜 필요한가 — 폰은 아예 안 옮겼다★ `marketplacePrefill.ts` 가
 * 「투입 단위는 고른 계좌의 통화를 따라 바뀌므로 직접 넣어주세요」로 물러났다.
 * 맞는 걱정이지만(같은 숫자가 다른 통화로 읽히면 수천 배다) **단위가 같은
 * 경우까지 안 옮기는 것**은 과하다 — 원화 계좌로 원화 전략을 복제한 고객도
 * 그 칸만은 손으로 옮겨 적어야 했다.
 * 여기서는 **단위가 같으면 넣고, 다르면 무엇이 달라서 안 넣었는지 말한다**(§178).
 *
 * ★폰의 순서 문제는 «재는» 것이 아니라 «다시 판정하는» 것으로 푼다★
 * 폼의 단위는 고른 계좌가 정하는데(`scheduled-new.tsx` 의 단위 효과), 마켓 복제는
 * 계좌 목록이 도착한 **뒤에** 자산군을 맞춘다(`preset_asset_class` 효과). 그래서
 * 마운트 때 한 번만 판정하면 그때의 단위는 아직 기본값 `'krw'` 다. 이 모듈은 순수
 * 함수라 화면이 **단위가 바뀔 때마다 다시 부르면** 그 순서에 걸리지 않는다.
 *
 * ★표기를 새로 만들지 않는다★ 단위 이름은 폰이 이미 쓰는 `sizeUnitText` 한 벌이고
 * (해외주식은 `USDT` 가 아니라 `USD($)`), 금액 + 단위 배열은 전략마켓 상세의
 * 「1회 투입」 행(`lib/marketplace.ts`)과 같은 형태다.
 */
import { sizeUnitText } from './sizeUnitText';

/** 폼이 다루는 투입 단위. `percent_balance` 는 폼에 칸이 없다. */
export type FormSizeType = 'usdt' | 'krw' | 'shares';

/**
 * 자산군 → 폼의 투입 단위.
 * ★단일 원본이다★ `scheduled-new.tsx` 의 단위 효과가 이 함수를 부른다. 같은 규칙을
 * 두 곳에 적어 두면 자산군이 늘 때 한쪽만 조용히 갈린다.
 * (호가통화를 따른다 — 원화마켓 코인 `crypto` 는 `krw` 다. 백엔드는 us_stock·spot·
 *  futures 에만 krw 를 거부한다.)
 *
 * ★국내 선물·옵션은 «금액» 이 아니라 «계약 수» 다★ 이 갈래가 폰에 **없었다** —
 * 데스크톱 원본(`alpha-desktop/src/lib/marketplaceSizePrefill.ts`)은 이 함수가 생긴
 * 첫 커밋(`7017c0000`)부터 갖고 있었고, 폰으로 옮겨 적을 때 그 한 줄이 빠졌다.
 * 폰이 `kr_futures` 계좌를 **만들지는** 못해도 그 계좌는 폰 목록에 실제로 뜬다
 * (PC 에서 만든다 · `GET /api/instances` 한 벌 · `assetClassLabel.ts:25` 가 같은
 * 사실을 적어 뒀다). 그 계좌로 예약매매를 등록하면 ::
 *   · 1회 투입금 칸 옆이 **「USDT」** 로 찍혔다 — 국내 선물 계약 수에 코인
 *     스테이블코인 단위가 붙는다. PC 는 같은 칸에 「계약」을 찍는다(`dcaSizeUnit`).
 *   · `entry_size_type:'usdt'` 로 등록돼 엔진이 그 값을 **금액으로** 나눈다
 *     (`scheduled_strategy_engine.py:1653` `qty = size_value / current_price` ·
 *      `shares` 갈래는 `qty = size_value` 다). 2 를 넣은 고객은 「2계약」이 아니라
 *     「2원어치」가 되고, `_STOCK_LIKE` 정수 내림에서 0 이 돼 「계산된 주문 수량이
 *     0.0057 로 1주에 못 미쳐 0주가 됩니다」라는 **계약과 무관한 사유**를 읽는다.
 * 폰의 차수 물타기 고지(`dcaPlan.ts:16`)는 이미 `shares` 를 「금액이 아니므로 총액을
 * 적지 않는다」로 다루고 있었다 — 받을 준비가 된 값이 여기서만 안 나왔다.
 */
export function sizeTypeForAsset(assetClass?: string | null): FormSizeType {
  const ac = (assetClass || '').toLowerCase();
  if (ac === 'kr_futures' || ac === 'kr_options') return 'shares';
  return ac === 'stock' || ac === 'crypto' ? 'krw' : 'usdt';
}

/**
 * 예약매매 등록 폼이 ‹진입 사이즈› 칸에 **미리 채워 두는 값**.
 *
 * ★왜 필요한가 — 폼은 자산군을 0번 보고 `'100000'` 하나만 채웠다★
 * `scheduled-new.tsx` 는 단위만 자산군에 맞추고(`sizeTypeForAsset`) 숫자는
 * `DEFAULT_ENTRY_SIZE = '100000'` 고정이었다. 그래서 **해외주식·글로벌·국내 파생
 * 계좌로 폼을 연 고객**은 아무것도 안 쳤는데도 ::
 *   · 해외주식 「USD($)」 × `100000` ⇒ ★$100,000(≈1.4억원)★
 *   · 글로벌 현물·선물 「USDT」 × `100000` ⇒ ★100,000 USDT★
 *   · 국내 선물·옵션 「계약」 × `100000` ⇒ ★100,000계약★
 *     (KOSPI200 선물 승수 25만원 — `dcaPreviewText` 가 같은 사실을 적어 뒀다)
 * 를 읽었다. 계좌를 **바꾸는** 회는 앞 회차가 비우게 했지만
 * (`phoneScheduledAssetSwitch`), 그 계좌로 **처음 연** 회는 «바뀐 것» 이 아니라
 * 한 칸도 안 비웠다.
 *
 * ★지어낸 숫자 0개(§178)★ 세 값은 **이 폼이 제 입으로 이미 권하는 예시 그대로**다 —
 * ‹진입 사이즈› placeholder 가 `krw ? '예: 100000' : shares ? '예: 1' : '예: 50'`
 * 이다(`scheduled-new.tsx` 사이즈 칸). 즉 폼의 **예시와 프리필이 서로 어긋나** 있었고,
 * 여기서는 예시 쪽으로 맞춘다. 데스크톱의 같은 폼도 같은 세 값이다
 * (`alpha-desktop/src/lib/scheduledAssetSwitch.ts scheduledFormSizeValue`).
 *
 * ★단위에서 끌어낸다 — 자산군 이름으로 고르지 않는다★ 숫자의 뜻을 정하는 것은
 * 자산군이 아니라 바로 위 `sizeTypeForAsset` 이다. 그 표가 바뀔 때(코인이 `usdt`
 * 에서 `krw` 로 바로잡혔듯) 한쪽만 조용히 갈리는 일이 구조적으로 안 생긴다.
 */
export function scheduledFormSizeValue(assetClass?: string | null): string {
  switch (sizeTypeForAsset(assetClass)) {
    case 'shares': return '1';
    case 'krw': return '100000';
    default: return '50';
  }
}

export interface MarketplaceSizePrefillInput {
  /** 템플릿이 저장될 때의 투입 단위(`entry_size_type`). 레거시 행은 비어 있을 수 있다. */
  templateSizeType?: string | null;
  /** 템플릿의 자산군. 위 칸이 비었을 때 여기서 단위를 유도한다. */
  templateAssetClass?: string | null;
  templateSizeValue?: number | string | null;
  /** 지금 고른 계좌가 정하는 폼의 투입 단위. */
  formSizeType: FormSizeType;
  /** 지금 고른 계좌의 자산군 — 단위 이름(USD/USDT)이 갈린다. */
  formAssetClass?: string | null;
}

export interface MarketplaceSizePrefillResult {
  /** 폼에 넣을 값. `null` 이면 **넣지 않는다**(폼에 있던 값을 그대로 둔다). */
  value: string | null;
  /** 왜 안 넣었는지. 넣었으면 `null` — 그때는 아무 말도 하지 않는다. */
  note: string | null;
}

const NOT_APPLIED: MarketplaceSizePrefillResult = { value: null, note: null };

const FORM_SIZE_TYPES: FormSizeType[] = ['krw', 'usdt', 'shares'];

export function marketplaceSizePrefill(
  input: MarketplaceSizePrefillInput,
): MarketplaceSizePrefillResult {
  const raw = input.templateSizeValue;
  const n = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
  // 옮길 값이 없으면 아무 말도 하지 않는다 — 없는 것을 '못 옮겼다' 고 하면 거짓이다.
  if (!Number.isFinite(n) || n <= 0) return NOT_APPLIED;

  const st = (input.templateSizeType || '').toLowerCase();

  // ★잔고 비율은 폼에 칸이 없다★ 숫자만 옮기면 '잔고 10%' 가 '10원' 이 된다.
  if (st === 'percent_balance') {
    return {
      value: null,
      note: `마켓 설정의 1회 투입은 잔고 ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}% 인데 이 폼에는 비율 칸이 없어 넣지 않았습니다 — 금액으로 직접 입력하세요.`,
    };
  }

  // 단위를 못 정하면 넣지 않는다. `entry_size_type` 이 비어 있어도(레거시 행은
  // nullable 이다) 자산군이 있으면 거기서 유도한다 — 등록 시 폼이 자산군으로
  // 단위를 정하는 것과 같은 규칙이다.
  const known = (FORM_SIZE_TYPES as string[]).includes(st);
  const templateType: FormSizeType | null = known
    ? (st as FormSizeType)
    : input.templateAssetClass
      ? sizeTypeForAsset(input.templateAssetClass)
      : null;
  if (!templateType) {
    return {
      value: null,
      note: '마켓 설정의 1회 투입금이 어느 단위로 저장된 것인지 알 수 없어 넣지 않았습니다 — 직접 입력하세요.',
    };
  }

  if (templateType === input.formSizeType) return { value: String(n), note: null };

  const from = `${n.toLocaleString()} ${sizeUnitText(templateType, input.templateAssetClass)}`;
  const to = sizeUnitText(input.formSizeType, input.formAssetClass);
  return {
    value: null,
    note: `마켓 설정의 1회 투입금 ${from} 은 지금 고른 계좌의 단위(${to})와 달라 넣지 않았습니다 — 이 계좌 기준으로 직접 입력하세요.`,
  };
}

/**
 * 복제 결과 카드의 **«옮기지 못한 설정» 목록**에 실을 짧은 한 줄.
 * 넣었으면 `null`(할 말이 없다), 옮길 값이 아예 없어도 `null`(없는 것을
 * '못 옮겼다' 고 하면 거짓이다).
 *
 * ★왜 폼 안 사유로 부족한가★ 사유는 진입 사이즈 칸 **아래**에 `dcaGateNote` 상자로
 * 붙는데 폰 가로폭에서 3~4줄로 접힌다 — 복제 직후 고객의 눈은 결과 카드에 있다.
 * 그 카드가 「옮기지 못한 설정」을 이미 말하면서 투입금만 빼면 **적용 안 된 칸이
 * 있는데 말하지 않는 것**이다(§178).
 * PC 는 같은 자리를 토스트에서 `marketplaceSizePrefillShort` 로 닫았다
 * (`alpha-desktop/src/lib/marketplaceSizePrefill.ts`).
 *
 * ★판정을 두 벌로 만들지 않는다★ 폼과 **같은 입력**으로 위 함수를 부르고 결과만 줄인다.
 * 문구 꼴은 `marketplacePrefill.ts` 의 다른 항목과 같다(`이름 — 사유`).
 */
export function marketplaceSizePrefillShort(
  input: MarketplaceSizePrefillInput,
): string | null {
  const r = marketplaceSizePrefill(input);
  if (r.value !== null || r.note === null) return null;
  return '1회 투입금 — 폼에서 사유를 확인하고 직접 입력하세요';
}
