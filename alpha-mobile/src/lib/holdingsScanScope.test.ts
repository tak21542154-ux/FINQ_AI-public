// 회귀는 '숫자'가 아니라 **고객이 훑히는가 / 출처를 바르게 읽는가**로 고정한다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { PaperHoldingSymbol, PaperHoldingUnsupported } from '../api/client';
import {
  mergeHoldingScope,
  holdingScopeBreakdown,
  originLabel,
  isScannableCode,
  zeroHoldingsUnreadNote,
  unaskedLiveInstances,
  unaskedLiveScopeNote,
  unaskedLiveResultNote,
  paperMissingScanResultNote,
  unaskedLiveStopReasons,
  unreachableHoldingAccounts,
  unreachableLiveScopeNote,
  unreachableLiveResultNote,
  holdingsScopeFailNotes,
  LIVE_ONLY_CHIP_TAIL,
  canClaimNoHoldingsAnywhere,
  liveAccountsUnknownNote,
  liveAccountsUnknownResultNote,
  type ServerHolding,
  type ScanInstanceStatus,
} from './holdingsScanScope';

const nameOf = (code: string) =>
  ({ '005930': '삼성전자', '000660': 'SK하이닉스' } as Record<string, string>)[code] || code;

const paper = (code: string, label = '국내주식'): PaperHoldingSymbol =>
  ({ code, market: 'kr_stock', label, qty: 10, short: false } as PaperHoldingSymbol);

const live = (code: string, name: string, over: Partial<ServerHolding> = {}): ServerHolding => ({
  stock_code: code,
  stock_name: name,
  quantity: 10,
  source: 'instance',
  is_mock: false,
  instance_name: '키움 실계좌',
  ...over,
});

describe('실계좌 보유가 스캔 대상에 들어온다', () => {
  it('모의 보유가 하나도 없어도 실계좌 보유는 훑는다 — 이것이 비어 있던 자리다', () => {
    const m = mergeHoldingScope([], [], [live('005930', '삼성전자')], nameOf);
    expect(m.symbols.map((s) => s.code)).toEqual(['005930']);
    expect(m.liveCount).toBe(1);
    expect(m.paperCount).toBe(0);
  });

  it('모의 + 실계좌를 합쳐 보낸다', () => {
    const m = mergeHoldingScope([paper('000660')], [], [live('005930', '삼성전자')], nameOf);
    expect(m.symbols.map((s) => s.code).sort()).toEqual(['000660', '005930']);
  });

  it('같은 종목을 양쪽에서 들고 있으면 스캔은 한 번, 출처는 둘 다 적는다', () => {
    const m = mergeHoldingScope([paper('005930')], [], [live('005930', '삼성전자')], nameOf);
    expect(m.symbols).toHaveLength(1);
    expect(originLabel(m.symbols[0].origins)).toBe('모의·실계좌');
    expect(m.paperCount).toBe(1);
    expect(m.liveCount).toBe(1);
  });
});

describe('출처를 지어내지 않는다 (§178)', () => {
  it('DB 누적분(source=account)은 실계좌라고 단정하지 않는다', () => {
    const m = mergeHoldingScope(
      [],
      [],
      [live('005930', '삼성전자', { source: 'account', is_mock: null, instance_name: null })],
      nameOf,
    );
    expect(originLabel(m.symbols[0].origins)).toBe('출처 불명');
    expect(m.liveCount).toBe(0);
    expect(m.unknownCount).toBe(1);
  });

  it('is_mock 이 없는 인스턴스 보유도 출처 불명이다', () => {
    const m = mergeHoldingScope([], [], [live('005930', '삼성전자', { is_mock: null })], nameOf);
    expect(m.unknownCount).toBe(1);
    expect(m.liveCount).toBe(0);
  });

  it('모의 인스턴스 보유는 모의로 적는다', () => {
    const m = mergeHoldingScope([], [], [live('005930', '삼성전자', { is_mock: true })], nameOf);
    expect(originLabel(m.symbols[0].origins)).toBe('모의');
    expect(m.paperCount).toBe(1);
  });

  it('서버 보유를 못 받았으면(빈 배열) 모의 보유만 남는다 — 없는 보유를 만들지 않는다', () => {
    const m = mergeHoldingScope([paper('005930')], [], [], nameOf);
    expect(m.liveCount).toBe(0);
    expect(m.unknownCount).toBe(0);
    expect(m.symbols).toHaveLength(1);
  });
});

describe('훑을 수 없는 보유는 빼되 사유를 남긴다', () => {
  it('국내선물 종목코드는 보내지 않고 사유와 함께 남는다', () => {
    const m = mergeHoldingScope([], [], [live('101S3000', 'KOSPI200 선물')], nameOf);
    expect(m.symbols).toHaveLength(0);
    expect(m.unscannable).toHaveLength(1);
    expect(m.unscannable[0].code).toBe('101S3000');
    expect(m.unscannable[0].reason).not.toBe('');
  });

  it('백엔드가 준 모의 미지원 보유도 같은 목록에 실린다', () => {
    const unsup: PaperHoldingUnsupported[] = [
      { code: 'BTC/USDT', market: 'spot', label: '글로벌 현물', qty: 1, short: false,
        reason: '조건검색 일봉 소스가 없습니다' } as PaperHoldingUnsupported,
    ];
    const m = mergeHoldingScope([], unsup, [], nameOf);
    expect(m.unscannable.map((u) => u.code)).toEqual(['BTC/USDT']);
    expect(m.unscannable[0].detail).toBe('글로벌 현물');
  });

  it('수량 0 은 보유가 아니다', () => {
    const m = mergeHoldingScope([], [], [live('005930', '삼성전자', { quantity: 0 })], nameOf);
    expect(m.symbols).toHaveLength(0);
  });

  it('조건검색이 받을 수 있는 표기는 백엔드 규칙과 같다', () => {
    expect(isScannableCode('005930')).toBe(true);
    expect(isScannableCode('AAPL')).toBe(true);
    expect(isScannableCode('KRW-BTC')).toBe(true);
    expect(isScannableCode('BTC/USDT')).toBe(false);
    expect(isScannableCode('101S3000')).toBe(false);
  });
});

describe('화면 문구', () => {
  it('계좌별로 나눠 말한다', () => {
    const m = mergeHoldingScope(
      [paper('000660')],
      [],
      [live('005930', '삼성전자'), live('035420', 'NAVER', { source: 'account', is_mock: null })],
      nameOf,
    );
    expect(holdingScopeBreakdown(m)).toBe('모의 1종목 · 실계좌 1종목 · 출처 불명 1종목');
  });

  it('없는 계좌는 말하지 않는다', () => {
    const m = mergeHoldingScope([paper('000660')], [], [], nameOf);
    expect(holdingScopeBreakdown(m)).toBe('모의 1종목');
  });

  it('증권사가 준 실명이 코드표보다 우선한다', () => {
    const m = mergeHoldingScope([paper('035420')], [], [live('035420', 'NAVER')], nameOf);
    expect(m.symbols[0].name).toBe('NAVER');
  });
});

// ── 서버가 «묻지도 않은» 실계좌 ─────────────────────────────────────────────
//
// 근거: `/api/account/holdings`(`account.py` `get_holdings`)는
// `TradingInstance.status == "running"` 인 인스턴스에만 보유를 묻는다.
describe('unaskedLiveInstances', () => {
  const inst = (over: Partial<ScanInstanceStatus> = {}): ScanInstanceStatus => ({
    id: 1, name: '키움 실계좌', is_mock: false, status: 'stopped', ...over,
  });

  it('가동 중이 아닌 실계좌를 센다', () => {
    const rows = unaskedLiveInstances([inst()]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ id: 1, name: '키움 실계좌', statusLabel: '중지', stopNotice: '' });
  });

  it('가동 중인 실계좌는 서버가 물어봤으므로 세지 않는다', () => {
    expect(unaskedLiveInstances([inst({ status: 'running' })])).toEqual([]);
  });

  it('모의 계좌는 세지 않는다 — 모의 보유는 다른 경로가 준다', () => {
    expect(unaskedLiveInstances([inst({ is_mock: true })])).toEqual([]);
  });

  it('is_mock 을 모르는 줄은 실계좌라고 단정하지 않는다', () => {
    expect(unaskedLiveInstances([inst({ is_mock: null })])).toEqual([]);
    expect(unaskedLiveInstances([inst({ is_mock: undefined })])).toEqual([]);
  });

  it('목록을 아직 못 읽었으면 빈 배열이다 — 모르는 것을 말하지 않는다', () => {
    expect(unaskedLiveInstances(null)).toEqual([]);
    expect(unaskedLiveInstances(undefined)).toEqual([]);
  });

  it('일시정지·오류도 서버가 묻지 않는 상태다', () => {
    expect(unaskedLiveInstances([inst({ status: 'paused' })])[0].statusLabel).toBe('일시정지');
    expect(unaskedLiveInstances([inst({ status: 'error' })])[0].statusLabel).toBe('오류');
  });

  it('모르는 상태값은 말을 지어내지 않고 빈 라벨로 둔다', () => {
    expect(unaskedLiveInstances([inst({ status: 'zzz' })])[0].statusLabel).toBe('');
    expect(unaskedLiveInstances([inst({ status: null })])[0].statusLabel).toBe('');
  });

  it('이름이 비어 있으면 지어내지 않고 번호로 부른다', () => {
    expect(unaskedLiveInstances([inst({ id: 7, name: '  ' })])[0].name).toBe('계좌 #7');
  });
});

describe('unaskedLiveScopeNote / unaskedLiveResultNote', () => {
  const rows = (n: number) =>
    unaskedLiveInstances(
      Array.from({ length: n }, (_, i) => ({
        id: i + 1, name: `계좌${i + 1}`, is_mock: false, status: 'stopped',
      })),
    );

  it('묻지 않은 계좌가 없으면 아무 말도 하지 않는다(0픽셀)', () => {
    expect(unaskedLiveScopeNote([])).toBeNull();
    expect(unaskedLiveResultNote([])).toBeNull();
  });

  it('한 개면 이름과 상태를 적는다', () => {
    const s = unaskedLiveScopeNote(rows(1))!;
    expect(s).toContain("'계좌1'(중지)");
    expect(s).toContain('가동 중이 아닙니다');
  });

  it('여러 개면 개수와 이름을 함께 적는다', () => {
    const s = unaskedLiveScopeNote(rows(2))!;
    expect(s).toContain('실계좌 2개');
    expect(s).toContain("'계좌1'(중지) · '계좌2'(중지)");
  });

  it('「보유가 없다」로 넓혀 말하지 않는다 — 우리가 아는 것은 묻지 않았다는 것뿐이다', () => {
    for (const s of [unaskedLiveScopeNote(rows(1))!, unaskedLiveResultNote(rows(1))!]) {
      expect(s).not.toContain('보유가 없습니다');
      expect(s).not.toContain('주문');
    }
  });

  it('결과칸 문장은 이미 끝난 스캔을 말한다 — 「다시 열면」 같은 앞으로의 말이 없다', () => {
    const s = unaskedLiveResultNote(rows(1))!;
    expect(s).toContain('이번 스캔은');
    expect(s).toContain('훑지 않았습니다');
    expect(s).not.toContain('다시 열면');
  });
});

describe('canClaimNoHoldingsAnywhere', () => {
  it('묻지 않은 계좌가 하나라도 있으면 「어느 쪽에도 없다」고 말할 수 없다', () => {
    expect(canClaimNoHoldingsAnywhere([])).toBe(true);
    expect(canClaimNoHoldingsAnywhere(
      unaskedLiveInstances([{ id: 1, name: 'A', is_mock: false, status: 'stopped' }]),
    )).toBe(false);
  });
});

// ── 그 계좌가 «왜» 멈춰 있는가 ──────────────────────────────────────────────
//
// 근거: `GET /api/instances` 는 `stop_notice` 를 함께 준다
// (`instance_manager.instance_stop_notice()` — 정지실패/시작실패/시스템정정).
// 계좌 목록 화면은 그 문장을 그대로 띄우는데 조건검색 쪽은 읽지 않았다.
describe('unaskedLiveStopReasons', () => {
  const rows = (over: Partial<ScanInstanceStatus> = {}) =>
    unaskedLiveInstances([
      { id: 1, name: '키움 실계좌', is_mock: false, status: 'error', ...over },
    ]);

  it('서버가 적어 둔 사유를 그대로 옮긴다 — 폰이 문장을 만들지 않는다', () => {
    const notice = '시작을 시도했지만 증권사/거래소에 연결하지 못해 가동되지 않았습니다.';
    const out = unaskedLiveStopReasons(rows({ stop_notice: notice }));
    expect(out).toHaveLength(1);
    expect(out[0].notice).toBe(notice);
    expect(out[0].who).toBe("'키움 실계좌'(오류)");
    expect(out[0].id).toBe(1);
  });

  it('사유가 없으면 아무 말도 하지 않는다 — 고객이 직접 멈춘 것이다(§178)', () => {
    expect(unaskedLiveStopReasons(rows())).toEqual([]);
    expect(unaskedLiveStopReasons(rows({ stop_notice: '' }))).toEqual([]);
    expect(unaskedLiveStopReasons(rows({ stop_notice: null }))).toEqual([]);
    expect(unaskedLiveStopReasons(rows({ stop_notice: '   ' }))).toEqual([]);
  });

  it('상태를 모르면 괄호를 붙이지 않는다 — 위 목록과 같은 방식이다', () => {
    const out = unaskedLiveStopReasons(rows({ status: 'zzz', stop_notice: '사유' }));
    expect(out[0].who).toBe("'키움 실계좌'");
  });

  it('사유가 있는 계좌만 골라 낸다 — 없는 계좌를 빈 줄로 그리지 않는다', () => {
    const both = unaskedLiveInstances([
      { id: 1, name: 'A', is_mock: false, status: 'stopped' },
      { id: 2, name: 'B', is_mock: false, status: 'error', stop_notice: '못 붙었습니다' },
    ]);
    const out = unaskedLiveStopReasons(both);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(2);
  });

  it('가동 중인 계좌는 애초에 여기까지 오지 않는다', () => {
    expect(unaskedLiveStopReasons(rows({ status: 'running', stop_notice: '사유' }))).toEqual([]);
  });

  it('묻지 않은 계좌가 없으면 빈 배열이다', () => {
    expect(unaskedLiveStopReasons([])).toEqual([]);
  });
});

describe("holdingsScopeFailNotes — 보유 두 원본 중 못 읽은 쪽 (조각 ᵈʳᵛ-h⁴ᶜ)", () => {
  it('둘 다 읽혔으면 아무 줄도 서지 않는다', () => {
    expect(holdingsScopeFailNotes('', '')).toEqual([]);
  });

  it('모의만 못 읽은 회 — 모의 줄만 선다', () => {
    expect(holdingsScopeFailNotes('로그인이 필요합니다.', '')).toEqual([
      '모의투자 보유를 불러오지 못했습니다 — 로그인이 필요합니다.',
    ]);
  });

  it('계좌만 못 읽은 회 — 칩의 수가 모의뿐이라는 꼬리말이 붙는다', () => {
    const out = holdingsScopeFailNotes('', '로그인이 필요합니다.');
    expect(out).toEqual([
      `계좌 보유를 불러오지 못했습니다 — 로그인이 필요합니다. · ${LIVE_ONLY_CHIP_TAIL}`,
    ]);
  });

  it('★둘 다 못 읽은 회에 계좌 쪽을 삼키지 않는다★ 두 줄이 다 선다', () => {
    const out = holdingsScopeFailNotes('로그인이 필요합니다.', '서버가 응답하지 않습니다.');
    expect(out).toHaveLength(2);
    expect(out[0]).toContain('모의투자 보유를 불러오지 못했습니다');
    expect(out[1]).toContain('계좌 보유를 불러오지 못했습니다');
    expect(out[1]).toContain('서버가 응답하지 않습니다.');
  });

  it('둘 다 못 읽은 회에는 「칩에 보이는 수」 꼬리말을 안 붙인다 — 칩에 남은 수가 없다', () => {
    const out = holdingsScopeFailNotes('로그인이 필요합니다.', '로그인이 필요합니다.');
    expect(out.join(' ')).not.toContain(LIVE_ONLY_CHIP_TAIL);
  });

  it('공백만 든 사유는 못 읽은 것으로 세지 않는다', () => {
    expect(holdingsScopeFailNotes('   ', '  ')).toEqual([]);
  });
});

// ── 가동 중인데 «물어보려다 터진» 계좌 (조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ²ᵇ) ──────────────────
describe('unreachableLiveScopeNote / unreachableLiveResultNote', () => {
  it('★수가 있으면 「칩에 안 들어 있다」를 말한다★ 멈춘 것이 아니라 터진 것임을 가른다', () => {
    const note = unreachableLiveScopeNote(2);
    expect(note).toContain('계좌 2개');
    expect(note).toContain('가동 중이 아니어서가 아니라');
    expect(note).toContain('들어 있지 않습니다');
  });

  it('★헤더를 못 읽은 회(null)는 0픽셀★ 「못 물어본 계좌가 0개다」로 읽으면 안 된다', () => {
    expect(unreachableLiveScopeNote(null)).toBeNull();
    expect(unreachableLiveScopeNote(undefined)).toBeNull();
    expect(unreachableLiveResultNote(null)).toBeNull();
  });

  it('0 이하는 말하지 않는다', () => {
    expect(unreachableLiveScopeNote(0)).toBeNull();
    expect(unreachableLiveScopeNote(-1)).toBeNull();
  });

  it('결과칸 줄은 «이번 스캔» 의 말이다 — 다시 조회하라고 짚는다', () => {
    const note = unreachableLiveResultNote(1);
    expect(note).toContain('이번 스캔은 계좌 1개의 보유를 훑지 않았습니다');
    expect(note).toContain('다시 조회');
  });

  it('★멈춘 계좌 줄과 문장이 갈린다★ 고객이 할 일이 정반대라 같은 말을 쓰면 안 된다', () => {
    const stopped = unaskedLiveScopeNote([
      { id: 1, name: '내 계좌', statusLabel: '중지', stopNotice: '' },
    ]);
    expect(stopped).not.toEqual(unreachableLiveScopeNote(1));
    expect(stopped).toContain('가동 중이 아닙니다');
    expect(unreachableLiveScopeNote(1)).not.toContain('계좌를 시작한 뒤');
  });
});

describe('canClaimNoHoldingsAnywhere — 못 물어본 계좌', () => {
  it('★물어보려다 터진 계좌가 있으면 「어느 쪽에도 없다」고 못 한다★', () => {
    expect(canClaimNoHoldingsAnywhere([], 1)).toBe(false);
  });

  it('헤더를 못 읽은 회는 종전 판정 그대로다', () => {
    expect(canClaimNoHoldingsAnywhere([], null)).toBe(true);
    expect(canClaimNoHoldingsAnywhere([], undefined)).toBe(true);
    expect(canClaimNoHoldingsAnywhere([])).toBe(true);
  });

  it('멈춘 계좌가 있으면 헤더와 무관하게 못 한다', () => {
    const rows = [{ id: 1, name: 'A', statusLabel: '중지', stopNotice: '' }];
    expect(canClaimNoHoldingsAnywhere(rows, null)).toBe(false);
  });
});

describe('계좌 목록 «자체» 를 못 읽은 회 — PC `e72eb0a55` 의 쌍둥이', () => {
  it('★못 읽었으면 「어느 쪽에도 없다」고 못 한다★ 고치기 전에는 참이었다', () => {
    // `unaskedLiveInstances(null)` 의 결과도 `[]` 라, 목록을 못 읽은 회에도
    // 이 판정이 참이 되어 화면이 「어느 쪽에도 보유종목이 없다」고 단언했다.
    expect(canClaimNoHoldingsAnywhere([], null, false)).toBe(false);
    expect(canClaimNoHoldingsAnywhere([], 0, false)).toBe(false);
  });

  it('읽었으면 종전 판정 그대로다(기본값 포함)', () => {
    expect(canClaimNoHoldingsAnywhere([], null, true)).toBe(true);
    expect(canClaimNoHoldingsAnywhere([], null)).toBe(true);
  });

  it('사유가 있으면 서버 말을 그대로 싣는다', () => {
    const note = liveAccountsUnknownNote(false, '네트워크 연결이 끊겼습니다');
    expect(note).toContain('네트워크 연결이 끊겼습니다');
    expect(note).toContain('알 수 없습니다');
  });

  it('★사유가 없으면 지어내지 않는다(§178)★', () => {
    const note = liveAccountsUnknownNote(false, null);
    expect(note).toContain('계좌 목록을 아직 읽지 못했습니다');
    expect(note).not.toContain('—  ');
    expect(liveAccountsUnknownNote(false, '   ')).toBe(liveAccountsUnknownNote(false, null));
  });

  it('★넓혀 말하지 않는다★ 「실계좌 보유가 빠졌다」가 아니라 「알 수 없다」다', () => {
    expect(liveAccountsUnknownNote(false, null)).not.toContain('빠졌');
    expect(liveAccountsUnknownNote(false, null)).not.toContain('없습니다 —');
  });

  it('읽은 회에는 한 줄도 그리지 않는다(0픽셀)', () => {
    expect(liveAccountsUnknownNote(true, '사유')).toBeNull();
    expect(liveAccountsUnknownResultNote(true, '사유')).toBeNull();
  });

  it('결과칸 줄은 「조건에 안 걸린 것이 아니다」를 못 박는다', () => {
    const note = liveAccountsUnknownResultNote(false, '타임아웃');
    expect(note).toContain('타임아웃');
    expect(note).toContain('조건에 걸리지 않았다는 뜻이 아닙니다');
  });
});

describe('unreachableHoldingAccounts 재수출', () => {
  it('★수를 세는 판정을 새로 짓지 않는다★ holdingsCoverage 한 벌을 그대로 쓴다', () => {
    expect(unreachableHoldingAccounts(new Headers({ 'X-Holdings-Unreachable': '3' }))).toBe(3);
    expect(unreachableHoldingAccounts(new Headers())).toBeNull();
    expect(unreachableHoldingAccounts(null)).toBeNull();
  });
});

describe('zeroHoldingsUnreadNote — 0종목이 「없다」인지 「못 셌다」인지', () => {
  it('★계좌 보유 조회가 터진 회에 「어느 쪽에도 없다」고 하지 않는다★', () => {
    const note = zeroHoldingsUnreadNote('', '서버가 응답하지 않습니다');
    expect(note).toContain('서버가 응답하지 않습니다');
    expect(note).toContain('있는지 없는지 알 수 없어');
    expect(note).not.toContain('매수한 뒤');
  });

  it('모의투자 쪽만 터진 회도 같은 꼴로 말한다', () => {
    const note = zeroHoldingsUnreadNote('세션이 만료되었습니다', '');
    expect(note).toContain('세션이 만료되었습니다');
    expect(note).toContain('모의투자에 보유가 있는지 없는지 알 수 없어');
  });

  it('양쪽 다 못 읽은 회는 두 사유를 다 적는다 — 한쪽만 말하지 않는다', () => {
    const note = zeroHoldingsUnreadNote('사유A', '사유B');
    expect(note).toContain('사유A');
    expect(note).toContain('사유B');
  });

  it('양쪽 다 읽힌 회에만 null — 그때만 부르는 쪽이 「없다」고 말해도 된다', () => {
    expect(zeroHoldingsUnreadNote('', '')).toBeNull();
    expect(zeroHoldingsUnreadNote('   ', '  ')).toBeNull();
  });
});

// ★이 표가 못박는 것★ 「폰 조건검색 [내 보유종목] 스캔이 모의투자 보유 조회만
// 실패한 회에, 결과칸에 «모의 보유가 빠졌다» 는 말이 한 글자도 없어 고객이 자기 모의
// 보유를 «조건에 안 걸린 것» 으로 읽던 자리」가 되돌아오지 않게 한다.
// 근거는 `holdingsScanScope.ts` 의 해당 머리주석(PC `paperHoldingsGapNotice` 의 쌍둥이).
describe('paperMissingScanResultNote — 모의 보유가 빠진 스캔을 결과칸에 남긴다 (§178)', () => {
  it('사유를 그대로 싣고, 훑은 계좌 보유 수를 적는다', () => {
    const n = paperMissingScanResultNote('서버가 응답하지 않습니다', 3);
    expect(n).toContain('모의투자 보유가 빠져 있습니다');
    expect(n).toContain('서버가 응답하지 않습니다');
    expect(n).toContain('계좌 보유 3종목만 훑었습니다');
  });

  it('★「조건에 안 걸린 것이 아니다」를 말한다★ — 이 줄이 이 고지의 핵이다', () => {
    expect(paperMissingScanResultNote('사유', 2))
      .toContain('조건에 안 걸린 것이 아니라 처음부터 훑지 못했습니다');
  });

  it('★수를 지어내지 않는다★ — 훑은 수가 0이면 「N종목만」을 안 적는다', () => {
    const n = paperMissingScanResultNote('사유', 0);
    expect(n).toContain('계좌 보유만 훑었습니다');
    expect(n).not.toContain('0종목');
  });

  it('모의가 읽힌 회는 0픽셀 — 없는 경고를 세우지 않는다', () => {
    expect(paperMissingScanResultNote('', 3)).toBeNull();
    expect(paperMissingScanResultNote('   ', 3)).toBeNull();
  });

  it('★「실계좌」쪽 줄과 섞이지 않는다★ 같은 결과칸에 둘이 나란히 설 수 있다', () => {
    expect(paperMissingScanResultNote('사유', 1)).not.toContain('실계좌 보유가 빠져');
  });
});

describe('배선 — 화면이 그 한 벌을 부르고, 스캔 시점 값을 쥔다', () => {
  const src = readFileSync(join(__dirname, '../../app/condition-search.tsx'), 'utf-8');

  it('결과칸이 `paperMissingScanResultNote` 를 부른다', () => {
    expect(src).toContain('paperMissingScanResultNote(scannedPaperMissing');
  });

  it('★스캔 시점에 잡아 둔다★ — `holdingsError`(지금 상태)를 결과칸에 쓰지 않는다', () => {
    expect(src).toContain('setScannedPaperMissing(fresh.paperError)');
    expect(src).not.toContain('paperMissingScanResultNote(holdingsError');
  });

  it('보유 대상이 아닌 스캔에서는 비운다 — 옛 경고가 다음 결과에 붙지 않게', () => {
    expect(src).toContain("setScannedPaperMissing('')");
  });
});
