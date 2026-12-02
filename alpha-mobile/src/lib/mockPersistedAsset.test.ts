/**
 * mockPersistedAsset(폰) — 멎은 모의투자 계좌의 «마지막으로 잰» 평가금액을 읽는 판정.
 *
 * 고객 쪽 사실: [정지] 한 모의 계좌의 카드는 종전에 「평가 0」 이었다(store 가
 * 스냅샷이 없으면 `asset` 을 0 으로 접는다). 서버는 그 값을
 * `config['mock_state'].snapshots` 로 이미 보내고 있었다 — 이 시험은 «읽되, 지금
 * 값이라고 말하지 않는다» 를 못질한다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';
import {
  mockPersistedAsset,
  mockCardAsset,
  mockAssetAsOfText,
  mockPersistedAssetNote,
} from './mockPersistedAsset';

const snap = (over: Record<string, unknown> = {}) => ({
  ts: '2026-09-17T06:30:00+00:00',
  total_asset: 10_450_000,
  balance: 4_450_000,
  stock_value: 6_000_000,
  pnl: 450_000,
  realized_pnl: 0,
  partial: false,
  ...over,
});

const row = (over: Record<string, unknown> = {}) => ({
  is_mock: true,
  asset_class: 'stock',
  config: { mock_state: { snapshots: [snap()] } },
  ...over,
});

describe('mockPersistedAsset — 읽는가', () => {
  it('멎은 국내주식 모의 계좌의 마지막 봉을 금액+시각 한 벌로 읽는다', () => {
    expect(mockPersistedAsset(row())).toEqual({
      totalAsset: 10_450_000,
      asOf: '2026-09-17T06:30:00+00:00',
    });
  });

  it('봉이 여럿이면 가장 나중 것을 읽는다', () => {
    const r = row({
      config: {
        mock_state: {
          snapshots: [
            snap({ ts: '2026-09-15T01:00:00+00:00', total_asset: 9_000_000 }),
            snap({ ts: '2026-09-17T06:30:00+00:00', total_asset: 10_450_000 }),
          ],
        },
      },
    });
    expect(mockPersistedAsset(r)?.totalAsset).toBe(10_450_000);
  });

  it('마지막 봉이 칸을 흘렸으면 그 앞의 온전한 봉으로 물러난다', () => {
    const r = row({
      config: {
        mock_state: {
          snapshots: [
            snap({ ts: '2026-09-15T01:00:00+00:00', total_asset: 9_000_000 }),
            snap({ ts: null }),
          ],
        },
      },
    });
    expect(mockPersistedAsset(r)?.totalAsset).toBe(9_000_000);
  });

  it('0원도 «잰 값» 이다 — 버리지 않는다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ total_asset: 0 })] } } });
    expect(mockPersistedAsset(r)?.totalAsset).toBe(0);
  });

  // ★코인 모의도 원화 계좌다(2026-09-18 · 백엔드 소스로 셌다)★
  //   `PaperCryptoBroker` 는 `MockBroker` 하위라 `dump_state` 를 그대로 물려받고,
  //   서버의 영속화 갈래는 `hasattr(broker,'dump_state')` 하나만 본다 — 즉 코인 모의
  //   계좌에도 `mock_state.snapshots` 가 **실제로 실려 온다.** 그 값의 통화는
  //   `MARKETS['crypto']`(원화마켓 · `currency` 키 없음 → `DEFAULT_CURRENCY='KRW'`)라
  //   화면의 원화 칸과 같다. 종전에는 그 값을 받아 놓고 버렸다.
  it('멎은 코인 모의 계좌도 읽는다 — 원화마켓이라 같은 칸이다', () => {
    expect(mockPersistedAsset(row({ asset_class: 'crypto' }))).toEqual({
      totalAsset: 10_450_000,
      asOf: '2026-09-17T06:30:00+00:00',
    });
  });
});

describe('mockPersistedAsset — 안 읽는 자리(§178)', () => {
  it('실계좌는 0곳이다 — 이 장부는 모의 계좌에만 있다', () => {
    expect(mockPersistedAsset(row({ is_mock: false }))).toBeNull();
  });

  // ★달러 자산군은 «올 값도 없다»★ `KisOverseasBroker`·`AlpacaBroker`·CCXT 어댑터에는
  //   `dump_state` 가 없어 서버가 `mock_state` 를 아예 안 쓴다(백엔드 전수 grep — 정의는
  //   `MockBroker`·`KiwoomBridgeBroker` 둘뿐). 설령 실려 오더라도 원화 숫자라 달러 칸에
  //   섞이면 안 된다. 자산군을 모르는 행도 원화로 단정하지 않는다.
  it('원화가 아닌 자산군·모르는 자산군은 안 읽는다 — 달러 칸에 원화가 섞인다', () => {
    for (const ac of ['us_stock', 'spot', 'futures', 'kr_futures', '', undefined]) {
      expect(mockPersistedAsset(row({ asset_class: ac }))).toBeNull();
    }
  });

  it('시각이 없으면 금액도 버린다 — 언제 잰 값인지 모르는 숫자는 안 세운다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ ts: '  ' })] } } });
    expect(mockPersistedAsset(r)).toBeNull();
  });

  it('금액이 수가 아니면 버린다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ total_asset: null })] } } });
    expect(mockPersistedAsset(r)).toBeNull();
  });

  it('반쪽 평가(partial)는 건너뛴다 — 빠진 종목이 줄어든 잔고로 읽힌다', () => {
    const r = row({ config: { mock_state: { snapshots: [snap({ partial: true })] } } });
    expect(mockPersistedAsset(r)).toBeNull();
  });

  it('되돌린 계좌는 서버가 `mock_state` 를 지운다 — 그러면 읽을 것이 없다', () => {
    expect(mockPersistedAsset(row({ config: {} }))).toBeNull();
    expect(mockPersistedAsset(row({ config: null }))).toBeNull();
    expect(mockPersistedAsset(row({ config: { mock_state: { snapshots: [] } } }))).toBeNull();
  });
});

describe('mockCardAsset — 이미 아는 값을 덮지 않는다', () => {
  it('한 번도 못 받았고 금액도 0 이면 옛 봉을 세운다', () => {
    expect(mockCardAsset(row(), { asset: 0, lastSyncAt: 0 })?.totalAsset).toBe(10_450_000);
  });

  it('이번 세션에 스냅샷을 받은 계좌는 그대로 둔다 — 그쪽이 더 최신이다', () => {
    expect(mockCardAsset(row(), { asset: 0, lastSyncAt: 1_760_000_000 })).toBeNull();
  });

  it('이미 0 아닌 금액을 쥐고 있으면 덮지 않는다 — 화면이 뒤로 가면 안 된다', () => {
    expect(mockCardAsset(row(), { asset: 12_000_000, lastSyncAt: 0 })).toBeNull();
  });

  it('안 넘어온 칸은 «모름» 이지 «받았다» 가 아니다 — 세운다', () => {
    expect(mockCardAsset(row(), {})?.totalAsset).toBe(10_450_000);
  });
});

describe('mockPersistedAssetNote — 지금 값이라고 말하지 않는다', () => {
  it('언제 잰 값인지와 고객이 할 일([시작])을 같이 말한다', () => {
    const note = mockPersistedAssetNote('2026-09-17T06:30:00+00:00');
    expect(note).toContain('마지막으로 잰 평가금액');
    expect(note).toContain('지금 값이 아닙니다');
    expect(note).toContain('[시작]');
  });

  it('«당겨서 새로고침» 이라고 하지 않는다 — 멎은 계좌는 동기화 대상이 아니다', () => {
    const note = mockPersistedAssetNote('2026-09-17T06:30:00+00:00');
    expect(note).not.toContain('새로고침');
    expect(note).not.toContain('동기화');
  });

  it('못 읽는 시각은 지어내지 않고 원문 그대로 둔다', () => {
    expect(mockAssetAsOfText('언제인지모름')).toBe('언제인지모름');
  });
});

describe('mockAssetAsOfText — 그 시각은 KST 다 (기기 시간대가 아니다)', () => {
  // ★지어낸 문제가 아니다 — 이 결함이 실제로 났다(2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
  //   종전 글자는 `new Date(asOf).getHours()` 라 **기기 시간대**였고 시간대 표기가
  //   0글자였다. 이 봉은 서버가 `datetime.now(timezone.utc)` 로 찍는다 — 즉 UTC 다.
  it('UTC 06:30 은 15:30 KST 로, 시간대까지 적어서 적는다', () => {
    expect(mockAssetAsOfText('2026-09-17T06:30:00+00:00')).toBe('26/09/17 15:30 KST');
  });

  it('시간대가 안 붙은 값도 UTC 로 읽는다 — 기기 로컬로 오해하면 9시간 어긋난다', () => {
    expect(mockAssetAsOfText('2026-09-17T06:30:00')).toBe('26/09/17 15:30 KST');
  });

  it('해(年)를 적는다 — 멎은 모의 계좌는 해를 넘겨 그대로 있을 수 있다', () => {
    expect(mockAssetAsOfText('2025-12-31T16:00:00+00:00')).toBe('26/01/01 01:00 KST');
  });

  it('고객이 읽는 한 줄에 그 시간대가 그대로 실린다', () => {
    const note = mockPersistedAssetNote('2026-09-17T06:30:00+00:00');
    expect(note).toContain('26/09/17 15:30 KST');
  });

  it('PC 와 같은 글자다 — 같은 계좌를 두 앱으로 보는 고객이 다른 시각을 읽지 않는다', () => {
    // PC `alpha-desktop/src/lib/mockPersistedAsset.ts` 도 같은 한 벌을 부른다.
    const src = readFileSync(join(__dirname, 'mockPersistedAsset.ts'), 'utf-8');
    expect(src).toContain("import { kstStampLabel } from './kstLabel'");
    // 설명 글이 규칙을 떨어뜨리지 않게 주석을 벗기고 본다(머리말이 옛 산술을 인용한다).
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toContain('getHours()');
    expect(code).not.toContain('getMonth()');
  });
});
