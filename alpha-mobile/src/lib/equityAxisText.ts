/**
 * 모의투자 자산곡선(`PaperPerformanceCurve`) y축 눈금에 찍을 문자열 — 폰 사본.
 *
 * ★왜 폰에도 필요한가★ 이 컴포넌트 안에 있던 `fmtKRW()` 는 **원화 전용**이었다.
 * 같은 화면의 요약 타일은 이미 자산군 통화를 따르는 `paperMoney` 로 고쳐져 있는데
 * (`app/paper-performance.tsx`), 곡선에는 `market` 을 넘기지도 않았다. 달러
 * 모의계좌(해외주식·글로벌 현물/선물, 시드 $7,000)에서 PC 와 **똑같이**:
 *
 *  ① 자산이 $10,000 을 넘으면 `n >= 10_000` 갈래에 걸려 `$10,500` 이 **`1만`**
 *     으로 찍힌다 — 금액도 통화도 틀렸다.
 *  ② 그 갈래는 위·아래 눈금($10,479 / $10,521)을 **전부 같은 `1만`** 으로 뭉갠다.
 *     축이 「변동 없음」이라고 말하는데 선은 올라가 있다(§178).
 *  ③ $10,000 미만이면 단위가 아예 안 붙어 `6,998` 로 나온다 — 원화로 읽힌다.
 *
 * ★데스크톱 사본과 갈라지면 안 된다★ `alpha-desktop/src/lib/equityAxisText.ts`.
 * RN 은 데스크톱 소스를 import 할 수 없어 두 벌이다.
 * `scripts/check_qty_text_parity.py` 가 세 함수를 모두 대조한다.
 */
export type EquityAxisCurrency = 'KRW' | 'USD';

/** 이웃 눈금과 `gap` 만큼 떨어져 있을 때, `unit` 단위에서 필요한 소수 자릿수(0~2). */
function decimalsFor(gap: number, unit: number): number {
  const g = Math.abs(gap) / unit;
  if (!Number.isFinite(g) || g >= 1) return 0;
  if (g >= 0.1) return 1;
  return 2;
}

/** 0 쪽으로 절사해 `decimals` 자리까지 남긴 문자열(천단위 콤마 포함). */
function truncText(abs: number, unit: number, decimals: number): string {
  const scale = 10 ** decimals;
  const scaled = Math.trunc((abs * scale) / unit);
  const whole = Math.trunc(scaled / scale);
  if (decimals === 0) return whole.toLocaleString('en-US');
  const frac = Math.abs(scaled) - Math.abs(whole) * scale;
  return `${whole.toLocaleString('en-US')}.${String(frac).padStart(decimals, '0')}`;
}

export function equityAxisText(value: number, gap: number, currency: EquityAxisCurrency): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (currency === 'USD') {
    // 달러는 축약 단위가 없다. 자릿수만 눈금 간격에 맞춘다($7,014 / $6,998.45).
    return `${sign}$${truncText(abs, 1, decimalsFor(gap, 1))}`;
  }
  if (abs >= 100_000_000) return `${sign}${truncText(abs, 100_000_000, Math.max(decimalsFor(gap, 100_000_000), 2))}억`;
  if (abs >= 10_000) return `${sign}${truncText(abs, 10_000, decimalsFor(gap, 10_000))}만`;
  return `${sign}${truncText(abs, 1, decimalsFor(gap, 1))}원`;
}
