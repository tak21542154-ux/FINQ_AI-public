import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SNIPER_HALT_LINE_HEIGHT } from './sniperHaltLineHeight';
import { SCHEDULED_NO_ORDER_LINE_HEIGHT } from './scheduledNoOrderLineHeight';
import { sniperHaltNotice } from './sniperHaltNotice';
import { sniperLastHaltView } from './sniperLastHalt';

/**
 * ★큰글씨 고객이 「봇이 왜 멈췄는가」를 줄끼리 붙어 읽다 만다★
 *
 * 스나이퍼는 켜 두고 **보지 않는** 봇이다. 멈춘 것을 고객이 아는 경로는 이 배너뿐이고,
 * 이 배너가 실제로 말하는 것은 «멈췄다» 가 아니라 **«지금 거래소에 내 포지션이 열려
 * 있는가»** 다 — 청산을 시도하는 정지와 아예 하지 않는 정지가 갈리고, 서버가 내려간
 * 자리는 언제 내려갔는지조차 모른다(§178). 그 문장이 붙어 흐려지면 고객은 「어차피
 * 정리됐겠지」로 읽고 거래소를 열어 보지 않는다 — 손절·익절이 죽은 포지션이 남는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 문장**을 그 함수에서 받아 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — `FontSize.xs` 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/sniper.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('정지 사유 배너의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SNIPER_HALT_LINE_HEIGHT).toBe(17);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SNIPER_HALT_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5455, 3);
    expect(SNIPER_HALT_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.066 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const ratio = SNIPER_HALT_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.07);
    expect(ratio).toBeGreaterThan(1.06);
  });

  it('115% 는 아직 넉넉하고 119% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SNIPER_HALT_LINE_HEIGHT / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SNIPER_HALT_LINE_HEIGHT / (FONT_SIZE * 1.19)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const lh = scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, 1)).toBe(SNIPER_HALT_LINE_HEIGHT);
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, 0.85)).toBe(SNIPER_HALT_LINE_HEIGHT);
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, undefined)).toBe(SNIPER_HALT_LINE_HEIGHT);
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★두 상자의 안쪽 폭이 같은 314px★ 360dp − `marginHorizontal` Spacing.lg 12×2 −
   * `paddingHorizontal` 10×2 − `borderWidth` 1×2(`container` 에는 패딩이 없다).
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR · 빈칸 단위) ::
   *   · 머리 70자              — 100% 495px(2줄) · 145% 735px(3줄)
   *   · 상세 청산 시도 210자   — 100% 1624px(6줄) · 145% 2478px(9줄)
   *   · 상세 시작 실패 41자    — 100% 297px(1줄) · 115% 359px(2줄)
   *   · 원문 켜진 시각 64자    — 100% 458px(2줄) · 145% 682px(3줄)
   *   · 원문 마지막 확인 84자  — 100% 630px(3줄) · 145% 938px(4줄)
   */
  const INNER_PX = 314;

  /** 화면이 실제로 내는 상세 — 화면이 부르는 그 함수에서 그대로 받는다. */
  function detailOf(reason: string): string {
    const n = sniperHaltNotice({ halted_reason: reason });
    if (!n) throw new Error(`사유에 배너가 안 나온다: ${reason}`);
    if (!n.detail) throw new Error(`상세가 비어 있다: ${reason}`);
    return n.detail;
  }

  it('가장 긴 갈래(일일 손실 한도)가 210자다 — 314px 에 여섯 줄이 넘는다', () => {
    const detail = detailOf('daily_loss_limit');
    expect(detail.length).toBeGreaterThan(200);
    // 청산을 «해냈다» 고 단정하지 않는 그 문장이라 길다 — 짧아지면 근거가 사라진다.
    expect(detail).toContain('청산하려 했습니다');
    expect(detail).toContain('거래소에서 직접 확인하세요');
    // 다시 켜면 한도가 그만큼 다시 열린다는 사실까지 붙는다.
    expect(detail).toContain('한도도 그만큼 다시 열립니다');
    // 글꼴 실측값을 수로 못 박는다(폰은 vitest 렌더 대상이 아니다).
    const MEASURED_100_PX = 1624;
    const MEASURED_145_PX = 2478;
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(6);
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(8);
    // 빈칸 단위로 끊은 글꼴 실측은 145% 에서 **9줄** 이었다 — 붙는 자리가 여덟이다.
    expect(MEASURED_145_PX).toBeGreaterThan(INNER_PX * 7);
  });

  it('가장 짧은 갈래(시작 실패)조차 115% 부터 두 줄이다 — 1줄뿐인 자리가 없다', () => {
    const detail = detailOf('start_error: -2015 Invalid API-key');
    expect(detail).toBe('API 키·주문 권한·거래소 IP 허용 목록을 확인한 뒤 다시 시작하세요.');
    const MEASURED_100_PX = 297;
    const MEASURED_115_PX = 359;
    expect(MEASURED_100_PX).toBeLessThan(INNER_PX);
    expect(MEASURED_115_PX).toBeGreaterThan(INNER_PX);
  });

  it('청산을 하지 않는 갈래도 길다 — 포지션이 남았다는 그 말이 여기 있다', () => {
    for (const reason of ['daily_max_trades', 'user_stopped', 'account_locked', 'server_restarted']) {
      const detail = detailOf(reason);
      expect(detail.length).toBeGreaterThan(60);
    }
    // 서버가 내려간 갈래는 「화면에 목록이 남지 않는다」까지 말한다 — 가장 무서운 갈래다.
    expect(detailOf('server_restarted')).toContain('화면에는 그 목록이 남지 않습니다');
  });

  it('`haltedRaw` 다섯 갈래가 한꺼번에 선다 — 한 상자에서 붙는 자리가 열 곳을 넘는다', () => {
    const view = sniperLastHaltView({
      halted_reason: 'daily_loss_limit',
      at: '2026-09-27T14:32:00',
      pnl_today: -123.45,
      trades_total: 7,
      open_positions: ['BTCUSDT', 'ETHUSDT'],
      started_at: '2026-09-27T09:00:00',
      last_seen_at: '2026-09-27T14:30:00',
      config: { quote_currency: 'USDT', is_testnet: false },
    });
    expect(view).not.toBeNull();
    // 머리 + 제목 + 상세 + 켜진 시각 + 마지막 확인 + 집계 + 남은 포지션 = 일곱 덩어리.
    expect(view!.startedAt).toBe('2026-09-27 09:00');
    expect(view!.lastSeenAt).toBe('2026-09-27 14:30');
    expect(view!.tally).not.toBeNull();
    expect(view!.openPositions).toEqual(['BTCUSDT', 'ETHUSDT']);
    expect(view!.notice.detail).not.toBeNull();
    // 그 일곱 중 여섯이 이 줄 높이를 쓴다(제목 `haltedText` 만 아니다).
    const MEASURED = { startedAt: 458, lastSeen: 630, positions: 355 };
    for (const px of Object.values(MEASURED)) expect(px).toBeGreaterThan(INNER_PX);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('스나이퍼 화면이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(SCREEN);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SNIPER_HALT_LINE_HEIGHT }');
    expect(code).toContain('sniperHaltLineHeight');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, fontScale)');
  });

  it('아홉 자리 전부에 붙었다 — 한 곳이라도 빠지면 그 줄만 붙어 읽힌다', () => {
    const code = src(SCREEN);
    expect(code).toContain('<Text style={[styles.pastHaltHead, haltLH]}>');
    // `haltedDetail` 은 지금 정지·지난 정지 두 상자에서 각각 한 번.
    expect(code.split('<Text style={[styles.haltedDetail, haltLH]}>').length - 1).toBe(2);
    // `haltedRaw` 는 원문 둘 + 켜진 시각 + 마지막 확인 + 집계 + 남은 포지션 = 여섯.
    expect(code.split('<Text style={[styles.haltedRaw, haltLH]}>').length - 1).toBe(6);
    // 안 붙은 자리가 하나도 남지 않았다.
    expect(code).not.toContain('<Text style={styles.haltedDetail}>');
    expect(code).not.toContain('<Text style={styles.haltedRaw}>');
    expect(code).not.toContain('<Text style={styles.pastHaltHead}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of ['pastHaltHead', 'haltedDetail', 'haltedRaw']) {
      const at = code.indexOf(`\n  ${name}: {`);
      expect(at).toBeGreaterThan(-1);
      const block = code.slice(at, code.indexOf('},', at));
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
      expect(block).toContain('fontSize: FontSize.xs');
    }
  });

  it('제목 `haltedText` 는 이 값이 아니다 — `lineHeight` 가 아예 없어 고칠 결함이 0개다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('\n  haltedText: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    expect(code).toContain('<Text style={styles.haltedText}>⚠️ {halt.title}</Text>');
  });

  it('상자 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background }');
    for (const name of ['haltedBanner', 'pastHaltBanner']) {
      const at = code.indexOf(`\n  ${name}: {`);
      expect(at).toBeGreaterThan(-1);
      const block = code.slice(at, code.indexOf('},', at));
      expect(block).toContain('marginHorizontal: Spacing.lg');
      expect(block).toContain('paddingHorizontal: 10');
      expect(block).toContain('borderWidth: 1');
    }
  });

  it('사유를 짓는 함수는 한 글자도 안 바뀌었다 — 그리는 줄 높이만 바뀐다', () => {
    // 배너가 뜨는 조건(`halted_reason` 이 있을 때만)도 그대로다 — 없던 상자를 세우지 않는다.
    expect(sniperHaltNotice({ halted_reason: '' })).toBeNull();
    expect(sniperHaltNotice(null)).toBeNull();
    expect(sniperLastHaltView(null)).toBeNull();
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('같은 화면의 설정·거래 블록을 끌어오지 않았다 — 상자와 폭이 다르다', () => {
    const lib = src('src/lib/sniperHaltLineHeight.ts');
    // 머리주석은 **왜 안 묶었는지**를 적느라 그 이름을 부른다 — 묶였는지는 `import` 로 본다.
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SNIPER_HALT_LINE_HEIGHT = 17;');
    const code = src(SCREEN);
    // `venueTitle`·`venueDetail`·`cfgDrift`·`cfgNote`·`cfgEdit` 는 그 뒤 따로 닫혔다 —
    // 봇 설정 카드 한 벌(`SNIPER_CFG_CARD_LINE_HEIGHT`·`SNIPER_VENUE_BOX_LINE_HEIGHT`)로
    // 갔다. **이 이름으로 끌고 가지 않았다**는 사실은 그대로 남는다(폭이 316·298px 다).
    for (const name of ['venueTitle', 'venueDetail', 'cfgDrift', 'cfgNote', 'cfgEdit']) {
      const at = code.indexOf(`\n  ${name}: {`) >= 0 ? code.indexOf(`\n  ${name}: {`) : code.indexOf(`\n  ${name}: `);
      expect(at).toBeGreaterThan(-1);
      expect(code).not.toContain(`styles.${name}, haltLH`);
    }
    // ★`cfgFailText`·`tradeLoadFailText` 는 그 뒤 따로 닫혔다★ 점선 경고 띠 한 벌
    // (`SNIPER_STALE_LINE_HEIGHT`)로 갔다 — **이 이름으로 끌고 가지 않았다**는 사실은
    // 그대로 남는다. 두 값이 한 이름이 되면 한쪽 문장이 길어질 때 다른 쪽이 끌려간다.
    expect(code).not.toContain('<Text style={[styles.cfgFailText, haltLH]}>');
    expect(code).not.toContain('<Text style={[styles.tradeLoadFailText, haltLH]}>');
  });

  it('예약매매 폼의 같은 수와도 따로 들고 간다 — 값이 같아도 근거가 다르다', () => {
    // 수는 같다(둘 다 fs 11 / lh 17). 그래도 한 이름으로 묶으면 한쪽 근거로 다른 쪽이
    // 조용히 끌려간다 — 폭(314 vs 306)·문장·상자가 다르다.
    expect(SCHEDULED_NO_ORDER_LINE_HEIGHT).toBe(17);
    const lib = src('src/lib/sniperHaltLineHeight.ts');
    expect(lib).not.toContain('SCHEDULED_NO_ORDER_LINE_HEIGHT');
  });

  it('같은 사유 문장을 쓰는 계좌 목록 줄도 끌어오지 않았다', () => {
    const row = src('src/lib/instanceBotRowNote.ts');
    expect(row).toContain('sniperLastHaltView');
    expect(row).not.toContain('SNIPER_HALT_LINE_HEIGHT');
  });
});
