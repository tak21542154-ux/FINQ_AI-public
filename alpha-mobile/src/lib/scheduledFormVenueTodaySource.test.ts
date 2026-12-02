import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { scheduledVenueTodayNote } from './scheduledVenue';

/**
 * ★폰 예약매매 등록 폼이 ⟪그 날만 다른 시간표⟫ 를 고르기 전에 말하는가★
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᶜ 의 폰 몫 · PC 등록 폼 넷은 `13f2e4c3f`·`a055444d7`)
 *
 * `app/scheduled-new.tsx` 의 「거래소 (Venue)」 세 칸은 `scheduledVenueFormChoices()` 의
 * `hint` 를 적는데, 그 글자는 `src/lib/scheduledVenue.ts` 의 `VENUE` 표 — 곧 **평소 표**다.
 * 수능일(2026-11-19)에는 KRX 10:00~16:30 · NXT·SOR 10:00~20:00 이라(그 날 NXT 는
 * 프리마켓을 아예 안 연다) 그 숫자가 거짓이 된다. 그 날 칸만 읽고 고른 고객은
 * ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ 「정규장만」 을 고르면 15:30 에 끝난
 * 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
 *
 * ★왜 소스를 읽는가★ `app/scheduled-new.tsx` 는 vitest 렌더 대상이 아니고 폰은
 * `expo export` 를 안 돌려 번들 문자열 대조도 못 한다. 순수 함수만 재면 배선이 통째로
 * 빠져도 전부 초록이다 — 그게 이 조각이 고치려는 바로 그 꼴이다(형제 잣대
 * `aiPicksVenueSource.test.ts` 가 같은 사유를 적어 뒀다).
 * 블록을 못 가르면 «통과» 로 넘기지 않고 **던진다**(§178).
 *
 * ★줄끝을 맞춰 읽는다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 소스가 CRLF 일 수
 * 있다(BACKLOG `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ`) — 여러 줄을 맞대는 잣대가 그래서 ⟪영원히 빨강⟫ 이 된다.
 * 읽는 자리에서 한 번 LF 로 고른다.
 */
const SCREEN = resolve(__dirname, '../../app/scheduled-new.tsx');

function screen(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(SCREEN, 'utf8').replace(/\r\n/g, '\n');
}

describe('폰 예약매매 등록 폼도 그 날 시간표를 고르기 전에 말한다', () => {
  it('판정·문장을 화면에서 짓지 않는다 — 폰에 이미 있는 한 벌을 부른다', () => {
    const src = screen();
    // ★`from '…'` 꼴 문자열을 여기 적지 않는다★ `scripts/check_all.py` 의 import
    //   스캐너가 그것을 진짜 import 로 읽어 게이트를 빨갛게 만든다(BACKLOG ᵍᵃᵗᵉ-ᶜᵏ¹).
    expect(src).toContain(`from '../src/lib/scheduled${'Venue'}'`);
    expect(src).toContain('scheduledVenueTodayNote(assetClass, venue, venueRows)');
    // 그 날 시간표를 화면이 베끼지 않았는가 — 숫자를 손으로 적으면 해가 바뀔 때 낡는다.
    expect(src).not.toMatch(/오늘은 .*이라 .*만 주문이 접수됩니다/);
  });

  it('모르면 한 글자도 안 적는다 — `null` 인 회는 0픽셀이다', () => {
    const src = screen();
    expect(src).toContain('if (!todayNote) return null;');
    // 아직 못 받은 회를 `[]` 로 두면 「평소와 같은 날」과 구별이 사라진다.
    expect(src).toContain('useState<ScheduledVenueHoursRow[] | null>(null)');
  });

  it('★조회가 한 번도 늘지 않는다★ — 이미 치던 그 `GET /api/venues` 에서 칸만 더 꺼낸다', () => {
    const src = screen();
    expect(src).toContain('if (Array.isArray(r.data.venues)) setVenueRows(r.data.venues);');
    // 저사양 폰 사정 — 새 effect·새 조회가 붙으면 여기서 빨개진다.
    expect(src.match(/api\.getVenues\(\)/g)).toHaveLength(1);
  });

  it('국내주식 칸 안에서만 선다 — 코인·해외에는 KRX/NXT 시간표가 없다', () => {
    const src = screen();
    const gate = src.indexOf("{assetClass === 'stock' && (");
    expect(gate).toBeGreaterThan(-1);
    const call = src.indexOf('scheduledVenueTodayNote(assetClass, venue, venueRows)');
    const gateEnd = src.indexOf('진입 조건 *', gate);
    expect(call).toBeGreaterThan(gate);
    expect(call).toBeLessThan(gateEnd);
  });

  it('색·굵기가 폰 예약매매 카드와 같다 — 같은 문장이 화면마다 다른 무게로 읽히면 안 된다', () => {
    const form = screen();
    const card = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf8');
    expect(form).toContain('venueTodayNote: {');
    expect(form).toContain('color: Colors.warning');
    expect(form).toContain('fontWeight: FontWeight.semibold');
    expect(card).toContain('color: Colors.warning');
    expect(card).toContain('fontWeight: FontWeight.semibold');
  });

  it('한 벌이 내는 말이 ⟪평소 수⟫ 까지 적는다 — 그래야 「오늘만 다르다」로 읽힌다', () => {
    // 화면이 부르는 그 함수의 산출을 여기서 한 번 못박는다(글자는 한 벌에만 있다).
    const note = scheduledVenueTodayNote('stock', 'krx', [
      {
        id: 'krx',
        open_time: '09:00',
        close_time: '15:30',
        hours_today: { open: '10:00', close: '16:30', reason: '수능' },
      },
    ]);
    expect(note).toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)');
    // 평소와 같은 날·아직 못 받은 회는 `null` 이다.
    expect(scheduledVenueTodayNote('stock', 'krx', [{ id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: null }])).toBeNull();
    expect(scheduledVenueTodayNote('stock', 'krx', null)).toBeNull();
  });
});
