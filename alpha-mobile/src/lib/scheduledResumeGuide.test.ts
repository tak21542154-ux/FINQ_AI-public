import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  SCHEDULED_SCREEN_TITLE, SCHEDULED_WHERE, SYSTEM_TAB_LABEL, pausedStrategiesResumeNote,
} from './scheduledResumeGuide';
import { instancePauseVerdict } from './instancePauseResult';
import { instanceStopVerdict } from './instanceStopResult';

const APP = join(__dirname, '..', '..', 'app');
const read = (rel: string) => readFileSync(join(APP, rel), 'utf-8');
/** 주석을 걷어 낸 소스 — 「이 글자가 화면에 그려지는가」는 주석으로 세면 안 된다. */
const code = (rel: string) =>
  read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('scheduledResumeGuide — 가리키는 자리가 폰에 실재하는가', () => {
  it('★결함의 전제★ 「전략 화면」 은 폰 화면 어디에도 안 그려진다', () => {
    for (const f of ['(tabs)/scheduled.tsx', '(tabs)/system.tsx']) {
      expect(code(f)).not.toContain('전략 화면');
    }
  });

  it('안내에 「전략 화면」 이 0건이다', () => {
    expect(pausedStrategiesResumeNote(2)).not.toContain('전략 화면');
  });

  it('예약매매 화면 머리글이 이 상수를 그린다 — 손으로 적은 사본이 0건이다', () => {
    const screen = code('(tabs)/scheduled.tsx');
    expect(screen).toContain('{SCHEDULED_SCREEN_TITLE}');
    expect(screen).not.toContain(`<Text style={styles.headerTitle}>${SCHEDULED_SCREEN_TITLE}</Text>`);
  });

  it('「시스템」 탭의 그 카드 제목도 같은 상수를 그린다', () => {
    const sys = code('(tabs)/system.tsx');
    expect(sys).toContain('title={SCHEDULED_SCREEN_TITLE}');
    expect(sys).toContain("router.push('/(tabs)/scheduled' as any)");
  });

  it('그 화면에 멈춘 전략을 켜는 버튼이 있다', () => {
    expect(code('(tabs)/scheduled.tsx')).toContain('전략 재개');
  });

  it('기기마다 다른 버튼 이름은 안 적는다', () => {
    const note = pausedStrategiesResumeNote(1);
    expect(note).not.toContain('▶ 재개');
    expect(note).not.toContain('전략 재개');
  });
});

describe('scheduledResumeGuide — 종전 문장의 결은 그대로다', () => {
  it('건수와 「직접 켜 주세요」 는 종전 그대로다', () => {
    const note = pausedStrategiesResumeNote(3);
    expect(note).toContain('예약매매 전략 3건도 함께 멈췄습니다');
    expect(note).toContain('다시 [시작] 을 눌러도 전략은 자동으로 재개되지 않으니');
    expect(note).toContain('직접 켜 주세요.');
    expect(note).toContain(`「${SCHEDULED_SCREEN_TITLE}」`);
  });

  it('일시정지 문구가 그 한 줄을 그대로 싣는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2] });
    expect(v.text).toContain(pausedStrategiesResumeNote(2));
  });

  it('셀 것이 0건이면 한 글자도 안 붙인다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [] });
    expect(v.text).not.toContain('예약매매 전략');
  });

  it('PC 와 같은 이름을 가리킨다 — 한 기기에서만 맞는 말이 아니다', () => {
    const pc = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'scheduledResumeGuide.ts'),
      'utf-8',
    );
    expect(pc).toContain(`export const SCHEDULED_MAIN_TAB_LABEL = '${SCHEDULED_SCREEN_TITLE}'`);
  });
});

// ── 탭 한 걸음을 빼먹지 않는다 · [중지] 도 같은 한 벌을 쓴다 (2026-09-25 · ᵈʳᵛ-h⁴ᵐ⁶¹) ──
describe('scheduledResumeGuide — 폰에서 「예약 매매」 는 탭이 아니다', () => {
  it('★결함의 전제★ 하단 탭바에 `scheduled` 는 안 뜬다(`href: null`)', () => {
    const layout = code('(tabs)/_layout.tsx');
    expect(layout).toContain('name="scheduled"');
    expect(layout).toMatch(/name="scheduled"\s+options=\{\{\s*href:\s*null\s*\}\}/);
  });

  it('안내가 「시스템」 탭 한 걸음을 함께 적는다', () => {
    const note = pausedStrategiesResumeNote(2);
    expect(note).toContain(SCHEDULED_WHERE);
    expect(note).toContain(`「${SYSTEM_TAB_LABEL}」`);
  });

  it('다시 찾아올 자리를 적는 다른 안내들과 **같은 한 벌**이다', () => {
    expect(SCHEDULED_WHERE).toBe(`「${SYSTEM_TAB_LABEL}」 탭 › 「${SCHEDULED_SCREEN_TITLE}」`);
  });
});

describe('instanceStopVerdict — [중지] 도 «재개는 수동» 을 말한다', () => {
  it('★결함★ 「함께 멈췄습니다」 로 끝나지 않는다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2] });
    expect(v.text).toContain('자동으로 재개되지 않으니');
    expect(v.text).toContain('직접 켜 주세요.');
  });

  it('[일시정지] 와 같은 한 벌을 쓴다 — 두 벌을 만들지 않는다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2, 3] });
    expect(v.text).toContain(pausedStrategiesResumeNote(3));
  });

  it('셀 것이 0건이면 한 글자도 안 붙는다(종전 그대로)', () => {
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [] }).text)
      .not.toContain('직접 켜 주세요');
  });
});
