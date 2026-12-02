import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_EXIT_GATE_LINE_HEIGHT } from './scheduledExitGateLineHeight';
import { exitGateNotes, exitPreviewMismatchNote } from './exitGate';
import { trailingGateNote } from './trailingGate';
import { autoHoldEntryNote } from './autoHoldEntry';

/**
 * ★큰글씨 고객이 「청산 설정이 왜 안 도는가」 상자 넷을 줄끼리 붙어 읽다 만다★
 *
 * 등록 버튼을 누르기 **전에** 띄우는 ⚠️ 상자 한 벌이다 — 익절·손절이 0 이라 안 걸린다 ·
 * 트레일링이 안 돈다 · 보유선/자동보유선/절반익절 값이 비어 서버가 거부한다 ·
 * 30일 미리보기가 실엔진과 다른 규칙으로 돌았다. 못 읽으면 고객은 **보호장치가 걸린
 * 줄 알고** 손절 없는 포지션을 등록한다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다.
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 상자 넷의 글자 크기 — 전부 `fontSize: 11` 이다. */
const FONT_SIZE = 11;

const FORM = 'app/scheduled-new.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('청산 ⚠️ 상자의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_EXIT_GATE_LINE_HEIGHT).toBe(16);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(SCHEDULED_EXIT_GATE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SCHEDULED_EXIT_GATE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
    // 줄상자가 사실상 안 남는다 — 1.01 도 못 넘는다.
    expect(ratio).toBeLessThan(1.01);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    expect(scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_EXIT_GATE_LINE_HEIGHT,
    );
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 안드로이드에서 이 상자 안쪽은 **310px**
   * (360 − 화면 padding 14×2 − 상자 padding 10×2 − 테두리 1×2).
   * 100%(fs 11)에서 310px 한 줄에 들어가는 한글은 **약 37자**다 —
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다(⚠️ 머리글자 포함).
   */
  const KO_PER_LINE_100 = 37;

  it('이 상자가 낼 수 있는 가장 짧은 문장조차 배율 1 에서 이미 두 줄이다', () => {
    // 판정 함수들이 내는 문장을 전부 뽑아 짧은 쪽부터 쟀을 때 맨 앞이 이것이다(62자).
    const note = autoHoldEntryNote({ enabled: true, firstPct: '5', stepPct: '0', scalePct: '30' });
    expect(note).toBeTruthy();
    // 65자(⚠️ 포함) · 310px 에서 100/115% 2줄 · 130/145% 3줄.
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100);
    expect(note).toContain('서버가 거부합니다');
  });

  it('익절 0 고지는 100% 두 줄 · 145% 세 줄이다', () => {
    const notes = exitGateNotes({ takeProfitPct: '0', stopLossPct: '1.5' });
    expect(notes.length).toBe(1);
    // 「이익이 얼마가 나든 자동으로 팔지 않습니다」 — 이 말을 놓치면 안 된다.
    expect(notes[0]).toContain('자동으로 팔지 않습니다');
    expect(notes[0].length).toBeGreaterThan(KO_PER_LINE_100);
  });

  it('트레일링 0 고지는 100% 세 줄 · 145% 네 줄이다', () => {
    const note = trailingGateNote({ enabled: true, armPct: '0', distancePct: '0.3' });
    expect(note).toBeTruthy();
    // 90자(⚠️ 포함).
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100 * 2);
    expect(note).toContain('익절·손절만');
  });

  it('미리보기 불일치는 100% 다섯 줄 · 145% 일곱 줄이다', () => {
    // 이 상자만 미리보기 카드 안이라 안쪽이 **284px** 로 더 좁다 — 줄이 더 는다.
    const note = exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '0' });
    expect(note).toBeTruthy();
    // 155자 — 「등록될 전략의 것이 아닙니다」가 이 안에 있다.
    expect((note ?? '').length).toBeGreaterThan(KO_PER_LINE_100 * 4);
    expect(note).toContain('등록될 전략의 것이 아닙니다');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 상자만 그대로 붙는다', () => {
  it('등록 폼이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(FORM);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledExitGateLineHeight');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, fontScale)',
    );
  });

  for (const style of [
    'exitGateNote',
    'trailGateNote',
    'holdGateNote',
    'previewMismatch',
  ] as const) {
    it(`${style} 를 쓰는 자리가 ★전부★ 배선되어 있다 — 하나만 빠져도 그 상자는 그대로 붙는다`, () => {
      const code = src(FORM);
      // ★배열 길이를 못박지 않는다 — 재는 것은 ⟪배선을 탔는가⟫ 다★ 뒤 회차가 같은
      // 상자에 조건부 색(예: 손실 구간이면 빨강)을 ★셋째 칸★ 으로 더해도 줄 높이
      // 배선은 그대로 탄 것이다. 길이를 못박았더니 2026-10-08 자동보유선 첫 청산선
      // 줄에서 `holdGateNote 8→7` 로 빨개졌다 — 여덟째도 배선을 탄 자리였다.
      // 그래서 `exitGateLH` 바로 뒤가 `]` 든 `,` 든 둘 다 센다(조각 `drv-ahformfloor`).
      const hits = code.match(new RegExp(`style=\\{\\[styles\\.${style}, exitGateLH[,\\]]`, 'g')) ?? [];
      // ★개수를 못박지 않는다★ 뒤 회차가 같은 상자를 하나 더 세우면 그 자리도
      // 배선을 타야 한다 — 재는 것은 ⟪몇 자리인가⟫ 가 아니라 ⟪안 탄 자리가 0곳⟫ 이다.
      // (개수를 못박았더니 2026-10-07 전수 vitest 에서 `holdGateNote 7→6` 으로
      //  빨개졌다 — 일곱째도 배선을 탄 자리였다. 조각 `drv-phnvitred2`)
      const used = code.match(new RegExp(`styles\\.${style}\\b`, 'g')) ?? [];
      expect(used.length).toBeGreaterThan(0);
      expect(hits.length).toBe(used.length);
    });

    it(`${style} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(FORM);
      expect(code).not.toContain(`style={styles.${style}}`);
    });

    it(`${style} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(FORM);
      const block = new RegExp(`\\n  ${style}: \\{[^}]*\\}`).exec(code);
      expect(block, `${style} 스타일을 못 찾았다`).toBeTruthy();
      expect(/lineHeight/.test(block?.[0] ?? '')).toBe(false);
      // 글자 크기는 넷이 같다 — 비가 갈리면 한 상자만 붙는다.
      expect(block?.[0]).toContain('fontSize: 11');
    });
  }

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(FORM);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
    );
    const dca = code.match(/style=\{\[styles\.dcaGateNote, dcaGateLH\]\}/g) ?? [];
    // 여섯째 자리는 계좌를 바꿔 비운 칸을 말하는 ↺ 줄이다(`phoneScheduledAssetSwitch`).
    // 일곱째 자리는 분할 횟수 두 칸을 말하는 ⚠️ 줄이다(`splitCountEntry` · 2026-10-08).
    // 여덟째 자리는 내 등급의 종목당 주문 한도를 말하는 ⚠️ 줄이다
    //   (`strategyOrderLimitNote` · 2026-10-08 · 조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂).
    // 아홉째 자리는 ⟪일일 매수 한도⟫ 줄이다 — 종목당 줄 바로 아래에 서는 두 번째
    //   한도다(`strategyDailyOrderLimitNote` · 2026-10-09 · 조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′).
    // 열째 자리는 ⟪이 계좌에서 영영 안 도는 지표 진입 조건⟫ 줄이다
    //   (`scheduledIndicatorAssetBlockNote` · 2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿ`).
    // 열한째 자리는 ⟪영영 숫자를 못 내는 30일 미리보기⟫ 줄이다
    //   (`backtestPreviewBlockNote` · 2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿᵛ`).
    // ★열두째 자리는 ⟪청산 조각이 거래소 최소 주문금액에 못 미치는 분할매도⟫ 줄이다★
    //   (`scheduledExitMinOrderNote` · 2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ`) — 익절·손절이
    //   걸려도 그 매도가 거부되어 포지션이 남는다는 그 줄이고 ★160자가 넘는다★
    //   (PC 등록폼과 한 벌 · `check_qty_text_parity.py`).
    //   ★열셋째는 국내 선물·옵션 계좌의 [30일 미리보기] 줄이다★(`previewBlockNote` ·
    //   `5d82d0e15`) — 그 조각이 이 수를 안 고쳐 예약작업이 빨강이었다(2026-10-16).
    //   ★열넷째는 ⟪이 계좌의 매수가능 금액으로는 회차를 다 못 채운다⟫ 줄이다★
    //   (`strategyCashNote` · 2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`) — 한도 두 줄 바로
    //   아래에 서는 ⟪돈⟫ 쪽 줄이고 상자·줄높이가 그 둘과 같은 한 벌이다.
    expect(dca.length).toBe(14);
  });
});
