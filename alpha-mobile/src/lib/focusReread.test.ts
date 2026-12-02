import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { shouldRereadOnFocus } from './focusReread';

/**
 * ★이 되짚개가 무엇을 못 박는가 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)★
 * 예약 화면의 넥스트레이드 회원 목록은 가드가 `nxtMembers !== null` 하나여서,
 * 한 번 실패하면 **앱을 다시 켜기 전까지** 다시 안 읽었다. 그동안 줄 아래에는
 * 「거래소 정보를 받지 못해 … 확인하지 못했습니다」가 붙어 있고, 고객이 당겨서
 * 새로고침을 해도 사라지지 않았다. 아래 ⑵ 가 그 옛 가드가 돌아오면 빨개진다.
 */
const SCREEN = resolve(__dirname, '../../app/(tabs)/scheduled.tsx');

function screen(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(SCREEN, 'utf8');
}

describe('shouldRereadOnFocus — 「들어올 때마다 딱 한 번」 판정', () => {
  it('읽을 이유가 없으면 한 번도 안 묻는다 — 저사양 폰에서 호출 0회', () => {
    expect(shouldRereadOnFocus({ need: false, readEpoch: -1, focusEpoch: 0 })).toBe(false);
    // 포커스가 여러 번 올라도 그대로 0회다.
    expect(shouldRereadOnFocus({ need: false, readEpoch: -1, focusEpoch: 7 })).toBe(false);
  });

  it('아직 한 번도 안 읽었으면(-1) 읽는다', () => {
    expect(shouldRereadOnFocus({ need: true, readEpoch: -1, focusEpoch: 0 })).toBe(true);
  });

  it('같은 포커스에서는 두 번 나가지 않는다', () => {
    expect(shouldRereadOnFocus({ need: true, readEpoch: 0, focusEpoch: 0 })).toBe(false);
    expect(shouldRereadOnFocus({ need: true, readEpoch: 3, focusEpoch: 3 })).toBe(false);
  });

  it('★화면에 다시 들어오면 한 번 더 읽는다★ — 탭을 옮겨도 언마운트되지 않는 그 화면', () => {
    expect(shouldRereadOnFocus({ need: true, readEpoch: 0, focusEpoch: 1 })).toBe(true);
    expect(shouldRereadOnFocus({ need: true, readEpoch: 1, focusEpoch: 2 })).toBe(true);
  });

  it('★실패해 값이 비어 있는 회도 다시 묻는다★ — 손에 든 값을 잣대로 쓰지 않는다', () => {
    // 이것이 이 조각의 핵심이다. 종전 가드(`x !== null`)는 실패하면 값이 계속
    // `null` 이고 deps 도 안 바뀌어 **영영** 다시 안 읽었다. epoch 는 값과 무관하다.
    expect(shouldRereadOnFocus({ need: true, readEpoch: 0, focusEpoch: 1 })).toBe(true);
  });

  it('강제로 무르게 하면(-1) 같은 포커스에서도 다시 읽는다 — 당겨서 새로고침이 쓰는 길', () => {
    expect(shouldRereadOnFocus({ need: true, readEpoch: 5, focusEpoch: 5 })).toBe(false);
    expect(shouldRereadOnFocus({ need: true, readEpoch: -1, focusEpoch: 5 })).toBe(true);
  });
});

describe('예약 화면 배선 — 회원 목록이 그 한 벌을 실제로 본다', () => {
  it('⑴ 판정을 한 벌로 부른다 — 계좌 목록과 회원 목록 두 자리 모두', () => {
    const src = screen();
    expect(src).toContain("from '../../src/lib/focusReread'");
    expect(src).toContain('need: needInstances, readEpoch: instsEpoch, focusEpoch');
    expect(src).toContain('need: needNxtMembers, readEpoch: nxtMembersEpoch, focusEpoch');
  });

  it('⑵ ★옛 가드가 돌아오면 빨개진다★ 「손에 든 값」을 잣대로 쓰면 안 된다', () => {
    const src = screen();
    // 머리말은 이 옛 가드를 **인용**하므로(왜 고쳤는지 남긴다) 코드 꼴 그대로 센다.
    expect(src).not.toContain('if (!needNxtMembers || nxtMembers !== null) return');
    expect(src).not.toContain('}, [needNxtMembers, nxtMembers]);');
  });

  it('⑶ 회원 목록 조회가 epoch 를 deps 로 본다 — 안 보면 다시 읽을 길이 없다', () => {
    const src = screen();
    expect(src).toContain('[needNxtMembers, nxtMembersEpoch, focusEpoch]');
    expect(src).toContain('setNxtMembersEpoch(focusEpoch)');
  });

  it('⑷ 당겨서 새로고침이 회원 목록을 무르게 한다 — 고객이 붉은 글자를 없애려고 당기는 자리', () => {
    const src = screen();
    expect(src).toContain('setNxtMembersEpoch(-1)');
  });

  it('⑸ 실패해도 손에 든 목록을 `[]` 로 덮지 않는다 — 「회원이 0곳」이 되면 안 된다(§178)', () => {
    const src = screen();
    expect(src).toContain('.catch(() => { if (alive) setNxtMembersFailed(true); });');
    expect(src).not.toContain('.catch(() => { if (alive) setNxtMembers([]); });');
  });
});
