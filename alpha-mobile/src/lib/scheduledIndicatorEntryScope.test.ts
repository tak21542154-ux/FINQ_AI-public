// 폰 지표 진입 조건 × 일봉 없는 계좌 — 서버 400·PC 짝과 **같은 잣대·같은 문장** 인가.
//
// ★문장은 지어낸 것이 아니다★ 아래 기대값은 2026-10-09 에 백엔드
// `scheduled_indicator_no_candles_reason` 을 `.venv` 로 직접 찍어 받은 출력 그대로다
// (네 조건 × `kr_futures`·`kr_options` 여덟 가지를 대조했다). PC 짝 시험
// (`alpha-desktop/src/lib/scheduledIndicatorEntryScope.test.ts`)이 못 박는 문장과
// ★한 글자도 다르지 않아야 한다★ — 갈리면 고객이 PC 와 폰에서 다른 말을 듣는다.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  INDICATOR_CANDLE_ASSET_CLASSES,
  INDICATOR_ENTRY_TYPES,
  indicatorCandlesAvailable,
  isIndicatorEntryType,
  scheduledIndicatorAssetBlockNote,
} from './scheduledIndicatorEntryScope';

/**
 * 소스를 읽어 배선을 센다. 경로는 폰 루트(`alpha-mobile/`) 기준 — 형제 잣대들과 같은 꼴.
 *
 * ★줄끝을 맞춘 뒤 본다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 소스가 CRLF 다
 * (조각 `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ` 가 세어 둔 자리). 맞추지 않으면 여러 줄 토막을 찾는 아래 셈이
 * ★배선과 무관하게★ 빨개진다.
 */
function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

const KR_FUTURES_RSI =
  'RSI 진입 조건은 국내 선물 계좌에서 아직 돌지 않습니다 — 그 계좌는 지표를 계산할 과거 일봉을 받아올 곳이 없어 엔진이 한 번도 판정하지 못하고, 전략은 주문 0건으로 만료까지 「감시중」 에 머뭅니다. 가격이하·가격이상·즉시 진입으로 등록하세요.';

describe('scheduledIndicatorAssetBlockNote — 서버 400 을 누르기 전에 같은 말로 낸다', () => {
  it('국내 선물 × 지표 넷 — 서버 실측 출력과 한 글자도 다르지 않다', () => {
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'rsi_below')).toBe(KR_FUTURES_RSI);
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'macd_cross_up')).toContain(
      'MACD 진입 조건은 국내 선물 계좌에서',
    );
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'ma_cross_up')).toContain(
      '이동평균 진입 조건은 국내 선물 계좌에서',
    );
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'bb_lower')).toContain(
      '볼린저 진입 조건은 국내 선물 계좌에서',
    );
  });

  it('국내 옵션도 같은 꼴이다 — 자산군 이름만 갈린다', () => {
    expect(scheduledIndicatorAssetBlockNote('kr_options', 'rsi_below')).toBe(
      KR_FUTURES_RSI.replace('국내 선물', '국내 옵션'),
    );
  });

  it('★일봉이 오는 다섯 자산군은 막지 않는다★ — 실제로 도는 조합이다', () => {
    for (const ac of INDICATOR_CANDLE_ASSET_CLASSES) {
      for (const t of INDICATOR_ENTRY_TYPES) {
        expect(scheduledIndicatorAssetBlockNote(ac, t)).toBeNull();
      }
    }
  });

  it('★지표가 아닌 조건은 막지 않는다★ — 국내 선물·옵션도 현재가는 온다', () => {
    for (const t of ['price_below', 'price_above', 'market', 'finq_condition']) {
      expect(scheduledIndicatorAssetBlockNote('kr_futures', t)).toBeNull();
      expect(scheduledIndicatorAssetBlockNote('kr_options', t)).toBeNull();
    }
  });

  it('자산군·조건을 못 읽은 회는 지어내 막지 않는다(§178)', () => {
    expect(scheduledIndicatorAssetBlockNote('', 'rsi_below')).toBeNull();
    expect(scheduledIndicatorAssetBlockNote(null, 'rsi_below')).toBeNull();
    expect(scheduledIndicatorAssetBlockNote(undefined, 'rsi_below')).toBeNull();
    expect(scheduledIndicatorAssetBlockNote('kr_futures', '')).toBeNull();
    expect(scheduledIndicatorAssetBlockNote('kr_futures', null)).toBeNull();
    expect(scheduledIndicatorAssetBlockNote('kr_futures', 'unknown_cond')).toBeNull();
  });

  it('대소문자가 섞여 와도 같은 판정이다', () => {
    expect(scheduledIndicatorAssetBlockNote('KR_FUTURES', 'rsi_below')).toContain('RSI 진입 조건은');
    expect(indicatorCandlesAvailable('STOCK')).toBe(true);
  });

  it('두 한 벌의 셈 — 지표 넷 · 일봉 오는 다섯', () => {
    expect([...INDICATOR_ENTRY_TYPES]).toEqual([
      'rsi_below',
      'macd_cross_up',
      'ma_cross_up',
      'bb_lower',
    ]);
    expect([...INDICATOR_CANDLE_ASSET_CLASSES]).toEqual([
      'stock',
      'us_stock',
      'crypto',
      'spot',
      'futures',
    ]);
    expect(isIndicatorEntryType('rsi_below')).toBe(true);
    expect(isIndicatorEntryType('price_below')).toBe(false);
    expect(indicatorCandlesAvailable('kr_futures')).toBe(false);
    expect(indicatorCandlesAvailable('kr_options')).toBe(false);
  });

  it('★PC 짝과 사본이 갈리지 않았다★ — 두 표와 문장 조각을 소스로 대조한다', () => {
    const pc = src('../alpha-desktop/src/lib/scheduledIndicatorEntryScope.ts');
    expect(pc).toContain("['rsi_below', 'macd_cross_up', 'ma_cross_up', 'bb_lower']");
    expect(pc).toContain("['stock', 'us_stock', 'crypto', 'spot', 'futures']");
    expect(pc).toContain('진입 조건은 ${acLabel} 계좌에서 아직 돌지 않습니다 — 그 계좌는 ');
    expect(pc).toContain('가격이하·가격이상·즉시 진입으로 등록하세요.');
  });
});

describe('「예약 매매 등록」 이 그 한 벌을 실제로 부른다 — 소스로 센다', () => {
  const screen = src('app/scheduled-new.tsx');

  it('판정을 한 번 만들고 ⑴ 누르기 전 화면에 ⑵ [등록] 문에 둘 다 쓴다', () => {
    expect(screen).toContain("from '../src/lib/scheduledIndicatorEntryScope'");
    expect(screen).toContain(
      'const indicatorBlockNote = scheduledIndicatorAssetBlockNote(selected?.asset_class, entryType);',
    );
    expect(screen).toContain('{!!indicatorBlockNote && (');
    expect(screen).toContain("Alert.alert('진입 조건 확인', indicatorBlockNote);");
  });

  it('★판정은 좁혀 캐스팅한 상수가 아니라 원값으로 한다★ — `kr_futures` 를 못 읽으면 0픽셀이다', () => {
    expect(screen).not.toContain('scheduledIndicatorAssetBlockNote(assetClass');
  });

  it('덧붙은 줄은 형제들과 같은 상자·줄높이를 쓴다(큰글씨 고객)', () => {
    expect(screen).toContain(
      '<Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {indicatorBlockNote}</Text>',
    );
  });
});
