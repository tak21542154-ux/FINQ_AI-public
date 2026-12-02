import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sniperPanelView, sniperFailNote, SNIPER_FAIL_HEAD,
  sniperStaleNote, SNIPER_STALE_HEAD, SNIPER_STALE_ADVICE, SNIPER_STALE_UNKNOWN_TAIL,
  sniperStaleValuesNote, SNIPER_STALE_VALUES_HEAD,
  sniperStalePositionsNote, SNIPER_STALE_POSITIONS_HEAD,
} from './sniperPanelState';
import { SNIPER_TRADES_UNREAD_ADVICE } from './sniperTradeLoad';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

describe('sniperPanelView', () => {
  it('첫 조회 전에는 정지로 단정하지 않고 수치도 그리지 않는다', () => {
    const v = sniperPanelView({});
    expect(v.tone).toBe('loading');
    expect(v.showStats).toBe(false);
    expect(v.showTrades).toBe(false);
    expect(v.statusOn).toBe(false);
    expect(v.statusText).not.toBe('정지');
    expect(v.notice).toBeTruthy();
  });

  it('조회가 실패하면 「정지」가 아니라 확인 못했다고 말하고 제어 버튼을 숨긴다', () => {
    const v = sniperPanelView({ attempted: true });
    expect(v.tone).toBe('failed');
    expect(v.showStats).toBe(false);
    expect(v.showControl).toBe(false);
    expect(v.statusOn).toBe(false);
    expect(v.notice).toContain('확인하지 못했습니다');
  });

  it('조회는 됐는데 세션이 없으면(200 + snapshot null) 정지가 사실이다', () => {
    const v = sniperPanelView({ fetched: true, attempted: true, snapshot: null });
    expect(v.tone).toBe('idle');
    expect(v.statusText).toBe('정지');
    expect(v.statusOn).toBe(false);
    expect(v.showControl).toBe(true);
    expect(v.showStats).toBe(false);
    // 지난 체결은 세션과 무관한 사실이라 계속 보여 준다.
    expect(v.showTrades).toBe(true);
  });

  it('스냅샷을 받으면 running 그대로 그린다', () => {
    expect(sniperPanelView({ fetched: true, snapshot: { running: true } })).toMatchObject({
      tone: 'ready', showStats: true, statusText: '가동', statusOn: true, showControl: true, notice: null,
    });
    expect(sniperPanelView({ fetched: true, snapshot: { running: false } })).toMatchObject({
      tone: 'ready', showStats: true, statusText: '정지', statusOn: false,
    });
  });

  it('★데이터가 플래그보다 우선★ 폴링 한 번이 끊겨도 받아 둔 스냅샷을 숨기지 않는다', () => {
    const v = sniperPanelView({ fetched: false, attempted: true, snapshot: { running: true } });
    expect(v.tone).toBe('ready');
    expect(v.statusOn).toBe(true);
    expect(v.showStats).toBe(true);
  });

  it('running 이 없는 스냅샷을 가동으로 읽지 않는다', () => {
    const v = sniperPanelView({ fetched: true, snapshot: {} });
    expect(v.tone).toBe('ready');
    expect(v.statusOn).toBe(false);
    expect(v.statusText).toBe('정지');
  });
});

describe('sniperFailNote — 조각 ㊳¹³ᵈ', () => {
  it('세션이 끊긴 갈래에서 「당겨서 다시 시도」라고 단정하지 않는다', () => {
    const note = sniperFailNote(new Error('인증 만료'));
    expect(note).toContain('인증 만료');
    // 종전에는 이 한 줄이 전부였다 — refresh 까지 실패한 뒤라 당겨도 안 풀린다.
    expect(note).not.toContain('아래로 당겨 다시 시도해주세요.');
    expect(note.startsWith(SNIPER_FAIL_HEAD)).toBe(true);
  });

  it('백엔드가 고객에게 하라고 지은 말(detail)을 그대로 전한다', () => {
    // 실제로 던져지는 모양 그대로다(`src/api/client.ts:173`).
    const note = sniperFailNote(new Error('API Error: 400 — 거래소 API 키가 만료되었습니다'));
    expect(note).toContain('거래소 API 키가 만료되었습니다');
  });

  it('절전 기상 갈래는 기다리면 풀린다는 받은 말을 그대로 전한다', () => {
    const note = sniperFailNote(new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다'));
    expect(note).toContain('110초 대기');
  });

  it('어느 갈래든 어느 라우트가 막혔는지 한 줄로 적는다', () => {
    expect(sniperFailNote(new Error('인증 만료'))).toContain('/api/sniper/{인스턴스}/status');
  });

  it('사유를 얻었을 때만 재시도 안내를 뒤에 남긴다', () => {
    expect(sniperFailNote(new Error('인증 만료'))).toContain('아래로 당겨 다시 시도할 수 있습니다.');
  });

  it('★사유를 한 마디도 못 얻으면 종전 문구 그대로다★', () => {
    const note = sniperFailNote(undefined);
    expect(note.startsWith('가동 상태를 확인하지 못했습니다 — 아래로 당겨 다시 시도해주세요.')).toBe(true);
    // `quoteFailNote` 의 기본 문구가 새어 나오면 안 된다 — 이 탭은 제 동작이 있다.
    expect(note).not.toContain('서버 연결을 확인해 주세요.');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = sniperFailNote(new Error('Network request failed'));
    expect(note).toContain(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
  });

  it('사람이 못 읽는 기술 문자열은 앞세우지 않고 뒤에 남긴다', () => {
    const note = sniperFailNote(new Error('API Error: 500'));
    expect(note.startsWith('가동 상태를 확인하지 못했습니다 — 아래로 당겨 다시 시도해주세요.')).toBe(true);
    expect(note).toContain('API Error: 500');
  });

  it('화면이 그 문장을 실제로 쓴다 — 실패 갈래의 notice 가 사유를 담는다', () => {
    const v = sniperPanelView({ attempted: true, failError: new Error('인증 만료') });
    expect(v.tone).toBe('failed');
    expect(v.notice).toContain('인증 만료');
    // ★'모른다' 를 그리는 규칙은 한 줄도 안 바뀐다★
    expect(v.showControl).toBe(false);
    expect(v.showStats).toBe(false);
    expect(v.statusText).toBe('확인 못함');
  });

  it('아직 조회 중인 화면에는 실패 사유가 새지 않는다', () => {
    const v = sniperPanelView({ attempted: false, failError: new Error('인증 만료') });
    expect(v.tone).toBe('loading');
    expect(v.notice).not.toContain('인증 만료');
  });

  it('스냅샷을 이미 받아 뒀으면 실패 사유가 화면을 덮지 않는다', () => {
    const v = sniperPanelView({ attempted: true, failError: new Error('인증 만료'), snapshot: { running: true } });
    expect(v.tone).toBe('ready');
    expect(v.notice).toBeNull();
  });
});

// ── 손에 남은 스냅샷을 그리는 회(조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ¹) ──────────────────────
//
// ★여기서 지키는 것★ 값은 지우지 않되, 마지막 조회가 터진 회에는 «언제 것인지» 를
// 반드시 말한다. 이 줄이 없으면 고객은 5분 전 「가동」 알약을 지금 값으로 읽는다.
describe('sniperStaleNote — 낡은 스냅샷을 지금 값처럼 말하지 않는다', () => {
  // 2026-09-24 14:32 (폰 시계)
  const AT = new Date(2026, 8, 24, 14, 32, 0).getTime();

  it('잘 읽고 있으면 아무 말도 하지 않는다', () => {
    expect(sniperStaleNote({ failed: false, hasSnapshot: true, snapAt: AT })).toBeNull();
  });

  it('보여 줄 스냅샷이 없으면 이 줄은 서지 않는다 — 그 갈래는 sniperFailNote 몫이다', () => {
    expect(sniperStaleNote({ failed: true, hasSnapshot: false, snapAt: AT })).toBeNull();
  });

  it('터진 회에는 받은 시각을 벽시계로 밝힌다', () => {
    const note = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: AT });
    expect(note).toContain(SNIPER_STALE_HEAD);
    expect(note).toContain('14:32');
    expect(note).toContain('그 사이');
  });

  it('★시각을 모르면 지어내지 않는다(§178)★ 그래도 지금 값이 아니라는 말은 한다', () => {
    const note = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: null });
    expect(note).toContain(SNIPER_STALE_UNKNOWN_TAIL);
    expect(note).not.toMatch(/\d\d:\d\d/);
  });

  it('★사유를 해석하지 않고 그대로 옮긴다★ — 당겨도 안 풀리는 갈래가 통신 탓으로 읽히면 안 된다', () => {
    const note = sniperStaleNote({
      failed: true, hasSnapshot: true, snapAt: AT, failError: new Error('인증 만료'),
    });
    expect(note).toContain('인증 만료');
  });

  it('사유를 한 마디도 못 얻으면 장부 칸과 같은 문장을 쓴다 — 한 화면에서 두 말을 하지 않는다', () => {
    const note = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: AT, failError: null });
    expect(note).toContain(SNIPER_STALE_ADVICE);
    expect(SNIPER_STALE_ADVICE).toBe(SNIPER_TRADES_UNREAD_ADVICE);
  });

  it('sniperPanelView 가 그 줄을 실어 낸다 — 값은 그대로 그리면서', () => {
    const v = sniperPanelView({
      attempted: true, fetched: false, failError: new Error('인증 만료'),
      snapshot: { running: true }, snapAt: AT,
    });
    // ★규칙은 한 줄도 안 바뀐다★ 도는 봇을 숨기지 않는다.
    expect(v.tone).toBe('ready');
    expect(v.statusText).toBe('가동');
    expect(v.showControl).toBe(true);
    // 바뀐 것은 **무엇을 말하는가** 뿐이다.
    expect(v.staleNote).toContain('14:32');
  });

  it('조회가 멀쩡한 회에는 그 줄이 서지 않는다', () => {
    const v = sniperPanelView({
      attempted: true, fetched: true, snapshot: { running: true }, snapAt: AT,
    });
    expect(v.staleNote).toBeNull();
  });

  it('첫 조회가 끝나기 전에는 그 줄이 서지 않는다 — 터진 적이 없다', () => {
    const v = sniperPanelView({ attempted: false, snapshot: { running: true }, snapAt: AT });
    expect(v.staleNote).toBeNull();
  });

  it('보여 줄 값이 없는 갈래에는 staleNote 가 없다(사유는 notice 가 말한다)', () => {
    const v = sniperPanelView({ attempted: true, failError: new Error('인증 만료') });
    expect(v.staleNote).toBeNull();
    expect(v.notice).toContain('인증 만료');
  });
});

describe('sniperStaleValuesNote — 수치 칸 바로 위 (ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²)', () => {
  // 2026-09-24 14:32 (폰 시계)
  const AT = new Date(2026, 8, 24, 14, 32, 0).getTime();

  it('잘 읽고 있으면 수치 칸 위에 아무 말도 붙지 않는다', () => {
    expect(sniperStaleValuesNote({ failed: false, hasSnapshot: true, snapAt: AT })).toBeNull();
  });

  it('그릴 수치가 없으면 서지 않는다 — 그 갈래는 수치 칸 자체가 없다', () => {
    expect(sniperStaleValuesNote({ failed: true, hasSnapshot: false, snapAt: AT })).toBeNull();
  });

  it('터진 회에는 «지금 값이 아니다» 를 앞세우고 받은 시각을 밝힌다', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: AT });
    expect(note).not.toBeNull();
    // ★줄이 잘려도 남아야 하는 사실이 맨 앞이다★
    expect(note!.startsWith(SNIPER_STALE_VALUES_HEAD)).toBe(true);
    expect(note).toContain('14:32');
  });

  it('★시각을 모르면 지어내지 않는다(§178)★ 그래도 지금 값이 아니라는 말은 한다', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: null });
    expect(note).toContain(SNIPER_STALE_VALUES_HEAD);
    expect(note).not.toMatch(/\d\d:\d\d/);
  });

  it('사유는 반복하지 않는다 — 위 한 줄이 이미 말한다', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: AT });
    expect(note).not.toContain(SNIPER_STALE_ADVICE);
    expect(note).not.toContain(SNIPER_STALE_HEAD);
  });

  it('sniperPanelView 가 두 줄을 같은 회에 함께 실어 낸다 — 수치는 그대로 그리면서', () => {
    const v = sniperPanelView({
      attempted: true, fetched: false, failError: new Error('인증 만료'),
      snapshot: { running: true }, snapAt: AT,
    });
    // ★규칙은 한 줄도 안 바뀐다★ 수치 칸을 숨기지 않고 제어 버튼도 그대로다.
    expect(v.showStats).toBe(true);
    expect(v.showControl).toBe(true);
    expect(v.staleNote).not.toBeNull();
    expect(v.staleValuesNote).toContain('14:32');
  });

  it('조회가 멀쩡한 회·값이 없는 갈래에는 서지 않는다', () => {
    expect(
      sniperPanelView({ attempted: true, fetched: true, snapshot: { running: true }, snapAt: AT })
        .staleValuesNote,
    ).toBeNull();
    expect(sniperPanelView({ attempted: true, fetched: true }).staleValuesNote).toBeNull();
    expect(sniperPanelView({ attempted: true }).staleValuesNote).toBeNull();
  });
});

// ★전제를 못 박는다★ 이 줄이 다시 사라지거나, 화면이 그것을 안 그리면 여기서 깨진다.
describe('전제 — 폰 SNIPER 화면이 스냅샷 시각을 쥐고 그 줄을 그린다', () => {
  // 화면 소스를 읽는 꼴은 이 폴더가 이미 쓰던 한 벌이다(`accountScreenFailNote.test.ts`).
  const screen = readFileSync(resolve(__dirname, '../../app/(tabs)/sniper.tsx'), 'utf8');

  it('상태 조회가 성공한 회에만 받은 시각을 적는다', () => {
    // ★찍는 자리는 한 곳뿐이고, 그 한 곳이 «성공» 갈래 안이다★ 실패 갈래에서도
    // 찍으면 낡은 값이 방금 받은 값으로 둔갑한다.
    expect(screen.split('setSnapAt(Date.now())').length - 1).toBe(1);
    const ok = screen.indexOf("if (sr.status === 'fulfilled')");
    const fail = screen.indexOf('setFailError(sr.reason)');
    const at = screen.indexOf('setSnapAt(Date.now())');
    expect(ok).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(ok);
    expect(at).toBeLessThan(fail);
  });

  it('계좌를 바꾸면 앞 계좌의 스냅샷 시각을 물려주지 않는다', () => {
    expect(screen).toContain('setSnapAt(null)');
  });

  it('그 시각을 판정 한 벌에 넘기고, 나온 줄을 화면에 그린다', () => {
    expect(screen).toContain('snapAt });');
    expect(screen).toContain('{view.staleNote}');
  });

  // ★수치 칸 위의 한 줄이 «수치보다 먼저» 그려져야 뜻이 산다★ 아래로 가면 스크롤 밖이다.
  it('둘째 줄은 KPI 칸 바로 위에 그린다', () => {
    expect(screen).toContain('{view.staleValuesNote}');
    const note = screen.indexOf('{view.staleValuesNote}');
    const header = screen.indexOf('세션 통계');
    const grid = screen.indexOf('styles.kpiGrid');
    expect(header).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(header);
    expect(note).toBeLessThan(grid);
  });

  // ★셋째 줄은 「진행 포지션」 머리글 «바로 아래» 다★ 카드보다 뒤로 가면 뜻이 죽는다.
  it('셋째 줄은 「진행 포지션」 머리글과 카드 사이에 그린다', () => {
    expect(screen).toContain('{view.stalePositionsNote}');
    const note = screen.indexOf('{view.stalePositionsNote}');
    const header = screen.indexOf("sniperSectionTitle('진행 포지션'");
    const card = screen.indexOf('styles.positionCard');
    expect(header).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(header);
    expect(note).toBeLessThan(card);
  });
});

describe('sniperStalePositionsNote — 「진행 포지션」 칸 바로 위 (ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ)', () => {
  // 2026-09-24 14:32 (폰 시계)
  const AT = new Date(2026, 8, 24, 14, 32, 0).getTime();
  const one = { failed: true, hasSnapshot: true, snapAt: AT, count: 1 };

  it('잘 읽고 있으면 포지션 칸 위에 아무 말도 붙지 않는다', () => {
    expect(sniperStalePositionsNote({ ...one, failed: false })).toBeNull();
  });

  it('그릴 스냅샷이 없으면 서지 않는다 — 그 갈래는 포지션 칸 자체가 없다', () => {
    expect(sniperStalePositionsNote({ ...one, hasSnapshot: false })).toBeNull();
  });

  it('터진 회에는 «지금 상태가 아니다» 를 앞세우고 받은 시각을 밝힌다', () => {
    const note = sniperStalePositionsNote(one);
    expect(note).not.toBeNull();
    // ★줄이 잘려도 남아야 하는 사실이 맨 앞이다★
    expect(note!.startsWith(SNIPER_STALE_POSITIONS_HEAD)).toBe(true);
    expect(note).toContain('14:32');
  });

  it('★포지션이 있는 회에는 손절이 이미 닿았을 수 있다고 짚는다★ 이 칸의 위험은 그것이다', () => {
    expect(sniperStalePositionsNote(one)).toContain('TP·SL');
  });

  it('★목록이 빈 회도 그냥 두지 않는다★ 「없습니다」 는 지금에 대한 단정이다(§178)', () => {
    const note = sniperStalePositionsNote({ ...one, count: 0 });
    expect(note).not.toBeNull();
    expect(note!.startsWith(SNIPER_STALE_POSITIONS_HEAD)).toBe(true);
    // 그 회에 TP·SL 을 말하면 없는 포지션을 말하는 것이 된다.
    expect(note).not.toContain('TP·SL');
    expect(note).toContain('새로 잡힌');
  });

  it('★시각을 모르면 지어내지 않는다(§178)★ 그래도 지금 것이 아니라는 말은 한다', () => {
    const note = sniperStalePositionsNote({ ...one, snapAt: null });
    expect(note).toContain(SNIPER_STALE_POSITIONS_HEAD);
    expect(note).not.toMatch(/\d\d:\d\d/);
  });

  it('사유는 반복하지 않는다 — 위 한 줄이 이미 말한다', () => {
    const note = sniperStalePositionsNote(one);
    expect(note).not.toContain(SNIPER_STALE_ADVICE);
    expect(note).not.toContain(SNIPER_STALE_HEAD);
  });

  it('sniperPanelView 가 셋을 같은 회에 함께 실어 낸다 — 수치·포지션은 그대로 그리면서', () => {
    const v = sniperPanelView({
      attempted: true, fetched: false, failError: new Error('인증 만료'),
      snapshot: { running: true, positions: [{ symbol: 'BTCUSDT' }] }, snapAt: AT,
    });
    expect(v.showStats).toBe(true);
    expect(v.showControl).toBe(true);
    expect(v.staleValuesNote).not.toBeNull();
    expect(v.stalePositionsNote).toContain('14:32');
    // ★세는 일은 화면이 아니라 판정이 한다★ 그려지는 수와 줄이 말하는 뒷말이 갈리지 않는다.
    expect(v.stalePositionsNote).toContain('TP·SL');
  });

  it('포지션이 0건인 스냅샷에는 뒷말이 갈린다', () => {
    const v = sniperPanelView({
      attempted: true, fetched: false, snapshot: { running: true, positions: [] }, snapAt: AT,
    });
    expect(v.stalePositionsNote).toContain('새로 잡힌');
  });

  it('조회가 멀쩡한 회·값이 없는 갈래에는 서지 않는다', () => {
    expect(
      sniperPanelView({ attempted: true, fetched: true, snapshot: { running: true }, snapAt: AT })
        .stalePositionsNote,
    ).toBeNull();
    expect(sniperPanelView({ attempted: true, fetched: true }).stalePositionsNote).toBeNull();
    expect(sniperPanelView({ attempted: true }).stalePositionsNote).toBeNull();
  });
});
