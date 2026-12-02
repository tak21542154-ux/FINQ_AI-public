import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  scheduledVenueText, scheduledVenueLine,
  scheduledVenueEditChoices, scheduledVenueEditLabel, scheduledVenueCurrent,
  scheduledVenueFormChoices, scheduledVenueTodayNote,
  SCHEDULED_VENUE_HOURS_SCOPE_NOTE,
} from './scheduledVenue';
import { venueHoursTodayView } from './venuesState';

describe('scheduledVenueText — 국내주식 예약 전략의 거래소·접수 시간대', () => {
  it('krx 는 09:00~15:30 이다 (app/core/venues.py 와 같은 값)', () => {
    expect(scheduledVenueText('stock', 'krx')).toEqual({
      label: '한국거래소(KRX)', hours: '09:00~15:30',
    });
  });

  it('nxt·auto 는 08:00~20:00 이다 — 15:30 뒤에도 주문이 나가는 바로 그 창이다', () => {
    expect(scheduledVenueText('stock', 'nxt')?.hours).toBe('08:00~20:00');
    expect(scheduledVenueText('stock', 'auto')?.hours).toBe('08:00~20:00');
  });

  it('null·빈 값은 auto 로 읽는다 — 엔진의 `venue or "auto"` 와 같은 규칙', () => {
    expect(scheduledVenueText('stock', null)?.label).toBe('자동 라우팅(SOR)');
    expect(scheduledVenueText('stock', '')?.label).toBe('자동 라우팅(SOR)');
    expect(scheduledVenueText('stock', '  ')?.label).toBe('자동 라우팅(SOR)');
  });

  it('필드가 없는 응답(구버전 서버)에는 아무 말도 하지 않는다 (§178)', () => {
    expect(scheduledVenueText('stock', undefined)).toBeNull();
  });

  it('표에 없는 값은 이름을 지어내지 않고 그대로 적고 시간표를 비운다 (§178)', () => {
    expect(scheduledVenueText('stock', 'kospi_night')).toEqual({
      label: 'kospi_night', hours: null,
    });
  });

  it('국내주식이 아닌 자산군에는 KRX·NXT 시간표를 옮겨 적지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'kr_futures', 'kr_options', undefined]) {
      expect(scheduledVenueText(ac, 'auto')).toBeNull();
    }
  });
});

describe('scheduledVenueLine', () => {
  it('시간표를 알면 함께 적는다', () => {
    expect(scheduledVenueLine({ label: '자동 라우팅(SOR)', hours: '08:00~20:00' }))
      .toBe('자동 라우팅(SOR) · 평일 08:00~20:00 접수 · 증시 휴장일 제외');
  });
  it('모르면 이름만 적는다', () => {
    expect(scheduledVenueLine({ label: 'kospi_night', hours: null })).toBe('kospi_night');
  });
});

/**
 * ★PC 와 같은 글자를 적는지 여기서 못박는다★
 * 이 파일은 `alpha-desktop/src/lib/scheduledVenue.ts` 의 사본이다. 사본이 조용히
 * 갈리면 같은 전략을 PC 와 폰이 다르게 적는다 — BACKLOG ㋐ 가 센 바로 그 꼴이다.
 * 백엔드 pattern 이 주는 세 값에 대해 두 앱의 결과가 **글자 단위로** 같아야 한다.
 * (PC 파일을 직접 import 하지 않는다 — 폰 vitest 는 폰 트리만 대상으로 돈다.
 *  대신 PC 소스를 읽어 표를 뽑아 대조한다. 파일이 없거나 표를 못 읽으면
 *  «통과» 로 넘기지 않고 **깨뜨린다** — 못 잰 것을 잰 척하지 않는다.)
 */
describe('PC 사본과 갈리지 않는다', () => {
  it('krx·nxt·auto 세 줄이 PC 원본과 글자 단위로 같다', () => {
    const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledVenue.ts');
    expect(existsSync(pc)).toBe(true);
    const src = readFileSync(pc, 'utf8');
    for (const key of ['krx', 'nxt', 'auto'] as const) {
      const m = new RegExp(String.raw`${key}:\s*\{\s*label:\s*'([^']+)',\s*hours:\s*'([^']+)'`).exec(src);
      expect(m, `PC 원본에서 ${key} 줄을 못 읽었다`).not.toBeNull();
      const v = scheduledVenueText('stock', key)!;
      expect(v.label).toBe(m![1]);
      expect(v.hours).toBe(m![2]);
    }
  });

  /* ★휴장일 꼬리말도 PC 와 **글자까지** 같아야 한다★ 한쪽만 고치면 같은 전략을
     PC 는 「… 접수 · 증시 휴장일 제외」 로, 폰은 「… 접수」 로 적어 상담이 갈라진다.
     ★빈 상수에서는 `toContain` 이 늘 참이라 `toBe` 로 못박는다★ */
  it('휴장일 꼬리말이 PC 원본과 글자 단위로 같다', () => {
    const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledVenue.ts');
    expect(existsSync(pc)).toBe(true);
    const m = /SCHEDULED_VENUE_HOURS_SCOPE_NOTE = '([^']+)'/.exec(readFileSync(pc, 'utf8'));
    expect(m, 'PC 원본에서 꼬리말 상수를 못 읽었다').not.toBeNull();
    expect(SCHEDULED_VENUE_HOURS_SCOPE_NOTE).toBe(m![1]);
    expect(SCHEDULED_VENUE_HOURS_SCOPE_NOTE).toBe('증시 휴장일 제외');
    const v = scheduledVenueText('stock', 'auto')!;
    expect(scheduledVenueLine(v).endsWith(` · ${SCHEDULED_VENUE_HOURS_SCOPE_NOTE}`)).toBe(true);
  });
});


/**
 * 이미 등록된 전략의 거래소를 **바꾸는 절반**. 폰은 여태 읽기만 했다
 * (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²ᵃ). 규칙은 PC 원본과 같아야 한다 — 갈리면 같은 전략이
 * PC 에서와 폰에서 다른 값으로 바뀐다.
 */
describe('scheduledVenueEditChoices — 무엇을 고르게 하는가', () => {
  it('기본값(auto)에서도 세 칸을 다 고르게 한다 — 폰 등록 폼과 같은 잣대', () => {
    expect(scheduledVenueEditChoices('stock', 'auto')).toEqual(['auto', 'krx', 'nxt']);
  });
  it('null·빈 값도 auto 와 같게 읽는다 (엔진과 같은 규칙)', () => {
    expect(scheduledVenueEditChoices('stock', null)).toEqual(['auto', 'krx', 'nxt']);
    expect(scheduledVenueEditChoices('stock', '  ')).toEqual(['auto', 'krx', 'nxt']);
  });
  it('지금 값이 nxt 면 그 칸을 지우지 않는다 — 폰 등록 폼이 nxt 를 고르게 한다', () => {
    expect(scheduledVenueEditChoices('stock', 'nxt')).toEqual(['auto', 'krx', 'nxt']);
  });
  it('지금 값이 krx 여도 nxt 로 넓힐 수 있다 — 등록 폼이 고르게 하는 값을 그대로 준다', () => {
    // ★이 줄이 고친 것★ 종전에는 지금 값이 `nxt` 가 아닌 한 그 칸이 한 번도 안 섰다.
    //   폰 등록 폼(`app/scheduled-new.tsx`)은 NXT 를 언제나 세우므로, 고객은
    //   「만들 때는 고를 수 있는데 만든 뒤엔 못 바꾼다」를 겪었다.
    expect(scheduledVenueEditChoices('stock', 'krx')).toContain('nxt');
  });
  it('국내주식이 아니면 아무것도 고르게 하지 않는다 — 백엔드도 400 으로 막는다', () => {
    for (const ac of ['crypto', 'us_stock', 'kr_futures', undefined]) {
      expect(scheduledVenueEditChoices(ac, 'auto')).toBeNull();
    }
  });
  it('구버전 서버(필드 없음)면 못 바꾼다 — 지금 값을 모른다(§178)', () => {
    expect(scheduledVenueEditChoices('stock', undefined)).toBeNull();
  });
  it('표에 없는 값이면 고르개를 안 그린다 — 지금 값을 표현할 방법이 없다(§178)', () => {
    expect(scheduledVenueEditChoices('stock', 'kospi_night')).toBeNull();
  });
});

describe('scheduledVenueCurrent — 어느 칸이 켜지는가', () => {
  it('null·빈 값은 auto 다 (엔진의 `or "auto"` 와 같은 규칙)', () => {
    expect(scheduledVenueCurrent(null)).toBe('auto');
    expect(scheduledVenueCurrent(undefined)).toBe('auto');
    expect(scheduledVenueCurrent('   ')).toBe('auto');
  });
  it('받은 값을 그대로 읽는다', () => {
    expect(scheduledVenueCurrent('krx')).toBe('krx');
    expect(scheduledVenueCurrent('nxt')).toBe('nxt');
  });
});

describe('scheduledVenueEditLabel — 이름이 아니라 «몇 시부터 몇 시까지» 를 적는다', () => {
  it('세 칸 모두 시간이 들어간다', () => {
    expect(scheduledVenueEditLabel('krx')).toBe('한국거래소(KRX) · 평일 09:00~15:30');
    expect(scheduledVenueEditLabel('nxt')).toBe('넥스트레이드(NXT) · 평일 08:00~20:00');
    expect(scheduledVenueEditLabel('auto')).toBe('자동 라우팅(SOR) · 평일 08:00~20:00');
  });
});

/**
 * ★각 앱 «안에서» 폼과 바꾸기 칸이 갈리지 않는지 여기서 못박는다★
 * 종전에는 「폰 바꾸기 칸 = PC `SCHEDULED_VENUE_CHOICES`」로 못박혀 있었다. 그런데
 * 두 앱은 **등록 폼부터** 잣대가 다르다 — PC 는 비회원이면 NXT 칸을 숨기고
 * (`scheduledVenueFormChoices`), 폰은 칸을 두고 `nxtVenueNote` 로 경고한다.
 * 그 상태에서 바꾸기 칸만 PC 에 맞추면 **폰 안에서** 「만들 때는 고를 수 있는데
 * 만든 뒤엔 못 바꾼다」가 된다(2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ 이 실제로 잰 것).
 * 그래서 잣대를 바꿨다 — **폰 바꾸기 칸 = 폰 등록 폼**.
 * ★2026-09-25 부터는 화면 소스를 긁지 않는다★ 등록 폼 세 칸이 이 파일의
 * `scheduledVenueFormChoices` 한 벌로 합쳐져서다(그전에는 두 등록 화면이 표를
 * 따로 적었고 그래서 갈렸다 — 아래 describe 가 그것을 못박는다).
 * (두 앱의 잣대를 하나로 모으는 것은 남은 조각이고, 시간표·글자는 아래에서 여전히 대조한다.)
 */
describe('바꾸기 칸이 «폰 등록 폼» 과 갈리지 않는다', () => {
  it('폰 등록 폼이 세우는 세 칸을 바꾸기 칸도 그대로 준다', () => {
    const formChoices = scheduledVenueFormChoices().map((c) => c.id);
    expect(formChoices.length, '등록 폼 칸을 못 셌다').toBe(3);
    expect(scheduledVenueEditChoices('stock', 'auto')).toEqual(formChoices);
  });
  it('바꾸기 칸의 글자도 PC 원본과 같다', () => {
    const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledVenue.ts');
    const src = readFileSync(pc, 'utf8');
    for (const key of ['krx', 'nxt', 'auto'] as const) {
      const m = new RegExp(String.raw`${key}:\s*\{\s*label:\s*'([^']+)',\s*hours:\s*'([^']+)'`).exec(src);
      expect(m, `PC 원본에서 ${key} 줄을 못 읽었다`).not.toBeNull();
      expect(scheduledVenueEditLabel(key)).toBe(`${m![1]} · 평일 ${m![2]}`);
    }
  });
});

/**
 * ★이 describe 가 못박는 것 — 등록 폼의 «몇 시까지» (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 폰에서 `venue` 를 고르게 하는 화면은 둘(`app/scheduled-new.tsx` ·
 * `app/ai-picks.tsx`)인데, 둘 다 표를 화면 안에 손으로 적어서 갈려 있었다 ::
 * `ai-picks` 의 `auto` 는 `08:00~20:00` 이라 적고, `scheduled-new` 의 `auto` 는
 * `가격/유동성 우위 자동` 이라 **시간을 한 글자도 안 적었다.** 그 칸이 기본값이고,
 * 엔진은 그 값으로 15:30 뒤 20:00 까지 주문을 받는다. 옆 두 칸이 시간을 적는
 * 동안 기본 칸만 안 적었으니 고객은 그것을 「정규장만」으로 읽었다.
 */
describe('scheduledVenueFormChoices — 등록 폼 세 칸은 «몇 시까지» 를 반드시 적는다', () => {
  it('세 칸 모두 접수 시간대가 들어간다 — 기본값 auto 도 예외가 아니다', () => {
    for (const c of scheduledVenueFormChoices()) {
      const hours = scheduledVenueText('stock', c.id)!.hours!;
      expect(c.hint, `${c.id} 칸에 접수 시간대가 없다`).toContain(hours);
    }
  });

  it('기본값 auto 는 «08:00~20:00» 이라고 적는다 — 이것이 고쳐진 바로 그 칸이다', () => {
    const auto = scheduledVenueFormChoices().find((c) => c.id === 'auto')!;
    expect(auto.hint).toBe('08:00~20:00 · 기본');
    expect(auto.label).toBe('자동 (SOR)');
  });

  it('꼬리말은 PC 원본과 같은 말이다 (기본·정규장만·장전·장후 포함)', () => {
    const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledVenue.ts');
    const src = readFileSync(pc, 'utf8');
    expect(existsSync(pc)).toBe(true);
    for (const suffix of ['기본', '정규장만', '장전·장후 포함']) {
      expect(src, `PC 원본에 '${suffix}' 가 없다`).toContain(suffix);
    }
    expect(scheduledVenueFormChoices().map((c) => c.hint)).toEqual([
      '08:00~20:00 · 기본',
      '09:00~15:30 · 정규장만',
      '08:00~20:00 · 장전·장후 포함',
    ]);
  });

  it('버튼 이름은 nxtVenueNote 의 경고가 가리키는 그 글자다', () => {
    // 경고문은 「그 구간에 주문을 내지 않으려면 「KRX」 를 고르세요」라고 적는다 —
    // 여기서 이름을 바꾸면 경고가 화면에 없는 칸을 가리킨다.
    const note = readFileSync(resolve(__dirname, './nxtVenueNote.ts'), 'utf8');
    const krx = scheduledVenueFormChoices().find((c) => c.id === 'krx')!;
    expect(note).toContain(`「${krx.label}」`);
  });

  it('폰 두 등록 화면이 표를 따로 적지 않는다 — 한 벌만 부른다', () => {
    for (const rel of ['../../app/scheduled-new.tsx', '../../app/ai-picks.tsx']) {
      const p = resolve(__dirname, rel);
      expect(existsSync(p), `${rel} 를 못 읽었다`).toBe(true);
      const src = readFileSync(p, 'utf8');
      expect(src, `${rel} 가 거래소 표를 아직 손으로 적는다`).not.toMatch(/\{ id: 'auto', label:/);
      expect(src, `${rel} 가 한 벌을 안 부른다`).toContain('scheduledVenueFormChoices()');
    }
  });
});

// ── scheduledVenueTodayNote — 그 날만 다른 시간표(수능 등) ────────────────────
// ★왜 필요한가★ 위 `scheduledVenueLine` 의 숫자는 **평소 표**다. 엔진이 실제로 보는
// 것은 그 날 표(`Venue.hours_on`)라, 특례일에는 그 줄이 거짓이 된다 — 수능일
// KRX 10:00~16:30 · NXT·SOR 10:00~20:00(프리마켓 미운영).
// 서버가 `GET /api/venues` 각 줄에 `hours_today` 를 내려주고(평소면 null) 판정·문장은
// 폰에 이미 있는 한 벌(`venuesState.venueHoursTodayView`)이 한다.

/** 수능일 응답 — 백엔드 `core/venues.py` 의 평소 표와 특례 표 그대로다. */
const CSAT_VENUES = [
  { id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: { open: '10:00', close: '16:30', reason: '수능' } },
  { id: 'nxt', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
  { id: 'auto', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
];
/** 평소 날 — 서버가 `hours_today: null` 을 준다. */
const PLAIN_VENUES = CSAT_VENUES.map((v) => ({ ...v, hours_today: null }));

describe('scheduledVenueTodayNote — 그 날만 다른 시간표를 한 줄 더 적는다', () => {
  it('수능일 KRX 전략은 ⟪열려 있는 한 시간⟫ 을 말한다 — 15:30 이 끝이 아니다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', CSAT_VENUES))
      .toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)');
  });

  it('수능일 nxt·auto 전략은 ⟪08:00~10:00 이 없다⟫ 를 말한다 (프리마켓 미운영)', () => {
    for (const venue of ['nxt', 'auto']) {
      expect(scheduledVenueTodayNote('stock', venue, CSAT_VENUES))
        .toBe('오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)');
    }
  });

  it('`venue` 가 null·빈 값인 전략도 auto 줄을 읽는다 — 엔진과 같은 규칙', () => {
    for (const venue of [null, '', '  ']) {
      expect(scheduledVenueTodayNote('stock', venue, CSAT_VENUES))
        .toBe('오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)');
    }
  });

  it('문장을 여기서 짓지 않는다 — 「🏛 거래소 정보」 카드와 같은 한 벌이 적는다', () => {
    for (const row of CSAT_VENUES) {
      expect(scheduledVenueTodayNote('stock', row.id, CSAT_VENUES))
        .toBe(venueHoursTodayView(row).note);
    }
  });

  it('평소와 같은 날은 0픽셀이다 — 칸을 늘려 카드를 어지럽히지 않는다', () => {
    for (const venue of ['krx', 'nxt', 'auto', null]) {
      expect(scheduledVenueTodayNote('stock', venue, PLAIN_VENUES)).toBeNull();
    }
  });

  it('아직 `GET /api/venues` 를 못 받은 회에는 한 글자도 안 적는다 (§178)', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', null)).toBeNull();
    expect(scheduledVenueTodayNote('stock', 'krx', undefined)).toBeNull();
  });

  it('그 venue 줄이 응답에 없으면 안 적는다 — 시간표를 지어내지 않는다 (§178)', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', [])).toBeNull();
    expect(scheduledVenueTodayNote('stock', 'krx', CSAT_VENUES.filter((v) => v.id !== 'krx'))).toBeNull();
  });

  it('거래소 줄 자체가 안 서는 회에는 따라 서지 않는다 — 같은 게이트다', () => {
    // 국내주식이 아니거나 구버전 서버(`venue === undefined`)면 위 줄이 0픽셀이다.
    for (const ac of ['crypto', 'us_stock', 'kr_futures', undefined]) {
      expect(scheduledVenueTodayNote(ac, 'krx', CSAT_VENUES)).toBeNull();
    }
    expect(scheduledVenueTodayNote('stock', undefined, CSAT_VENUES)).toBeNull();
  });

  it('시간표를 모르는 venue(표에 없는 값)에는 안 붙인다 — 무엇과 다른지 모를 말이 된다', () => {
    expect(scheduledVenueTodayNote('stock', 'kospi_night', [
      ...CSAT_VENUES,
      { id: 'kospi_night', open_time: '18:00', close_time: '05:00', hours_today: { open: '19:00', close: '05:00', reason: '수능' } },
    ])).toBeNull();
  });

  it('반쪽짜리 시간표(사유·개장·폐장 중 하나라도 빈 값)에는 안 적는다 (§178)', () => {
    const half = [
      { id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: { open: '10:00', close: '', reason: '수능' } },
    ];
    expect(scheduledVenueTodayNote('stock', 'krx', half)).toBeNull();
  });

  it('예약매매 카드가 이 한 벌을 실제로 부른다 — 화면이 표를 따로 적지 않는다', () => {
    // ★줄끝을 LF 로 맞춰 읽는다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리가
    // CRLF 다(BACKLOG `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ`) — 안 맞추면 ⟪영원히 빨간 잣대⟫ 가 된다.
    const p = resolve(__dirname, '../../app/(tabs)/scheduled.tsx');
    expect(existsSync(p), '폰 예약매매 화면을 못 읽었다').toBe(true);
    const src = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    expect(src, '화면이 한 벌을 안 부른다').toContain('scheduledVenueTodayNote(s.asset_class, s.venue, venueRows)');
    // 같은 한 번의 조회에서 `venues[]` 를 함께 꺼낸다 — 새 라우트 0개다.
    expect(src, '`venues[]` 를 아직 버린다').toContain('if (Array.isArray(r.data.venues)) setVenueRows(r.data.venues);');
    // 문장·시간표를 화면이 짓지 않는다.
    expect(src, '화면이 문장을 손으로 짓는다').not.toContain('만 주문이 접수됩니다');
    expect(src, '화면이 `hours_today` 를 직접 파싱한다').not.toContain('hours_today?.');
  });
});

// ── 하루 내내 휴장인 날 (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊁) ────────────────
//
// ★고객이 겪던 일★ 한글날에 폰 「예약 매매」 카드는 「거래소 … 평일 08:00~20:00
// 접수 · 증시 휴장일 제외」 만 적었다 — ⟪오늘이 그 휴장일⟫ 이라는 말이 0글자라,
// 엔진이 하루 내내 주문을 0건 내는 것(`_kr_stock_closed`)을 고객이 고장으로 읽었다.

/** 한글날(2026-10-09) 응답 — 창이 옮겨진 것이 아니라 하루가 없는 날이다. */
const HOLIDAY_VENUES = PLAIN_VENUES.map((v) => ({ ...v, day_closed_reason: '한글날' }));

describe('scheduledVenueTodayNote — 하루 내내 휴장인 날', () => {
  it('휴장일에는 ⟪주문이 접수되지 않는다⟫ 를 말한다', () => {
    const want = '오늘은 한글날이라 휴장입니다 — 주문이 접수되지 않습니다.';
    for (const venue of ['krx', 'nxt', 'auto', null]) {
      expect(scheduledVenueTodayNote('stock', venue, HOLIDAY_VENUES)).toBe(want);
    }
  });

  it('휴장이 ⟪그 날 시간표⟫ 보다 앞선다 — 하루가 없으면 창을 말할 것이 없다', () => {
    const rows = CSAT_VENUES.map((v) => ({ ...v, day_closed_reason: '임시공휴일' }));
    expect(scheduledVenueTodayNote('stock', 'krx', rows))
      .toBe('오늘은 임시공휴일이라 휴장입니다 — 주문이 접수되지 않습니다.');
  });

  it('PC 사본과 글자가 같다 — 두 기기가 같은 날을 다르게 적지 않는다', () => {
    expect(venueHoursTodayView({ open_time: '09:00', close_time: '15:30', day_closed_reason: '한글날' }).dayClosedNote)
      .toBe(scheduledVenueTodayNote('stock', 'krx', HOLIDAY_VENUES));
  });

  it('평범한 영업일은 종전 그대로 0픽셀이다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', PLAIN_VENUES)).toBeNull();
  });

  it('국내주식이 아닌 전략은 휴장일에도 0픽셀이다 — KRX 달력과 무관하다', () => {
    for (const ac of ['crypto', 'us_stock', 'futures']) {
      expect(scheduledVenueTodayNote(ac, 'krx', HOLIDAY_VENUES)).toBeNull();
    }
  });

  it('아직 못 받았거나 그 줄이 없으면 안 적는다', () => {
    expect(scheduledVenueTodayNote('stock', 'krx', null)).toBeNull();
    expect(scheduledVenueTodayNote('stock', 'krx', HOLIDAY_VENUES.filter((v) => v.id !== 'krx'))).toBeNull();
  });
});
