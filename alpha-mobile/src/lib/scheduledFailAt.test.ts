import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseFailAt, scheduledFailAtLabel } from './scheduledFailAt';

describe('parseFailAt — 서버가 주는 꼴을 그대로 읽는다', () => {
  it('offset 이 붙은 ISO', () => {
    expect(parseFailAt('2026-09-11T06:42:11+00:00')?.getTime())
      .toBe(Date.UTC(2026, 8, 11, 6, 42, 11));
  });

  it('★offset 이 없으면 UTC 로 읽는다★ 서버는 UTC 를 넣는데 컬럼에 시간대가 없다', () => {
    expect(parseFailAt('2026-09-11T06:42:11')?.getTime())
      .toBe(Date.UTC(2026, 8, 11, 6, 42, 11));
  });

  it('공백으로 갈린 꼴도 읽는다', () => {
    expect(parseFailAt('2026-09-11 06:42:11')?.getTime())
      .toBe(Date.UTC(2026, 8, 11, 6, 42, 11));
  });

  it('없거나 못 읽는 값은 null — 지어내지 않는다 (§178)', () => {
    expect(parseFailAt(null)).toBeNull();
    expect(parseFailAt(undefined)).toBeNull();
    expect(parseFailAt('')).toBeNull();
    expect(parseFailAt('   ')).toBeNull();
    expect(parseFailAt('사유 미상')).toBeNull();
    expect(parseFailAt(123 as unknown as string)).toBeNull();
  });
});

describe('scheduledFailAtLabel — KST 로 되돌려 적는다', () => {
  it('★15:30 이후 거절을 15:30 이후로 적는다★ 06:42 UTC = 15:42 KST', () => {
    expect(scheduledFailAtLabel('2026-09-11T06:42:11+00:00')).toBe('09/11 15:42 KST');
  });

  it('offset 이 없어도 같은 값이다 — 현지시각으로 오해하지 않는다', () => {
    expect(scheduledFailAtLabel('2026-09-11T06:42:11')).toBe('09/11 15:42 KST');
  });

  it('★날짜가 넘어가는 자리도 맞다★ 15:00 UTC = 다음날 00:00 KST', () => {
    expect(scheduledFailAtLabel('2026-09-11T15:00:00Z')).toBe('09/12 00:00 KST');
  });

  it('장중 거절도 장중으로 적는다 — 01:00 UTC = 10:00 KST', () => {
    expect(scheduledFailAtLabel('2026-09-11T01:00:00Z')).toBe('09/11 10:00 KST');
  });

  it('한 자리 수는 0 을 채운다', () => {
    expect(scheduledFailAtLabel('2026-01-02T00:05:00Z')).toBe('01/02 09:05 KST');
  });

  it('모르면 빈 문자열 — 화면은 괄호째 안 그린다 (§178)', () => {
    expect(scheduledFailAtLabel(null)).toBe('');
    expect(scheduledFailAtLabel(undefined)).toBe('');
    expect(scheduledFailAtLabel('사유 미상(브로커 응답 없음)')).toBe('');
  });

  it('★기기 시간대가 무엇이든 같은 값이다★ +09:00 로 준 값도 KST 그대로', () => {
    expect(scheduledFailAtLabel('2026-09-11T15:42:00+09:00')).toBe('09/11 15:42 KST');
  });
});

/**
 * ★PC 와 같은 글자를 적는지 여기서 못박는다★
 * 이 파일은 `alpha-desktop/src/lib/scheduledFailAt.ts` 의 사본이다(구현은 다르다 —
 * PC 는 `Intl` 의 `timeZone: 'Asia/Seoul'`, 폰은 Hermes 에서 확인 못 한 그 경로를
 * 피해 +09:00 고정 오프셋). 구현이 달라도 **찍히는 글자**는 같아야 한다 — 갈리면
 * 같은 거절을 PC 와 폰이 다른 시각으로 적는다. PC 파일을 import 하지 않는다(폰
 * vitest 는 폰 트리만 돈다). 대신 원본 소스를 읽어 꼴을 대조한다. 파일이 없거나
 * 꼴을 못 읽으면 «통과» 로 넘기지 않고 **깨뜨린다** — 못 잰 것을 잰 척하지 않는다.
 */
describe('PC 사본과 갈리지 않는다', () => {
  const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledFailAt.ts');

  it('PC 원본이 있다', () => {
    expect(existsSync(pc), `PC 원본을 못 찾았다: ${pc}`).toBe(true);
  });

  it('찍는 꼴이 `MM/DD HH:MM KST` 로 같다', () => {
    const src = readFileSync(pc, 'utf8');
    const m = /return `\$\{p\.month\}\/\$\{p\.day\} \$\{p\.hour\}:\$\{p\.minute\} (\w+)`/.exec(src);
    expect(m, 'PC 원본에서 출력 꼴을 못 읽었다').not.toBeNull();
    expect(m![1]).toBe('KST');
    // 폰이 같은 꼴을 찍는다 — 월/일 공백 시:분 공백 KST.
    expect(scheduledFailAtLabel('2026-09-11T06:42:11+00:00')).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2} KST$/);
  });

  it('PC 도 KST(Asia/Seoul) 를 24시간제로 적는다 — 오전/오후를 붙이지 않는다', () => {
    const src = readFileSync(pc, 'utf8');
    expect(src).toContain("timeZone: 'Asia/Seoul'");
    expect(src).toContain("hourCycle: 'h23'");
  });

  it('두 앱 다 offset 이 없으면 UTC 로 읽는다 — 같은 정규식을 쓴다', () => {
    const src = readFileSync(pc, 'utf8');
    const m = /const HAS_OFFSET = (\/.+\/i)/.exec(src);
    expect(m, 'PC 원본에서 HAS_OFFSET 를 못 읽었다').not.toBeNull();
    // 폰의 산술은 2026-09-24 에 `kstLabel.ts` 한 벌로 옮겼다 — 정규식도 거기 있다.
    const phone = readFileSync(resolve(__dirname, 'kstLabel.ts'), 'utf8');
    expect(phone).toContain(`const HAS_OFFSET = ${m![1]}`);
  });
});
