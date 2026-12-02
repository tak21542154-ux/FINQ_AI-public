import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ★폰 「앞 구간 / 뒤 구간」 칸의 「샤프」 가 ⟪그 수와 다른 줄⟫ 에 앉았다★
 *
 * PC 는 같은 자리를 이미 닫았다 — `4aec5dbe0` 이 「이름표와 그 숫자가 한 줄에 있는가」
 * 를 잣대로 세워 쟀고(쌍갈라짐 96행), `HoldoutBlock` 은 쌍마다
 * `whitespace-nowrap` 을 둬서 ★접히는 자리를 `·` 앞뒤로만★ 남겼다.
 * ★폰에는 그 손잡이가 0곳이었다★ — RN 에 `whitespace-nowrap` 이 없고, 그 줄은 한
 * `<Text>` 안의 평문이라 ⟪공백마다⟫ 접힌다.
 *
 * 이 회차가 쟀다(`_measure_mobholdout.cjs` · 폰 폭 5종 × 배율 5종 × 값 4종 × 두 칸
 * = 줄 1,000행) ::
 *   지금 소스        ★쌍갈라짐 64행★ (전부 「낙폭 · 샤프」 줄)
 *   NBSP 만 넣은 꼴  ★64행 그대로★ (그 줄은 `·` 뒤에서 접히지 않고 넘어간다)
 *   쌍마다 `<Text>` + flexWrap 행  ★0행★
 * 그래서 고친 것은 ★그 줄의 꼴 하나★ 다 — 낱말·숫자·침묵 조건은 0글자다.
 *
 * 폰은 vitest 렌더 대상이 아니라 ★소스를 읽는다★. 소스를 못 찾으면 «통과» 로
 * 넘기지 않고 던진다(§178).
 */

function read(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

const PHONE = 'app/marketplace-detail.tsx';
const PC = '../alpha-desktop/src/components/common/HoldoutBlock.tsx';

describe('폰 「낙폭 · 샤프」 줄 — 쌍이 통째로 움직인다', () => {
  it('⑴ 그 줄은 더 이상 한 `<Text>` 안의 평문이 아니다 — flexWrap 행 + 쌍마다 `<Text>`', () => {
    const src = read(PHONE);
    expect(src).toContain('<View style={mStyles.holdoutPairRow}>');
    // 쌍 둘 + 가운데 `·` = 그 행 안의 `<Text>` 셋
    const row = src.slice(
      src.indexOf('<View style={mStyles.holdoutPairRow}>'),
      src.indexOf('<View style={mStyles.holdoutPairRow}>') + 700,
    );
    expect(row.match(/mStyles\.holdoutPairText/g)?.length).toBe(3);
    // 옛 꼴(한 `<Text>` 안에 낙폭·`·`·샤프가 함께)은 0건이어야 한다
    expect(src).not.toMatch(/<Text style=\{mStyles\.holdoutCellSub\}>\s*\n\s*낙폭/);
  });

  it('⑵ 행 스타일은 `row` + `wrap` 이고 `marginTop` 을 행으로 옮겼다', () => {
    const src = read(PHONE);
    expect(src).toMatch(
      /holdoutPairRow:\s*\{\s*flexDirection:\s*'row',\s*flexWrap:\s*'wrap',\s*marginTop:\s*2\s*\}/,
    );
  });

  it('⑶ ⟪접히지 않는 회⟫ 의 그림은 종전과 한 픽셀도 같다 — 쌍 글자는 `holdoutCellSub` 에서 `marginTop` 만 뺀 꼴', () => {
    const src = read(PHONE);
    const sub = src.match(/holdoutCellSub:\s*\{([^}]*)\}/);
    const pair = src.match(/holdoutPairText:\s*\{([^}]*)\}/);
    expect(sub).toBeTruthy();
    expect(pair).toBeTruthy();
    const norm = (s: string) =>
      s.split(',').map((x) => x.trim()).filter((x) => x.length > 0).sort();
    // 쌍 글자 = 보충줄 − marginTop
    expect(norm(pair![1])).toEqual(norm(sub![1]).filter((x) => !x.startsWith('marginTop')));
    // 보충줄 쪽은 여태 쓰던 그 값 그대로다(평균·누적·라벨줄이 함께 탄다)
    expect(norm(sub![1])).toContain('marginTop: 2');
  });

  it('⑷ 낱말·숫자·침묵 조건은 0글자 바뀌었다(§178 — 값을 하나도 빼거나 더하지 않았다)', () => {
    const src = read(PHONE);
    expect(src).toContain("낙폭 {seg.mddPct === null ? '-' : `-${seg.mddPct.toFixed(2)}%`}");
    expect(src).toContain("샤프 {seg.sharpe === null ? '-' : seg.sharpe.toFixed(2)}");
    expect(src).toContain("{' · '}");
    // 못 받은 회는 ★0픽셀★ — 그 조건이 종전 그대로다
    expect(src).toContain('{seg.mddPct !== null || seg.sharpe !== null ? (');
  });

  it('⑸ 쌍 보호가 ★두 기기에 다 있다★ — PC 쪽 `whitespace-nowrap` 두 벌을 읽어 견준다', () => {
    const pc = read(PC);
    // PC 는 같은 두 쌍을 `whitespace-nowrap` 으로 묶는다(그 자리가 사라지면 이 짝이 깨진다)
    const nowrap = pc.match(/whitespace-nowrap/g) ?? [];
    expect(nowrap.length).toBeGreaterThanOrEqual(2);
    expect(pc).toContain('낙폭 {seg.mddPct === null');
    expect(pc).toContain('샤프 {seg.sharpe === null');
  });
});
