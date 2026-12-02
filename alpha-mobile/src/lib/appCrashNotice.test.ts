import { describe, it, expect } from 'vitest';
import { SUPPORT_BOARD_NAME } from './supportBoardView';
import { crashSubmittedText } from './crashReportSubmit';
import { signupSuccessView } from './signupResultNotice';
import {
  CRASH_BOARD_BUTTON,
  CRASH_TITLE,
  CRASH_TRADING_NOTE,
  CRASH_REPORT_NOTE,
  CRASH_COPY_HINT,
  CRASH_KEPT_NOTE,
  crashReason,
  CRASH_STATUS_ONLY_REASON,
  crashDetail,
  crashCopyText,
  crashLogEntry,
  crashRepeatNote,
  crashRestartFailedNote,
  CRASH_RESTART_FAILED_NOTE,
  crashRepeatCount,
} from './appCrashNotice';
import { createRecentErrorLog } from './recentErrors';
import { SUPPORT_CONTENT_MAX } from './supportBoardView';
import { apiErrorText } from './apiErrorText';

describe('crashReason — 모르면 아무 말도 하지 않는다(§178)', () => {
  it('메시지가 있으면 그 말을 돌려준다', () => {
    expect(crashReason(new Error('시세를 불러오지 못했습니다'))).toContain('시세를 불러오지 못했습니다');
  });

  it('메시지가 없으면 null — 「알 수 없는 오류」로 빈칸을 채우지 않는다', () => {
    expect(crashReason(new Error(''))).toBeNull();
    expect(crashReason(null)).toBeNull();
    expect(crashReason(undefined)).toBeNull();
    expect(crashReason({})).toBeNull();
  });

  it('쓸모없는 문자열도 사유로 삼지 않는다', () => {
    expect(crashReason('undefined')).toBeNull();
    expect(crashReason('null')).toBeNull();
    expect(crashReason('   ')).toBeNull();
  });

  it('문자열이 그대로 던져진 경우도 읽는다', () => {
    expect(crashReason('boom')).toBe('boom');
  });
});

describe('crashDetail — 없는 조각을 지어내지 않는다', () => {
  it('오류 객체에서 있는 것만 담는다', () => {
    const e = new Error('터짐');
    e.stack = 'Error: 터짐\n  at foo';
    const d = crashDetail(e, 'in <Home>', '1.2.0', '2026-09-10T00:00:00.000Z');
    expect(d.name).toBe('Error');
    expect(d.message).toBe('터짐');
    expect(d.stack).toContain('at foo');
    expect(d.componentStack).toBe('in <Home>');
    expect(d.appVersion).toBe('1.2.0');
    expect(d.at).toBe('2026-09-10T00:00:00.000Z');
  });

  it('앱 버전·컴포넌트 스택을 못 읽으면 null 이다', () => {
    const d = crashDetail(new Error('x'), null, null, null);
    expect(d.componentStack).toBeNull();
    expect(d.appVersion).toBeNull();
    expect(d.at).toBeNull();
  });

  it('객체가 아닌 것이 던져져도 메시지로 담는다', () => {
    const d = crashDetail('그냥 문자열');
    expect(d.message).toBe('그냥 문자열');
    expect(d.name).toBeNull();
    expect(d.stack).toBeNull();
  });
});

describe('crashCopyText — 모르는 줄은 아예 안 적는다', () => {
  it('아는 것만 줄로 적는다', () => {
    const t = crashCopyText({ message: '터짐', name: 'TypeError', appVersion: '1.2.0' });
    expect(t).toContain('[핀큐AI 앱 오류 보고]');
    expect(t).toContain('오류: TypeError');
    expect(t).toContain('메시지: 터짐');
    expect(t).toContain('앱 버전: 1.2.0');
    expect(t).not.toContain('시각:');
    expect(t).not.toContain('알 수 없음');
  });

  it('게시판 본문 한도를 넘기지 않고, 잘랐으면 잘랐다고 적는다', () => {
    const t = crashCopyText({ message: 'x', stack: 'ㄱ'.repeat(SUPPORT_CONTENT_MAX * 2) });
    expect(t.length).toBeLessThanOrEqual(SUPPORT_CONTENT_MAX);
    expect(t).toContain('잘렸습니다');
  });

  it('한도 안이면 아무것도 자르지 않는다', () => {
    const t = crashCopyText({ message: '짧다' });
    expect(t).not.toContain('잘렸습니다');
  });
});

describe('화면 문구 — 지어낸 안심·거짓 접수를 하지 않는다(§178)', () => {
  it('접수되었다고 말하지 않고, 앱 안에 실제로 있는 곳을 가리킨다', () => {
    expect(CRASH_REPORT_NOTE).toContain('자동으로 접수되지 않습니다');
    expect(CRASH_REPORT_NOTE).toContain('오류신고·건의');
    expect(CRASH_REPORT_NOTE).not.toContain('접수되었습니다');
  });

  it('복사했다고 먼저 말하지 않는다 — 클립보드 패키지가 없다', () => {
    expect(CRASH_COPY_HINT).toContain('복사해 주세요');
    expect(CRASH_COPY_HINT).not.toContain('복사되었습니다');
  });

  it('매매가 멈췄다고도, 안심하라고도 단정하지 않는다', () => {
    expect(CRASH_TRADING_NOTE).toContain('멈춘 것은 이 화면입니다');
    expect(CRASH_TRADING_NOTE).not.toContain('안심');
  });

  it('제목은 한국어다 — 영어 기본 화면을 되풀이하지 않는다', () => {
    expect(CRASH_TITLE).not.toMatch(/[A-Za-z]/);
  });
});

describe('PC 와 한 벌 — 같은 사고를 기기마다 다르게 설명하지 않는다', () => {
  it('제목·매매 고지 문장이 데스크톱과 글자까지 같다', () => {
    // alpha-desktop/src/lib/appCrashNotice.ts 의 같은 상수와 대조한 값이다.
    expect(CRASH_TITLE).toBe('화면을 그리다가 오류가 나서 멈췄습니다');
    expect(CRASH_TRADING_NOTE).toBe(
      '멈춘 것은 이 화면입니다 — 매매 판단과 주문은 서버에서 이뤄지므로, 예약매매·인스턴스가 이 화면과 함께 멈추지는 않습니다. 보유 중인 포지션은 앱을 다시 연 뒤 확인해 주세요.',
    );
  });
});

describe('crashLogEntry — 멈춘 화면도 「최근 오류」에 남는다', () => {
  it('사유를 못 뽑아도 담을 한 줄을 만든다 — 「화면이 멈췄다」가 그 자체로 사실이다', () => {
    const e = crashLogEntry(null);
    expect(e.text).toBe(CRASH_TITLE);
    expect(e.key).toBe('crash');
  });

  it('사유가 있으면 화면에 뜬 것과 같은 글자를 담는다', () => {
    const err = new Error('시세를 불러오지 못했습니다');
    const e = crashLogEntry(err);
    expect(e.text).toContain(CRASH_TITLE);
    expect(e.text).toContain(crashReason(err) as string);
  });

  it('같은 사고는 한 줄로 묶인다 — 열쇠에 시각·앱 버전을 넣지 않는다', () => {
    const a = crashLogEntry(new Error('같은 실패'));
    const b = crashLogEntry(new Error('같은 실패'));
    expect(a.key).toBe(b.key);
    expect(a.key).not.toBe(crashLogEntry(new Error('다른 실패')).key);
  });

  it('다듬어진 문장이 같아도 원문이 다르면 다른 줄이다', () => {
    // 열쇠는 `crashReason`(다듬은 문장)이 아니라 이름·메시지 원문으로 묶는다.
    const a = crashLogEntry(new Error('A'));
    const b = crashLogEntry(new TypeError('A'));
    expect(a.key).not.toBe(b.key);
  });

  it('담고 나면 게시판이 꺼내 쓰는 목록에 실제로 잡힌다', () => {
    // 앱 공용 기록을 더럽히지 않게 제 것을 쓴다 — 담는 규칙은 같은 함수다.
    const log = createRecentErrorLog();
    const { key, text } = crashLogEntry(new Error('렌더 중 터짐'));
    log.record(key, text, 1_700_000_000_000);
    log.record(key, text, 1_700_000_060_000);
    const [first] = log.list();
    expect(first.count).toBe(2);
    expect(first.text).toContain(CRASH_TITLE);
    expect(log.list()).toHaveLength(1);
  });
});

describe('CRASH_KEPT_NOTE — 담아 뒀다고만 하고, 접수됐다고 하지 않는다(§178)', () => {
  it('어디서 다시 꺼내는지 앱 안에 실제로 있는 곳을 가리킨다', () => {
    expect(CRASH_KEPT_NOTE).toContain('다시 시도');
    expect(CRASH_KEPT_NOTE).toContain('오류신고·건의');
  });

  it('보냈다고 말하지 않는다 — 보내는 코드가 없다', () => {
    expect(CRASH_KEPT_NOTE).not.toContain('접수');
    expect(CRASH_KEPT_NOTE).not.toContain('전송');
  });

  it('한 줄은 남고 스택은 사라진다는 것을 갈라서 적는다', () => {
    expect(CRASH_KEPT_NOTE).toContain('한 줄');
    // 한 줄은 이 폰에 남는다(조각 ⓑ-1‴). 아래 칸의 스택만 앱을 끄면 사라진다.
    expect(CRASH_KEPT_NOTE).toContain('이 폰에만 7일간 남습니다');
    expect(CRASH_KEPT_NOTE).toContain('앱을 끄면');
    expect(CRASH_KEPT_NOTE).not.toContain('그 한 줄도 사라집니다');
  });

  it('폰에 없는 버튼 이름을 적지 않는다 — [오류 내용 복사]·[앱 새로고침] 은 PC 것이다', () => {
    expect(CRASH_KEPT_NOTE).not.toContain('오류 내용 복사');
    expect(CRASH_KEPT_NOTE).not.toContain('앱 새로고침');
  });
});

describe('crashRepeatNote — 세어 둔 값이 있을 때만 말한다(§178, 조각 ⓐ-1)', () => {
  it('처음이면 아무 말도 하지 않는다 — 한 번 난 것을 「반복」이라고 하지 않는다', () => {
    expect(crashRepeatNote(1)).toBeNull();
    expect(crashRepeatNote(0)).toBeNull();
  });

  it('못 세었으면(null·NaN) 아무 말도 하지 않는다 — 1번이라고 우기지 않는다', () => {
    expect(crashRepeatNote(null)).toBeNull();
    expect(crashRepeatNote(undefined)).toBeNull();
    expect(crashRepeatNote(Number.NaN)).toBeNull();
    expect(crashRepeatNote(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('두 번째부터 횟수를 그대로 적는다 — 세어 둔 값이다', () => {
    expect(crashRepeatNote(2)).toContain('2번째');
    expect(crashRepeatNote(7)).toContain('7번째');
  });

  it('단정하지 않는다 — 「돌아온다면」 이라는 조건으로만 적는다', () => {
    const s = crashRepeatNote(3) ?? '';
    expect(s).toContain('돌아온다면');
    expect(s).not.toContain('풀리지 않습니다');
    expect(s).not.toContain('해결되지 않습니다');
  });

  it('센 범위를 적는다 — 최근 7일치다(보관기간과 같은 말)', () => {
    expect(crashRepeatNote(2)).toContain('7일');
  });

  it('★이미 앱을 껐다 켜고 온 회에는 그것을 또 시키지 않는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹)', () => {
    const s = crashRepeatNote(3, { restartFailed: true }) ?? '';
    expect(s).toContain('3번째');
    expect(s).not.toContain('껐다 다시 열어');
    expect(s).not.toContain('돌아온다면');
  });

  it('쪽지를 못 집은 회는 종전 문장 그대로다 — 한 글자도 안 바뀐다(§178)', () => {
    expect(crashRepeatNote(3, { restartFailed: false })).toBe(crashRepeatNote(3));
    expect(crashRepeatNote(3, {})).toBe(crashRepeatNote(3));
  });

  it('처음이면 쪽지가 있어도 아무 말도 하지 않는다', () => {
    expect(crashRepeatNote(1, { restartFailed: true })).toBeNull();
    expect(crashRepeatNote(null, { restartFailed: true })).toBeNull();
  });

  it('폰에서 실제로 할 수 있는 것만 시킨다 — [앱 새로고침] 은 PC 것이다', () => {
    const s = crashRepeatNote(2) ?? '';
    expect(s).toContain('껐다 다시 열어');
    expect(s).not.toContain('앱 새로고침');
    expect(s).not.toContain('오류 내용 복사');
  });

  it('보냈다고 말하지 않는다 — 보내는 코드가 없다', () => {
    const s = crashRepeatNote(5) ?? '';
    expect(s).not.toContain('접수');
    expect(s).not.toContain('전송');
    expect(s).toContain('오류신고·건의');
  });
});

describe('crashRepeatNote — 화면이 읽는 값이 실제로 올라간다(배선 전제)', () => {
  it('같은 오류를 두 번 담으면 `count` 가 2가 되어 안내가 뜬다', () => {
    const log = createRecentErrorLog();
    const e = new Error('시세를 불러오지 못했습니다');
    const a = crashLogEntry(e);
    log.record(a.key, a.text, 1000);
    expect(crashRepeatNote(log.list().find((x) => x.key === a.key)?.count ?? null)).toBeNull();
    const b = crashLogEntry(new Error('시세를 불러오지 못했습니다'));
    log.record(b.key, b.text, 2000);
    expect(crashRepeatNote(log.list().find((x) => x.key === a.key)?.count ?? null)).toContain('2번째');
  });

  it('다른 오류는 따로 센다 — 남의 횟수를 빌려 쓰지 않는다', () => {
    const log = createRecentErrorLog();
    const a = crashLogEntry(new Error('가'));
    log.record(a.key, a.text, 1000);
    log.record(a.key, a.text, 2000);
    const b = crashLogEntry(new Error('나'));
    log.record(b.key, b.text, 3000);
    expect(crashRepeatNote(log.list().find((x) => x.key === b.key)?.count ?? null)).toBeNull();
  });
});

describe('crashRepeatCount — 화면에 뜬 문장으로 모아 센다(조각 ⓐ-1ᵃ¹)', () => {
  const row = (text: string, count: number) => ({ key: `k${count}:${text}`, text, count });

  it('★실측★ 서로 다른 원문이 같은 열쇠가 아니면서 같은 문장이 된다', () => {
    const a = crashLogEntry(new TypeError('Failed to fetch'));
    const b = crashLogEntry(new Error('Load failed'));
    expect(a.key).not.toBe(b.key);
    expect(a.text).toBe(b.text);
  });

  it('★실측★ 이름만 다른 같은 실패도 열쇠는 갈리고 문장은 같다', () => {
    const a = crashLogEntry(new TypeError('API Error: 500 — 서버 오류'));
    const b = crashLogEntry(new Error('API Error: 500 — 서버 오류'));
    expect(a.key).not.toBe(b.key);
    expect(a.text).toBe(b.text);
  });

  it('★실측 — 폰은 경로를 안 받는다★ PC 의 경로 벗기기 갈래는 여기서 안 일어난다', () => {
    // 폰 `apiErrorText` 의 꼴은 `API Error: <코드> — <사유>` 라 경로가 애초에 없다.
    // 그러므로 「경로만 다른 두 실패」는 폰에서는 문장도 갈린다 — 지어내지 않는다(§178).
    const a = crashLogEntry(new Error('/api/instances → 500: {"detail":"서버 오류"}'));
    const b = crashLogEntry(new Error('/api/portfolio → 500: {"detail":"서버 오류"}'));
    expect(a.text).not.toBe(b.text);
  });

  it('그래서 열쇠가 갈린 두 줄을 모아 센다 — 예전에는 1 이라 되풀이 줄이 안 떴다', () => {
    const t = crashLogEntry(new TypeError('Failed to fetch')).text;
    const items = [row(t, 1), row(t, 1)];
    expect(crashRepeatCount(items, t)).toBe(2);
    expect(crashRepeatNote(1)).toBeNull();
    expect(crashRepeatNote(crashRepeatCount(items, t))).toContain('2번째');
  });

  it('한 줄뿐이면 종전과 같은 값이다', () => {
    const t = `${CRASH_TITLE} — 무슨 일`;
    expect(crashRepeatCount([row(t, 4)], t)).toBe(4);
  });

  it('같은 문장이 한 줄도 없으면 null — 0 이라고 우기지 않는다(§178)', () => {
    expect(crashRepeatCount([row(`${CRASH_TITLE} — 다른 일`, 3)], `${CRASH_TITLE} — 무슨 일`)).toBeNull();
    expect(crashRepeatCount([], 'x')).toBeNull();
    expect(crashRepeatCount(null, 'x')).toBeNull();
    expect(crashRepeatCount(undefined, 'x')).toBeNull();
  });

  it('배너 쪽 기록과는 섞이지 않는다 — 이 줄은 오류 화면 제목으로 시작한다', () => {
    const mine = crashLogEntry(new Error('같은 사유')).text;
    expect(mine.startsWith(CRASH_TITLE)).toBe(true);
    const banner = { key: '같은 사유', text: '알림 — 같은 사유', count: 9 };
    expect(crashRepeatCount([banner, row(mine, 2)], mine)).toBe(2);
  });

  it('횟수가 숫자가 아닌 줄은 더하지 않는다', () => {
    const t = `${CRASH_TITLE} — 무슨 일`;
    const bad = [
      { key: 'a', text: t, count: Number.NaN },
      { key: 'b', text: t, count: 2 },
    ] as { key: string; text: string; count: number }[];
    expect(crashRepeatCount(bad, t)).toBe(2);
  });
});

describe('crashReason — 상태코드만 남은 사유 (조각 ⓐ-1ᵃ¹″)', () => {
  // 폰이 던지는 꼴은 `API Error: {status} — {detail}` 이다(`api/client.ts`).
  // detail 이 없으면 `apiErrorText` 가 `` `${fallback} (${status})` `` 를 돌려주고,
  // 이 파일은 fallback 을 빈 문자열로 넘기므로 괄호 하나만 남았다 —
  // 고치기 전 화면에 뜨던 그 글자를 먼저 못박는다.
  it('빈 fallback 으로 부른 `apiErrorText` 는 진짜로 `(500)` 하나를 내놓는다', () => {
    expect(apiErrorText(new Error('API Error: 500'), '').trim()).toBe('(500)');
  });

  it('사유란 자리에 숫자만 남지 않는다 — 무엇인지를 앞에 적고 숫자는 지키는다', () => {
    const r = crashReason(new Error('API Error: 500'));
    expect(r).toBe(`${CRASH_STATUS_ONLY_REASON} (500)`);
    expect(r).not.toBe('(500)');
  });

  it('번호가 달라도 같은 꼴이 된다', () => {
    expect(crashReason(new Error('API Error: 503'))).toBe(`${CRASH_STATUS_ONLY_REASON} (503)`);
  });

  it('멈춘 화면 한 줄도 그 문장을 그대로 실는다', () => {
    expect(crashLogEntry(new Error('API Error: 502')).text).toBe(
      `${CRASH_TITLE} — ${CRASH_STATUS_ONLY_REASON} (502)`,
    );
  });

  it('서버가 준 사유는 한 글자도 안 바뀐다 — 괄호가 들어 있어도', () => {
    expect(crashReason(new Error('API Error: 400 — 한도 초과 (일일 100건)'))).toBe(
      '한도 초과 (일일 100건)',
    );
  });

  it('상태코드가 아닌 원문은 종전 그대로다', () => {
    expect(crashReason(new Error('인증 만료'))).toBe('인증 만료');
  });

  it('PC 와 글자가 같다', () => {
    expect(CRASH_STATUS_ONLY_REASON).toBe('서버에서 오류가 돌아왔습니다');
  });
});


describe('crashRestartFailedNote — 다시 열어도 안 풀린 회에만 말한다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹)', () => {
  it('쪽지를 집은 회에만 뜬다 — 안 한 일을 했다고 적지 않는다(§178)', () => {
    expect(crashRestartFailedNote(true)).toBe(CRASH_RESTART_FAILED_NOTE);
    expect(crashRestartFailedNote(false)).toBeNull();
    expect(crashRestartFailedNote(null)).toBeNull();
    expect(crashRestartFailedNote(undefined)).toBeNull();
  });

  it('단정하지 않는다 — 「껐다 켰다」도 「고쳐지지 않는다」도 아니다', () => {
    const s = CRASH_RESTART_FAILED_NOTE;
    expect(s).toContain('앱이 다시 뜬 뒤에도');
    expect(s).not.toContain('고쳐지지 않');
    expect(s).not.toContain('접수되었습니다');
  });

  it('폰에 없는 손잡이를 가리키지 않는다 — [오류 내용 복사]·[앱 새로고침] 은 PC 것이다', () => {
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('오류 내용 복사');
    expect(CRASH_RESTART_FAILED_NOTE).not.toContain('앱 새로고침');
    expect(CRASH_RESTART_FAILED_NOTE).toContain('오류신고·건의');
  });
});

// ★고객이 누르는 자리는 «폰 화면에 실재하는 이름» 만 부른다 (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
// 「고객 게시판」이라는 글자가 선 폰 화면은 0곳이다(설정의 줄·게시판 제목·글쓰기 버튼은
// 전부 「오류신고·건의」다). 앱이 멈춘 것을 방금 본 고객에게 없는 이름을 주면, 그 사람은
// 그 이름을 찾아다니다 아무 데도 닿지 못한다.
describe('★없는 이름을 부르지 않는다 — 「고객 게시판」은 폰 화면에 0곳★', () => {
  it('오류 화면 버튼은 실재하는 이름을 부른다', () => {
    expect(CRASH_BOARD_BUTTON).not.toContain('고객 게시판');
    expect(CRASH_BOARD_BUTTON).toContain(SUPPORT_BOARD_NAME);
    // 「다시 시도」는 남는다 — 화면이 다시 그려지는 것을 먼저 알리고 누르게 한다(§178).
    expect(CRASH_BOARD_BUTTON).toContain('다시 시도');
  });

  it('접수 뒤 문장이 가리키는 버튼 이름도 그 한 벌이다', () => {
    const t = crashSubmittedText(12);
    expect(t).not.toContain('고객 게시판');
    expect(t).toContain(CRASH_BOARD_BUTTON);
    // 번호를 모르는 회도 같다.
    expect(crashSubmittedText(null)).not.toContain('고객 게시판');
  });

  it('가입 뒤 게시판으로 가는 버튼도 그 한 벌이다', () => {
    const v = signupSuccessView({ next: '/support' });
    expect(v.confirmLabel).not.toContain('고객 게시판');
    expect(v.confirmLabel).toContain(SUPPORT_BOARD_NAME);
    expect(v.message).toContain(SUPPORT_BOARD_NAME);
  });

  it('길(설정 › 고객 지원)과 이름(오류신고·건의)을 섞지 않는다', () => {
    // 버튼은 누르면 바로 그 화면이 열리므로 길을 읊지 않는다.
    expect(CRASH_BOARD_BUTTON).not.toContain('설정 ›');
    // 반대로 복사해 붙이라는 안내는 길을 말한다(고객이 손으로 찾아가는 회다).
    expect(CRASH_REPORT_NOTE).toContain('설정 › 고객 지원');
  });
});
