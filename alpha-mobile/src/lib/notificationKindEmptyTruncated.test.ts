/**
 * 폰 알림함 — ★상한에 걸려 «잘린» 목록을 두고 「그 종류가 없다」고 단정하지 않는다★
 * (BACKLOG 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹ — 2026-09-30)
 *
 * ★고친 결함★ 앞 조각(`5f499c319`)이 폰에 종류 칩 여섯을 세우고 「걸러서 0건」을 짚어
 * 말하게 했지만, 그 문장은 창이 잘렸다는 것을 **아예 몰랐다** —
 * `notificationKindEmptyNote(kind, unreadOnly)` 는 인자가 둘뿐이었다. 폰 상한도
 * 100건부터라(`NOTIFICATION_LIMIT_STEPS[0]`) 그 밖에 손절이 있어도 「📉 손절·실패」
 * 칩을 누르면 「「손절·실패」 알림이 없습니다」라고 적혔다. PC 는 같은 결함을
 * `2af5937d9`·`5d07c972e` 로 갈랐고 폰에만 그 문이 없었다.
 *
 * ★화면은 그 사실을 이미 쥐고 있었다★ `notificationCountsState({ …, limit }).truncated`
 * 가 「받은 건수가 요청 상한과 같다」를 이미 재서 숫자에 `+` 를 붙이고 [더 보기] 를
 * 낸다. 그 값을 빈 자리 문구에 **안 넘기고** 있었을 뿐이다.
 *
 * ★문구를 새로 짓지 않았다★ PC 가 쓰는 문장을 이 시험이 **desktop 소스를 직접 열어**
 * 맞대 본다 — 두 기기 문장이 갈라지는 날 이 시험이 먼저 빨강이 된다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABEL,
  NOTIFICATION_KIND_TRUNCATED_TAIL,
  notificationKindEmptyNote,
} from './notificationKindFilter';

const CUT = { truncated: true, total: 100 };

describe('notificationKindEmptyNote — 잘린 창은 «받아 온 건수» 로 말한다', () => {
  it('★§178★ 100건까지만 받은 회에 손절이 0건이면 받아 온 건수로 적는다', () => {
    const note = notificationKindEmptyNote('stop_loss', false, CUT);
    expect(note).toBe('받아 온 100건 안에는 「손절·실패」 알림이 없습니다');
  });

  it('★보지 않은 범위를 말하지 않는다★ 「없습니다」로 끝나도 기간을 단정하지 않는다', () => {
    const note = notificationKindEmptyNote('stop_loss', false, CUT) ?? '';
    expect(note).not.toContain('30일');
    expect(note).not.toContain('최근');
  });

  it('다섯 종류 각각이 제 이름으로 적힌다', () => {
    for (const k of NOTIFICATION_KINDS) {
      const note = notificationKindEmptyNote(k, false, { truncated: true, total: 300 }) ?? '';
      expect(note).toContain(`「${NOTIFICATION_KIND_LABEL[k]}」`);
      expect(note).toContain('받아 온 300건');
    }
  });

  it('네 자리 건수는 천 단위로 끊어 적는다 — 머리말 숫자와 같은 꼴이다', () => {
    const note = notificationKindEmptyNote('execution', false, { truncated: true, total: 1000 });
    expect(note).toContain('받아 온 1,000건');
  });

  it('★[안 읽음] 칩과 겹쳐 문 회도 두 사실을 다 적는다★', () => {
    const note = notificationKindEmptyNote('target', true, CUT);
    expect(note).toBe('받아 온 100건 안에는 안 읽은 「목표수익」 알림이 없습니다');
  });

  it('★잘리지 않은 회는 종전 문구 그대로다★', () => {
    expect(notificationKindEmptyNote('stop_loss', false, { truncated: false, total: 40 }))
      .toBe('「손절·실패」 알림이 없습니다');
    expect(notificationKindEmptyNote('stop_loss', true, { truncated: false, total: 40 }))
      .toBe('안 읽은 「손절·실패」 알림이 없습니다');
  });

  it('★종전 호출부가 깨지지 않는다★ 셋째 인자를 안 주면 종전 그대로다', () => {
    expect(notificationKindEmptyNote('stop_loss', false)).toBe('「손절·실패」 알림이 없습니다');
    expect(notificationKindEmptyNote('stop_loss', false, null)).toBe('「손절·실패」 알림이 없습니다');
  });

  it('★조회가 실패한 회는 숫자를 한 글자도 찍지 않는다★ 그 회는 건수를 모른다', () => {
    // 화면은 `counts.kind === 'unknown'` 이면 셋째 인자를 `null` 로 준다.
    const note = notificationKindEmptyNote('stop_loss', false, null) ?? '';
    expect(note).not.toMatch(/\d/);
  });

  it('정말로 한 건도 못 받은 회는 잘린 것이 아니다 — 종전 문구다', () => {
    expect(notificationKindEmptyNote('target', false, { truncated: true, total: 0 }))
      .toBe('「목표수익」 알림이 없습니다');
  });

  it('칩이 「전체」면 잘렸어도 null 이다 — 이 갈래는 손대지 않았다', () => {
    expect(notificationKindEmptyNote(null, false, CUT)).toBeNull();
    expect(notificationKindEmptyNote(null, true, CUT)).toBeNull();
  });
});

describe('★PC 와 문장이 갈라지지 않는다★ desktop 소스를 직접 열어 맞댄다', () => {
  const PC = resolve(__dirname, '../../../alpha-desktop/src/lib/notificationsView.ts');

  it('desktop 정본 파일을 찾았다(못 찾으면 통과로 넘기지 않는다)', () => {
    expect(existsSync(PC)).toBe(true);
  });

  it('PC 가 쓰는 「받아 온 N건 안에는 … 알림이 없습니다」 꼴 그대로다', () => {
    const src = readFileSync(PC, 'utf-8');
    expect(src).toContain('받아 온 ${total.toLocaleString()}건 안에는 「${label}」 알림이 없습니다');
    // 폰이 만든 문장이 그 틀을 그대로 채운 것인지 본다.
    expect(notificationKindEmptyNote('stop_loss', false, CUT))
      .toBe('받아 온 100건 안에는 「손절·실패」 알림이 없습니다');
  });

  it('꼬리 문장도 PC 낱말 그대로다 — 새 어휘 0글자', () => {
    const src = readFileSync(PC, 'utf-8');
    expect(src).toContain('그보다 더 있을 수 있');
    expect(NOTIFICATION_KIND_TRUNCATED_TAIL).toContain('그보다 더 있을 수 있');
  });
});

describe('notifications 화면 — 배선이 실제로 있는가(판정만 두면 초록불이 난다)', () => {
  const SRC = readFileSync(resolve(__dirname, '../../app/notifications.tsx'), 'utf-8');

  it('파일을 읽었다(못 읽으면 통과로 넘기지 않는다)', () => {
    expect(SRC.length).toBeGreaterThan(2000);
  });

  it('잘림 여부와 건수를 빈 자리 판정에 넘긴다', () => {
    expect(SRC).toMatch(/truncated:\s*counts\.truncated/);
    expect(SRC).toMatch(/total:\s*counts\.total/);
  });

  it('★순서가 맞다★ `counts` 를 `kindEmptyNote` 보다 먼저 센다(안 그러면 쓸 수 없다)', () => {
    const countsAt = SRC.indexOf('const counts = notificationCountsState(');
    const noteAt = SRC.indexOf('const kindEmptyNote = notificationKindEmptyNote(');
    expect(countsAt).toBeGreaterThan(0);
    expect(noteAt).toBeGreaterThan(0);
    expect(countsAt).toBeLessThan(noteAt);
  });

  it('꼬리 문장이 설명 자리에 실제로 실린다', () => {
    expect(SRC).toContain('NOTIFICATION_KIND_TRUNCATED_TAIL');
    expect(SRC).toMatch(/kindEmptyTail\s*!==\s*null/);
  });

  it('★조회 실패 회에는 창을 넘기지 않는다★ 숫자를 모르는 회다', () => {
    expect(SRC).toMatch(/counts\.kind === 'counts'\s*\?\s*\{\s*truncated/);
  });
});
