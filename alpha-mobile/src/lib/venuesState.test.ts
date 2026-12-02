import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  venuesViewState,
  venueHoursTodayView,
  VENUES_ROUTE,
  VENUES_FAILED_TITLE,
  VENUES_EMPTY_TITLE,
  VENUES_EMPTY_NOTE,
  nxtMemberChips,
  nxtMemberMoreText,
  NXT_MEMBER_CHIP_CAP,
} from './venuesState';
import { brokerLabel } from './brokerLabel';
import { BROKERS } from '../api/client';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

// 실제로 `src/api/client.ts` 가 던지는 말들 (client.ts:95·143·146·158)
const AUTH = new Error('인증 만료');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const DETAIL503 = new Error('API Error: 503 — 거래소 메타 서비스 점검 중입니다');
const NETWORK = new Error('Network request failed');

describe('venuesViewState — 거래소 표를 그려도 되는가', () => {
  // ★이 회차가 고친 병★ 여태는 조회가 실패하면 화면이 하드코딩 데모 3줄을
  // 그려, 개장시간·수수료·회원 증권사를 **거래소 사실로** 보여 줬다.
  it('조회가 막히면 표를 그리지 않는다 — 데모 값으로 메우지 않는다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: NETWORK });
    expect(s.showVenues).toBe(false);
    expect(s.unloaded?.reason).toBe('failed');
    expect(s.unloaded?.title).toBe(VENUES_FAILED_TITLE);
  });

  // 사유를 통신 문제 한 마디로 뭉개면, 다시 로그인하면 풀릴 일에
  // 새로고침만 반복하게 된다.
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: AUTH });
    expect(s.unloaded?.note).toBe(`인증 만료\n요청: ${VENUES_ROUTE.label} ${VENUES_ROUTE.path}`);
  });

  it('서버가 깨어나는 중이라는 말을 그대로 전한다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: COLD });
    expect(s.unloaded?.note.startsWith('서버가 응답하지 않습니다 (110초 대기)')).toBe(true);
  });

  it('백엔드가 지은 사유(detail)를 앞세운다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: DETAIL503 });
    expect(s.unloaded?.note).toBe(
      `거래소 메타 서비스 점검 중입니다\n요청: ${VENUES_ROUTE.label} ${VENUES_ROUTE.path}`,
    );
  });

  // 영문 기술 문자열만 있으면 고객이 할 수 있는 일이 없다 — 기존 문구를 앞세우고
  // 기술 문자열은 뒷줄로 내린다(`quoteFailNote` 규칙 그대로).
  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: NETWORK });
    expect(s.unloaded?.note.startsWith(NETWORK_FAIL_TEXT)).toBe(true);
    expect(s.unloaded?.note).not.toContain('Network request failed');
  });

  it('기술 문자열만 있을 때는 기존 안내를 앞세운다', () => {
    const s = venuesViewState({
      venueCount: 0,
      loaded: false,
      error: new Error('API Error: 500'),
    });
    expect(s.unloaded?.note.startsWith(DEFAULT_QUOTE_FAIL_HINT)).toBe(true);
    expect(s.unloaded?.note).toContain('API Error: 500');
  });

  it('아무 사유도 못 얻어도 라우트는 밝힌다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: false, error: null });
    expect(s.unloaded?.reason).toBe('failed');
    expect(s.unloaded?.note).toContain(VENUES_ROUTE.path);
  });

  // ★플래그보다 데이터가 우선★ 30초 폴링이 한 번 실패했다고 이미 받아 둔
  // 진짜 거래소 정보를 지우면, 막는 쪽으로 틀려 개장시간을 못 보게 된다.
  it('이미 받아 둔 거래소가 있으면 새로고침이 실패해도 계속 그린다', () => {
    const s = venuesViewState({ venueCount: 3, loaded: true, error: NETWORK });
    expect(s.showVenues).toBe(true);
    expect(s.unloaded).toBeNull();
  });

  it('한 곳만 받아도 그린다', () => {
    expect(venuesViewState({ venueCount: 1, loaded: false, error: AUTH }).showVenues).toBe(true);
  });

  // 읽은 결과가 0건인 것과 못 읽은 것은 다른 말이다.
  it('읽었는데 0건인 것을 실패와 뭉개지 않는다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: true, error: null });
    expect(s.unloaded?.reason).toBe('empty');
    expect(s.unloaded?.title).toBe(VENUES_EMPTY_TITLE);
    expect(s.unloaded?.note).toBe(VENUES_EMPTY_NOTE);
  });

  it('읽은 적이 있어도 마지막 조회가 실패했고 손에 0건이면 실패로 말한다', () => {
    const s = venuesViewState({ venueCount: 0, loaded: true, error: DETAIL503 });
    expect(s.unloaded?.reason).toBe('failed');
  });
});

// ── NXT 회원 증권사 칩 ────────────────────────────────────────────────────────
// 종전 화면은 이름을 모르는 id 를 `filter(Boolean)` 으로 **말없이 버렸다.**
// 서버가 스무 곳을 줘도 다섯 곳만 섰다 — 고객은 「내 증권사는 회원이 아니다」로 읽는다.

// 백엔드가 실제로 주는 목록 그대로다 (`app/core/venues.py` NXT_MEMBER_BROKERS).
// ★사본을 손으로 줄이지 않았다★ 열아홉 개 전부 적는다 — 여기서 줄이면 이 테스트가
//   막으려는 바로 그 일(말없이 줄이기)을 테스트가 저지르게 된다.
// ★2026-09-11 에 백엔드 목록이 바뀌어 사본도 함께 고쳤다 (BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ)★
//   넥스트레이드 공시(36곳)와 대조해 `korea_post`·`etoro` 를 뺐고(공시에 0건이고
//   국내 금융투자업자가 아니다) `db`(DB증권)를 넣었다(공시에 있는데 빠져 있어 DB 계좌에
//   「회원 목록에 없습니다」 붉은 경고가 나갔다). 스무 곳 → **열아홉 곳**.
const NXT_MEMBERS_FROM_BACKEND = [
  'kiwoom', 'korea', 'samsung', 'mirae', 'kb', 'shinhan', 'hana',
  'nh', 'ebest', 'ibk', 'hyundai', 'daishin', 'kyobo', 'yuanta',
  'hi', 'meritz', 'sk', 'daol', 'db',
];

describe('nxtMemberChips — 서버가 준 회원을 조용히 버리지 않는다', () => {
  it('이름을 모르는 곳도 세어진다 — 들어온 수만큼 세어진다', () => {
    const r = nxtMemberChips(NXT_MEMBERS_FROM_BACKEND, brokerLabel);
    expect(r.total).toBe(NXT_MEMBERS_FROM_BACKEND.length);
    expect(r.chips.length + r.moreCount).toBe(NXT_MEMBERS_FROM_BACKEND.length);
  });

  it('★회귀 못박기★ 종전 방식(이름 아는 것만 남기기)보다 반드시 많이 남는다', () => {
    const old = NXT_MEMBERS_FROM_BACKEND
      .map((id) => BROKERS.find((b) => b.id === id)?.name)
      .filter(Boolean);
    const r = nxtMemberChips(NXT_MEMBERS_FROM_BACKEND, brokerLabel);
    expect(old.length).toBeLessThan(NXT_MEMBERS_FROM_BACKEND.length); // 실제로 버려지고 있었다
    expect(r.total).toBeGreaterThan(old.length);
  });

  it('이름을 아는 곳은 이름으로 선다 — 내부 id 가 아니다', () => {
    const r = nxtMemberChips(['kiwoom', 'korea', 'nh', 'daishin'], brokerLabel);
    expect(r.chips).toContain('키움증권');
    expect(r.chips).toContain('NH투자증권');
    expect(r.chips).toContain('대신증권');
    expect(r.chips).not.toContain('nh');
  });

  it('이름을 모르는 곳은 §178 대로 내부 id 그대로 선다 — 지어내지 않는다', () => {
    // 서버가 이 저장소에 원본이 0건인 id 를 주면(새 증권사가 먼저 백엔드에 들어온
    // 경우) 이름을 지어내지 않고 그대로 세운다 — 버리지도 않는다.
    const r = nxtMemberChips(['sinsegae_sec', 'acme'], brokerLabel);
    expect(r.chips).toEqual(['sinsegae_sec', 'acme']);
    expect(r.total).toBe(2);
  });

  it('★고객이 읽는 값★ 서버가 주는 열아홉 곳은 **전부** 한글 이름으로 선다', () => {
    // 화면의 존재 이유가 「내 증권사가 NXT 회원인가」 한 가지다. 이름이 아니라 내부
    // id 가 서면 고객은 자기 증권사를 못 찾는다 — 버리는 것과 크게 다르지 않다.
    // ★2026-09-11 부터 내부 id 로 서는 곳이 0건이다★ 종전에 둘(`korea_post`·`etoro`)이
    //   id 로 섰는데, 그 둘은 이름표가 없던 것이 아니라 **공시에 없는 곳**이어서
    //   백엔드 목록에서 빠졌다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ).
    const r = nxtMemberChips(NXT_MEMBERS_FROM_BACKEND, brokerLabel);
    const rawIds = [...r.chips].filter((n) => NXT_MEMBERS_FROM_BACKEND.includes(n));
    // 상한(12) 밖으로 밀린 것까지 세려면 표 전체를 다시 돈다.
    const allNames = NXT_MEMBERS_FROM_BACKEND.map((id) => brokerLabel(id));
    const rawAll = allNames.filter((n, i) => n === NXT_MEMBERS_FROM_BACKEND[i]);
    expect(rawAll).toEqual([]);
    // 칩으로 실제로 서는 12곳에도 내부 id 가 하나도 없다.
    expect(rawIds).toEqual([]);
  });

  it('★거짓 경고를 못박는다★ 고객이 고를 수 있는 국내주식 증권사는 전부 회원 목록에 있다', () => {
    // `db`(DB증권)는 2026-09-11 까지 백엔드 목록에 없어, DB 계좌로 전략을 만들면
    // 「회원 목록에 없습니다 … 15:30 이후 거절 … 3회면 영구 정지」 붉은 경고가 나갔다.
    // 공시에는 있는 회원사다. 같은 일이 다시 나면 이 줄이 깨진다.
    for (const id of ['kiwoom', 'korea', 'samsung', 'mirae', 'ebest', 'db']) {
      expect(NXT_MEMBERS_FROM_BACKEND, id).toContain(id);
    }
    // 공시에 0건인 것이 되살아나면 깨진다.
    for (const id of ['korea_post', 'etoro']) {
      expect(NXT_MEMBERS_FROM_BACKEND, id).not.toContain(id);
    }
  });

  it('같은 회사의 별칭은 한 번만 센다 — 곳 수가 부풀지 않고 key 도 안 겹친다', () => {
    const r = nxtMemberChips(['daishin', 'cybos', 'nh', 'nhqv'], brokerLabel);
    expect(r.chips).toEqual(['대신증권', 'NH투자증권']);
    expect(r.total).toBe(2);
    expect(new Set(r.chips).size).toBe(r.chips.length);
  });

  it('칩 상한을 넘으면 나머지를 «세어서» 남긴다 — 말없이 자르지 않는다', () => {
    const many = Array.from({ length: NXT_MEMBER_CHIP_CAP + 5 }, (_, i) => `broker_${i}`);
    const r = nxtMemberChips(many, brokerLabel);
    expect(r.chips).toHaveLength(NXT_MEMBER_CHIP_CAP);
    expect(r.moreCount).toBe(5);
    expect(nxtMemberMoreText(r.moreCount)).toBe('외 5곳');
  });

  it('상한을 안 넘으면 「외 N곳」 을 그리지 않는다', () => {
    const r = nxtMemberChips(['kiwoom', 'korea'], brokerLabel);
    expect(r.moreCount).toBe(0);
    expect(nxtMemberMoreText(r.moreCount)).toBe('');
  });

  it('빈 목록이면 그릴 것이 0 이다 — 없는 것을 지어내지 않는다', () => {
    const r = nxtMemberChips([], brokerLabel);
    expect(r).toEqual({ chips: [], moreCount: 0, total: 0 });
  });

  it('빈 문자열 id 는 빈 칩을 세우지 않는다', () => {
    const r = nxtMemberChips(['', '  ', 'kiwoom'], brokerLabel);
    expect(r.chips).toEqual(['키움증권']);
    expect(r.total).toBe(1);
  });
});

// ── 그 날만 다른 시간표 (2026-10-09) ────────────────────────────────────────
//
// ★고친 병★ 카드의 「개장」·「폐장」 칸이 서버의 **평소 표**(`open_time`/`close_time`)
// 였다. 거래소는 수능일 정규장을 한 시간 순연하는데(KRX 10:00~16:30 · NXT 10:00~20:00)
// 엔진은 그 표로 주문을 내보내고 이 화면만 평소 수를 적었다 ⟹ 그 날 15:30~16:30 에
// 알약은 「개장 중」, 휴장 사유는 0글자, 그런데 「폐장 15:30」 이었다.
// ★CRLF★ 소스를 읽어 맞대는 자리는 줄끝을 LF 로 맞춘다 — 이 저장소는
//   `core.autocrlf=true` 라 워킹트리가 CRLF 다(BACKLOG `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ`).
const srcLF = (rel: string): string =>
  readFileSync(resolve(__dirname, rel), 'utf8').replace(/\r\n/g, '\n');

describe('venueHoursTodayView — 「개장」·「폐장」 칸이 ⟪그 날⟫ 을 말하는가', () => {
  const KRX = { open_time: '09:00', close_time: '15:30' };

  it('평소와 같은 날은 평소 표를 그대로 두고 아무 말도 안 붙인다', () => {
    const v = venueHoursTodayView({ ...KRX, hours_today: null });
    expect(v.openValue).toBe('09:00');
    expect(v.closeValue).toBe('15:30');
    expect(v.note).toBeNull();
  });

  // ★이 회차의 중심 회귀★ 서버가 열려 있다고 말하는 그 한 시간을 화면이 닫지 않는가.
  it('수능일 KRX 는 10:00~16:30 을 적는다 — 15:30 이라 쓰지 않는다', () => {
    const v = venueHoursTodayView({
      ...KRX, hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    });
    expect(v.openValue).toBe('10:00');
    expect(v.closeValue).toBe('16:30');
    expect(v.note).toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다. (평소 09:00~15:30)');
  });

  // NXT 표를 KRX 로 덮으면 애프터마켓 세 시간 반이 화면에서 사라진다.
  it('수능일 NXT 는 마감 20:00 을 그대로 지킨다', () => {
    const v = venueHoursTodayView({
      open_time: '08:00', close_time: '20:00',
      hours_today: { open: '10:00', close: '20:00', reason: '수능' },
    });
    expect(v.openValue).toBe('10:00');
    expect(v.closeValue).toBe('20:00');
    expect(v.note).toBe('오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)');
  });

  // ★반쪽짜리 시간표는 평소 표보다 나쁘다★ 셋 중 하나만 비어도 손대지 않는다.
  it.each([
    { open: '10:00', close: '', reason: '수능' },
    { open: '', close: '16:30', reason: '수능' },
    { open: '10:00', close: '16:30', reason: '' },
    { open: null, close: null, reason: null },
  ])('칸이 덜 차 있으면 평소 표를 지키고 0픽셀이다 (%o)', (ht) => {
    const v = venueHoursTodayView({ ...KRX, hours_today: ht });
    expect(v.openValue).toBe('09:00');
    expect(v.closeValue).toBe('15:30');
    expect(v.note).toBeNull();
  });

  it('평소 표가 비어 온 회에는 괄호를 안 붙인다 — 없는 수를 짓지 않는다', () => {
    const v = venueHoursTodayView({
      hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    });
    expect(v.note).toBe('오늘은 수능이라 10:00~16:30만 주문이 접수됩니다.');
  });

  // ★폰이 날짜·시간표를 세지 않는다★ 달력 진실원본은 백엔드 하나다.
  it('이 한 벌에 날짜·시각 숫자가 0개다', () => {
    const body = srcLF('./venuesState.ts').split('export function venueHoursTodayView')[1];
    expect(body).toBeTruthy();
    expect(body).not.toMatch(/11-19|수능|\d{2}:\d{2}/);
  });
});

describe('「🏛 거래소 정보」 배선 — 카드가 그 한 벌만 부르는가', () => {
  const screen = srcLF('../../app/venues.tsx');

  it('「개장」·「폐장」 칸이 평소 표를 직접 읽지 않는다', () => {
    expect(screen).toContain('<MetaCell label="개장" value={hoursToday.openValue} />');
    expect(screen).toContain('<MetaCell label="폐장" value={hoursToday.closeValue} />');
    expect(screen).not.toContain('value={v.open_time}');
    expect(screen).not.toContain('value={v.close_time}');
  });

  it('판정을 한 벌에서 가져온다', () => {
    expect(screen).toContain('venueHoursTodayView');
    expect(screen).toContain('const hoursToday = venueHoursTodayView(v);');
  });

  it('꼬리말을 그리고, 줄 높이를 배율만큼 같이 키운다', () => {
    expect(screen).toContain('{!!hoursToday.note && (');
    expect(screen).toContain('{hoursToday.note}');
    expect(screen).toContain('styles.hoursTodayNote');
    expect(screen).toContain(
      'lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.venues, fontScale)',
    );
  });

  it('화면이 글귀를 손으로 짓지 않는다', () => {
    expect(screen).not.toContain('주문이 접수됩니다');
    expect(screen).not.toContain('(평소 ');
  });
});

// ── 하루 내내 휴장인 날 (`dayClosedNote` · 2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊁) ──
//
// ★왜 칸을 새로 두는가★ 「🏛 거래소 정보」 카드는 `closed_reason` 의 **글자**를
// 파싱해 휴장을 갈랐다(`endsWith('휴장')`) — 그 칸은 ⟪지금⟫ 의 값이라 장중에는
// null 이 되고 「장 시간 아님」 이 섞여 온다. 하루를 말해야 하는 화면(예약매매 카드·
// 등록 화면 열두 곳)은 그 칸으로는 아무 말도 할 수 없었다.
describe('venueHoursTodayView — 평일인데 하루 내내 휴장인 날', () => {
  const KRX = { open_time: '09:00', close_time: '15:30' };

  it('서버가 사유를 주면 ⟪한 건도 접수되지 않는다⟫ 를 말한다', () => {
    const v = venueHoursTodayView({ ...KRX, day_closed_reason: '한글날' });
    expect(v.dayClosedNote).toBe('오늘은 한글날이라 휴장입니다 — 주문이 접수되지 않습니다.');
    // ★두 칸은 다른 사건이다★ 창이 옮겨진 것이 아니라 하루가 없다.
    expect(v.note).toBeNull();
    expect(v.openValue).toBe('09:00');
    expect(v.closeValue).toBe('15:30');
  });

  it.each(['추석 연휴', '설날', '연말 폐장일', '지방선거일'])(
    '사유는 서버가 준 말 그대로다(%s) — 폰이 짓지 않는다',
    (reason) => {
      expect(venueHoursTodayView({ ...KRX, day_closed_reason: reason }).dayClosedNote)
        .toBe(`오늘은 ${reason}이라 휴장입니다 — 주문이 접수되지 않습니다.`);
    },
  );

  it.each([undefined, null, '', '   ', 7 as unknown as string])(
    '모르는 회(%o)는 0픽셀이다(§178)',
    (day_closed_reason) => {
      expect(venueHoursTodayView({ ...KRX, day_closed_reason }).dayClosedNote).toBeNull();
    },
  );

  it('그 날 시간표가 옮겨진 날에도 이 칸은 섞이지 않는다', () => {
    const v = venueHoursTodayView({
      ...KRX, hours_today: { open: '10:00', close: '16:30', reason: '수능' },
    });
    expect(v.dayClosedNote).toBeNull();
    expect(v.note).toContain('주문이 접수됩니다');
  });

  // ★거래소 카드는 이 줄을 쓰지 않는다★ 그 카드에는 알약 「휴장」 과 사유가 이미
  //   서 있어, 같은 말이 한 번 더 서면 두 줄이 겹친다.
  it('「🏛 거래소 정보」 화면은 `dayClosedNote` 를 0곳에서 읽는다', () => {
    expect(srcLF('../../app/venues.tsx')).not.toContain('dayClosedNote');
  });
});
