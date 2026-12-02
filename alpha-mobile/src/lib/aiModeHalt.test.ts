import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  aiModeHalt,
  aiModeOption,
  AI_MODE_OPTIONS,
  AI_MODE_RUN,
  AI_MODE_HALT,
} from './aiModeHalt';
import { DEFAULT_SETTINGS } from '../store/settings';

/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` — 폰 「시스템」 탭 「AI 모드」 는 ⟪고를 수도 없고 아무것도 안 하는⟫
 *   칸이었다★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 「정지」 정확히 그 값만 멈추는가 — 저장된 기본값(`'중지'`)·빈칸·모르는 값은
 *      ★안 멈춘다★(어제까지의 모든 폰이 0픽셀이어야 한다).
 *   ⑵ 고른 칩과 멈춤 판정이 ★같은 잣대★ 인가 — 갈리면 「포착」이 켜진 채 멈춘 화면이 선다.
 *   ⑶ 폼이 그 두 값을 ★실제로 고르게★ 하는가(`DropTrigger` 는 손잡이가 없으면 안 눌린다).
 *   ⑷ 「AI 포착 종목」 화면이 ★카드도 조회도★ 멈추는가 — 감추기만 하면 「정지」가 거짓이다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */

const FORM = 'app/(tabs)/system.tsx';
const PICKS = 'app/ai-picks.tsx';
const ROOT = resolve(__dirname, '../..');

function src(rel: string): string {
  const p = resolve(ROOT, rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('⑴ 「정지」 하나만 멈춘다', () => {
  it('「정지」면 멈추고 사유·되돌릴 길을 함께 준다', () => {
    const h = aiModeHalt('정지');
    expect(h.halted).toBe(true);
    expect(h.note).toContain('AI 포착을 멈췄습니다');
    // ★되돌릴 길이 ⟪폰의 실제 경로⟫ 다★ — PC 의 「환경설정 › 시스템매매설정」이 아니다.
    expect(h.hint).toContain('「시스템」 탭');
    expect(h.hint).toContain('[적용]');
  });

  it('★멈추지 ⟪않는⟫ 것을 함께 적는다★ — 「정지」를 전략 정지로 읽게 두지 않는다', () => {
    expect(aiModeHalt('정지').hint).toContain('이미 등록된 전략은 이 칸과 무관하게 그대로 돕니다');
  });

  it('공백은 깎고 본다', () => {
    expect(aiModeHalt('  정지 ').halted).toBe(true);
  });

  it('★저장소 기본값은 안 멈춘다★ — 어제까지 저장된 모든 폰이 0픽셀이다', () => {
    expect(DEFAULT_SETTINGS.aiMode).toBe('중지');
    const h = aiModeHalt(DEFAULT_SETTINGS.aiMode);
    expect(h.halted).toBe(false);
    expect(h.note).toBeNull();
    expect(h.hint).toBeNull();
  });

  it('모르는 값·빈칸·없는 키도 안 멈춘다', () => {
    for (const v of ['', '  ', '중지', '포착', 'halt', 'stop', '정지中', null, undefined]) {
      expect(aiModeHalt(v as any).halted).toBe(false);
    }
  });
});

describe('⑵ 고른 칩과 멈춤 판정이 같은 잣대다', () => {
  it('값집합은 PC 와 같은 두 말뿐이다', () => {
    expect(AI_MODE_OPTIONS).toEqual(['포착', '정지']);
    expect(AI_MODE_RUN).toBe('포착');
    expect(AI_MODE_HALT).toBe('정지');
  });

  it('★멈추는 값일 때만 「정지」 칩이 켜진다★ — 둘이 갈리면 거짓 화면이 선다', () => {
    for (const v of ['정지', '중지', '', '포착', 'x', null, undefined]) {
      const 켜진칩 = aiModeOption(v as any);
      expect(켜진칩).toBe(aiModeHalt(v as any).halted ? AI_MODE_HALT : AI_MODE_RUN);
      expect(AI_MODE_OPTIONS).toContain(켜진칩);
    }
  });

  it('★모르는 값은 「포착」으로 그린다★ — 두 칩 다 꺼진 상자를 만들지 않는다', () => {
    expect(aiModeOption(DEFAULT_SETTINGS.aiMode)).toBe(AI_MODE_RUN);
  });
});

describe('⑶ 폼이 그 두 값을 실제로 고르게 한다', () => {
  const code = src(FORM);

  it('값집합과 잣대를 ★그 한 벌에서★ 들여온다(사본 0개)', () => {
    expect(code).toContain("from '../../src/lib/aiModeHalt'");
    expect(code).toContain('AI_MODE_OPTIONS.map(');
    expect(code).toContain('aiModeOption(aiMode) === opt');
  });

  it('★누르면 그 값이 들어간다★ — 손잡이가 없으면 종전과 한 픽셀도 안 다르다', () => {
    expect(code).toContain('onPress={() => setAiMode(opt)}');
  });

  it('★「AI 모드」 행에 죽은 `DropTrigger` 가 남아 있지 않다★', () => {
    const 행 = code.slice(code.indexOf('label="AI 모드"'));
    const 다음행 = 행.slice(0, 행.indexOf('</FormRow>'));
    expect(다음행).not.toContain('DropTrigger');
  });

  /* ★이 파일에 「기본 설정」 토글 이름을 ⟪글자로⟫ 적지 않는다★ 이웃 시험
     `mobileAlertSoundNote.test.ts` 가 ⟪그 이름이 든 파일 목록⟫ 으로 「읽는 자리가
     0곳이다」 를 세고 있어서, 여기 적으면 ★그 시험이 빨개진다★(2026-10-08 실측). */
  it('고른 값이 [적용] 로 ★저장된다★ — 저장 꾸러미에 그 칸이 실려 있다', () => {
    expect(code).toContain('strategyMode, aiMode, recommendLimit,');
  });
});

describe('⑷ 「AI 포착 종목」 화면이 카드도 조회도 멈춘다', () => {
  const code = src(PICKS);

  it('같은 한 벌로 묻는다', () => {
    expect(code).toContain("from '../src/lib/aiModeHalt'");
    expect(code).toContain('const halt = aiModeHalt(aiMode);');
  });

  it('★아직 못 읽은 동안은 조회를 안 낸다★ — 「정지」인 고객에게 ⟪멈추기 전 한 번⟫ 이 나가면 안 된다', () => {
    expect(code).toContain('if (aiMode === null) return;');
    expect(code).toContain('if (halt.halted) { setLoading(false); setRefreshing(false); return; }');
  });

  it('★「포착」으로 되돌리면 바로 한 번 받는다★ — 그 값이 효과 의존성에 있다', () => {
    expect(code).toContain('}, [load, aiMode, halt.halted]);');
  });

  it('★당겨 새로고침도 조회를 안 낸다★', () => {
    expect(code).toContain('if (aiModeHalt(aiMode).halted) return;');
  });

  it('값은 ⟪이미 있던 저장소 읽기⟫ 에 얹는다 — 새 조회 0회', () => {
    expect(code).toContain('setAiMode(s.aiMode);');
  });

  it('★비우고 입을 닫지 않는다★ — 멈춤 갈래가 사유와 되돌릴 길 둘 다 그린다', () => {
    expect(code).toContain('{halt.halted ? (');
    expect(code).toContain('{halt.note}');
    expect(code).toContain('{halt.hint}');
  });
});
