/**
 * 설정 화면이 **같은 것을 두 번 묻지 않는지**, 그리고 **우리 쪽 말을 고객에게
 * 내보이지 않는지** — 소스를 직접 읽어 못질한다.
 *
 * ── 왜 생겼나(2026-09-16 · 에뮬레이터 + 운영 API 실측) ─────────────────────
 * 로그인한 채 설정을 열었더니 알림 토글이 **두 벌** 있었다:
 *
 *     알림 설정              |  푸시 카테고리 (서버)
 *     체결 알림              |  체결 알림 (BUY/SELL)
 *     목표도달 알림          |  목표 도달 알림
 *     손절 알림              |  손절 알림          ← 글자까지 똑같다
 *     오류 알림              |  시스템 / AI 신호 알림
 *
 * 위쪽은 **아무 일도 하지 않았다**:
 *   · 저장처 `POST /api/sync/notifications` 는 운영에서 **404**(실측).
 *   · 실패는 `sync.ts` 가 삼키고(`catch → return false`) 호출부는 그 값을 안 본다.
 *   · 실패하면 로컬에도 안 남는다(`setItem` 이 `post` 뒤) → 나갔다 오면 되살아난다.
 *   · 발송을 실제로 가르는 것은 `is_category_enabled()`(=`/api/push/preferences`)
 *     하나뿐이고, `/api/sync/notifications` 를 발송 시 읽는 백엔드 코드는 0곳이다.
 * 즉 고객이 위에서 「손절 알림」을 꺼도 손절 알림은 계속 왔다.
 *
 * 덤으로 고객 화면에 우리 쪽 말이 새어 있었다 — 「푸시 카테고리 **(서버)**」,
 * 「외부 알림 채널 **(v12)**」. 둘 다 고객이 읽을 말이 아니다.
 *
 * ── 왜 소스를 읽는 시험인가 ────────────────────────────────────────────────
 * 이 화면은 `react-native` 를 import 해서 vitest 가 렌더할 수 없다
 * (`vitest.config.mts` 머리말). 그래서 **글자 그대로**를 센다 — 렌더 결과가
 * 아니라 소스에 무엇이 적혀 있는지를 본다. 되돌아오면 여기서 걸린다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SETTINGS = resolve(__dirname, '../../app/settings.tsx');
const src = readFileSync(SETTINGS, 'utf8');

/**
 * 주석을 걷어낸 소스. ★근거를 적은 주석이 시험에 걸리면 안 된다★
 * 이 파일의 검사들은 「화면에 나가는 글자」를 재는 것이지 「무엇을 왜 고쳤는지
 * 적어 둔 글」을 재는 것이 아니다. 주석은 오히려 그 글자를 **인용**하게 된다.
 */
function withoutComments(): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')   // 블록 주석 · JSX 주석 안쪽
    .replace(/^\s*\/\/.*$/gm, '');       // 줄 주석
}

/** 화면에 실제로 그려지는 섹션 이름만 뽑는다(주석 안의 글자는 안 센다). */
function sectionTitles(): string[] {
  return [...src.matchAll(/<SectionHeader\s+title="([^"]+)"\s*\/>/g)].map((m) => m[1]);
}

describe('★같은 것을 두 번 묻지 않는다★', () => {
  it('섹션 이름이 겹치지 않는다', () => {
    const titles = sectionTitles();
    const dup = titles.filter((t, i) => titles.indexOf(t) !== i);
    expect(dup).toEqual([]);
  });

  it('섹션이 하나 이상 잡힌다 — 정규식이 헛돌면 위 검사가 무의미하다', () => {
    expect(sectionTitles().length).toBeGreaterThan(5);
  });

  it('「알림 설정」은 정확히 한 곳이다', () => {
    expect(sectionTitles().filter((t) => t === '알림 설정')).toHaveLength(1);
  });

  it('★죽은 저장처를 다시 부르지 않는다★ `/api/sync/notifications` 는 운영에서 404 다', () => {
    // 주석에서 근거로 «언급» 하는 것은 괜찮다 — 실제 호출만 막는다.
    expect(src).not.toMatch(/syncService\.notifications\.toServer\s*\(/);
    expect(src).not.toMatch(/syncService\.notifications\.getLocal\s*\(/);
  });

  it('발송을 실제로 가르는 쪽은 그대로 쓴다', () => {
    expect(src).toContain('setPushPreferences');
    expect(src).toContain('getPushPreferences');
  });
});

describe('★고객 화면에 우리 쪽 말을 내보이지 않는다★', () => {
  const INTERNAL = [
    /\(v\d/i,          // (v12) (v9.4)
    /\(서버\)/,
    /\(백엔드\)/,
    /\bTODO\b/,
    /\bFIXME\b/,
  ];

  it('섹션 이름에 내부 표기가 없다', () => {
    for (const t of sectionTitles()) {
      for (const bad of INTERNAL) {
        expect(t, `섹션 이름에 내부 표기: ${t}`).not.toMatch(bad);
      }
    }
  });

  it('★되돌아오면 걸리는 자리★ 예전 이름 둘은 더 이상 없다', () => {
    const titles = sectionTitles();
    expect(titles).not.toContain('푸시 카테고리 (서버)');
    expect(titles).not.toContain('외부 알림 채널 (v12)');
  });

  it('그 자리의 지금 이름은 고객의 말이다', () => {
    const titles = sectionTitles();
    expect(titles).toContain('알림 설정');
    expect(titles).toContain('외부 알림 채널');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('내부 표기 규칙은 실제로 걸러 낸다', () => {
    const INTERNAL = /\(v\d|\(서버\)/;
    expect('푸시 카테고리 (서버)').toMatch(INTERNAL);
    expect('외부 알림 채널 (v12)').toMatch(INTERNAL);
    // 지금 이름들은 통과해야 한다.
    expect('알림 설정').not.toMatch(INTERNAL);
    expect('외부 알림 채널').not.toMatch(INTERNAL);
  });

  it('중복 판정은 실제로 중복을 잡는다', () => {
    const t = ['알림 설정', '보안', '알림 설정'];
    expect(t.filter((x, i) => t.indexOf(x) !== i)).toEqual(['알림 설정']);
  });
});

describe('★버전을 «두 개» 보여 주지 않는다★ (2026-09-16)', () => {
  it('화면에 나가는 코드 어디에도 «박힌» 버전 번호가 없다', () => {
    // ★약한 검사를 쓰지 않는다★ 처음엔 `<Text>'...'</Text>` 처럼 «따옴표 친»
    //   글자만 훑었는데, 문제의 줄은 `<Text ...>v10.3 · 5자산군</Text>` 라
    //   따옴표가 없어 **한 번도 안 걸렸다**. 헛도는 시험은 없는 것보다 나쁘다.
    //   그래서 주석을 걷어낸 소스 «전체» 에서 vN.N 꼴을 찾는다.
    const hits = [...withoutComments().matchAll(/v\d+\.\d+(\.\d+)?/g)].map((m) => m[0]);
    expect(hits, `화면 코드에 박힌 버전: ${hits.join(', ')}`).toEqual([]);
  });

  it('★되돌아오면 걸리는 자리★ 그 글자가 «그려지는» 자리에 없다', () => {
    // 주석은 뺀다 — 왜 걷어냈는지 적은 글이 그 글자를 인용하기 때문이다.
    const live = withoutComments();
    expect(live).not.toContain('v10.3');
    expect(live).not.toContain('5자산군');
  });

  it('주석 제거가 헛돌지 않는다 — 걷어내도 화면 코드는 남는다', () => {
    const live = withoutComments();
    expect(live).toContain('<SectionHeader');
    expect(live.length).toBeGreaterThan(1000);
  });

  it('버전은 여전히 설정에서 «읽어» 온다 — 지우기만 한 것이 아니다', () => {
    expect(src).toContain('Constants.expoConfig?.version');
  });
});

describe('버전 검사가 실제로 옛 줄을 잡는지(변이 확인)', () => {
  it('종전 코드 그대로면 걸린다', () => {
    const before = "<Text style={styles.rowValue}>v10.3 · 5자산군</Text>";
    expect([...before.matchAll(/v\d+\.\d+(\.\d+)?/g)].map((m) => m[0])).toEqual(['v10.3']);
  });

  it('따옴표만 보는 옛 방식이었다면 «못» 잡았다 — 그래서 바꿨다', () => {
    const before = "<Text style={styles.rowValue}>v10.3 · 5자산군</Text>";
    const quotedOnly = [...before.matchAll(/<Text[^>]*>\s*\{?\s*'([^']*)'\s*\}?\s*<\/Text>/g)];
    expect(quotedOnly).toEqual([]);
  });
});

describe('★조회가 넘어진 자리마다 그 자리에서 다시 읽을 수 있다★ (2026-09-19)', () => {
  it('차단 수 조회의 사유를 버리는 `catch {}` 가 없다', () => {
    const live = withoutComments();
    // 종전: `try { setBlockCount(blocks.data.count) } catch { setBlockCount(null) }`
    expect(live).not.toContain('setBlockCount');
    expect(live).toContain('communityBlockCountState');
  });

  it('차단 수만 다시 읽는 길이 있다 — `loadSettings()` 전체가 아니다', () => {
    const live = withoutComments();
    expect(live).toContain('async function loadBlocks()');
    expect(live).toContain('async function handleReloadBlocks()');
    // 다시 읽기는 차단 수만 부른다 — 생체인증·테마까지 다시 묻지 않는다.
    const body = live.slice(live.indexOf('async function handleReloadBlocks()'));
    expect(body.slice(0, body.indexOf('}\n\n'))).not.toContain('loadSettings');
  });

  it('그 버튼이 실제로 화면에 붙어 있다 — 함수만 있고 안 부르면 헛것이다', () => {
    const live = withoutComments();
    expect(live).toContain("text: '다시 시도', onPress: handleReloadBlocks");
  });

  it('★막다른 문장이 되돌아오면 걸린다★', () => {
    const live = withoutComments();
    expect(live).not.toContain('차단 정보를 불러오지 못했습니다');
  });

  it('진행 중 재탭 가드가 있다 — 응답이 느리면 고객은 다시 누른다', () => {
    const live = withoutComments();
    expect(live).toContain('if (blocksReloading) return;');
  });

  it('이 시험이 헛돌지 않는다 — 훑는 소스에 그 줄이 실제로 있다', () => {
    const live = withoutComments();
    expect(live).toContain('차단한 작성자');
    expect(live).toContain('handleClearBlocks');
  });
});

describe('★생체인증 조회 하나가 설정 화면 전체를 닫아 버리지 않는다★ (2026-09-19)', () => {
  it('세 조회가 `settle` 로 갈린다 — 날것 `Promise.all` 은 하나가 던지면 통째로 멎는다', () => {
    const live = withoutComments();
    expect(live).toContain('settle(biometricService.isAvailable())');
    expect(live).toContain('settle(biometricService.isEnabled())');
    expect(live).toContain('settle(biometricService.getType())');
    // 종전 꼴이 되돌아오면 걸린다.
    expect(live).not.toMatch(/Promise\.all\(\[\s*biometricService\./);
  });

  it('★무슨 일이 있어도 스켈레톤에서는 내린다★ `setLoading(false)` 가 `finally` 안에 있다', () => {
    const live = withoutComments();
    const at = live.indexOf('async function loadSettings()');
    expect(at).toBeGreaterThan(-1);
    const body = live.slice(at, at + 700);
    expect(body).toMatch(/try\s*\{[\s\S]*\}\s*finally\s*\{[\s\S]*setLoading\(false\)/);
  });

  it('생체인증 블록만 다시 읽는 길이 있다 — `loadSettings()` 전체가 아니다', () => {
    const live = withoutComments();
    expect(live).toContain('async function loadBiometricBlock()');
    expect(live).toContain('async function handleReloadBio()');
    const at = live.indexOf('async function handleReloadBio()');
    const body = live.slice(at + 1, live.indexOf('async function', at + 1));
    expect(body).toContain('loadBiometricBlock');   // 훑는 범위가 맞다
    expect(body).not.toContain('loadSettings');
    expect(live).toContain('if (bioReloading) return;');   // 재탭 가드
  });

  it('그 버튼이 실제로 화면에 붙어 있다 — 함수만 있고 안 부르면 헛것이다', () => {
    const live = withoutComments();
    expect(live).toContain('onPress={handleReloadBio}');
    expect(live).toContain('label={BIOMETRIC_RELOAD_LABEL}');
  });

  it('★못 읽은 회에 「지원하지 않습니다」 라고 단정하지 않는다(§178)★', () => {
    const live = withoutComments();
    // 그 문장은 이제 순수함수 안에만 있다 — 화면은 판정 결과만 그린다.
    expect(live).not.toContain('이 기기는 생체인증을 지원하지 않습니다');
    expect(live).toContain('biometricSettingsState(');
    expect(live).toContain('{bio.note ?');
  });

  it('이 시험이 헛돌지 않는다 — 훑는 소스에 그 줄이 실제로 있다', () => {
    const live = withoutComments();
    expect(live).toContain('icon="finger-print"');
    expect(live).toContain('handleBiometricToggle');
  });
});
