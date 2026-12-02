import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { previewCloseNote } from './previewCloseNote';
import { BUY_AT_CLOSE_WINDOW_MIN } from './buyAtCloseEntry';

// 조각 ᵈʳᵛ-ᵖʳᵛᶜˡᵒˢᵉ — 폰 30일 미리보기가 종가매수·종가 청산을 아예 모른 채 며칠이고
// 들고 있은 성적을 그 전략의 성적처럼 적었다(결과 상자에 「종가」·「마감」 0글자).
// 이 시험은 ⟪언제 적고 언제 침묵하는가⟫ 와 ⟪그 줄이 화면에 실제로 서는가⟫ 를 못박는다.

const STOCK = { assetClass: 'stock', closeTime: '15:20' };

describe('previewCloseNote — 침묵해야 하는 회', () => {
  it('부르는 쪽이 토글을 안 넘기면 0픽셀', () => {
    expect(previewCloseNote({ assetClass: 'stock', closeTime: '15:20' })).toBeNull();
    expect(previewCloseNote({ ...STOCK, sellAtClose: undefined, buyAtClose: null })).toBeNull();
  });

  it('두 토글이 꺼져 있으면 침묵한다 — 어긋남이 0건이다', () => {
    expect(previewCloseNote({ ...STOCK, sellAtClose: false, buyAtClose: false })).toBeNull();
  });

  it('★국내주식이 아니면 침묵한다★ 등록이 두 칸을 false 로 깎아 싣는다', () => {
    for (const assetClass of ['us_stock', 'crypto', 'futures', 'global_spot']) {
      expect(
        previewCloseNote({ assetClass, closeTime: '15:20', sellAtClose: true, buyAtClose: true }),
      ).toBeNull();
    }
  });

  it('서버가 받지 않는 마감 시각이면 침묵한다 — 그 회는 폼이 등록을 막는다', () => {
    expect(previewCloseNote({ assetClass: 'stock', closeTime: '', sellAtClose: true })).toBeNull();
    expect(previewCloseNote({ assetClass: 'stock', closeTime: ' 15:20 ', sellAtClose: true })).toBeNull();
    expect(previewCloseNote({ assetClass: 'stock', closeTime: '25:00', sellAtClose: true })).toBeNull();
    expect(previewCloseNote({ assetClass: 'stock', closeTime: 'abc', sellAtClose: true })).toBeNull();
    expect(previewCloseNote({ assetClass: 'stock', closeTime: null, sellAtClose: true })).toBeNull();
  });
});

describe('previewCloseNote — 적어야 하는 회', () => {
  it('종가 청산만 켠 회 — 마감 시각에 전량 청산한다는 사실을 적는다', () => {
    const n = previewCloseNote({ ...STOCK, sellAtClose: true, buyAtClose: false }) ?? '';
    expect(n).toContain('종가 청산(데이트레이딩)이 켜져 있는데');
    expect(n).toContain('15:20 가 지나는 즉시 시장가로 전량 청산');
    expect(n).toContain('목표·손절에 닿기를 기다리지 않습니다');
    expect(n).toContain('보유 일수');
    // 종가매수는 꺼져 있으니 그 말은 ★0글자★ 다 — 없는 어긋남을 만들지 않는다.
    expect(n).not.toContain('진입 조건과 진입 가격을 보지 않고');
  });

  it('종가매수만 켠 회 — 진입 조건을 보지 않고 마감 창에서 산다는 사실을 적는다', () => {
    const n = previewCloseNote({ ...STOCK, sellAtClose: false, buyAtClose: true }) ?? '';
    expect(n).toContain('종가매수가 켜져 있는데');
    expect(n).toContain('진입 조건과 진입 가격을 보지 않고');
    expect(n).toContain(`15:20 부터 ${BUY_AT_CLOSE_WINDOW_MIN}분 안에 시장가로 삽니다`);
    // 종가 청산은 꺼져 있으니 ★전량 청산★ 을 말하지 않는다(§178).
    expect(n).not.toContain('전량 청산');
  });

  it('둘 다 켠 회 — 두 사실을 한 줄에 같이 적는다', () => {
    const n = previewCloseNote({ ...STOCK, sellAtClose: true, buyAtClose: true }) ?? '';
    expect(n).toContain('종가매수와 종가 청산이 켜져 있는데');
    expect(n).toContain('진입 조건과 진입 가격을 보지 않고');
    expect(n).toContain('전량 청산');
  });

  it('시각은 ⟪실리는 값⟫ 이다 — 고객이 고친 시각을 그대로 적는다', () => {
    const n = previewCloseNote({ assetClass: 'stock', closeTime: '9:05', sellAtClose: true }) ?? '';
    expect(n).toContain('9:05 가 지나는 즉시');
    expect(n).not.toContain('15:20');
  });

  it('휴장일 처리를 적는다 — 그날 실행되지 않고 다음 개장일로 넘어간다', () => {
    const n = previewCloseNote({ ...STOCK, sellAtClose: true }) ?? '';
    expect(n).toContain('휴장일에는 실행되지 않고 다음 개장일 같은 시각');
  });

  it('금액·수익률을 한 글자도 말하지 않는다', () => {
    const n = previewCloseNote({ ...STOCK, sellAtClose: true, buyAtClose: true }) ?? '';
    expect(n).not.toMatch(/원|％|%/);
  });

  it('마크다운을 쓰지 않는다 — 이 화면은 `**` 를 그릴 자리가 0곳이다', () => {
    expect(previewCloseNote({ ...STOCK, sellAtClose: true })).not.toContain('**');
  });
});

// ★순수함수 시험만으로는 자리가 다시 빠져도 초록이다★ — 화면이 그 한 벌을 부르고
//   그 줄을 그리는지 소스로 센다(형제 `previewExpireNote.test.ts` 와 같은 꼴).
const FORM = resolve(__dirname, '../../app/scheduled-new.tsx');
const src = () => readFileSync(FORM, 'utf8');

describe('배선 — 폰 등록 폼이 그 한 벌을 쓴다', () => {
  it('폼 파일이 있다', () => {
    expect(existsSync(FORM)).toBe(true);
  });

  it('그 한 벌을 가져와 ⟪두 토글과 마감 시각⟫ 을 넘긴다 — 꼴을 다시 짓지 않았다', () => {
    const code = src();
    expect(code).toContain("import { previewCloseNote } from '../src/lib/previewCloseNote';");
    expect(code).toContain(
      'closeMismatchNote: previewCloseNote({ assetClass, sellAtClose, buyAtClose, closeTime }),',
    );
  });

  it('결과 상자가 그 줄을 ★그린다★ — 형제 고지와 같은 스타일 한 벌이다', () => {
    const code = src();
    expect(code).toContain('{!!preview.closeMismatchNote && (');
    expect(code).toContain('styles.previewMismatch, exitGateLH]}>⚠️ {preview.closeMismatchNote}');
  });

  it('형제 네 줄을 지우지 않았다 — 다섯 다 참인 회에는 다섯이 다 뜬다', () => {
    const code = src();
    expect(code).toContain('{!!preview.exitMismatchNote && (');
    expect(code).toContain('{!!preview.recursiveMismatchNote && (');
    expect(code).toContain('{!!preview.dcaMismatchNote && (');
    expect(code).toContain('{!!preview.expireMismatchNote && (');
  });

  it('미리보기 요청에 그 두 칸이 ★없다★ — 그래서 이 줄이 필요하다', () => {
    const req = src().split('api.previewScheduled({')[1]?.split('});')[0] ?? '';
    expect(req).not.toContain('at_close');
    expect(req).not.toContain('close_time');
  });

  it('폼이 싣는 식과 같은 조건이다 — 국내주식에서만 실린다', () => {
    const code = src();
    expect(code).toContain("sell_at_close: assetClass === 'stock' ? sellAtClose : false,");
    expect(code).toContain('buy_at_close: scheduledBuyAtClose({ assetClass, buyAtClose }),');
  });
});
