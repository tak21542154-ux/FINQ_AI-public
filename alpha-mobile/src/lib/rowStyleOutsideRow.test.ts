// 「가로줄용 스타일」이 세로 자리에 쓰이면 상자가 찌그러진다 — 그 자리를 막는다 (2026-09-17)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// 스토어 제출용 스크린샷을 찍다가 로그인 화면 아래쪽에 **글자 없는 빈 회색 상자**가
// 찍혔다. 고장난 상자가 아니라 **「🔍 Google 로그인」 버튼**이었다 — 라벨이 잘려 있었다.
// 고객이 맨 처음 보는 화면이고, 원스토어 심사관도 이 화면을 본다.
//
// 원인은 스타일 재사용이다.
//   `snsBtn` 은 `flex: 1` 을 갖는다 — 카카오/네이버가 들어 있는 `snsRow`(가로) 안에서
//   「너비를 반씩 나눈다」는 뜻이다. 그런데 구글 버튼만 그 행 **밖**에 있으면서 같은
//   `snsBtn` 을 쓴다. 세로 컨테이너에서 `flex: 1` 은 `flexBasis: 0` 이라
//   **높이가 내용이 아니라 «남는 공간»** 으로 정해진다. 남는 공간이 없으면 0 으로
//   찌그러지고 글자가 통째로 잘린다.
//
// ★눈으로만 잡을 수 있는 결함이었다★ 타입도 통과하고 린트도 통과한다. 화면을
//   실제로 찍어 보기 전까지 아무도 모른다. 그래서 글자로 재는 시험을 남긴다.
//
// ── 무엇을 재나 ────────────────────────────────────────────────────────────
// `app/login.tsx` 를 글자로 읽어, **가로 전용 스타일**(`flex: 1` 을 가진 스타일)을
// 쓰는 `<TouchableOpacity>` 가 가로 컨테이너 밖에 있으면 짝 스타일이 `flex: 0` 으로
// 되돌리는지 본다. 되돌리지 않으면 실패다.
//
// ★일반 규칙이 아니라 «이 화면» 을 잰다★ 프로젝트 전체 JSX 를 파싱하는 규칙을 짜면
//   오탐이 나고, 오탐이 나는 시험은 곧 무시된다. 지금 실제로 다친 화면 하나를 못질한다.

import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const LOGIN = resolve(__dirname, '../../app/login.tsx');
const src = existsSync(LOGIN) ? readFileSync(LOGIN, 'utf-8') : '';

/** `styles.X: { … }` 블록 하나를 꺼낸다(중첩 없음 — StyleSheet 는 한 겹이다). */
function styleBlock(name: string): string | null {
  const m = new RegExp(`\\n  ${name}:\\s*\\{([\\s\\S]*?)\\n  \\},`).exec(src);
  return m ? m[1] : null;
}

/** 주석을 뺀 본문 — 주석에 적힌 `flex: 1` 을 선언으로 세지 않기 위해. */
function withoutComments(s: string): string {
  return s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('시험이 헛돌지 않는지 먼저', () => {
  it('로그인 화면을 실제로 읽었다', () => {
    expect(existsSync(LOGIN), LOGIN).toBe(true);
    expect(src.length).toBeGreaterThan(1000);
  });

  it('재려는 스타일들이 실존한다', () => {
    // 이름이 바뀌면 아래 단언들이 조용히 통과해 버린다 — 그 전에 여기서 죽는다.
    for (const n of ['snsBtn', 'snsBtnGoogle', 'snsRow']) {
      expect(styleBlock(n), `styles.${n} 을 못 찾았다`).not.toBeNull();
    }
  });

  it('전제가 유효하다 — snsBtn 은 가로 전용(flex: 1)이고 snsRow 는 가로다', () => {
    expect(withoutComments(styleBlock('snsBtn')!)).toMatch(/flex:\s*1/);
    expect(withoutComments(styleBlock('snsRow')!)).toMatch(/flexDirection:\s*'row'/);
  });
});

describe('★가로줄 밖으로 나온 버튼은 flex 를 되돌린다★', () => {
  it('구글 버튼은 snsRow 밖에 있다', () => {
    // 행 안이었다면 이 시험 자체가 필요 없다 — 전제를 못질한다.
    const row = /<View style=\{styles\.snsRow\}>([\s\S]*?)<\/View>/.exec(src);
    expect(row, 'snsRow 컨테이너를 못 찾았다').not.toBeNull();
    expect(row![1]).toContain('snsBtnKakao');
    expect(row![1]).toContain('snsBtnNaver');
    expect(row![1]).not.toContain('snsBtnGoogle');
  });

  it('구글 버튼은 여전히 snsBtn 을 함께 쓴다', () => {
    expect(src).toMatch(/styles\.snsBtn,\s*styles\.snsBtnGoogle/);
  });

  it('★그래서 snsBtnGoogle 이 flex 를 0 으로 되돌려야 한다★', () => {
    const block = withoutComments(styleBlock('snsBtnGoogle')!);
    expect(
      /flex:\s*0/.test(block),
      'snsBtnGoogle 에 `flex: 0` 이 없다 — 세로 자리에서 flexBasis 가 0 이 되어 ' +
        '버튼 높이가 «남는 공간»으로 정해지고, 라벨이 잘려 «빈 상자» 로 보인다.',
    ).toBe(true);
  });

  it('flex: 1 을 도로 넣어 두지 않았다', () => {
    expect(withoutComments(styleBlock('snsBtnGoogle')!)).not.toMatch(/flex:\s*1/);
  });
});

describe('버튼에 실제로 라벨이 있다', () => {
  it('세 SNS 버튼 모두 글자를 가진다 — 빈 버튼을 내보내지 않는다', () => {
    for (const label of ['카카오 로그인', '네이버 로그인', 'Google 로그인']) {
      expect(src, label).toContain(label);
    }
  });

  it('구글 버튼의 글자 색이 배경과 같지 않다', () => {
    // 「안 보인다」의 다른 원인 — 색이 같으면 상자만 남는다.
    const btn = withoutComments(styleBlock('snsBtnGoogle')!);
    const txt = withoutComments(styleBlock('snsBtnGoogleText')!);
    const bg = /backgroundColor:\s*([^,\n]+)/.exec(btn)?.[1]?.trim();
    const fg = /color:\s*([^,\n]+)/.exec(txt)?.[1]?.trim();
    expect(bg, '배경색 선언을 못 찾았다').toBeTruthy();
    expect(fg, '글자색 선언을 못 찾았다').toBeTruthy();
    expect(fg).not.toBe(bg);
  });
});

describe('세로 자리의 다른 버튼도 같은 덫에 안 걸렸는지', () => {
  it('생체인증 버튼은 가로 전용 스타일을 쓰지 않는다', () => {
    // 이 버튼은 조건부로만 떠서 스크린샷에 안 잡힌다 — 눈으로는 못 본다.
    expect(src).toMatch(/style=\{styles\.biometricBtn\}/);
    expect(src).not.toMatch(/styles\.snsBtn,\s*styles\.biometricBtn/);
    expect(withoutComments(styleBlock('biometricBtn')!)).not.toMatch(/flex:\s*1/);
  });
});


// ── 같은 덫을 폰 전체에서 세어 봤다 (BACKLOG ᵍᵇᵗⁿ-b · 2026-09-17) ──────────────
// `app`·`src`·`components` 의 tsx 81개를 훑어, **가로 컨테이너 안에서도 쓰고 밖에서도
// 쓰는 `flex: 1` 스타일**을 찾았다. 후보 4건 중 실제로 찌그러지는 것은 **하나**였다.
//   · `crypto-home.statItem` · `portfolio.kpiCard` — 훑개의 태그 스택 오탐이다
//     (둘 다 늘 가로줄 안에 있다). 고칠 것 없음.
//   · `order.noteText` — 바깥 자리(`closedNoteBody`)가 **높이가 정해지지 않은** 세로
//     통이다. 본체 높이가 미정이면 `flexBasis: 0` 은 내용 높이로 되돌아간다 → 멀쩡.
//   · `notifications.countsNote` — ★진짜★ 아래에서 잰다.
// 안 겪은 문제를 만들어 고치지 않는다는 규칙대로, 나머지 셋은 손대지 않았다.

const NOTI = resolve(__dirname, '../../app/notifications.tsx');
const noti = existsSync(NOTI) ? readFileSync(NOTI, 'utf-8') : '';

/** 알림 화면의 `styles.X` 블록 — 여러 줄짜리와 한 줄짜리(`x: { flex: 0 },`) 둘 다. */
function notiBlock(name: string): string | null {
  // 정규식 대신 글자로 찾는다 — 한 줄짜리와 여러 줄짜리를 같은 방법으로 받기 위해.
  const at = noti.indexOf('\n'+'  '+name+':');
  if (at < 0) return null;
  const open = noti.indexOf('{', at);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < noti.length; i++) {
    if (noti[i] === '{') depth++;
    else if (noti[i] === '}') { depth--; if (depth === 0) return noti.slice(open + 1, i); }
  }
  return null;
}

// ★글자 하나로 맞추지 않는다★ 예전에는 `style={styles.countsNote}` 를 **정확히** 찾고
// `style={[styles.countsNote, styles.countsNoteSolo]}` 를 **정확히** 찾았다. 그러다
// 큰글씨 배율을 따라가려고 화면이 줄 높이를 얹으면서(`countsNoteLH` · `5dac18a7e` ·
// `ec23872e4`) 스타일 배열에 원소가 하나 더 끼었고, 두 단언이 **화면은 멀쩡한데** 빨강이
// 됐다. 늘 빨강인 시험은 아무것도 안 지킨다 — `countsNoteSolo` 를 지워도 여전히 빨강이라
// 아무도 못 알아챈다. 그래서 «배열에 그 스타일이 들었는가»로 본다. 원소가 더 끼어도 견딘다.

/** `style={…}` 의 균형 잡힌 중괄호 «안쪽» 을 전부 꺼낸다(배열·객체·중첩 모두). */
function styleAttrs(src: string): { body: string; at: number }[] {
  const out: { body: string; at: number }[] = [];
  const needle = 'style={';
  for (let at = src.indexOf(needle); at >= 0; at = src.indexOf(needle, at + 1)) {
    const open = at + needle.length - 1;
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) { out.push({ body: src.slice(open + 1, i), at }); break; }
      }
    }
  }
  return out;
}

/** 스타일 목록이 `styles.<name>` 을 원소로 갖는가. 이름이 긴 짝(`countsNoteSolo`)에 안 걸린다. */
function usesStyle(body: string, name: string): boolean {
  return new RegExp(`styles\\.${name}\\b`).test(withoutComments(body));
}

/** `styles.countsNote` 를 쓰는 스타일 목록만 추린다(글자 위치를 함께 준다). */
function countsNoteStyles(src: string): { body: string; at: number }[] {
  return styleAttrs(src).filter((s) => usesStyle(s.body, 'countsNote'));
}

/** `countsNoteRow`(가로) 컨테이너가 차지하는 글자 구간 — 안/밖을 위치로 가른다. */
function rowSpan(): [number, number] {
  const m = /<View style=\{styles\.countsNoteRow\}>([\s\S]*?)<\/View>/.exec(noti);
  return m ? [m.index, m.index + m[0].length] : [-1, -1];
}

describe('★알림 화면: 조회 실패 사유 한 줄이 화면 절반을 먹지 않는다★', () => {
  it('알림 화면을 실제로 읽었다', () => {
    expect(existsSync(NOTI), NOTI).toBe(true);
    expect(noti.length).toBeGreaterThan(1000);
  });

  it('재려는 스타일들이 실존한다', () => {
    for (const n of ['countsNote', 'countsNoteRow', 'countsNoteSolo', 'container']) {
      expect(notiBlock(n), `styles.${n} 을 못 찾았다`).not.toBeNull();
    }
  });

  it('전제가 유효하다 — countsNote 는 가로 전용이고, 옆의 목록도 남는 높이를 먹는다', () => {
    expect(withoutComments(notiBlock('countsNote')!)).toMatch(/flex:\s*1/);
    expect(withoutComments(notiBlock('countsNoteRow')!)).toMatch(/flexDirection:\s*'row'/);
    // 바깥 자리의 부모(`container`)는 **높이가 정해진** 세로 통이다. 그래서 여기서는
    // `flexBasis: 0` 이 내용 높이로 되돌아가지 않고 실제로 해석된다.
    expect(withoutComments(notiBlock('container')!)).toMatch(/flex:\s*1/);
    // 형제인 목록도 flex: 1 이라 «남는 높이를 반씩» 나눈다 — 이게 반토막의 원인이다.
    expect(noti).toMatch(/<ScrollView[\s\S]{0,40}style=\{\{ flex: 1 \}\}/);
  });

  it('행 «안»에서 쓰는 자리는 되돌리지 않는다 — 거기선 flex: 1 이 맞다', () => {
    const [from, to] = rowSpan();
    expect(from, 'countsNoteRow 컨테이너를 못 찾았다').toBeGreaterThanOrEqual(0);
    const inside = countsNoteStyles(noti).filter((s) => s.at > from && s.at < to);
    expect(inside.length, '행 «안»의 countsNote 글줄이 하나가 아니다').toBe(1);
    expect(
      usesStyle(inside[0].body, 'countsNoteSolo'),
      '행 «안»의 글줄까지 flex 를 0 으로 되돌렸다 — 거기선 남는 너비를 먹어야 ' +
        '[더 보기] 가 오른쪽 끝에 선다.',
    ).toBe(false);
  });

  it('★행 «밖»(세로 자리)의 사유 줄은 하나도 빠짐없이 flex 를 0 으로 되돌린다★', () => {
    // ★자리가 넷이다★ 조회 실패 사유(`counts.kind === 'unknown'`) · 일부 실패 고지 ·
    // 읽음 상태 조회 실패 · 읽음 상태 저장 실패. 넷 다 고객이 목록을 가장 보고 싶어
    // 하는 순간이라, 이 중 **하나라도** 되돌리지 않으면 그 회에 목록이 반토막 난다.
    // 예전 시험은 첫째 자리만 봤다 — 나머지 셋은 아무도 안 지키고 있었다.
    const [from, to] = rowSpan();
    expect(from, 'countsNoteRow 컨테이너를 못 찾았다').toBeGreaterThanOrEqual(0);
    const solo = countsNoteStyles(noti).filter((s) => s.at < from || s.at > to);
    expect(solo.length, '세로 자리의 countsNote 글줄을 못 찾았다').toBeGreaterThanOrEqual(4);
    for (const { body } of solo) {
      expect(
        usesStyle(body, 'countsNoteSolo'),
        '세로 자리의 사유 줄이 countsNoteSolo 로 flex 를 되돌리지 않는다 — ' +
          '남는 높이를 목록과 반씩 나눠 가져 알림 목록이 반토막 난다. ' +
          `문제의 자리 :: style={${body.trim()}}`,
      ).toBe(true);
    }
    expect(withoutComments(notiBlock('countsNoteSolo')!)).toMatch(/flex:\s*0/);
  });

  it('flex: 1 을 도로 넣어 두지 않았다', () => {
    expect(withoutComments(notiBlock('countsNoteSolo')!)).not.toMatch(/flex:\s*1/);
  });
});
