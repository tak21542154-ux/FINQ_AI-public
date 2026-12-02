/**
 * `sniperStopResult` — WILD_SNIPER [정지] 의 결말 (조각 `ᵈʳᵛ-ˢⁿᵖʳˢᵗᵖ ㊀`).
 *
 * 이 시험이 못박는 것 셋 ::
 *  ⑴ 502 를 ⟪봇은 멈췄다⟫ 로 읽는가(「정지 실패」 제목이 붙지 않는가)
 *  ⑵ 고객이 읽는 ★문장★ 이 PC 사본과 한 글자도 다르지 않은가
 *  ⑶ 화면이 판정을 제 자리에서 짓지 않고 이 한 벌을 부르는가 · 봇이 멈춘 회에
 *    `poll()` 로 ⟪가동중⟫ 을 걷는가
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  SNIPER_STOP_DONE_TITLE,
  SNIPER_STOP_FAIL_FALLBACK,
  SNIPER_STOP_FAIL_TITLE,
  SNIPER_STOP_LIQUIDATE_FAIL_STATUS,
  sniperStopFailView,
  sniperStopSuccessView,
} from './sniperStopResult';

/** `client.ts:402` 가 실패를 던지는 그 꼴 — 상태코드가 거기 들어 있다. */
const thrown = (status: number, reason: string) =>
  new Error(`API Error: ${status} — ${reason}`);

const SNIPER_PY = join(__dirname, '../../../alpha-backend/app/api/routes/sniper.py');
const PC_LIB = join(__dirname, '../../../alpha-desktop/src/lib/sniperStopResult.ts');

describe('sniperStopSuccessView — 서버가 싣는 두 칸을 읽는다', () => {
  it('할 말이 없는 회는 ★0글자★ 다 — 폰은 종전에 아무것도 띄우지 않았다', () => {
    const v = sniperStopSuccessView({ liquidated: true, already_stopped: false, open_positions: [] });
    expect(v).toEqual({ stopped: true, kind: 'success', title: SNIPER_STOP_DONE_TITLE, text: '' });
  });

  it('옛 서버(칸이 아예 없다)·빈 응답도 0글자다 — 없는 칸을 지어내지 않는다', () => {
    expect(sniperStopSuccessView({}).text).toBe('');
    expect(sniperStopSuccessView(null).text).toBe('');
    expect(sniperStopSuccessView(undefined).kind).toBe('success');
  });

  it('이미 멈춰 있던 봇은 그 사실을 말한다 — 조용히 지나가지 않는다', () => {
    const v = sniperStopSuccessView({ already_stopped: true, open_positions: [] });
    expect(v.stopped).toBe(true);
    expect(v.kind).toBe('warn');
    expect(v.title).toBe(SNIPER_STOP_DONE_TITLE);
    expect(v.text).toContain('이미 멈춰 있었습니다');
    // ★앞 공백은 떼어 낸다★ PC 는 한 줄에 이어 붙이고 폰은 `Alert` 본문이다.
    expect(v.text.startsWith(' ')).toBe(false);
  });

  it('거래소에 남은 포지션은 건수와 심볼을 그대로 적는다', () => {
    const v = sniperStopSuccessView({ open_positions: ['BTC/USDT', 'ETH/USDT'] });
    expect(v.kind).toBe('warn');
    expect(v.text).toContain('보유 포지션 2건');
    expect(v.text).toContain('BTC/USDT, ETH/USDT');
    expect(v.text).toContain('거래소에서 직접 확인');
  });

  it('셀 수 없는 칸은 아무 말도 안 한다(§178)', () => {
    expect(sniperStopSuccessView({ open_positions: 3 }).kind).toBe('success');
    expect(sniperStopSuccessView({ open_positions: ['', '   '] }).kind).toBe('success');
    expect(sniperStopSuccessView({ already_stopped: 'true' }).kind).toBe('success');
  });
});

describe('sniperStopFailView — 502 는 「정지 실패」가 아니다', () => {
  it('502 는 ⟪봇은 멈췄다⟫ 로 읽고 서버 문장을 그대로 적는다', () => {
    const detail =
      '봇은 정지했지만 보유 포지션 2건을 청산하지 못했습니다 (BTC/USDT, ETH/USDT) — 거래소에서 직접 청산하세요.';
    const v = sniperStopFailView(thrown(502, detail));
    expect(v.stopped).toBe(true);
    expect(v.kind).toBe('warn');
    expect(v.text).toBe(detail);
    expect(v.title).toBe(SNIPER_STOP_DONE_TITLE);
    expect(v.title).not.toBe(SNIPER_STOP_FAIL_TITLE);
  });

  it('404(정지할 봇이 없다)는 종전 그대로 실패다 — 제목·사유가 종전 꼴이다', () => {
    const detail = '정지할 WILD_SNIPER 봇이 없습니다 — 시작한 적이 없거나 서버가 재시작된 뒤입니다.';
    const v = sniperStopFailView(thrown(404, detail));
    expect(v.stopped).toBe(false);
    expect(v.kind).toBe('error');
    expect(v.title).toBe('정지 실패');
    expect(v.text).toBe(detail);
  });

  it('서버에 닿지도 못한 회는 실패다 — 상태코드가 없으면 봇이 멈췄다고 하지 않는다', () => {
    const v = sniperStopFailView(new Error('Network request failed'));
    expect(v.stopped).toBe(false);
    expect(v.kind).toBe('error');
    expect(v.title).toBe('정지 실패');
  });

  it('사유가 없는 회는 종전 기본 문구를 쓴다', () => {
    expect(sniperStopFailView(null).text).toBe(SNIPER_STOP_FAIL_FALLBACK);
    expect(SNIPER_STOP_FAIL_FALLBACK).toBe('봇을 정지하지 못했습니다.');
  });
});

describe('근거를 백엔드 소스에서 읽어 못박는다 — 서버가 바뀌면 여기가 빨강이다', () => {
  const src = readFileSync(SNIPER_PY, 'utf8');

  it('stop 라우트의 502 는 ⟪봇은 정지했지만 청산 실패⟫ 하나다', () => {
    expect(SNIPER_STOP_LIQUIDATE_FAIL_STATUS).toBe(502);
    expect(src).toContain('봇은 정지했지만 보유 포지션 ');
    // 그 502 는 `sniper_registry.stop()` 뒤에 올라온다 — 즉 봇은 이미 멈췄다.
    const stopIdx = src.indexOf('await sniper_registry.stop(');
    const raiseIdx = src.indexOf('봇은 정지했지만 보유 포지션 ');
    expect(stopIdx).toBeGreaterThan(0);
    expect(raiseIdx).toBeGreaterThan(stopIdx);
  });

  it('성공 본문이 싣는 두 칸이 그 이름 그대로 있다', () => {
    expect(src).toContain('"already_stopped": not was_running');
    expect(src).toContain('"open_positions": remaining');
  });
});

describe('고객이 읽는 문장이 PC 사본과 한 글자도 다르지 않다', () => {
  const pc = readFileSync(PC_LIB, 'utf8');

  it('두 문장을 PC 소스에서 읽어 견준다 — 사본이 갈라지면 빨강이다', () => {
    expect(pc).toContain(' 봇은 이 [정지] 전에 이미 멈춰 있었습니다 — 스스로 멈춘 사유는 위 정지 사유에 적힙니다.');
    expect(sniperStopSuccessView({ already_stopped: true }).text).toBe(
      '봇은 이 [정지] 전에 이미 멈춰 있었습니다 — 스스로 멈춘 사유는 위 정지 사유에 적힙니다.',
    );
    expect(pc).toContain('봇이 꺼진 뒤에는 이 포지션을 봐 주는 것이 없으니 거래소에서 직접 확인해 주세요.');
    expect(sniperStopSuccessView({ open_positions: ['BTC/USDT'] }).text).toBe(
      '보유 포지션 1건이 거래소에 그대로 남아 있습니다(BTC/USDT) — ' +
        '봇이 꺼진 뒤에는 이 포지션을 봐 주는 것이 없으니 거래소에서 직접 확인해 주세요.',
    );
  });

  it('상태코드도 PC 와 같은 수다', () => {
    expect(pc).toContain('SNIPER_STOP_LIQUIDATE_FAIL_STATUS = 502');
  });
});

describe('화면이 이 한 벌을 실제로 부른다', () => {
  const screen = readFileSync(join(__dirname, '../../app/(tabs)/sniper.tsx'), 'utf8');

  it('[정지] 가 판정을 화면에서 짓지 않는다', () => {
    expect(screen).toContain('sniperStopSuccessView(res.data)');
    expect(screen).toContain('sniperStopFailView(e)');
    // 종전의 손박음 한 줄이 돌아오면 빨강이다.
    expect(screen).not.toContain("Alert.alert('정지 실패', apiErrorText(");
  });

  it('봇이 멈춘 회에는 화면을 다시 읽는다 — ⟪가동중⟫ 을 남겨 두지 않는다', () => {
    const body = screen.slice(screen.indexOf('const stop = async'), screen.indexOf('const view = sniperPanelView'));
    const fail = body.slice(body.indexOf('sniperStopFailView(e)'));
    expect(fail).toContain('await poll()');
  });
});
