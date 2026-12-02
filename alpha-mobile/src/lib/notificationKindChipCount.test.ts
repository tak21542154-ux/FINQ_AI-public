/**
 * 폰 알림함 종류 칩 — ★누르기 «전에» 그 종류가 몇 건인지 말한다★
 * (BACKLOG 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹² — 2026-09-30)
 *
 * ★고친 결함(소스로 셌다 · 추측 0건)★ 앞 조각(`5f499c319`)이 폰에 종류 칩 여섯을
 * 세웠지만 칩은 `{NOTIFICATION_KIND_LABEL[k]}` **이름만** 그렸다. PC 알림함은 같은
 * 칩을 `{f.label} {n}{scope.suffix}` 로 그려 「📉 손절·실패 0+」 처럼 건수를 이미
 * 말해 준다(`alpha-desktop/.../NotificationsPanel.tsx`). 그래서 폰 고객이 「내 손절이
 * 있나」를 알려면 칩 다섯을 **하나씩 눌러 보고** 매번 목록이 비는지 확인해야 했다.
 *
 * ★새로 센 것이 0건이다★ 건수의 밑감은 화면이 이미 든 목록이고, 숫자 뒤 표식(`+`)은
 * `notificationCountsState(...).suffix` — 머리말 숫자가 여태 쓰던 그 값에 이름만 준
 * 것이다. 이 시험이 그 두 자리에 **같은 표식**이 붙는지 맞대 본다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABEL,
  notificationKindChipText,
  notificationKindCounts,
} from './notificationKindFilter';
import { notificationCountsState } from './notificationCounts';

type Row = { id: string; type?: unknown };
const row = (id: string, type?: unknown): Row => ({ id, type });

describe('notificationKindCounts — 종류별로 센다', () => {
  it('다섯 종류를 각각 센다', () => {
    const counts = notificationKindCounts([
      row('1', 'stop_loss'), row('2', 'stop_loss'), row('3', 'execution'),
      row('4', 'target'), row('5', 'system'), row('6', 'signal'),
    ]);
    expect(counts).toEqual({ stop_loss: 2, execution: 1, target: 1, system: 1, signal: 1 });
  });

  it('★한 줄도 잃지 않는다★ 모든 종류의 합이 항목 수와 같다', () => {
    const items = [row('1', 'STOP_LOSS'), row('2', 'wat'), row('3'), row('4', 'execution')];
    const counts = notificationKindCounts(items);
    const sum = NOTIFICATION_KINDS.reduce((a, k) => a + counts[k], 0);
    expect(sum).toBe(items.length);
  });

  it('모르는 종류는 지어내지 않고 `system` 으로 센다(`notificationKind` 규칙 그대로)', () => {
    const counts = notificationKindCounts([row('1', '여섯째'), row('2', null)]);
    expect(counts.system).toBe(2);
  });

  it('대소문자가 섞여 와도 같은 칸에 센다', () => {
    expect(notificationKindCounts([row('1', 'Stop_Loss')]).stop_loss).toBe(1);
  });

  it('빈 목록은 다섯 칸 모두 0이다 — 칸이 사라지지 않는다', () => {
    const counts = notificationKindCounts([]);
    for (const k of NOTIFICATION_KINDS) expect(counts[k]).toBe(0);
  });
});

describe('notificationKindChipText — 칩에 적을 글자', () => {
  it('잘리지 않은 회는 이름 뒤에 건수만 붙는다', () => {
    expect(notificationKindChipText('손절·실패', 3, '')).toBe('손절·실패 3');
  });

  it('★잘린 회의 0 은 «받아 온 안에서 0» 이다★ 머리말과 같은 `+` 가 붙는다', () => {
    expect(notificationKindChipText('손절·실패', 0, '+')).toBe('손절·실패 0+');
  });

  it('네 자리 건수는 천 단위로 끊어 적는다 — 머리말 숫자와 같은 꼴이다', () => {
    expect(notificationKindChipText('브리핑·요약', 1234, '')).toBe('브리핑·요약 1,234');
  });

  it('★조회가 실패한 회는 숫자를 한 글자도 찍지 않는다(§178)★', () => {
    const text = notificationKindChipText('손절·실패', 0, null);
    expect(text).not.toMatch(/\d/);
    expect(text).not.toContain('0');
  });

  it('★모르는 회의 글자는 [전체]·[안 읽음] 칩이 쓰는 그 `—` 다 — 사본이 아니다★', () => {
    const failed = notificationCountsState({
      loadError: true, items: [], readIds: new Set<string>(), limit: 100,
    });
    expect(notificationKindChipText('체결', 0, failed.suffix))
      .toBe(`체결 ${failed.totalText}`);
  });

  it('전체 칩도 같은 함수로 적는다 — 이름만 다르다', () => {
    expect(notificationKindChipText('전체', 100, '+')).toBe('전체 100+');
  });

  it('다섯 칩이 제 이름을 그대로 앞에 둔다', () => {
    for (const k of NOTIFICATION_KINDS) {
      expect(notificationKindChipText(NOTIFICATION_KIND_LABEL[k], 1, '')).toBe(
        `${NOTIFICATION_KIND_LABEL[k]} 1`,
      );
    }
  });
});

describe('표식(`+`)은 머리말과 «한 벌» 이다', () => {
  const state = (total: number, limit: number) =>
    notificationCountsState({
      loadError: false,
      items: Array.from({ length: total }, (_, i) => ({ id: String(i) })),
      readIds: new Set<string>(),
      limit,
    });

  it('상한에 걸린 회는 `+`, 안 걸린 회는 빈 글자다', () => {
    expect(state(100, 100).suffix).toBe('+');
    expect(state(42, 100).suffix).toBe('');
  });

  it('★머리말 숫자에 붙은 표식과 같은 값이다★ 두 곳이 갈라지면 여기가 빨강이 된다', () => {
    for (const [total, limit] of [[100, 100], [42, 100], [300, 300]] as const) {
      const s = state(total, limit);
      expect(s.totalText).toBe(`${total.toLocaleString()}${s.suffix}`);
    }
  });

  it('서버가 「일부가 빠졌다」고 한 회도 같은 `+` 를 쓴다', () => {
    const s = notificationCountsState({
      loadError: false, items: [{ id: '1' }], readIds: new Set<string>(), limit: 100, partial: true,
    });
    expect(s.suffix).toBe('+');
  });

  it('★조회가 실패한 회는 `null` — 「모른다」를 빈 글자와 구별한다★', () => {
    expect(notificationCountsState({
      loadError: true, items: [], readIds: new Set<string>(), limit: 100,
    }).suffix).toBeNull();
  });
});

describe('화면이 그 판정을 실제로 쓴다 — 소스를 직접 열어 잰다', () => {
  const SRC = readFileSync(resolve(__dirname, '../../app/notifications.tsx'), 'utf-8');

  it('칩 여섯이 전부 `notificationKindChipText` 로 적힌다(전체 + 다섯)', () => {
    expect(SRC.match(/notificationKindChipText\(/g)?.length).toBe(2);
  });

  it('★이름만 그리던 종전 칩이 남아 있지 않다★', () => {
    expect(SRC).not.toMatch(/>\s*\{NOTIFICATION_KIND_LABEL\[k\]\}\s*</);
  });

  it('★건수는 «읽음까지 거른» 목록에서 센다★ 「누르면 보일 줄 수」와 어긋나지 않는다', () => {
    expect(SRC).toContain('notificationKindCounts(byRead)');
  });

  it('★`byRead` 가 목록을 거르는 자리보다 «앞» 에 선다★ 순서가 뒤집히면 못 쓴다', () => {
    const at = SRC.indexOf('const byRead =');
    const used = SRC.indexOf('filterByNotificationKind(byRead');
    expect(at).toBeGreaterThan(0);
    expect(used).toBeGreaterThan(at);
  });

  it('표식은 화면이 다시 세지 않고 `counts.suffix` 를 그대로 넘긴다', () => {
    expect(SRC).toContain('counts.suffix');
    // 화면이 `truncated || partial` 을 제 손으로 다시 세면 두 벌이 된다.
    expect(SRC).not.toMatch(/counts\.truncated\s*\|\|\s*counts\.partial/);
  });
});

describe('PC 알림함과 갈라지지 않는다 — desktop 소스를 직접 열어 맞댄다', () => {
  const PC = resolve(__dirname, '../../../alpha-desktop/src/components/notifications/NotificationsPanel.tsx');

  it('맞대 볼 PC 소스가 그 자리에 있다', () => {
    expect(existsSync(PC)).toBe(true);
  });

  it('★PC 칩도 «이름 + 건수 + 같은 표식» 이다★ 한쪽이 건수를 떼는 날 여기가 빨강이 된다', () => {
    const src = readFileSync(PC, 'utf-8');
    expect(src).toMatch(/\{f\.label\}\s*\{n\}\{scope\.suffix\}/);
  });
});
