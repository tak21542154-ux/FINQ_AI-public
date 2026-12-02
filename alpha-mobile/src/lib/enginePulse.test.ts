import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { enginePulseText, ENGINE_STALE_SEC } from './enginePulse';

describe('enginePulseText', () => {
  it('값이 없으면 아무 말도 하지 않는다 — 「정상」이라고 지어내지 않는다(§178)', () => {
    expect(enginePulseText(null)).toBeNull();
    expect(enginePulseText(undefined)).toBeNull();
  });

  it('말이 안 되는 값(음수·NaN)도 지어내지 않는다', () => {
    expect(enginePulseText(-1)).toBeNull();
    expect(enginePulseText(NaN)).toBeNull();
  });

  it('한 주기 안이면 살아 있다고 말한다', () => {
    expect(enginePulseText(0)).toEqual({ text: '엔진 정상 0초 전 확인', stale: false });
    expect(enginePulseText(29)).toEqual({ text: '엔진 정상 29초 전 확인', stale: false });
  });

  it('★거짓 경고를 안 낸다★ 한두 주기 늦는 것만으로는 멈췄다고 하지 않는다', () => {
    expect(enginePulseText(ENGINE_STALE_SEC - 1)?.stale).toBe(false);
  });

  it('세 주기를 넘기면 멈춘 것으로 본다', () => {
    expect(enginePulseText(ENGINE_STALE_SEC)).toEqual({ text: '엔진 응답 없음 1분째', stale: true });
    expect(enginePulseText(600)).toEqual({ text: '엔진 응답 없음 10분째', stale: true });
  });

  it('throttle 5분(300초)에 걸린 점검 시각과 달리, 이 값은 그 창 안에서도 정상이라고 말한다', () => {
    // last_check_at 은 최대 300초 뒤처질 수 있다. 그동안에도 루프는 30초마다 돈다.
    expect(enginePulseText(30)?.stale).toBe(false);
  });
});

// ★PC 와 갈리는 날 깨진다★ 같은 계좌를 PC 와 폰에서 번갈아 보는 고객이 한쪽에서만
// 「엔진 응답 없음」을 보면 그것이 새 혼란이다. 임계값과 문장을 PC 원문과 대조한다.
describe('PC 원문(`alpha-desktop/src/lib/enginePulse.ts`)과 같은 한 벌인가', () => {
  const pcSrc = readFileSync(
    join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'enginePulse.ts'),
    'utf-8',
  );

  it('멈춤 임계값(초)이 같다', () => {
    const m = pcSrc.match(/export const ENGINE_STALE_SEC = (\d+)/);
    expect(m).not.toBeNull();
    expect(ENGINE_STALE_SEC).toBe(Number(m![1]));
  });

  it('세 문장이 글자까지 같다', () => {
    expect(pcSrc).toContain('`엔진 응답 없음 ${min}분째`');
    expect(pcSrc).toContain('`엔진 응답 없음 ${age}초째`');
    expect(pcSrc).toContain('`엔진 정상 ${age}초 전 확인`');
  });
});

// ★배선은 순수 함수가 못 본다★ — 화면이 이 함수를 실제로 부르고, 값이 없을 때
// 줄을 안 그리는지 소스로 대조한다(vitest 가 이 화면을 컴포넌트로 두지 않는다).
describe('폰 예약매매 카드가 그 줄을 실제로 그리는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', '(tabs)', 'scheduled.tsx'), 'utf-8');

  it('서버가 준 나이를 그대로 넘긴다', () => {
    expect(src).toContain('enginePulseText(s.engine_poll_age_sec)');
  });

  it('값이 없으면 줄을 안 그린다 — 「정상」이라고 지어내지 않는다(§178)', () => {
    expect(src).toContain('if (!pulse) return null');
  });

  it('멈춘 것으로 보이면 경고색으로 가른다', () => {
    expect(src).toContain('pulse.stale ? { color: Colors.warning }');
  });
});
