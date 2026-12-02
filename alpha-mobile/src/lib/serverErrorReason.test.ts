import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serverErrorSaid } from './serverErrorReason';
import { balanceRejectedSaid } from './connectCheck';
import { openOrdersReasonNote } from './coinOpenOrders';

// serverErrorReason — 백엔드 `error: <예외이름>[: <원문>]` 에서 «거래소가 말한 것» 만.
//
// ★왜 있나(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹)★ 이 여섯 줄이 폰에 두 벌 있었고 **원문이 없는
//   회의 행동만 달랐다** — 미체결 칸만 「(TimeoutError)」 를 남겼다. 한 벌로 모았다.

describe('serverErrorSaid — 예외 이름을 버리고 원문만 꺼낸다', () => {
  it('원문이 실려 오면 그것만 돌려준다', () => {
    expect(serverErrorSaid('error: RuntimeError: error_code=40300 IP 미등록'))
      .toBe('error_code=40300 IP 미등록');
  });

  it('예외 이름만 온 회는 꺼낼 것이 없다 — 빈 문자열이다(§178)', () => {
    expect(serverErrorSaid('error: TimeoutError')).toBe('');
    expect(serverErrorSaid('error:')).toBe('');
  });

  it('`error:` 꼴이 아니면 손대지 않는다 — 우리 서버의 갈래 이름이다', () => {
    expect(serverErrorSaid('unreadable_balance')).toBe('');
    expect(serverErrorSaid(null)).toBe('');
    expect(serverErrorSaid(undefined)).toBe('');
  });

  it('원문 안의 콜론은 살려 둔다 — 첫 콜론에서만 자른다', () => {
    expect(serverErrorSaid('error: RuntimeError: Coinone error: code=4'))
      .toBe('Coinone error: code=4');
  });
});

describe('한 벌을 쓰는 두 자리가 같은 값을 낸다', () => {
  it('연결 확인은 종전과 한 글자도 다르지 않다', () => {
    expect(balanceRejectedSaid({ reason: 'error: RuntimeError: 키가 만료' }))
      .toBe('키가 만료');
    expect(balanceRejectedSaid({ reason: 'error: TimeoutError' })).toBe('');
    expect(balanceRejectedSaid({ reason: 'unreadable_balance' })).toBe('');
    expect(balanceRejectedSaid(null)).toBe('');
    expect(balanceRejectedSaid({ reason: 42 })).toBe('');
  });

  it('미체결 칸도 같은 원문을 적는다', () => {
    expect(openOrdersReasonNote('error: RuntimeError: 키가 만료')).toContain('키가 만료');
  });
});

// ★사본이 되돌아오지 못하게 못질한다★ 두 자리 중 하나만 고치면 같은 거절이 화면마다
//   다른 글자로 선다. 손수 꺼내는 꼴이 다시 생기면 여기서 깨진다.
describe('사유를 꺼내는 사본이 다시 생기지 않는다', () => {
  const read = (name: string) => readFileSync(join(__dirname, name), 'utf-8');

  it('범위부터 잰다 — 두 파일을 정말 읽는다', () => {
    expect(read('coinOpenOrders.ts')).toContain('openOrdersReasonNote');
    expect(read('connectCheck.ts')).toContain('balanceRejectedSaid');
  });

  it('두 파일 다 한 벌을 쓴다(제 손으로 자르지 않는다)', () => {
    for (const name of ['coinOpenOrders.ts', 'connectCheck.ts']) {
      const code = read(name)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(code, name).toContain("from './serverErrorReason'");
      expect(code, name).not.toContain('slice(6)');
    }
  });
});
