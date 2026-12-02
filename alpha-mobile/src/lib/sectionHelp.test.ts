// 섹션 머리말의 ⟪? 도움말⟫ 단추 — 조각 `ᵈʳᵛ-ᵖʰⁿˢᵉᶜʰˡᵖ` (2026-10-08)
//
// ★이 파일이 지키는 것★
//   ⑴ 할 말이 없으면 단추가 0픽셀이다(빈칸·공백뿐·없음).
//   ⑵ 단추가 서면 ★눌린다★ — `SectionHeader` 에 `onPress` 가 있다.
//   ⑶ 「시스템」 탭 다섯 머리말 중 ⟪글이 있는 둘만⟫ 넘긴다 · `help=""` 는 0건이다.
//   ⑷ 도움말은 ⟪지금 참인 것⟫ 만 말한다 — 금지표현 0건 · 경로를 베끼지 않는다.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  sectionHelpText, SYSTEM_HELP_BUY_CAP, SYSTEM_HELP_SYSTEM_TRADING,
} from './sectionHelp';
import { SCHEDULED_SCREEN_TITLE } from './scheduledResumeGuide';

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf-8');

describe('sectionHelpText — 할 말이 있을 때만 단추를 세운다', () => {
  it('없음·빈칸·공백뿐은 전부 null 이다 (종전 다섯 개의 죽은 ? 가 사라지는 자리)', () => {
    expect(sectionHelpText(undefined)).toBeNull();
    expect(sectionHelpText(null)).toBeNull();
    expect(sectionHelpText('')).toBeNull();
    expect(sectionHelpText('   ')).toBeNull();
    expect(sectionHelpText('\n\t ')).toBeNull();
  });

  it('글이 있으면 그 글을 그대로(앞뒤 공백만 걷어) 돌려준다', () => {
    expect(sectionHelpText('도움말 한 줄')).toBe('도움말 한 줄');
    expect(sectionHelpText('  둘러싼 공백  ')).toBe('둘러싼 공백');
  });

  it('두 도움말은 null 이 아니다 — 그 둘만 단추가 선다', () => {
    expect(sectionHelpText(SYSTEM_HELP_BUY_CAP)).not.toBeNull();
    expect(sectionHelpText(SYSTEM_HELP_SYSTEM_TRADING)).not.toBeNull();
  });
});

describe('SectionHeader — 눌리는 척하는 상자를 남기지 않는다', () => {
  const code = read('src/ui/SectionHeader.tsx');

  it('? 단추에 onPress 가 있다 (종전 0개)', () => {
    expect(code).toContain('onPress={() => Alert.alert(title, helpText)}');
  });

  it('아이콘을 세우는 잣대가 `help !== undefined` 가 아니라 한 벌의 판정이다', () => {
    expect(code).toContain('sectionHelpText(help)');
    expect(code).toContain('helpText !== null');
    expect(code).not.toContain('help !== undefined');
  });
});

describe('「시스템」 탭 — 글이 있는 둘만 넘긴다', () => {
  const code = read('app/(tabs)/system.tsx');

  it('`help=""` 가 0건이다 (종전 다섯 건)', () => {
    expect(code).not.toContain('help=""');
  });

  it('두 폼 머리말이 한 벌의 글을 넘긴다', () => {
    expect(code).toContain('title="매수금 제한설정" help={SYSTEM_HELP_BUY_CAP}');
    expect(code).toContain('title="시스템 트레이딩 설정" help={SYSTEM_HELP_SYSTEM_TRADING}');
  });

  it('카드 격자 셋은 단추가 0개다', () => {
    expect(code).toContain('<SectionHeader title="시스템트레이딩" />');
    expect(code).toContain('<SectionHeader title="AI · 분석" />');
    expect(code).toContain('<SectionHeader title="모니터링" />');
  });
});

describe('도움말 글귀 — 지금 참인 것만 말한다 (§178 · 컴플라이언스)', () => {
  const all = `${SYSTEM_HELP_BUY_CAP}\n${SYSTEM_HELP_SYSTEM_TRADING}`;

  it('금지표현이 0건이다', () => {
    for (const banned of ['자동매매', '수익보장', '수익을 보장', '투자자문', '일임']) {
      expect(all).not.toContain(banned);
    }
  });

  it('매수금 한도가 ⟪폰 안에만 남는다⟫ 는 사실과 진짜 손잡이를 함께 말한다', () => {
    expect(SYSTEM_HELP_BUY_CAP).toContain('이 휴대폰에만 기억됩니다');
    expect(SYSTEM_HELP_BUY_CAP).toContain('진입 사이즈');
    // 화면 이름을 베끼지 않는다 — 한 벌에서 읽는다.
    expect(SYSTEM_HELP_BUY_CAP).toContain(SCHEDULED_SCREEN_TITLE);
  });

  it('세 칸 중 ⟪실제로 걸리는 둘⟫ 과 ⟪폰에만 남는 하나⟫ 를 가른다', () => {
    expect(SYSTEM_HELP_SYSTEM_TRADING).toContain('AI 모드 — 실제로 걸립니다');
    expect(SYSTEM_HELP_SYSTEM_TRADING).toContain('추천 종목수 제한 — 실제로 걸립니다');
    expect(SYSTEM_HELP_SYSTEM_TRADING).toContain('전략 모드 — 이 휴대폰에만 기억됩니다');
  });

  it('⟪실제로 걸린다⟫ 고 적은 두 칸은 읽는 자리가 실제로 있다', () => {
    expect(fs.existsSync(path.join(__dirname, 'aiModeHalt.ts'))).toBe(true);
    expect(fs.existsSync(path.join(__dirname, 'aiPickLimitCap.ts'))).toBe(true);
    expect(read('app/ai-picks.tsx')).toContain('aiPickLimitCap');
  });
});
