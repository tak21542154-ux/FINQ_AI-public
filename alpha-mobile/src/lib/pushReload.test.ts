/**
 * 「알림 설정」을 그 자리에서 다시 읽는 갈래 — 순수 규칙과 **배선**을 같이 못질한다.
 *
 * ★왜 배선까지 세는가★ 순수 함수만 맞아도 화면이 그것을 안 부르면 고객에게는
 * 아무 일도 일어나지 않는다. 이 화면은 `react-native` 를 import 해서 vitest 가
 * 렌더할 수 없으므로(`vitest.config.mts` 머리말), 소스에 무엇이 적혔는지를 센다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PUSH_RELOAD_LABEL,
  shouldOfferPushReload,
  pushReloadButtonValue,
  pushReloadingNote,
} from './pushReload';
import { pushPrefsUnknownNote } from './pushPrefsState';

describe('shouldOfferPushReload', () => {
  it('★평소에는 한 줄도 늘지 않는다★ 둘 다 읽힌 회에는 버튼이 없다', () => {
    expect(shouldOfferPushReload('known', 'known')).toBe(false);
  });

  it('설정을 못 읽은 회에 내놓는다 — 지금은 다섯 토글이 잠겨 있다', () => {
    expect(shouldOfferPushReload('failed', 'known')).toBe(true);
  });

  it('★단말 목록만 못 읽어도 내놓는다★ 그 줄도 다시 물어볼 길이 있어야 한다', () => {
    expect(shouldOfferPushReload('known', 'failed')).toBe(true);
  });

  it('아직 묻는 중이면 내놓지 않는다 — 누를 것이 아직 없다', () => {
    expect(shouldOfferPushReload('loading', 'loading')).toBe(false);
  });
});

describe('pushReloadButtonValue', () => {
  it('요청 중에는 진행을 알린다', () => {
    expect(pushReloadButtonValue(true)).toBe('다시 읽는 중…');
  });

  it('평소에는 값 칸이 비어 있다', () => {
    expect(pushReloadButtonValue(false)).toBeUndefined();
  });
});

describe('pushReloadingNote', () => {
  it('다시 읽는 동안 토글이 잠긴 이유를 적는다', () => {
    const note = pushReloadingNote(true) ?? '';
    expect(note).toContain('다시 읽는 중');
    expect(note).toContain('토글');
  });

  it('다 읽으면 한 글자도 남지 않는다', () => {
    expect(pushReloadingNote(false)).toBeNull();
  });

  it('고객 화면에 API 경로를 적지 않는다', () => {
    expect(pushReloadingNote(true) ?? '').not.toContain('/api/');
  });
});

describe('★고지와 버튼이 어긋나지 않는다★', () => {
  it('못 읽은 회의 고지가 실제 버튼 이름을 그대로 가리킨다', () => {
    const note = pushPrefsUnknownNote('failed') ?? '';
    expect(note).toContain(PUSH_RELOAD_LABEL);
  });

  it('★낡은 길을 더 이상 안내하지 않는다★ 나갔다 오라고 시키지 않는다', () => {
    const note = pushPrefsUnknownNote('failed') ?? '';
    expect(note).not.toContain('나갔다 다시 열면');
  });
});

// ── 배선 ─────────────────────────────────────────────────────────────────────

const SETTINGS = resolve(__dirname, '../../app/settings.tsx');
const src = readFileSync(SETTINGS, 'utf8');

/** 주석을 걷어낸 소스 — 근거를 적은 주석이 시험에 걸리면 안 된다. */
const code = src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

describe('설정 화면 배선', () => {
  it('뽑개가 헛돌지 않는다 — 푸시 섹션이 실제로 잡힌다', () => {
    expect(code).toContain('canTogglePushCategories(pushPrefsState)');
  });

  it('다시 읽기 버튼을 실제로 그린다', () => {
    expect(code).toContain('shouldOfferPushReload(pushPrefsState, pushTokensState)');
    expect(code).toContain('label={PUSH_RELOAD_LABEL}');
    expect(code).toContain('onPress={handleReloadPush}');
  });

  it('★화면 전체를 스켈레톤으로 되돌리지 않는다★ 푸시 두 조회만 다시 부른다', () => {
    const body = code.slice(code.indexOf('async function handleReloadPush'));
    const fn = body.slice(0, body.indexOf('\n  async function loadSettings'));
    expect(fn).toContain('loadPushBlock()');
    expect(fn).not.toContain('setLoading(');
    expect(fn).not.toContain('loadSettings()');
  });

  it('재탭 가드가 있다 — 답이 느리면 고객은 다시 누른다', () => {
    expect(code).toContain('if (pushReloading) return;');
  });

  it('다시 읽는 동안 다섯 토글을 전부 잠근다', () => {
    const disabled = [...code.matchAll(/disabled=\{!canTogglePushCategories\(pushPrefsState\)([^}]*)\}/g)];
    expect(disabled.length).toBe(5);
    for (const m of disabled) expect(m[1]).toContain('|| pushReloading');
  });

  it('잠근 이유를 화면에 적는다', () => {
    expect(code).toContain('pushReloadingNote(pushReloading)');
  });

  it('★다시 읽는 동안 앞서 읽은 사실을 버리지 않는다★ loading 으로 되돌리면 0을 「없다」로 단정한다', () => {
    const body = code.slice(code.indexOf('async function handleReloadPush'));
    const fn = body.slice(0, body.indexOf('\n  async function loadSettings'));
    expect(fn).not.toContain("setPushTokensState('loading')");
    expect(fn).not.toContain("setPushPrefsState('loading')");
  });
});
