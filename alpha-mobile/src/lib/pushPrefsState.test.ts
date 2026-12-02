import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  PUSH_EXECUTION_CATEGORY_LABEL,
  canTogglePushCategories,
  pushPrefsUnknownNote,
  pushPrefsSaveFailAlert,
} from './pushPrefsState';
import { instanceFillSideLabel } from './instanceFills';

describe('canTogglePushCategories', () => {
  it("서버가 준 값을 그리고 있을 때만 누를 수 있다", () => {
    expect(canTogglePushCategories('known')).toBe(true);
  });

  it("★못 읽은 회에는 막는다★ 한 번 보내면 나머지 넷이 기본값으로 덮인다", () => {
    expect(canTogglePushCategories('failed')).toBe(false);
  });

  it('아직 묻는 중에도 막는다 — 답이 오기 전 값은 내 설정이 아니다', () => {
    expect(canTogglePushCategories('loading')).toBe(false);
  });
});

describe('pushPrefsUnknownNote', () => {
  it('평소에는 한 줄도 늘지 않는다', () => {
    expect(pushPrefsUnknownNote('known')).toBeNull();
    expect(pushPrefsUnknownNote('loading')).toBeNull();
  });

  it('★기본값을 그렸다는 것을 먼저 말한다★', () => {
    const note = pushPrefsUnknownNote('failed') ?? '';
    expect(note).toContain('서버에서 읽어 온 설정이 아닙니다');
    expect(note).toContain('기본값');
  });

  it('저장을 막아 둔 사실과 다시 읽는 법을 적는다', () => {
    const note = pushPrefsUnknownNote('failed') ?? '';
    expect(note).toContain('저장을 막아');
    // ★화면 안에 있는 길을 적는다★ 종전에는 「나갔다 다시 열면」 이었다 —
    //   참이었지만 고객을 한 번 더 걷게 했다(`pushReload.ts` 머리말).
    expect(note).toContain('알림 설정 다시 읽기');
  });

  it('사유가 있으면 그대로 붙인다', () => {
    const note = pushPrefsUnknownNote('failed', new Error('Network request failed')) ?? '';
    expect(note).toContain('사유:');
  });

  it('★지어내지 않는다★ 사유가 없으면 빈 괄호를 남기지 않는다', () => {
    const note = pushPrefsUnknownNote('failed') ?? '';
    expect(note).not.toContain('사유:');
    expect(note).not.toContain('()');
  });

  it('고객 화면에 API 경로를 적지 않는다', () => {
    const note = pushPrefsUnknownNote('failed', new Error('boom')) ?? '';
    expect(note).not.toContain('/api/');
  });
});

describe('pushPrefsSaveFailAlert', () => {
  it('★실패를 성공처럼 적지 않는다★', () => {
    const { title, body } = pushPrefsSaveFailAlert(new Error('boom'));
    expect(title).toContain('저장하지 못했습니다');
    expect(body).toContain('저장하지 못했습니다');
  });

  it('되돌렸다는 사실과 서버 값이 그대로임을 함께 말한다', () => {
    const { body } = pushPrefsSaveFailAlert(new Error('boom'));
    expect(body).toContain('서버의 값은 그대로');
    expect(body).toContain('되돌렸습니다');
  });

  it('사유가 없으면 빈 괄호를 남기지 않는다', () => {
    const { body } = pushPrefsSaveFailAlert(undefined);
    expect(body).not.toContain('사유:');
  });
});

// ── 화면이 실제로 그 규칙을 쓰는지(범위) ─────────────────────────────
// 순수 함수만 재고 배선을 안 재면, 화면이 이 함수를 안 부르는 날 시험은 조용히
// 통과한다. 이 파일이 잡은 결함이 바로 «화면이 막지 않는 것» 이었다.
const SETTINGS = fs.readFileSync(path.join(__dirname, '../../app/settings.tsx'), 'utf8');

describe('app/settings.tsx 배선', () => {
  it('다섯 토글이 전부 판정에 걸려 있다', () => {
    // 뒤에 다른 조건(다시 읽는 중 잠금 — `pushReload.ts`)이 붙어도 이 판정은 남아야 한다.
    const guarded = SETTINGS.match(/disabled=\{!canTogglePushCategories\(pushPrefsState\)[^}]*\}/g) ?? [];
    expect(guarded.length).toBe(5);
  });

  it('저장 쪽에서도 한 번 더 막는다 — 화면만 고치면 저장이 샌다', () => {
    expect(SETTINGS).toContain('if (!canTogglePushCategories(pushPrefsState)) return;');
  });

  it('조회 실패를 «기본값 유지» 한 줄로 삼키지 않는다', () => {
    expect(SETTINGS).not.toContain('// 인증 안 됐거나 백엔드 미연결 — 기본값 유지');
    expect(SETTINGS).toContain("setPushPrefsState('failed')");
    expect(SETTINGS).toContain("setPushPrefsState('known')");
  });

  it('저장 실패를 말없이 되돌리지 않는다', () => {
    expect(SETTINGS).toContain('pushPrefsSaveFailAlert(e)');
  });

  it('고지 줄이 화면에 서 있다', () => {
    expect(SETTINGS).toContain('pushPrefsUnknownNote(pushPrefsState, pushPrefsErr)');
  });

  it('★첫 토글 이름을 손으로 적지 않는다★ 사본이 생기면 다시 갈린다', () => {
    expect(SETTINGS).toContain('label={PUSH_EXECUTION_CATEGORY_LABEL}');
    expect(SETTINGS).not.toContain('label="체결 알림 (BUY/SELL)"');
    expect(SETTINGS).not.toContain(`label="${PUSH_EXECUTION_CATEGORY_LABEL}"`);
  });
});


// ── 첫 토글 이름이 «우리 쪽 말» 이 아닌지 ────────────────────────────
// 2026-10-02 · 이 한 줄만 괄호를 `BUY/SELL` 로 채우고 있었다. 형제 넷은 전부 한글이다.
describe('PUSH_EXECUTION_CATEGORY_LABEL', () => {
  it('★영문 내부 값이 고객 글자에 없다★', () => {
    expect(PUSH_EXECUTION_CATEGORY_LABEL).not.toContain('BUY');
    expect(PUSH_EXECUTION_CATEGORY_LABEL).not.toContain('SELL');
    expect(/[A-Za-z]/.test(PUSH_EXECUTION_CATEGORY_LABEL)).toBe(false);
  });

  it('★같은 체결을 두 이름으로 부르지 않는다★ 계좌 「체결」 표의 그 글자를 엮어 쓴다', () => {
    expect(PUSH_EXECUTION_CATEGORY_LABEL).toContain(instanceFillSideLabel('buy'));
    expect(PUSH_EXECUTION_CATEGORY_LABEL).toContain(instanceFillSideLabel('sell'));
    expect(PUSH_EXECUTION_CATEGORY_LABEL).toBe('체결 알림 (매수/매도)');
  });

  it('뜻을 잃지 않았다 — 「체결 알림」 과 괄호·빗금은 그대로다', () => {
    expect(PUSH_EXECUTION_CATEGORY_LABEL.startsWith('체결 알림 (')).toBe(true);
    expect(PUSH_EXECUTION_CATEGORY_LABEL.endsWith(')')).toBe(true);
    expect(PUSH_EXECUTION_CATEGORY_LABEL).toContain('/');
  });

  it('★재서 바꿨다★ 종전보다 짧다 — 줄이 늘어날 수가 없다', () => {
    expect(PUSH_EXECUTION_CATEGORY_LABEL.length).toBeLessThan('체결 알림 (BUY/SELL)'.length);
  });

  it('종전 글자였다면 걸린다(변이 확인)', () => {
    const before = '체결 알림 (BUY/SELL)';
    expect(/[A-Za-z]/.test(before)).toBe(true);
    expect(before.includes(instanceFillSideLabel('buy'))).toBe(false);
  });
});
