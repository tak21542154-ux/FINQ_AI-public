// 코파일럿 사용량 배너가 «굴러가는 30일»을 그 이름으로 부르는가 (2026-09-30)
//
// ★이 시험이 표를 베껴 적지 않는다★ 문구를 상수와 견주는 것이 아니라
//   ⑴ 배너를 그리는 화면(`app/copilot.tsx`) ⑵ 같은 수를 그리는 형제 화면
//   (`app/my-license.tsx`) ⑶ PC(`alpha-desktop/src/lib/myLicenseView.ts`) 셋을
//   **직접 열어** 창 이름이 셋 다 같은지 잰다. 누가 한 곳만 바꾸면 이 시험이 빨강이
//   되어 다음 회차가 나머지를 맞추게 된다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { aiUsageBanner, AI_USAGE_WINDOW_LABEL, type AiUsageBannerDto } from './aiUsageBanner';

const ROOT = join(__dirname, '..', '..');
const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');

const lic = (used: unknown, limitPart: object): AiUsageBannerDto =>
  ({ usage: { ai_used_30d: used }, limits: limitPart } as AiUsageBannerDto);

describe('aiUsageBanner — 창 이름', () => {
  it('굴러가는 30일을 「최근 30일」이라 부른다', () => {
    expect(AI_USAGE_WINDOW_LABEL).toBe('최근 30일');
    expect(aiUsageBanner(lic(7, { ai_monthly_limit: 100 }))!.text).toContain('최근 30일');
  });

  it('★「이번 달」이라 부르지 않는다 — 달이 바뀌어도 0 이 되지 않는 수다★', () => {
    for (const limits of [{ ai_monthly_limit: 100 }, { ai_monthly_limit: null }, {}]) {
      const text = aiUsageBanner(lic(42, limits))!.text;
      expect(text).not.toContain('이번 달');
      expect(text).not.toContain('이번달');
      expect(text).not.toContain('금월');
      expect(text).not.toContain('다음 달');
    }
  });
});

describe('aiUsageBanner — 수와 한도', () => {
  it('한도가 있으면 「쓴 수/한도회」로 적고 천 단위를 끊는다', () => {
    expect(aiUsageBanner(lic(1234, { ai_monthly_limit: 5000 }))!.text)
      .toBe('최근 30일 1,234/5,000회');
  });

  it('★단위 「회」는 한도 쪽에만 붙인다 — 양쪽에 붙이면 배너가 두 줄이 된다★', () => {
    // `.ai-team/measure-copilot-banner.py` 가 잰 것 :: 「100회 / 100회」 꼴은
    // 320·360dp 큰글씨에서 5회가 두 줄이 된다. 한 쪽만 붙이면 0회다.
    const text = aiUsageBanner(lic(100, { ai_monthly_limit: 100 }))!.text;
    expect(text).toBe('최근 30일 100/100회');
    expect(text.match(/회/g)!.length).toBe(1);
  });

  it('무제한 등급은 한도 자리에 「무제한」을 적는다', () => {
    const b = aiUsageBanner(lic(1234, { ai_monthly_limit: null }))!;
    expect(b.text).toBe('최근 30일 1,234/무제한');
    expect(b.over).toBe(false);
  });

  it('★한도를 모르면 지어내지 않는다 — 쓴 수만 적는다★', () => {
    // 낡은 백엔드가 `ai_monthly_limit` 칸을 아예 안 줄 때.
    const b = aiUsageBanner(lic(3, {}))!;
    expect(b.text).toBe('최근 30일 3회');
    expect(b.over).toBe(false);
    expect(b.text).not.toContain('?');
    expect(b.text).not.toContain('무제한');
  });
});

describe('aiUsageBanner — 「한도 초과」 배지', () => {
  it('한도에 닿거나 넘으면 뜬다', () => {
    expect(aiUsageBanner(lic(100, { ai_monthly_limit: 100 }))!.over).toBe(true);
    // 등급이 내려가면 창 안에 예전 회차가 남아 한도를 크게 넘을 수 있다.
    expect(aiUsageBanner(lic(299, { ai_monthly_limit: 100 }))!.over).toBe(true);
  });

  it('한도 아래면 안 뜬다 — 조이지 않았다', () => {
    expect(aiUsageBanner(lic(99, { ai_monthly_limit: 100 }))!.over).toBe(false);
    expect(aiUsageBanner(lic(0, { ai_monthly_limit: 100 }))!.over).toBe(false);
  });
});

describe('aiUsageBanner — §178 모르면 그리지 않는다', () => {
  it('사용량을 못 읽으면 배너가 없다(0 으로 채우지 않는다)', () => {
    expect(aiUsageBanner(null)).toBeNull();
    expect(aiUsageBanner(undefined)).toBeNull();
    expect(aiUsageBanner({})).toBeNull();
    expect(aiUsageBanner({ usage: null })).toBeNull();
    expect(aiUsageBanner(lic(undefined, { ai_monthly_limit: 100 }))).toBeNull();
    expect(aiUsageBanner(lic('12', { ai_monthly_limit: 100 }))).toBeNull();
    expect(aiUsageBanner(lic(NaN, { ai_monthly_limit: 100 }))).toBeNull();
    expect(aiUsageBanner(lic(-1, { ai_monthly_limit: 100 }))).toBeNull();
  });
});

describe('세 화면이 같은 수를 같은 이름으로 부른다 (소스를 직접 열어 잰다)', () => {
  it('폰 코파일럿 화면이 이 규칙을 쓰고, 「이번 달」을 스스로 적지 않는다', () => {
    const src = read('app', 'copilot.tsx');
    // ★상대경로를 글자 그대로 적지 않는다★ 적으면 `scripts/check_tracked_imports.py`
    //   가 이 시험 파일의 그 글자를 **진짜 import** 로 읽어 깨진 경로라고 판정한다.
    expect(src).toMatch(/import \{ aiUsageBanner \} from '\S+lib\/aiUsageBanner';/);
    expect(src).toContain('usageBanner.text');
    // 배너 문구를 화면에서 다시 짜지 않는다.
    expect(src).not.toContain('이번 달 {lic');
    expect(src).not.toMatch(/이번 달 \$\{/);
  });

  it('폰 「내 라이선스」가 같은 창 이름을 쓴다', () => {
    const src = read('app', 'my-license.tsx');
    expect(src).toContain(AI_USAGE_WINDOW_LABEL);
    // 그 이름이 AI·백테스트 사용량 묶음의 제목에 붙어 있다.
    expect(src).toMatch(/사용량 \(최근 30일\)/);
  });

  it('PC 「내 라이선스」도 같은 창 이름을 쓴다', () => {
    // 폰만 고치고 PC 를 두면 한 제품이 같은 수를 두 이름으로 부른다.
    const src = readFileSync(
      join(ROOT, '..', 'alpha-desktop', 'src', 'lib', 'myLicenseView.ts'), 'utf8');
    expect(src).toContain(`AI 코파일럿 (${AI_USAGE_WINDOW_LABEL})`);
  });
});

describe('컴플라이언스 — 금지표현 0글자', () => {
  it('배너 문구에 금지표현이 없다', () => {
    const texts = [
      aiUsageBanner(lic(100, { ai_monthly_limit: 100 }))!.text,
      aiUsageBanner(lic(1, { ai_monthly_limit: null }))!.text,
      aiUsageBanner(lic(1, {}))!.text,
      AI_USAGE_WINDOW_LABEL,
    ];
    for (const t of texts) {
      for (const banned of ['자동매매', '수익보장', '투자자문', '일임']) {
        expect(t).not.toContain(banned);
      }
    }
  });
});
