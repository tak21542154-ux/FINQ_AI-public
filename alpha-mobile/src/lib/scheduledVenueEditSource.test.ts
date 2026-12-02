import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ★배선이 조용히 빠지는 것을 여기서 깨뜨린다★
 * `app/(tabs)/scheduled.tsx` 는 vitest 렌더 대상이 아니고 폰은 `expo export` 를
 * 안 돌려 번들 문자열 대조도 못 한다. 순수 함수만 재면 `scheduledVenueEditChoices`
 * 가 화면에서 **한 번도 안 불려도** 전부 초록이다 — 그게 이 조각이 고치려는 바로
 * 그 꼴(값은 읽으면서 바꾸는 길은 0건)이다. 그래서 소스를 읽어 「거래소」 줄 블록에
 * 배선이 있는지 센다. 블록을 못 가르면 «통과» 로 넘기지 않고 **던진다**(§178).
 */
const SCREEN = resolve(__dirname, '../../app/(tabs)/scheduled.tsx');
const CLIENT = resolve(__dirname, '../api/client.ts');

function screen(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(SCREEN, 'utf8');
}

function venueBlock(): string {
  const src = screen();
  const start = src.indexOf('const v = scheduledVenueText(s.asset_class, s.venue);');
  if (start < 0) throw new Error('「거래소」 줄 블록(`scheduledVenueText(s.asset_class, s.venue)`)을 못 찾았다');
  const end = src.indexOf('scheduledRowNxtNote', start);
  if (end < 0) throw new Error('블록의 끝(`scheduledRowNxtNote`)을 못 찾았다');
  return src.slice(start, end);
}

describe('폰 예약 목록이 거래소를 실제로 «바꾼다»', () => {
  it('「거래소」 줄이 지금 값을 그대로 적는 것은 그대로다', () => {
    const b = venueBlock();
    expect(b).toContain('scheduledVenueLine(v)');
    expect(b).toContain('거래소 ');
  });

  it('고를 값을 화면에서 정하지 않는다 — 판정은 한 벌(`scheduledVenueEditChoices`)이다', () => {
    const b = venueBlock();
    expect(b).toContain('scheduledVenueEditChoices(s.asset_class, s.venue)');
    expect(b).toContain('scheduledVenueCurrent(s.venue)');
    // 표를 화면에 다시 적으면 PC 와 갈린다 — 시간 문자열이 화면 소스에 있으면 안 된다.
    expect(b).not.toContain('09:00~15:30');
    expect(b).not.toContain('08:00~20:00');
  });

  it('칸 글자도 한 벌에서 뽑는다', () => {
    expect(venueBlock()).toContain('scheduledVenueEditLabel(c)');
  });

  it('지금 값인 칸은 눌러도 요청이 안 나간다 — 같은 값을 다시 보내지 않는다', () => {
    const b = venueBlock();
    expect(b).toContain('if (!on) onPickVenue(s, c)');
    expect(b).toContain('disabled={busy || on}');
  });

  it('바꾸는 동안 다른 칸을 못 누른다 — 두 번 나가지 않는다', () => {
    const src = screen();
    expect(src).toContain('const busy = venueBusyId === s.id;');
    expect(src).toContain('setVenueBusyId(s.id);');
    expect(src).toContain('setVenueBusyId(null);');
  });

  it('성공·실패 둘 다 서버가 가진 값으로 목록을 다시 읽는다(§178)', () => {
    const src = screen();
    const start = src.indexOf('const doPickVenue = async');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('const perfView', start));
    expect(body).toContain('await api.retargetScheduledVenue(s.id, venue)');
    // try 의 성공 갈래와 catch 의 실패 갈래 둘 다 `load()` 를 부른다.
    expect(body.split('await load()').length - 1).toBeGreaterThanOrEqual(2);
    // 실패를 성공처럼 보이게 하지 않는다 — 서버 문장을 그대로 띄운다.
    expect(body).toContain("Alert.alert('거래소 변경 실패', apiErrorText(e,");
  });

  /**
   * ★넓히는 쪽은 누르기 «전에» 묻는다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
   * 이제 비회원 증권사 계좌에서도 `NXT` 칸이 선다(등록 폼과 같은 잣대). 그 칸을
   * 누르면 15:30 이후 주문이 거절되고 **3연속이면 전략이 영구 정지**돼 다시 안
   * 켜진다 — 거래소 변경 자체는 되돌릴 수 있어도 그 정지는 못 되돌린다. 줄 아래
   * 경고는 **저장된 값**을 말하므로 바꾼 뒤에야 뜬다. 그래서 바꾸려는 값으로
   * 같은 한 벌을 먼저 묻는다. 판정을 화면이 새로 적으면 등록 폼과 갈린다.
   */
  it('바꾸려는 값으로 «한 벌»(scheduledRowNxtNote)에 먼저 묻는다 — 화면이 판정하지 않는다', () => {
    const src = screen();
    const start = src.indexOf('const onPickVenue = (');
    expect(start, '`onPickVenue` 를 못 찾았다').toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('const doPickVenue = async', start));
    expect(body).toContain('scheduledRowNxtNote({');
    // 저장된 값(`s.venue`)이 아니라 **바꾸려는 값**으로 물어야 한다.
    expect(body).toContain('venue,');
    expect(body).not.toContain('venue: s.venue');
    // 회원 목록·계좌 목록은 화면이 이미 쥔 것을 그대로 넘긴다 — 지어내지 않는다.
    expect(body).toContain('members: nxtMembers');
    expect(body).toContain('instances: insts');
    // 경고 문장도 한 벌 것을 그대로 띄운다.
    expect(body).toContain('note.text');
  });

  it('경고가 없으면 한 번도 안 묻는다 — 좁히는 쪽(krx)·회원 계좌는 종전 그대로다', () => {
    const src = screen();
    const start = src.indexOf('const onPickVenue = (');
    const body = src.slice(start, src.indexOf('const doPickVenue = async', start));
    expect(body).toContain("if (note?.tone !== 'warn') { void doPickVenue(s, venue); return; }");
  });

  it('물었을 때 [취소] 가 기본이고, 확인해야만 요청이 나간다', () => {
    const src = screen();
    const start = src.indexOf('const onPickVenue = (');
    const body = src.slice(start, src.indexOf('const doPickVenue = async', start));
    expect(body).toContain("{ text: '취소', style: 'cancel' }");
    expect(body).toContain('onPress: () => { void doPickVenue(s, venue); }');
  });

  it('클라이언트가 백엔드가 연 그 경로를 그대로 친다', () => {
    const c = readFileSync(CLIENT, 'utf8');
    expect(c).toContain('`/api/strategies/scheduled/${id}/venue`');
    expect(c).toContain("retargetScheduledVenue(id: number, venue: 'krx' | 'nxt' | 'auto')");
  });
});
