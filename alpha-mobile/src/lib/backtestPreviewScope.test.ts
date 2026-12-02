import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BACKTEST_UNSUPPORTED_ASSET_CLASSES,
  backtestPreviewAvailable,
  backtestPreviewBlockNote,
} from './backtestPreviewScope';
import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice';
import { finqConditionEntryAvailable } from './finqConditionEntry';
import { backtestAssetOf } from './marketplace';

describe('backtestPreviewAvailable — 일봉 소스가 있는 자산군만 미리보기를 낸다', () => {
  it('국내 선물·국내 옵션은 못 낸다 — 두 소스 다 코드를 못 받는다(실측)', () => {
    // ccxt(binance) 는 `101W9000` 을 모르고, FDR 은 야후로 떨어져 404 를 낸다.
    expect(backtestPreviewAvailable('kr_futures')).toBe(false);
    expect(backtestPreviewAvailable('kr_options')).toBe(false);
  });

  it('나머지 자산군은 그대로 돈다 — 되던 것을 뺏지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(backtestPreviewAvailable(ac)).toBe(true);
    }
  });

  it('모르는 자산군·빈 값은 되는 쪽으로 둔다 — 조건검색식 가드와 기본값이 반대다', () => {
    // 여기서 막으면 멀쩡히 돌아가던 읽기 전용 기능을 근거 없이 뺏는 것이다.
    expect(backtestPreviewAvailable('bond')).toBe(true);
    expect(backtestPreviewAvailable('')).toBe(true);
    expect(backtestPreviewAvailable(undefined)).toBe(true);
  });

  it('막는 목록은 그 둘뿐이다 — 늘리려면 실측이 있어야 한다', () => {
    expect([...BACKTEST_UNSUPPORTED_ASSET_CLASSES]).toEqual(['kr_futures', 'kr_options']);
  });

  it('막은 자산군은 실제로 binance 갈래로 접히던 것들이다 — 가드가 겨냥한 곳이 맞다', () => {
    // `backtestAssetOf` 가 `futures` 로 접어 보내면 엔진 기본 거래소가 binance 다.
    for (const ac of BACKTEST_UNSUPPORTED_ASSET_CLASSES) {
      expect(backtestAssetOf(ac, '101W9000')).toBe('futures');
    }
  });
});

describe('backtestPreviewBlockNote — 종목 탓으로 읽히지 않게 말한다', () => {
  it('낼 수 있는 자산군은 사유가 없다', () => {
    expect(backtestPreviewBlockNote('stock')).toBeNull();
    expect(backtestPreviewBlockNote('futures')).toBeNull();
    expect(backtestPreviewBlockNote(undefined)).toBeNull();
  });

  it("'데이터 부족' 이라고 하지 않는다 — 종목을 바꾸면 될 것처럼 들린다", () => {
    const note = backtestPreviewBlockNote('kr_futures')!;
    expect(note).not.toContain('데이터 부족');
    expect(note).toContain('어떤 종목코드를 넣어도');
    expect(note).toContain('종목 문제가 아니니');
  });

  it('등록·조건 감시는 된다는 것을 같이 말한다 — 여기서 포기하면 안 된다', () => {
    // 조건검색식 갈래와 달리 국내선물 **가격 진입** 전략은 실제로 등록되고 돌아간다.
    expect(backtestPreviewBlockNote('kr_futures')).toContain('가격이하·가격이상·즉시 진입은 등록과 조건 감시·기록이 정상적으로 되고');
    expect(backtestPreviewBlockNote('kr_options')).toContain('가격이하·가격이상·즉시 진입은 등록과 조건 감시·기록이 정상적으로 되고');
  });

  // ★2026-09-07 — 옛 계약을 뒤집었다(§178)★ 종전에는 「등록과 **운용**은 정상적으로
  // 됩니다」였는데, 이 사유가 뜨는 두 자산군은 주문이 증권사로 전송되지 않는다
  // (`_LIVE_ORDER_ENABLED=False`). '운용 정상' 은 주문까지 나간다로 읽히는 말이었다.
  // PC 는 `c7f39db31` 에서 닫혔고 폰 사본만 옛 문장으로 남아 갈려 있었다.
  it("'운용은 정상' 이라고 뭉뚱그리지 않는다 — 주문은 나가지 않는다", () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const note = backtestPreviewBlockNote(ac)!;
      expect(note).not.toContain('등록과 운용은 정상적으로 됩니다');
      expect(note).toContain('주문이 증권사로 전송되지 않습니다');
      expect(note).toContain('모의투자로 켜셔도 같습니다');
      // 판정을 두 벌로 만들지 않았다 — 주문 미전송 판정 한 벌과 같은 답이어야 한다.
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(true);
    }
  });

  it('주문이 나가는 자산군에는 그 꼬리를 붙이지 않는다 — 넓혀 말하지 않는다', () => {
    // 지금 이 사유가 뜨는 자산군은 둘뿐이라 실제로 걸리는 입력은 없지만, 목록이
    // 늘었을 때 「주문이 전송되지 않습니다」가 따라 붙지 않는 것을 못박아 둔다.
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(false);
    }
  });

  // ★2026-10-03 — 「등록은 정상」 은 가격 진입에만 참이다(§178)★ `986f6ccf2` 뒤로 지표
  // 진입 넷은 바로 이 자산군에서 서버가 등록을 거절한다. 되는 것만 적고 넘어가면 고객은
  // 「RSI 과매도」 를 고르고 [등록] 을 눌러 거절을 받는다 — 이 상자를 읽은 직후에.
  it('지표 진입은 등록이 안 된다는 것도 같이 말한다 — 같은 까닭이다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const note = backtestPreviewBlockNote(ac)!;
      expect(note).toContain('지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 등록되지 않습니다');
      // 옛 말(지표까지 등록된다고 읽히는 한 줄)이 남아 있지 않다.
      expect(note).not.toContain('등록과 조건 감시·기록은 정상적으로 됩니다');
      expect(note).not.toContain('등록과 운용은 정상적으로 됩니다');
    }
  });

  it('자산군 이름을 사람 말로 적는다', () => {
    expect(backtestPreviewBlockNote('kr_futures')).toContain('국내 선물은');
    expect(backtestPreviewBlockNote('kr_options')).toContain('국내 옵션은');
  });

  it('조건검색식 가드와 섞이지 않는다 — 서로 다른 사실이다', () => {
    // finq 쪽은 '등록 자체가 안 되는 조합'(`finqConditionEntryAvailable`), 이쪽은
    // '등록은 되는데 과거 성과만 못 낸다' 이다. 그래서 사유에 '등록할 수 없다' 가
    // 들어가면 안 된다 — 고객이 멀쩡히 돌아갈 전략을 포기한다.
    expect(finqConditionEntryAvailable('kr_futures')).toBe(false);
    expect(backtestPreviewBlockNote('kr_futures')).not.toContain('등록할 수 없');
  });

  it('★PC 문구와 한 글자도 다르지 않다★ 폰과 PC 가 다른 말을 하면 다시 눌러 보게 된다', () => {
    // 원본: `alpha-desktop/src/lib/backtestPreviewScope.ts:backtestPreviewBlockNote`
    expect(backtestPreviewBlockNote('kr_futures')).toBe(
      '국내 선물은 과거 성과 미리보기를 아직 지원하지 않습니다 — 과거 일봉을 받아올 곳이 ' +
      '없어 어떤 종목코드를 넣어도 결과가 나오지 않습니다. 종목 문제가 아니니 다른 월물로 ' +
      '다시 눌러 보지 않으셔도 됩니다. 가격이하·가격이상·즉시 진입은 등록과 조건 감시·' +
      '기록이 정상적으로 되고, 지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 ' +
      '등록되지 않습니다 — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다' +
      '(모의투자로 켜셔도 같습니다).',
    );
  });
});

// ── 「예약 매매 등록」 의 [30일 미리보기] 도 이 한 벌을 부른다 ──
//
// (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿᵛ`) 그 버튼은 누르기 전에 ★0글자★ 였고 언제나 눌렸다 —
// 사유는 누른 뒤 경고창 하나로만 들었다(`scheduledPreviewGate` 가 서버 말을 올린다).
// 서버 `/preview` 는 이 자산군을 **진입 조건을 보기 전에** 이 문장으로 막는다
// (`scheduled_strategy.py:693` → `_kr_derivative_block_reason`) — 가격 진입으로 고쳐
// 잡아도 이 계좌의 미리보기는 ★영영 숫자가 0개★ 다. PC 짝은 `6a44c1a37` 에서 같은 한
// 벌로 닫혔고 ★폰만 남아 있었다★.
describe('scheduled-new — 누르기 전에 같은 말을 적고 버튼을 잠근다', () => {
  /** 소스를 읽어 배선을 센다 — 이 저장소는 `core.autocrlf=true` 라 줄끝을 맞춘 뒤 본다. */
  const src = (rel: string): string => {
    const abs = resolve(__dirname, '../..', rel);
    if (!existsSync(abs)) throw new Error(`소스를 못 찾았다: ${abs}`);
    return readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
  };
  const form = src('app/scheduled-new.tsx');

  it('판정을 한 번 만들고 ⑴ 누르기 전 화면 ⑵ 버튼 잠금 ⑶ 누름 문에 모두 쓴다', () => {
    expect(form).toContain("from '../src/lib/backtestPreviewScope'");
    expect(form).toContain(
      'const previewBlockNote = backtestPreviewBlockNote(selected?.asset_class);',
    );
    expect(form).toContain('{!!previewBlockNote && (');
    expect(form).toContain('disabled={previewing || !!previewBlockNote}');
    expect(form).toContain("Alert.alert('미리보기를 낼 수 없습니다', previewBlockNote);");
  });

  it('★판정은 «고른 계좌의 원값» 으로 한다★ 다섯 값 union 은 `kr_futures` 를 표현하지 못한다', () => {
    // 화면 상수 `assetClass` 는 그 union 으로 좁혀 캐스팅한 값이다. 그걸 넘기면
    // 타입이 통과해 버리고(실제 값은 들어온다) 형제 판정과 잣대가 갈린다 —
    // 형제 `indicatorBlockNote`·`noOrderNotice` 와 같은 이유로 원값을 본다.
    expect(form).not.toContain('backtestPreviewBlockNote(assetClass)');
  });

  it('서버와 같은 순서로 막는다 — 조건검색식 갈래보다 앞에 선다', () => {
    // 서버는 자산군을 먼저 보고 막는다(`:693`). 조건검색식 갈래가 앞에 서면
    // 「조건을 바꾸면 되겠구나」 로 읽히는 말이 먼저 뜬다 — 바꿔도 안 된다.
    const mine = form.indexOf('if (previewBlockNote) {');
    const finq = form.indexOf("if (entryType === 'finq_condition') {");
    expect(mine).toBeGreaterThan(0);
    expect(finq).toBeGreaterThan(0);
    expect(mine).toBeLessThan(finq);
  });

  it('일봉이 오는 다섯 자산군은 ★0픽셀★ 이다 — 되던 미리보기를 뺏지 않았다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(backtestPreviewBlockNote(ac)).toBeNull();
    }
    // 계좌를 아직 안 고른 회도 0픽셀이다(`undefined` → null).
    expect(backtestPreviewBlockNote(undefined)).toBeNull();
    for (const ac of BACKTEST_UNSUPPORTED_ASSET_CLASSES) {
      expect(backtestPreviewBlockNote(ac)).not.toBeNull();
    }
  });

  it('문장이 180자가 넘는다 — 145% 에서 여러 줄이 되므로 줄높이 한 벌을 타야 한다', () => {
    const note = backtestPreviewBlockNote('kr_futures') ?? '';
    expect(note.length).toBeGreaterThan(180);
    expect(form).toContain(
      '<Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {previewBlockNote}</Text>',
    );
  });
});
