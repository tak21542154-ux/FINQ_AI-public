/**
 * assetSupportMatrix(폰) — 표가 **다른 파일의 판정과 어긋나지 않는지** 못박는다.
 *
 * 이 표는 판정을 새로 짓지 않기로 했다(모의 칸 = `paperModeInfo`). 그 약속이 깨지면
 * 고객은 같은 앱에서 서로 다른 두 말을 듣게 된다 — 그래서 값이 아니라 **일치**를 잰다.
 */
import { describe, it, expect } from 'vitest';
import {
  assetSupportMatrix,
  delayedQuoteSummary,
  liveWarningLines,
  quoteColumnNotice,
  withQuoteSources,
} from './assetSupportMatrix';
import { paperModeInfo } from './paperMode';
import { ASSET_CLASS_NAMES } from './assetClassLabel';
import type { AssetClass, QuoteSourceRow } from '../api/client';

/** 폰 「인스턴스 추가」의 탭 목록(app/instance-add.tsx 의 ASSET_TABS 와 같은 순서). */
const PHONE_TABS: AssetClass[] = ['stock', 'us_stock', 'crypto', 'spot', 'futures'];

describe('assetSupportMatrix — 줄 만들기', () => {
  it('국내주식은 연결 방식마다 한 줄이다(모의도 실전도 다른 곳으로 간다)', () => {
    const rows = assetSupportMatrix(['stock']);
    expect(rows.map((r) => r.id)).toEqual(['stock:ocx', 'stock:openapi']);
    expect(rows[0].label).toBe('국내주식 · HTS 로그인');
    expect(rows[1].label).toBe('국내주식 · 앱키(OpenAPI)');
  });

  it('연결 방식이 갈리지 않는 자산군은 한 줄이고 이름만 적는다', () => {
    const rows = assetSupportMatrix(['crypto', 'futures']);
    expect(rows.map((r) => r.label)).toEqual([
      ASSET_CLASS_NAMES.crypto,
      ASSET_CLASS_NAMES.futures,
    ]);
  });

  it('탭 순서를 그대로 지킨다', () => {
    const rows = assetSupportMatrix(PHONE_TABS);
    expect(rows.map((r) => r.assetClass)).toEqual([
      'stock',
      'stock',
      'us_stock',
      'crypto',
      'spot',
      'futures',
    ]);
  });

  it('모르는 자산군은 줄을 만들지 않는다 — 빈칸을 지어내지 않는다(§178)', () => {
    expect(assetSupportMatrix(['bond' as AssetClass])).toEqual([]);
  });
});

describe('assetSupportMatrix — 모의 칸은 paperModeInfo 와 한 벌이다', () => {
  it('모든 줄의 모의 칸이 paperModeInfo().kind 를 따른다', () => {
    for (const row of assetSupportMatrix(PHONE_TABS)) {
      const conn = row.id.endsWith(':ocx')
        ? 'ocx'
        : row.id.endsWith(':openapi')
          ? 'openapi'
          : undefined;
      const info = paperModeInfo(row.assetClass, conn);
      expect(info).not.toBeNull();
      // 테스트넷만 'limited' 다 — 나머지 두 갈래는 그냥 된다.
      expect(row.paper.state).toBe(info!.kind === 'exchange-testnet' ? 'limited' : 'ok');
      expect(row.paper.text.length).toBeGreaterThan(0);
    }
  });

  it('HTS 로그인의 모의는 브리지가 아니라 내장 가상체결이다', () => {
    const [ocx] = assetSupportMatrix(['stock']);
    expect(ocx.paper.text).toContain('핀큐AI 안에서 가상 체결');
  });
});

describe('assetSupportMatrix — 실전 칸(2026-09-07 백엔드 실측)', () => {
  it('국내주식 HTS 는 내 PC 의 브리지를 거친다', () => {
    const [ocx, openapi] = assetSupportMatrix(['stock']);
    expect(ocx.live.state).toBe('limited');
    expect(ocx.live.text).toContain('PC 가 켜져 있어야');
    expect(openapi.live.state).toBe('ok');
  });

  it('그 밖의 자산군은 핀큐AI 서버가 전송한다', () => {
    for (const row of assetSupportMatrix(['us_stock', 'crypto', 'spot', 'futures'])) {
      expect(row.live.state).toBe('ok');
      expect(row.live.text).toContain('핀큐AI 서버가 전송');
    }
  });

  it('없는 지원을 주장하지 않는다 — 폰 탭에는 주문이 막힌 자산군이 없다', () => {
    expect(assetSupportMatrix(PHONE_TABS).some((r) => r.live.state === 'no')).toBe(false);
  });
});

describe('liveWarningLines', () => {
  it('폰 탭에서는 브리지 한 줄만 말한다', () => {
    const lines = liveWarningLines(assetSupportMatrix(PHONE_TABS));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('국내주식 · HTS 로그인');
    expect(lines[0]).toContain('PC 가 꺼져 있으면');
  });

  it('경고할 것이 없으면 아무 말도 하지 않는다', () => {
    expect(liveWarningLines(assetSupportMatrix(['crypto', 'spot']))).toEqual([]);
  });

  it('주문이 막힌 줄이 생기면 그것부터 말한다', () => {
    const rows = assetSupportMatrix(PHONE_TABS).map((r, i) =>
      i === 2 ? { ...r, live: { state: 'no' as const, text: '전송되지 않습니다' } } : r,
    );
    const lines = liveWarningLines(rows);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('실전 주문이 전송되지 않습니다');
    expect(lines[1]).toContain('브리지');
  });
});

describe('withQuoteSources — 시세 칸(ⓐ-3⁗)', () => {
  const src = (
    asset_class: string,
    state: QuoteSourceRow['state'],
    text: string,
  ): QuoteSourceRow => ({
    asset_class,
    state,
    text,
    source: 'x',
    needs_server_key: false,
    server_key_configured: true,
  });

  it('서버가 답한 자산군에만 칸이 생긴다', () => {
    const rows = withQuoteSources(assetSupportMatrix(PHONE_TABS), [
      src('stock', 'delayed', '전일 종가(일봉)'),
      src('crypto', 'realtime', '업비트 실시간'),
    ]);
    for (const r of rows) {
      if (r.assetClass === 'stock') expect(r.quote?.text).toBe('전일 종가(일봉)');
      else if (r.assetClass === 'crypto') expect(r.quote?.text).toBe('업비트 실시간');
      else expect(r.quote).toBeUndefined();
    }
  });

  it('국내주식 두 줄(HTS·앱키)은 같은 시세를 쓴다 — 조달처가 자산군으로 갈린다', () => {
    const rows = withQuoteSources(assetSupportMatrix(['stock']), [
      src('stock', 'delayed', '전일 종가(일봉)'),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.quote?.state === 'no')).toBe(true);
  });

  it('실시간성이 칸 색으로 그대로 옮겨진다', () => {
    const rows = withQuoteSources(assetSupportMatrix(['crypto', 'us_stock', 'stock']), [
      src('crypto', 'realtime', 'a'),
      src('us_stock', 'near', 'b'),
      src('stock', 'delayed', 'c'),
    ]);
    const by = (ac: string) => rows.find((r) => r.assetClass === ac)!.quote!.state;
    expect(by('crypto')).toBe('ok');
    expect(by('us_stock')).toBe('limited');
    expect(by('stock')).toBe('no');
  });

  it('★§178★ 서버를 못 부르면(null) 어느 줄에도 칸을 만들지 않는다', () => {
    const base = assetSupportMatrix(PHONE_TABS);
    for (const rows of [withQuoteSources(base, null), withQuoteSources(base, [])]) {
      expect(rows.every((r) => r.quote === undefined)).toBe(true);
      expect(rows).toHaveLength(base.length);
    }
  });

  it('★§178★ 모르는 실시간성이 오면 색을 지어내지 않고 칸을 만들지 않는다', () => {
    const bad = { ...src('crypto', 'realtime', 'a'), state: 'weird' } as unknown as QuoteSourceRow;
    const rows = withQuoteSources(assetSupportMatrix(['crypto']), [bad]);
    expect(rows[0].quote).toBeUndefined();
  });

  it('모의·실전 칸은 서버 응답에 흔들리지 않는다 — 판정을 두 벌로 만들지 않는다', () => {
    const base = assetSupportMatrix(PHONE_TABS);
    const rows = withQuoteSources(base, [src('stock', 'delayed', 'c')]);
    rows.forEach((r, i) => {
      expect(r.paper).toEqual(base[i].paper);
      expect(r.live).toEqual(base[i].live);
      expect(r.id).toBe(base[i].id);
    });
  });
});

describe('delayedQuoteSummary', () => {
  it('실시간이 아닌 줄만 이름으로 말한다', () => {
    const rows = withQuoteSources(assetSupportMatrix(['stock', 'crypto']), [
      {
        asset_class: 'stock',
        state: 'delayed',
        text: 'c',
        source: 'fdr_daily',
        needs_server_key: true,
        server_key_configured: false,
      },
      {
        asset_class: 'crypto',
        state: 'realtime',
        text: 'a',
        source: 'upbit',
        needs_server_key: false,
        server_key_configured: true,
      },
    ]);
    const line = delayedQuoteSummary(rows);
    expect(line).toContain('국내주식 · HTS 로그인');
    expect(line).toContain('국내주식 · 앱키(OpenAPI)');
    expect(line).not.toContain('코인');
    expect(line).toContain('전략 판단과 모의 체결이 그 값을 씁니다');
  });

  it('지연된 줄이 없으면 아무 말도 하지 않는다', () => {
    expect(delayedQuoteSummary(assetSupportMatrix(PHONE_TABS))).toBeNull();
  });
});

describe('quoteColumnNotice — 「시세」 칸이 없는 이유 (BACKLOG ①ᶜ′ · 폰)', () => {
  const realtimeRows = () =>
    withQuoteSources(assetSupportMatrix(PHONE_TABS), [
      {
        asset_class: 'stock',
        state: 'realtime',
        text: 'KIS 실시간',
        source: 'kis_rest',
        needs_server_key: true,
        server_key_configured: true,
      },
    ]);

  it('표를 아직 안 펼쳤으면 아무 말도 하지 않는다', () => {
    expect(quoteColumnNotice('idle', assetSupportMatrix(PHONE_TABS))).toBeNull();
  });

  it('서버를 못 불렀으면 조용히 넘어가지 않고, 모른다고 말한다', () => {
    const n = quoteColumnNotice('failed', withQuoteSources(assetSupportMatrix(PHONE_TABS), null));
    expect(n).toBeTruthy();
    expect(n!.tone).toBe('warn');
    expect(n!.text).toContain('불러오지 못했습니다');
    expect(n!.retry).toBe(true);
  });

  it('실패해도 값을 지어내지 않는다 — 「실시간」·「지연」 이라 단정하지 않는다', () => {
    const n = quoteColumnNotice('failed', withQuoteSources(assetSupportMatrix(PHONE_TABS), null))!;
    expect(n.text).not.toMatch(/실시간입니다|지연됩니다|전일 종가로 돕니다/);
  });

  it('물어보는 중에는 기다리라고만 하고 다시 시도를 권하지 않는다', () => {
    const n = quoteColumnNotice('loading', assetSupportMatrix(PHONE_TABS))!;
    expect(n.tone).toBe('info');
    expect(n.retry).toBe(false);
  });

  it('칸이 그려졌으면 덧붙이지 않는다 — 표가 스스로 말한다', () => {
    expect(quoteColumnNotice('ok', realtimeRows())).toBeNull();
  });

  it('서버가 답했지만 아는 자산군이 하나도 없으면 그 사실을 적는다', () => {
    const n = quoteColumnNotice(
      'ok',
      withQuoteSources(assetSupportMatrix(PHONE_TABS), [
        {
          asset_class: 'no_such_asset' as AssetClass,
          state: 'realtime',
          text: 'x',
          source: 'x',
          needs_server_key: false,
          server_key_configured: true,
        },
      ]),
    );
    expect(n).toBeTruthy();
    expect(n!.retry).toBe(true);
  });

  it('PC 와 같은 말을 한다 — 실패 문구가 기기마다 갈리지 않는다', () => {
    const n = quoteColumnNotice('failed', withQuoteSources(assetSupportMatrix(PHONE_TABS), null))!;
    expect(n.text).toContain('모의 체결과 전략 판단이 쓰는 값도 함께 모르는 상태입니다');
  });

  it('안내는 표의 판정을 건드리지 않는다 — 모의·실전 칸은 그대로다', () => {
    const base = assetSupportMatrix(PHONE_TABS);
    quoteColumnNotice('failed', base);
    expect(assetSupportMatrix(PHONE_TABS)).toEqual(base);
  });
});
