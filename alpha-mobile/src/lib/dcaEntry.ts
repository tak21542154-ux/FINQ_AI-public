// 폰 예약매매 폼의 **차수 물타기 두 칸**(하락 트리거·차수 배수)이 실제로 등록되는
// 값인지 판정한다 (2026-09-20)
//
// ★같은 폼의 절반익절·보유선 칸과 같은 계열이다★ 짝은 `halfSellEntry.ts`·
// `holdLineEntry.ts`·`autoHoldEntry.ts` 다. 판정 모양은 같지만 **한계값도 다르고
// 잘못 적었을 때 벌어지는 일도 다르다** — 여기는 «조용히 다른 값으로 등록되는» 갈래가
// 없고(폼의 `|| 0`·`|| 1` 이 그 자리를 이미 메운다) **서버 422 로 등록 자체가 막히는**
// 갈래만 남는다. 그래서 문구를 공유하지 않고 이 파일에 따로 적는다.
//
// ★폰 전용이다★ PC 폼(`alpha-desktop/src/components/trading/StrategyForm.tsx`)은 두 값을
// `Math.min` 으로 **다듬어서** 싣는다 — 그쪽에는 이 결함이 없다. 폰만
// `dca_drop_pct: dcaEnabled ? Number(dcaDropPct) || 0 : 0` ·
// `dca_multiplier: dcaEnabled ? Number(dcaMultiplier) || 1 : 1`
// (`app/scheduled-new.tsx:771~772`) 로 입력칸 문자열을 그대로 보낸다.
// 그래서 `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다(짝이 없다).
//
// 근거(2026-09-20 코드 실측):
//  - 백엔드 Create 는 `dca_drop_pct: float = Field(default=0.0, ge=0, le=50)` ·
//    `dca_multiplier: float = Field(default=1.0, ge=1, le=10)`
//    (`app/api/routes/scheduled_strategy.py:111~112`) — 그 밖은 **422** 다.
//  - 폰 `onSubmit` 의 입력 검사에는 이 두 칸이 **없다**(절반익절·보유선·자동보유선·
//    마감시각만 본다). 즉 하락 트리거에 60 을, 차수 배수에 20 을 적으면 서버까지
//    다녀온 뒤에야 서버 원문이 담긴 '등록 실패' 알림을 본다.
//  - 두 칸은 **미리 채워질 수도 있다** — `applyFields` 가 `dcaDropPct`·`dcaMultiplier`
//    를 그대로 `setState` 한다(`app/scheduled-new.tsx:397~398`). 고객이 직접 안 적은
//    값도 이 자리를 지난다.
//  - 하락 트리거 입력칸 **왼쪽의 `-` 는 화면 표시다**(`:1389` 의 `Text`). 고객이 부호를
//    같이 적으면 `Number('-5') === -5` 가 그대로 실려 `ge=0` 에 걸린다.
//
// ★빈칸·숫자아님은 여기서 말하지 않는다★ 폼이 `|| 0`·`|| 1` 로 **기본값을 싣고**
// 서버가 그것을 받는다. 하락 트리거가 0 이 되는 갈래는 `dcaDropGateNote` 가 이미
// 「2차 이후를 안 산다」고 같은 화면에서 말한다 — 두 상자가 같은 말을 하면 흐려진다.
// ★이 파일은 고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 50·10 으로 깎아 보내지
// 않는다 — 화면과 다른 전략이 등록되는 것이 애초에 이 계열 결함의 뿌리다.
// ★금액·손익을 한 글자도 말하지 않는다★ 등록되는가 / 무엇이 도는가만 적는다.

/** 백엔드 `Field(ge=0, le=50)` — 하락 트리거. */
export const DCA_DROP_MIN_PCT = 0;
export const DCA_DROP_MAX_PCT = 50;
/** 백엔드 `Field(ge=1, le=10)` — 차수 배수. */
export const DCA_MULTIPLIER_MIN = 1;
export const DCA_MULTIPLIER_MAX = 10;

export type DcaEntryKind =
  /** 토글이 꺼져 있다 — 두 칸을 안 보내고(0·1 고정) 엔진도 물타기를 안 한다(정상). */
  | 'off'
  /** 두 칸 다 실리는 값이 범위 안이다(정상). */
  | 'runs'
  /** 실리는 값이 범위 밖 → 서버가 422 로 거부한다. */
  | 'out_of_range';

export type DcaEntryField = '하락 트리거' | '차수 배수';

export interface DcaEntryInput {
  /** 차수 물타기 토글(`dcaEnabled`). */
  enabled: boolean;
  /** 하락 트리거 %(`dcaDropPct`) — 숫자 입력칸이라 문자열로 들어온다. */
  dropPct: number | string | null | undefined;
  /** 차수 배수(`dcaMultiplier`). */
  multiplier: number | string | null | undefined;
}

export interface DcaEntryVerdict {
  kind: DcaEntryKind;
  /** 이대로 등록해도 화면이 말하는 대로 도는가. */
  ok: boolean;
  /** 문제가 난 칸의 화면 이름. 정상이면 `null`. */
  field: DcaEntryField | null;
  /** 고객에게 보여줄 한 문단. 정상이면 `null`. */
  note: string | null;
}

/**
 * 폼이 **실제로 싣는 값**을 그대로 만든다 — `Number(raw) || fallback`.
 * 빈칸·공백·숫자아님·0 은 전부 `fallback` 이 실리므로 여기서도 그렇게 센다.
 */
function sentValue(raw: number | string | null | undefined, fallback: number): number {
  if (raw === null || raw === undefined) return fallback;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return n || fallback;
}

interface FieldSpec {
  label: DcaEntryField;
  raw: number | string | null | undefined;
  fallback: number;
  min: number;
  max: number;
  /** 범위 밖일 때 무엇을 하면 되는지. */
  fix: string;
}

/**
 * 차수 물타기 두 칸이 등록되는 값인지 판정한다. 화면 순서(하락 트리거 → 차수 배수)로
 * 보고 **처음 걸리는 칸 하나**만 말한다.
 *
 * 토글이 꺼져 있으면 두 칸을 **안 보내므로**(0·1 고정) 무엇이 적혀 있든 정상이다.
 * 최대 차수 칸은 폼이 `Math.min(10, ...)` 으로 다듬어 서버까지 못 가므로 안 본다.
 */
export function dcaEntryVerdict(input: DcaEntryInput): DcaEntryVerdict {
  if (!input.enabled) return { kind: 'off', ok: true, field: null, note: null };

  const specs: FieldSpec[] = [
    {
      label: '하락 트리거',
      raw: input.dropPct,
      fallback: 0,
      min: DCA_DROP_MIN_PCT,
      max: DCA_DROP_MAX_PCT,
      fix: `${DCA_DROP_MAX_PCT} 이하로 낮추세요.`,
    },
    {
      label: '차수 배수',
      raw: input.multiplier,
      fallback: 1,
      min: DCA_MULTIPLIER_MIN,
      max: DCA_MULTIPLIER_MAX,
      fix: `${DCA_MULTIPLIER_MIN}~${DCA_MULTIPLIER_MAX} 안으로 고치세요.`,
    },
  ];

  for (const s of specs) {
    const sent = sentValue(s.raw, s.fallback);
    if (sent >= s.min && sent <= s.max) continue;
    const unit = s.label === '하락 트리거' ? '%' : '배';
    const minusHint =
      s.label === '하락 트리거' && sent < s.min
        ? ' 입력칸 왼쪽의 - 표시는 화면 표시라 부호를 같이 적지 않아도 됩니다.'
        : '';
    return {
      kind: 'out_of_range',
      ok: false,
      field: s.label,
      note:
        `차수 물타기 «${s.label}»는 ${s.min}~${s.max}${unit} 만 등록됩니다 — ` +
        `지금 실리는 값은 ${sent}${unit} 라 [등록]을 누르면 서버가 거절합니다. ` +
        s.fix +
        minusHint,
    };
  }

  return { kind: 'runs', ok: true, field: null, note: null };
}

/** 폼 아래에 그대로 띄울 고지. 정상이면 `null`. */
export function dcaEntryNote(input: DcaEntryInput): string | null {
  return dcaEntryVerdict(input).note;
}

/** 등록을 막아야 하는가 — 막을 때만 `true`. */
export function dcaEntryBlocks(input: DcaEntryInput): boolean {
  return !dcaEntryVerdict(input).ok;
}
