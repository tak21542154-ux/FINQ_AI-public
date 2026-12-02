import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS } from './scheduledPausedResumeLineHeight';
import { scheduledRunSummary, splitProgressLines } from './scheduledRunSummary';
import { instanceStopPausedGroups, RESUME_GROUPS_UNREADABLE_HINT } from './instanceResumeStrategies';

/**
 * ★큰글씨 고객이 「멈춰 있다 · 전부 켜면 무슨 일이 나는가」 네 자리를 줄끼리 붙어 읽다 만다★
 *
 * 이 넷은 **돈이 들어가 있는 전략이 안 돌고 있다**는 것을 알아차린 직후 읽는 말이고,
 * 둘은 «한 번에 다 켜는» 버튼 바로 위에 선다 — 못 읽으면 고객은 무엇이 안 켜지는지,
 * 계좌가 꺼져 있어도 예약매매는 제 주기로 돌아 **멈춘 채로 주문이 나갈 수 있다**는 것을
 * 모른 채 버튼을 누른다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 네 자리의 글자 크기 — 전부 `FontSize.xs`(11) 이다. */
const FONT_SIZE = 11;

const LIST = 'app/(tabs)/scheduled.tsx';

const SLOTS = ['sumPausedHead', 'sumPausedLine', 'resumeAllHint', 'resumeAllWarn'] as const;

/** JSX 배선 이름 — 자리마다 따로 들고 간다(값이 갈려도 한쪽만 안 끌려가게). */
const WIRE: Record<(typeof SLOTS)[number], string> = {
  sumPausedHead: 'sumPausedHeadLH',
  sumPausedLine: 'sumPausedLineLH',
  resumeAllHint: 'resumeAllHintLH',
  resumeAllWarn: 'resumeAllWarnLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('네 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS).toEqual({
      sumPausedHead: 17,
      sumPausedLine: 17,
      resumeAllHint: 17,
      resumeAllWarn: 17,
    });
  });

  for (const slot of SLOTS) {
    const base = SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
      // 같은 화면 `pauseBox` 네 줄과 같은 수다 — 1.066 어름.
      expect(ratio).toBeLessThan(1.07);
    });

    it(`${slot} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      expect(scaledLineHeight(base, SCALE_145) / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    });

    it(`${slot} — 배율 1 고객 화면은 0픽셀 변경이다(되던 것을 바꾸지 않았다)`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      // 작은 글씨(배율 1 아래)에서도 한 픽셀 안 줄인다.
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 안드로이드에서 요약 카드 안쪽은 **295px**
   * (360 − 카드 marginHorizontal 16×2 − 카드 padding 16×2 − 테두리 hairline),
   * 일괄 재개 상자 안쪽은 **310px**(360 − marginHorizontal 16×2 − padding 8×2 − 테두리 1×2).
   * 100%(fs 11)에서 295px 한 줄에 들어가는 한글은 **약 31자**다 — 글꼴 실측은
   * `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_100 = 31;

  /** 일시정지·보유 중인 전략이 섞인 회 — 화면이 실제로 받는 꼴 그대로 만든다. */
  const summary = scheduledRunSummary([
    // 보유 중이던 전략이 멈춘 회(`paused_from=entered`) — 금액 1,200만원.
    {
      status: 'paused',
      note: '[paused_from=entered][instance_stop]',
      asset_class: 'kr_stock',
      entry_size_type: 'amount',
      entry_size_value: 12000000,
    },
    // 정지 전 상태가 기록에 없는 회 — 「모른다」 줄이 선다(§178).
    { status: 'paused', note: '계좌를 멈춰 함께 정지했습니다' },
    // 연속실패 자동정지가 섞인 회 — 머리줄에 꼬리가 붙어 더 길어진다.
    {
      status: 'paused',
      note: '[paused_from=pending_entry][circuit_breaker] 연속 실패로 자동정지되었습니다',
    },
  ] as never);

  it('일시정지 머리줄은 115% 부터 두 줄이다', () => {
    const head = summary.paused.headline;
    // 43자 어름 — 100% 1줄 · 115~130% 2줄. 「위 감시중·보유중 집계에 들어 있지 않다」가
    // 안 읽히면 고객은 요약 숫자를 «내 전략 전부» 로 읽는다.
    expect(head.length).toBeGreaterThanOrEqual(KO_PER_LINE_100);
    expect(head).toContain('집계에 들어 있지 않습니다');
    // 연속실패가 섞인 회는 꼬리가 붙어 54자 — 145% 세 줄이다.
    expect(head).toContain('연속실패 자동정지');
    expect(head.length).toBeGreaterThan(KO_PER_LINE_100 + 15);
  });

  it('분할 진행중 머리줄은 네 배율 전부 두 줄이다', () => {
    const [head] = splitProgressLines(2, 0, [], 0);
    // 50자 — 295px 에서 100% 부터 2줄.
    expect(head.length).toBeGreaterThan(KO_PER_LINE_100);
    expect(head).toContain('분할 진행중');
  });

  it('보유 중이던 전략 줄은 145% 세 줄이다 — 「일시정지는 청산이 아니다」가 그 안에 있다', () => {
    const line = summary.paused.heldLine ?? '';
    // 54자 — 100~130% 2줄 · 145% 3줄.
    expect(line.length).toBeGreaterThan(KO_PER_LINE_100);
    expect(line).toContain('청산이 아니라서');
  });

  it('「보유 여부를 알 수 없습니다」 줄도 145% 세 줄이다(§178 의 줄이다)', () => {
    const line = summary.paused.unknownLine ?? '';
    // 57자 — 모른다고 말하는 줄이라 더 길다.
    expect(line.length).toBeGreaterThan(KO_PER_LINE_100);
    expect(line).toContain('알 수 없습니다');
  });

  it('등록 금액만 붙은 짧은 꼴은 네 배율 다 한 줄이다 — 그 회엔 잃는 것이 0개다', () => {
    const line = summary.paused.heldAmountLine ?? '';
    // 24자 — 줄 높이만 커지고 글자는 그대로라 붙을 줄이 없다.
    expect(line.length).toBeLessThanOrEqual(KO_PER_LINE_100);
    // 금액이 둘 이상 붙거나 계약 수 꼬리가 붙는 회에는 같은 자리가 여러 줄이 된다.
    const long = scheduledRunSummary([
      {
        status: 'paused',
        note: '[paused_from=entered]',
        asset_class: 'kr_stock',
        entry_size_type: 'amount',
        entry_size_value: 12000000,
      },
      {
        status: 'paused',
        note: '[paused_from=entered]',
        asset_class: 'us_stock',
        entry_size_type: 'amount',
        entry_size_value: 8000,
      },
      { status: 'paused', note: '[paused_from=entered]', entry_size_type: 'shares', entry_size_value: 3 },
    ] as never);
    expect((long.paused.heldAmountLine ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
  });

  it('일괄 재개 안내는 145% 네 줄이다 — «무엇이 안 켜지는가» 가 그 안에 있다', () => {
    const code = src(LIST);
    // 화면에 박힌 문장이라 소스에서 확인한다 — 87자(100~130% 3줄 · 145% 4줄).
    expect(code).toContain(
      '연속 실패로 자동정지된 전략, 긴급정지된 전략, 직접 멈추신 전략은 켜지 않습니다.',
    );
  });

  it('계좌를 못 읽은 회의 안내는 배율 1 에서 이미 다섯 줄이다', () => {
    // 178자 — 100% 5줄 · 115% 6줄 · 130~145% 7줄.
    expect(RESUME_GROUPS_UNREADABLE_HINT.length).toBeGreaterThan(KO_PER_LINE_100 * 4);
    expect(RESUME_GROUPS_UNREADABLE_HINT).toContain('멈춰 있는 채로 주문이 나갈 수');
  });

  it('⚠ 계좌가 가동 중이 아니라는 줄은 130% 부터 세 줄이다', () => {
    const groups = instanceStopPausedGroups(
      [
        {
          instance_id: 7,
          status: 'paused',
          note: '[paused_from=pending_entry][instance_stop]',
        },
      ] as never,
      [{ id: 7, name: '실계좌', status: 'stopped' }] as never,
    );
    expect(groups.length).toBe(1);
    const line = `⚠ ${groups[0].notRunningNote}`;
    // 64자 — 100·115% 2줄 · 130~145% 3줄.
    expect(line.length).toBeGreaterThan(KO_PER_LINE_100 * 2);
    expect(line).toContain('«중지»');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('목록 화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(LIST);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledPausedResumeLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      const code = src(LIST);
      expect(code).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(LIST);
      expect(code).not.toContain(`style={styles.${slot}}`);
      // 분할 진행중 줄은 삼항으로 갈라 쓰인다 — 그 꼴에도 배선이 붙어 있어야 한다.
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(LIST);
      // StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      const uses = code.split(`styles.${slot}`).length - 1;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(LIST);
      const at = code.indexOf(`\n  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      const block = code.slice(at, end);
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 넷이 같다 — 비가 갈리면 한 줄만 붙는다.
      expect(block).toContain('fontSize: FontSize.xs');
    });
  }

  it('`resumeAllTitle` 은 건드리지 않았다 — `lineHeight` 가 없어 이미 배율을 탄다', () => {
    const code = src(LIST);
    const at = code.indexOf('\n  resumeAllTitle: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
  });

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(LIST);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseCircuit, fontScale)',
    );
  });
});
