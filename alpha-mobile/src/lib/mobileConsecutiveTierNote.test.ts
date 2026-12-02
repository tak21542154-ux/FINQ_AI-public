import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import {
  mobileConsecutiveTierNote,
  MOBILE_CONSECUTIVE_TIER_TRIGGER_PATH,
  MOBILE_CONSECUTIVE_TIER_ROUTE,
} from './mobileConsecutiveTierNote';
import { DEFAULT_SETTINGS } from '../store/settings';
import { SCHEDULED_NEW_ROUTE } from './scheduledResumeGuide';

/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿᶜᵒⁿˢᵉᶜ` — 폰 「매수전략 설정 › 연속 차수 매수금지」 가 ⟪기본값 켜짐⟫
 *   으로 서 있는데 그 값을 읽는 자리가 0곳이었다★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 켠 고객에게만 말하는가 — ★기본값이 켜짐이므로 ⟪끈 고객에게 0픽셀⟫ 이다★
 *      (PC 조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ` 는 기본값이 꺼짐이라 ⟪전원에게 0픽셀⟫ 이었다 —
 *      그 ★차이⟫ 를 여기서 못박는다).
 *   ⑵ ★근거를 소스로 다시 센다★ — 기본값이 켜짐인가 · 이 값을 읽는 자리가 토글 밖에
 *      0곳인가 · 「예약 매매」 등록 폼에 그 칸이 0개인가 · 엔진에 그 개념이 0개인가.
 *      이 중 하나라도 바뀌면(그 문이 생기면) 이 시험이 ★먼저 빨개져★ 문장을 고치게 한다.
 *   ⑶ ★없는 길을 가리키지 않는가★ — 안내가 가리키는 화면과 그 칸이 둘 다 있는가.
 *   ⑷ ★화면이 그 판정을 실제로 부르는가★ — 배선이 빠지면 고객 화면은 0픽셀이다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 *
 * ★소스를 읽는 잣대는 줄끝을 LF 로 맞춰 읽는다★ 이 저장소는 `core.autocrlf=true` 라
 * 워킹트리 소스가 CRLF 다(조각 `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ` 가 세워 둔 함정).
 */

const SCREEN = 'app/(tabs)/system.tsx';
const STORE = 'src/store/settings.ts';
const FORM = 'app/scheduled-new.tsx';
const ENGINE = '../alpha-backend/app/engine/scheduled_strategy_engine.py';
const ROOT = resolve(__dirname, '../..');

function src(rel: string): string {
  const p = resolve(ROOT, rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

/** `app/`·`src/` 아래 폰 소스 전부(node_modules·빌드 산출물 제외). */
function walk(rel: string, exts: string[]): string[] {
  const out: string[] = [];
  const base = resolve(ROOT, rel);
  if (!existsSync(base)) throw new Error(`폴더를 못 찾았다: ${base}`);
  const stack = [base];
  while (stack.length) {
    const dir = stack.pop()!;
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) stack.push(p);
      else if (exts.includes(extname(p))) out.push(p);
    }
  }
  return out;
}

describe('⑴ 켠 고객에게만 말한다 — ★기본값이 켜짐이다★', () => {
  it('켜져 있으면 ⟪무엇이 실제로 일어나는가⟫ 와 ⟪갈 곳⟫ 을 준다', () => {
    const n = mobileConsecutiveTierNote({ blockContinuous: true });
    expect(n).not.toBeNull();
    expect(n!.body).toContain('이 값을 읽는 화면·엔진이 0곳');
    // ★맨 위 띠가 보내는 그 폼에도 없다는 말이 빠지면 이 칸은 띠의 되풀이다★
    expect(n!.body).toContain('「예약 매매」 등록에도 그 칸이 없고');
    // ★엔진이 실제로 보는 것을 적는다★
    expect(n!.body).toContain('「하락 트리거」만큼 떨어지면');
    expect(n!.cta).toContain(MOBILE_CONSECUTIVE_TIER_TRIGGER_PATH);
  });

  it('★끈 고객·모르는 회에는 0픽셀★ — 「미사용」 은 엔진 동작과 맞는 사실이다', () => {
    expect(mobileConsecutiveTierNote({ blockContinuous: false })).toBeNull();
    expect(mobileConsecutiveTierNote({ blockContinuous: null })).toBeNull();
    expect(mobileConsecutiveTierNote({ blockContinuous: undefined })).toBeNull();
    expect(mobileConsecutiveTierNote({})).toBeNull();
  });

  it('★기본값 고객에게는 ⟪선다⟫ — PC 와 ★반대★ 다(그것이 이 조각의 사유다)★', () => {
    // PC(`useEnvSettingsStore.ts` 기본값 false)는 ⟪아무것도 안 고친 고객에게 0픽셀⟫
    // 이었다. 폰은 기본값이 true 라 ⟪전원⟫ 이 켜진 「사용」 을 본다 — 그래서 선다.
    expect(DEFAULT_SETTINGS.blockContinuous).toBe(true);
    expect(
      mobileConsecutiveTierNote({ blockContinuous: DEFAULT_SETTINGS.blockContinuous }),
    ).not.toBeNull();
  });
});

describe('⑵ 근거를 소스로 다시 센다 — 하나라도 바뀌면 이 시험이 먼저 빨개진다', () => {
  it('저장소 기본값이 ⟪켜짐⟫ 이고 화면도 켜진 채 시작한다', () => {
    expect(src(STORE)).toContain('blockContinuous: true');
    expect(src(SCREEN)).toContain('useState(true)');
  });

  it('★이 값을 읽는 자리가 토글 밖에 0곳이다★ — 폰 전체를 센다', () => {
    const files = [...walk('app', ['.ts', '.tsx']), ...walk('src', ['.ts', '.tsx'])];
    const hits: string[] = [];
    for (const f of files) {
      // 이 한 벌과 그 시험은 ⟪말하는 쪽⟫ 이라 세지 않는다.
      if (f.includes('mobileConsecutiveTierNote')) continue;
      const body = readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
      body.split('\n').forEach((line, i) => {
        if (line.includes('blockContinuous')) hits.push(`${f}:${i + 1}`);
      });
    }
    // 선언 2줄 + 화면의 상태 1 · 읽어오기 1 · 저장 1 · 토글 3줄 = 8
    // + 이 조각이 화면에 세운 판정 호출 1줄 = 9
    // ★2026-10-11 — PC·서버 동기화로 +6줄★ `settingsSync.ts`(서버 공통 이름
    //   `consecutiveBuyBlock` 으로 옮겨 적는 2줄) + `settingsSync.test.ts`
    //   (그 변환을 검증하는 4줄). 등록 폼(scheduled-new)에는 여전히 0건이다 —
    //   아래 줄이 그대로 지킨다.
    expect(hits.length).toBe(15);
    expect(hits.filter((h) => h.includes('settings.ts')).length).toBe(2);
    expect(hits.filter((h) => h.includes('system.tsx')).length).toBe(7);
    // ★등록 폼에는 0건이다★ — 아래 ⑶ 이 같은 말을 한 번 더 한다.
    expect(hits.filter((h) => h.includes('scheduled-new')).length).toBe(0);
  });

  it('★「예약 매매」 등록 폼에 그 칸이 0개다★ — 맨 위 띠가 보내는 그 화면이다', () => {
    const form = src(FORM);
    expect(form).not.toContain('blockContinuous');
    expect(form).not.toContain('연속 차수');
    // ★대신 ⟪하락 트리거⟫ 는 실제로 있고 실린다★ — 안내가 가리키는 그 칸이다.
    expect(form).toContain('하락 트리거');
    expect(form).toContain('dca_drop_pct:');
  });

  it('★엔진에 「연속 차수」 를 막는 칸이 0개다★ — `consecutive` 는 전부 ⟪최종실패⟫ 다', () => {
    const engine = src(ENGINE);
    // 다음 차수를 가르는 그 함수.
    expect(engine).toContain('def _dca_should_add(');
    const hits = engine.split('\n').filter((l) => l.includes('consecutive'));
    expect(hits.length).toBeGreaterThan(0);
    // ★하나라도 ⟪최종실패 서킷브레이커⟫ 가 아니면 빨개진다★ (그 문이 생겼다는 뜻이다)
    for (const l of hits) {
      expect(l.toLowerCase()).toContain('consecutive_failures');
    }
  });
});

describe('⑶ 없는 길을 가리키지 않는다', () => {
  it('손잡이가 가는 경로는 ⟪한 벌⟫ 에서 오고 그 화면이 실제로 있다', () => {
    expect(MOBILE_CONSECUTIVE_TIER_ROUTE).toBe(SCHEDULED_NEW_ROUTE);
    expect(existsSync(resolve(ROOT, FORM))).toBe(true);
  });

  it('가리키는 칸 이름을 ⟪그 폼이 그리는 글자⟫ 로 적었다', () => {
    expect(MOBILE_CONSECUTIVE_TIER_TRIGGER_PATH).toContain('하락 트리거');
    expect(src(FORM)).toContain('>하락 트리거<');
  });
});

describe('⑷ 화면이 그 판정을 실제로 부른다', () => {
  it('「시스템」 탭이 한 벌을 들여와 토글 값을 넘기고, 손잡이가 그 경로로 간다', () => {
    const screen = src(SCREEN);
    expect(screen).toContain("from '../../src/lib/mobileConsecutiveTierNote'");
    expect(screen).toContain('mobileConsecutiveTierNote({ blockContinuous })');
    expect(screen).toContain('router.push(MOBILE_CONSECUTIVE_TIER_ROUTE as any)');
  });

  it('★맨 `lineHeight` 를 안 적는다★ — 네 배율 다 여러 줄인 글이다', () => {
    // 이 화면 StyleSheet 의 맨 `lineHeight` 는 0건이어야 한다(형제 조각들이 박아 둔 0).
    const screen = src(SCREEN);
    const bad = screen
      .split('\n')
      .filter((l) => /lineHeight:\s*\d/.test(l));
    expect(bad).toEqual([]);
  });
});
