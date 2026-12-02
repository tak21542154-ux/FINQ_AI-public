/**
 * **앱 전체**의 고객 화면에 «우리 쪽 말»이 새어 있지 않은지 못질한다.
 *
 * ── 왜 이 파일이 따로 생겼나 ──────────────────────────────────────────────
 * 2026-09-16, 설정 화면에서 「푸시 카테고리 **(서버)**」·「외부 알림 채널 **(v12)**」
 * 를 걷어내고 `settingsScreenSurface.test.ts` 로 못질했다. 그런데 그 시험은
 * **`app/settings.tsx` 한 파일만** 읽는다.
 *
 * 그래서 같은 날 「인스턴스 추가」 화면을 눈으로 보다가 이것을 또 찾았다:
 *
 *     자동 시작 (v16)
 *     데스크톱/백엔드 시작 시 자동으로 인스턴스 가동. … 직접 클릭 불필요.
 *
 * 한 화면만 지키는 시험은 **다음 화면을 못 막는다.** 그래서 범위를 앱 전체로
 * 넓힌 이 파일을 따로 둔다.
 *
 * ── 무엇을 재나 ────────────────────────────────────────────────────────────
 * `app/**` 의 **화면에 나가는 글자**에서 내부 표기를 찾는다. 주석은 뺀다 —
 * 「왜 걷어냈는지」 적어 둔 글이 그 표기를 인용하기 때문이다(실제로 그렇다).
 *
 * ★코드 식별자는 안 센다★ `v16` 같은 글자가 변수명·라우트에 있을 수 있다.
 * 사람이 읽는 자리(`>…<` 텍스트 노드, `title=`·`label=`·`subtitle=` 속성)만 본다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const APP_DIR = resolve(__dirname, '../../app');

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...tsxFiles(p));
    else if (name.endsWith('.tsx') && !name.includes('.test.')) out.push(p);
  }
  return out;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** 사람이 읽는 자리의 글자만 뽑는다. */
function customerText(src: string): string[] {
  const live = stripComments(src);
  const out: string[] = [];
  // JSX 텍스트 노드 — `>한글 섞인 글자<`
  for (const m of live.matchAll(/>([^<>{}\n]*[가-힣][^<>{}\n]*)</g)) out.push(m[1].trim());
  // 고객이 읽는 속성값
  for (const m of live.matchAll(/(?:title|label|subtitle|placeholder)="([^"]+)"/g)) out.push(m[1]);
  return out.filter((t) => t.length > 0);
}

const FILES = tsxFiles(APP_DIR);
const ALL: Array<{ file: string; text: string }> = [];
for (const f of FILES) {
  for (const t of customerText(readFileSync(f, 'utf8'))) {
    ALL.push({ file: f.replace(/\\/g, '/').split('/app/')[1] ?? f, text: t });
  }
}

describe('★한 화면만 지키는 시험은 다음 화면을 못 막는다★ — 범위 자체를 잰다', () => {
  it('앱 화면 파일을 여러 개 읽는다', () => {
    expect(FILES.length).toBeGreaterThan(20);
  });

  it('고객이 읽는 글자를 실제로 뽑아낸다 — 헛돌면 아래가 무의미하다', () => {
    expect(ALL.length).toBeGreaterThan(200);
  });

  it('★이 시험이 «놓쳤던» 그 화면을 실제로 읽는다★', () => {
    expect(FILES.some((f) => f.endsWith('instance-add.tsx'))).toBe(true);
    expect(ALL.some((x) => x.file === 'instance-add.tsx')).toBe(true);
  });
});

describe('내부 버전 표기가 고객 화면에 없다', () => {
  it('(vN) 꼴이 없다', () => {
    const bad = ALL.filter((x) => /\(v\d/i.test(x.text));
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([]);
  });

  it('★되돌아오면 걸리는 자리★ 그 두 글자는 더 이상 없다', () => {
    expect(ALL.some((x) => x.text.includes('자동 시작 (v16)'))).toBe(false);
    expect(ALL.some((x) => x.text.includes('(v12)'))).toBe(false);
  });
});

describe('구현 용어가 고객 화면에 없다', () => {
  // ★「서버」는 막지 않는다★ 「서버에 연결하지 못했습니다」처럼 고객에게 실제로
  //   필요한 말이다. 막는 것은 «우리 내부 구조를 가리키는» 말뿐이다.
  const INTERNAL_WORDS = ['백엔드', '프론트엔드', 'API 키를 하드코딩', 'TODO', 'FIXME'];

  it('내부 용어가 없다', () => {
    const bad = ALL.filter((x) => INTERNAL_WORDS.some((w) => x.text.includes(w)));
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([]);
  });
});

describe('고객 화면이 «투자를 권유» 하지 않는다 (CLAUDE.md 절대 원칙)', () => {
  // ★막는 것은 «단정형» 뿐이다★ 면책 문구(「매수 추천이 아닙니다」)는 그대로 있어야
  //   한다 — 그것까지 막으면 잘 지키는 자리를 벌하게 된다.
  //   ★2026-09-19 에 실제로 나가고 있던 말★ SNIPER 탭 법적 안내가
  //   「봇은 시그널 **추천**만」 이라고 적었다 — 자문이 아님을 밝히려고 있는 배너가
  //   스스로 추천이라고 적은 꼴이다. PC 계좌 연결 화면에도 같은 병이 있었다
  //   (「실계좌 매매 진행을 **추천드립니다**」 — 실자금으로 옮기라는 권유다).
  //
  // ★위 `customerText` 로는 이 자리를 못 잡는다 — 재 보고 알았다★ 그 뽑개의
  //   텍스트 노드 정규식이 줄바꿈을 막고 있어 **한 줄짜리** 글만 본다. 그런데 법적
  //   안내·면책 문구는 길어서 전부 여러 줄로 접혀 있다(그래서 종전 문구를 넣어도
  //   위 시험들은 조용히 통과한다). 여기서는 줄바꿈을 허용해 다시 뽑는다.
  function wrappedText(src: string): string[] {
    const live = stripComments(src);
    const out: string[] = [];
    for (const m of live.matchAll(/>([^<>{}]*[가-힣][^<>{}]*)</g)) {
      const t = m[1].replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    }
    return out;
  }
  const WRAPPED: Array<{ file: string; text: string }> = [];
  for (const f of FILES) {
    for (const t of wrappedText(readFileSync(f, 'utf8'))) {
      WRAPPED.push({ file: f.replace(/\\/g, '/').split('/app/')[1] ?? f, text: t });
    }
  }

  const URGING = ['추천드립니다', '추천합니다', '권장드립니다', '권장합니다', '추천만', '기반 추천'];

  it('뽑개가 헛돌지 않는다 — 여러 줄로 접힌 글을 실제로 읽는다', () => {
    expect(WRAPPED.length).toBeGreaterThan(200);
    expect(WRAPPED.some((x) => x.text.includes('매수 추천이 아닙니다'))).toBe(true);
  });

  it('권유하는 말이 없다', () => {
    const bad = WRAPPED.filter((x) => URGING.some((w) => x.text.includes(w)));
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([]);
  });

  it('★되돌아오면 걸리는 자리★ SNIPER 법적 안내는 이제 «주문을 내지 않는다» 고만 적는다', () => {
    const banner = WRAPPED.find((x) => x.text.includes('시스템 트레이딩 (한국법)'));
    expect(banner, 'SNIPER 탭 법적 안내 배너를 못 찾았다 — 시험이 헛돈다').toBeTruthy();
    expect(banner!.text).toContain('주문을 내지 않습니다');
    expect(banner!.text).not.toContain('추천');
  });

  it('★서버가 안 줄 때 쓰는 면책 사본도 부정형이다★ AI 리서치 화면', () => {
    // 이 줄은 `{best?.disclaimer || '…'}` 라 중괄호 안에 있어 위 뽑개가 못 본다 —
    // 원문(백엔드 `ai_autoresearch.best`)과 **같은 글자**여야 해서 따로 못질한다.
    const src = readFileSync(resolve(APP_DIR, 'ai-research.tsx'), 'utf8');
    expect(src).toContain('투자자문·매수추천이 아닙니다');
    expect(src).not.toContain('백테스트 기반 추천');
  });

  it('면책 문구는 막지 않는다 — 부정형은 그대로 통과한다', () => {
    const keep = 'AI 포착 종목은 기술적 신호 기반 참고 후보이며 매수 추천이 아닙니다.';
    expect(URGING.some((w) => keep.includes(w))).toBe(false);
  });

  it('종전 문구였다면 걸린다(변이 확인)', () => {
    const before = '⚠️ 시스템트레이딩 (한국법): 봇은 시그널 추천만, 실주문은 [예약 매매] 메뉴에서 사용자가 등록해야 실행.';
    expect(URGING.some((w) => before.includes(w))).toBe(true);
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 문구였다면 둘 다 걸린다', () => {
    const before = [
      '자동 시작 (v16)',
      '데스크톱/백엔드 시작 시 자동으로 인스턴스 가동. 한 번 켜면 매번 직접 클릭 불필요.',
    ];
    expect(/\(v\d/i.test(before[0])).toBe(true);
    expect(before[1].includes('백엔드')).toBe(true);
  });

  it('지금 문구는 통과한다', () => {
    const now = [
      '자동 시작',
      '핀큐AI 가 켜질 때 이 계좌를 자동으로 가동합니다. 한 번 켜 두면 매번 직접 시작하지 않아도 됩니다.',
    ];
    for (const t of now) {
      expect(/\(v\d/i.test(t)).toBe(false);
      expect(t.includes('백엔드')).toBe(false);
    }
  });

  it('주석 제거가 헛돌지 않는다 — 걷어내도 화면 코드는 남는다', () => {
    const src = readFileSync(resolve(APP_DIR, 'instance-add.tsx'), 'utf8');
    const live = stripComments(src);
    expect(live).toContain('자동 시작');
    expect(live.length).toBeGreaterThan(1000);
  });
});

// ── 2026-10-17 · 범위를 `app/**` 에서 `src/**` 까지 넓힌다 ────────────────────
//
// ★왜 넓히나 — 이 시험이 여섯 달 내리 못 잡은 자리가 있었다★
// 위 시험들은 `app/**` 의 `.tsx` 만 읽는다(`tsxFiles(APP_DIR)`). 그런데 폰의
// 고객 문구는 **대부분 `src/lib/**` 의 상수**에 모여 있다 — 「실패 문구 한 벌」
// 꼴로 뽑아 두고 화면이 그것을 엮어 쓰는 설계다. 그래서 `src` 쪽 글자는
// 이 그물에 **한 번도 걸리지 않았다**. 2026-10-17 에 세어 보니 거기에
// 「백엔드」로 시작하는 고객 문구가 ★여덟 자리★ 서 있었다(`BACKLOG.md`
// 조각 `ᵈʳᵛ-ᵗᵉˡᶜʰᵃᵗⁱᵈ` 의 ㈐ 가 「다음 회차가 집을 자리」로 적어 둔 그것이다) ::
//   `loginFailNote.LOGIN_NETWORK_TITLE`(「백엔드 연결 실패」) ·
//   `quoteFailNote.DEFAULT_QUOTE_FAIL_HINT`(「백엔드 연결을 확인해 주세요.」) ·
//   `sniperPanelState.SNIPER_STALE_ADVICE` · `sniperTradeLoad.SNIPER_TRADES_UNREAD_ADVICE` ·
//   `brokerSupport` 두 문장 · `store/instances.tsx` 실패 기본값 ·
//   `ui/ConnectionPill` 의 `accessibilityLabel`
// 그 가운데 `DEFAULT_QUOTE_FAIL_HINT` 하나만으로도 홈·계좌·시세·장부·알림
// 여러 화면이 같은 말을 쓴다.
//
// ★무엇을 고객 글자로 보나 — 제품이 이미 세운 잣대를 그대로 쓴다★
// `quoteFailNote.ts` 머리말이 못 박아 둔 것이다 :: 「한글이 한 자라도 있으면
// **사람에게 보이라고 지은 말**이다」. 그래서 **한글이 섞인 문자열 리터럴**만 본다 —
// 서버 칸 이름(`chat_id` 같은 영문 식별자)을 일부러 적는 어댑터·타입 자리는
// 한글이 0자라 애초에 걸리지 않는다(그래서 허용 목록이 **0개**다).
//
// ★아직 안 넓힌 것(§178)★ ⑴ 여러 줄로 접힌 템플릿 리터럴은 안 본다(아래 뽑개가
//   리터럴 안의 줄바꿈을 막는다 — `app/**` 쪽 `wrappedText` 와 같은 한계다) ·
//   ⑵ 영문 칸 이름(snake_case)까지 막는 것은 **허용 목록을 먼저 세워야** 한다 —
//   `src` 에는 서버 payload 를 그대로 적는 자리가 섞여 있다(그쪽은 다음 회차 몫).
describe('★`src/**` 의 고객 문구에도 내부 용어가 없다★ — 그물을 넓힌 자리', () => {
  const SRC_DIR = resolve(__dirname, '..');
  const INTERNAL_WORDS = ['백엔드', '프론트엔드', 'API 키를 하드코딩', 'TODO', 'FIXME'];

  function srcFiles(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules') continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) out.push(...srcFiles(p));
      else if (/\.tsx?$/.test(name) && !name.includes('.test.')) out.push(p);
    }
    return out;
  }

  /** 한글이 섞인 문자열 리터럴 = 사람에게 보이라고 지은 말. */
  function koreanLiterals(src: string): string[] {
    const live = stripComments(src).replace(/(^|[^:])\/\/.*$/gm, '$1');
    const out: string[] = [];
    for (const m of live.matchAll(/(['"`])((?:[^\\\n]|\\.)*?)\1/g)) {
      if (/[가-힣]/.test(m[2])) out.push(m[2]);
    }
    return out;
  }

  const SRC_FILES = srcFiles(SRC_DIR);
  const SRC_TEXT: Array<{ file: string; text: string }> = [];
  for (const f of SRC_FILES) {
    for (const t of koreanLiterals(readFileSync(f, 'utf8'))) {
      SRC_TEXT.push({ file: f.replace(/\\/g, '/').split('/src/')[1] ?? f, text: t });
    }
  }

  it('뽑개가 헛돌지 않는다 — `src` 를 실제로 여러 파일 읽는다', () => {
    expect(SRC_FILES.length).toBeGreaterThan(300);
    expect(SRC_TEXT.length).toBeGreaterThan(500);
  });

  it('★그물이 그 여덟 자리를 실제로 덮는다★', () => {
    const files = new Set(SRC_TEXT.map((x) => x.file));
    for (const f of [
      'lib/loginFailNote.ts',
      'lib/quoteFailNote.ts',
      'lib/sniperPanelState.ts',
      'lib/sniperTradeLoad.ts',
      'lib/brokerSupport.ts',
      'store/instances.tsx',
      'ui/ConnectionPill.tsx',
    ]) {
      expect(files.has(f), `${f} 의 고객 글자를 못 읽었다 — 시험이 헛돈다`).toBe(true);
    }
  });

  it('내부 용어가 없다', () => {
    const bad = SRC_TEXT.filter((x) => INTERNAL_WORDS.some((w) => x.text.includes(w)));
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([]);
  });

  it('★되돌아오면 걸리는 자리★ 그 여덟 문구는 더 이상 없다', () => {
    const all = SRC_TEXT.map((x) => x.text);
    for (const gone of [
      '백엔드 연결 실패',
      '백엔드 연결을 확인해 주세요.',
      '로그인과 백엔드 연결을 확인해주세요.',
      '백엔드에 연결하지 못했습니다.',
      '백엔드 연결됨',
      '백엔드 연결 끊김',
    ]) {
      expect(all.includes(gone), `${gone} 가 되돌아왔다`).toBe(false);
    }
  });

  it('★지금 문구는 통과한다★ 「서버」는 막지 않는다 — 고객에게 실제로 필요한 말이다', () => {
    const all = SRC_TEXT.map((x) => x.text);
    expect(all).toContain('서버 연결 실패');
    expect(all).toContain('서버 연결을 확인해 주세요.');
    expect(all).toContain('로그인과 서버 연결을 확인해주세요.');
    for (const t of ['서버 연결 실패', '서버에 연결하지 못했습니다.']) {
      expect(INTERNAL_WORDS.some((w) => t.includes(w))).toBe(false);
    }
  });

  it('주석은 세지 않는다 — 「왜 걷어냈나」 적은 글이 그 낱말을 인용한다', () => {
    const sample = [
      '// 종전에는 「백엔드 연결 실패」였다',
      "/* 백엔드 detail 을 그대로 전한다 */",
      "const t = '서버 연결 실패';",
    ].join('\n');
    expect(koreanLiterals(sample)).toEqual(['서버 연결 실패']);
  });
});
