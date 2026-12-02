/**
 * 폰 「예약 매매 등록」 — 분할매수 ⟪횟수 × 간격⟫ 이 그 날 접수 창을 넘는가 (2026-10-16)
 *
 * BACKLOG 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ ㊁⒜` 의 폰 몫이다. PC 는 `6162debd3` 가 닫았고
 * 그 조각이 「★집기 전에 세라★ 폰이 `GET /api/venues` 를 ⟪이미 치는가⟫ 부터 보라 —
 * 치고 있으면 사본 한 벌로 끝난다」 고 못박았다. 세었더니 치고 있다
 * (`app/scheduled-new.tsx` 가 `api.getVenues()` 로 받은 `venues[]` 를 `venueRows` 로
 * 이미 쥔다) ⇒ ★새 조회 0회★ 로 끝났다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scheduledSplitBuySessionNote } from './scheduledVenue';

/** 평소 영업일 — 백엔드 `core/venues.py` 의 평소 표 그대로(`hours_today: null`). */
const PLAIN_VENUES = [
  { id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: null },
  { id: 'nxt', open_time: '08:00', close_time: '20:00', hours_today: null },
  { id: 'auto', open_time: '08:00', close_time: '20:00', hours_today: null },
];
/** 수능일 — 창이 옮겨진 날(KRX 10:00~16:30 · NXT·SOR 10:00~20:00). */
const CSAT_VENUES = [
  { id: 'krx', open_time: '09:00', close_time: '15:30', hours_today: { open: '10:00', close: '16:30', reason: '수능' } },
  { id: 'nxt', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
  { id: 'auto', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } },
];
/** 하루가 통째로 없는 날. */
const HOLIDAY_VENUES = PLAIN_VENUES.map((v) => ({ ...v, day_closed_reason: '한글날' }));

const FORM = readFileSync(join(__dirname, '../../app/scheduled-new.tsx'), 'utf8');
const PC = readFileSync(
  join(__dirname, '../../../alpha-desktop/src/lib/scheduledVenue.ts'),
  'utf8',
);

describe('scheduledSplitBuySessionNote — 하루 장에 다 나가는가', () => {
  it('★이 항목의 그 예★ KRX 20회 × 3600초 = 19시간 > 6시간 30분 — 말한다', () => {
    const note = scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 3600)!;
    expect(note).toContain('분할매수 20회를 3600초 간격으로 걸면 마지막 조각까지 19시간 이 걸리는데');
    expect(note).toContain('한국거래소(KRX) 접수 창은 오늘 09:00~15:30(6시간 30분)입니다');
    expect(note).toContain('남은 조각은 다음 거래일로 넘어갑니다.');
    expect(note).toContain('익절·손절이 평가되지 않습니다.');
  });

  it('★고치는 법은 ⟪실제로 듣는 수⟫ 다★ 그 수를 넣으면 줄이 사라진다 (되먹여 센다)', () => {
    // 6시간 30분 = 23,400초 · 19회 간격 ⇒ ⌊23400/19⌋ = 1,231초 · ⌊23400/3600⌋+1 = 7회
    const note = scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 3600)!;
    expect(note).toContain('간격을 1231초 이하로 줄이거나 횟수를 7회 이하로 줄이세요.');
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 1231)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 7, 3600)).toBeNull();
  });

  it('창이 넓은 venue(nxt·auto 08:00~20:00)에서는 같은 설정이 들어갈 수 있다', () => {
    // 12시간 = 43,200초 인데 19 × 3600 = 68,400 이라 3600초는 auto 에서도 여전히 넘친다.
    expect(scheduledSplitBuySessionNote('stock', 'auto', PLAIN_VENUES, 20, 3600)).not.toBeNull();
    // 간격을 줄이면 KRX 에서는 넘치고 auto 에서는 들어가는 구간이 있다.
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 1500)).not.toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'auto', PLAIN_VENUES, 20, 1500)).toBeNull();
  });

  it('★그 날 표를 따른다★ 수능일에는 평소 표가 아니라 옮겨진 창으로 센다', () => {
    // 수능일 KRX 10:00~16:30 = 6시간 30분(길이는 같다) · nxt 10:00~20:00 = 10시간으로 ⟪줄어든다⟫.
    expect(scheduledSplitBuySessionNote('stock', 'krx', CSAT_VENUES, 20, 1231)).toBeNull();
    const note = scheduledSplitBuySessionNote('stock', 'nxt', CSAT_VENUES, 20, 2000)!;
    expect(note).toContain('접수 창은 오늘 10:00~20:00(10시간)입니다');
    // 평소 날이면 12시간이라 같은 설정이 들어간다.
    expect(scheduledSplitBuySessionNote('stock', 'nxt', PLAIN_VENUES, 20, 2000)).toBeNull();
  });

  it('★남는 초를 버리지 않는다★ 30초 간격이 0분으로 눕지 않는다', () => {
    const note = scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 1240)!;
    expect(note).toContain('마지막 조각까지 6시간 32분 40초 이 걸리는데');
  });

  it('★한 창 안에 다 나가는 회는 0픽셀★ 횟수 ≤1 · 간격 ≤0 · 넘치지 않음', () => {
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 1, 3600)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 0, 3600)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 30)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 0)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, -5)).toBeNull();
  });

  it('★모르면 한 글자도 안 적는다(§178)★ 국내주식 아님 · 미수신 · 그 줄 없음', () => {
    for (const ac of ['crypto', 'us_stock', 'futures', 'spot', 'kr_futures', undefined]) {
      expect(scheduledSplitBuySessionNote(ac, 'krx', PLAIN_VENUES, 20, 3600)).toBeNull();
    }
    expect(scheduledSplitBuySessionNote('stock', 'krx', null, 20, 3600)).toBeNull();
    expect(scheduledSplitBuySessionNote('stock', 'krx', undefined, 20, 3600)).toBeNull();
    expect(
      scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES.filter((v) => v.id !== 'krx'), 20, 3600),
    ).toBeNull();
    // 표에 없는 venue 는 시간표를 모른다 — 이름을 지어내지 않는다.
    expect(scheduledSplitBuySessionNote('stock', 'kospi_night', PLAIN_VENUES, 20, 3600)).toBeNull();
  });

  it('★휴장일은 ⟪창 길이⟫ 가 아니라 ⟪0건⟫ 이다★ 형제가 말하므로 여기선 침묵한다', () => {
    expect(scheduledSplitBuySessionNote('stock', 'krx', HOLIDAY_VENUES, 20, 3600)).toBeNull();
  });

  it('★꼴이 아닌 시각·뒤집힌 창은 세지 않는다★ 지어내지 않는다', () => {
    const bad = [
      { id: 'krx', open_time: '아홉시', close_time: '15:30', hours_today: null },
      { id: 'nxt', open_time: '20:00', close_time: '08:00', hours_today: null },
      { id: 'auto', open_time: '09:00', close_time: '09:00', hours_today: null },
    ];
    for (const venue of ['krx', 'nxt', 'auto']) {
      expect(scheduledSplitBuySessionNote('stock', venue, bad, 20, 3600)).toBeNull();
    }
  });

  it('null·빈 값은 auto 로 읽는다 — 엔진의 `venue or "auto"` 와 같은 규칙', () => {
    const a = scheduledSplitBuySessionNote('stock', 'auto', PLAIN_VENUES, 20, 3600);
    expect(scheduledSplitBuySessionNote('stock', null, PLAIN_VENUES, 20, 3600)).toBe(a);
    expect(scheduledSplitBuySessionNote('stock', '', PLAIN_VENUES, 20, 3600)).toBe(a);
  });
});

describe('어긋남 — PC 짝과 같은 말을 하는가', () => {
  it('★PC 문장에서 `**` 만 뗀 글자다★ 폰 등록 폼의 ⚠ 줄은 평문이다', () => {
    // PC 원문(`alpha-desktop/src/lib/scheduledVenue.ts`)의 템플릿을 읽어 견준다.
    const pcPieces = [
      '분할매수 ${count}회를 ${gap}초 간격으로 걸면 마지막 조각까지 **${_durText(totalSec)}** 이 걸리는데, ',
      '${v.label} 접수 창은 오늘 ${view.openValue}~${view.closeValue}(**${_durText(sessionSec)}**)입니다 — ',
      '**남은 조각은 다음 거래일로 넘어갑니다.** 그 동안 전략은 「진입중」 에 머물러 ',
      '**익절·손절이 평가되지 않습니다.** ${how}.',
    ];
    for (const piece of pcPieces) expect(PC).toContain(piece);

    const want = pcPieces
      .join('')
      .replace(/\*\*/g, '')
      .replace('${count}', '20')
      .replace('${gap}', '3600')
      .replace('${_durText(totalSec)}', '19시간')
      .replace('${v.label}', '한국거래소(KRX)')
      .replace('${view.openValue}', '09:00')
      .replace('${view.closeValue}', '15:30')
      .replace('${_durText(sessionSec)}', '6시간 30분')
      .replace('${how}', '간격을 1231초 이하로 줄이거나 횟수를 7회 이하로 줄이세요');
    expect(scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 3600)).toBe(want);
  });

  it('★고치는 법 두 갈래도 PC 와 같은 글자다★', () => {
    expect(PC).toContain('간격을 **${okGap}초** 이하로 줄이거나 횟수를 **${okCount}회** 이하로 줄이세요');
    expect(PC).toContain('횟수를 **${okCount}회** 이하로 줄이세요');
  });

  it('★폰 문장에 `**` 가 0건이다★ 이 화면은 `splitBoldParts` 를 안 쓴다', () => {
    const note = scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 3600)!;
    expect(note.includes('**')).toBe(false);
  });
});

describe('배선 — 등록 폼이 그 한 벌을 부르는가', () => {
  it('★등록 폼이 그 함수를 부른다★', () => {
    expect(FORM).toContain('scheduledSplitBuySessionNote(');
    expect(FORM).toContain('{!!splitBuySessionNote && (');
  });

  it('★등록이 싣는 그 수·그 초로 센다★ payload 의 두 칸과 같은 식이다', () => {
    const call = FORM.slice(FORM.indexOf('const splitBuySessionNote = scheduledSplitBuySessionNote('));
    const body = call.slice(0, call.indexOf('  );'));
    expect(body).toContain('splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1');
    expect(body).toContain('splitEnabled ? Math.max(1, Number(splitBuyInterval) || 30) : 30');
    // payload 쪽 원문도 같은 식인지 센다 — 한쪽만 바뀌면 깨진다.
    expect(FORM).toContain('split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1');
    expect(FORM).toContain('split_buy_interval_sec: splitEnabled ? Math.max(1, Number(splitBuyInterval) || 30) : 30');
  });

  it('★새 조회 0회★ 이 폼의 `getVenues()` 는 종전 그대로 한 번이다', () => {
    expect(FORM.split('api.getVenues(').length - 1).toBe(1);
  });

  it('★같은 판정을 화면이 다시 쓰지 않는다★ 화면에 접수 창 셈이 0건이다', () => {
    expect(FORM.includes('sessionSec')).toBe(false);
    expect(FORM.includes('다음 거래일로 넘어갑니다')).toBe(false);
  });

  it('★막지 않는다★ 이 줄이 등록 단추를 잠그지 않는다', () => {
    const at = FORM.indexOf('splitBuySessionNote');
    const tail = FORM.slice(at);
    expect(/splitBuySessionNote[^\n]*disabled/.test(tail)).toBe(false);
  });
});

describe('컴플라이언스 — 이 한 줄이 넘지 않아야 하는 선', () => {
  it('금지표현이 0건이다', () => {
    const notes = [
      scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 3600)!,
      scheduledSplitBuySessionNote('stock', 'krx', PLAIN_VENUES, 20, 1240)!,
    ];
    for (const n of notes) {
      for (const w of ['자동매매', '수익', '보장', '추천', '자문', '일임', '안전', '원금']) {
        expect(n.includes(w)).toBe(false);
      }
    }
  });
});
