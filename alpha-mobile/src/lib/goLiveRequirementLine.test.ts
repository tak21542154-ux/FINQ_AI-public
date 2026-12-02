import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { goLiveReqBodyText, goLiveReqHowLine } from './goLiveRequirementLine';
import {
  goLiveOpensLicenseScreen, GO_LIVE_LICENSE_ACTION_LABEL,
} from './goLiveLicenseAction';

const req = (o: Record<string, unknown>) => o as never;

describe('goLiveReqBodyText — 본문 한 줄', () => {
  it('갖춰진 줄은 상태만 적는다 — 방법을 다시 들이밀지 않는다', () => {
    expect(goLiveReqBodyText(req({ done: true, detail: '연결됨(kiwoom).', how: '등록합니다.' })))
      .toBe('연결됨(kiwoom).');
  });
  it('미달이면 상태를 적는다', () => {
    expect(goLiveReqBodyText(req({ done: false, detail: '등록된 증권사 계좌가 없습니다.', how: 'x' })))
      .toBe('등록된 증권사 계좌가 없습니다.');
  });
  it('미달인데 상태가 비면 방법으로 채운다 — 이름표만 서 있지 않도록', () => {
    expect(goLiveReqBodyText(req({ done: false, detail: '', how: '거래소 API 키를 등록합니다.' })))
      .toBe('거래소 API 키를 등록합니다.');
  });
  it('둘 다 없으면 빈 문자열 — 지어내지 않는다(§178)', () => {
    expect(goLiveReqBodyText(req({ done: false }))).toBe('');
    expect(goLiveReqBodyText(null)).toBe('');
    expect(goLiveReqBodyText(undefined)).toBe('');
  });
});

describe('goLiveReqHowLine — 방법 줄', () => {
  it('★이 조각의 핵심★ 미달이고 상태와 방법이 둘 다 오면 방법을 따로 적는다', () => {
    expect(goLiveReqHowLine(req({
      done: false,
      detail: '등록된 증권사 계좌가 없습니다.',
      how: '계좌번호와 실전 API 키(앱키·시크릿)를 등록합니다.',
    }))).toBe('계좌번호와 실전 API 키(앱키·시크릿)를 등록합니다.');
  });
  it('본문이 이미 그 방법이면 두 번 적지 않는다', () => {
    expect(goLiveReqHowLine(req({ done: false, detail: '', how: '등록합니다.' }))).toBe('');
  });
  it('갖춰진 줄에는 적지 않는다 — 권유가 된다', () => {
    expect(goLiveReqHowLine(req({ done: true, detail: '연결됨.', how: '등록합니다.' }))).toBe('');
  });
  it('방법을 서버가 안 줬으면 아무 말도 안 한다', () => {
    expect(goLiveReqHowLine(req({ done: false, detail: '만료됐습니다.', how: '' }))).toBe('');
    expect(goLiveReqHowLine(req({ done: false, detail: '만료됐습니다.' }))).toBe('');
    expect(goLiveReqHowLine(null)).toBe('');
  });
});

describe('goLiveOpensLicenseScreen — 라이선스 줄만, 서버가 모를 때만', () => {
  it('라이선스가 미달이고 서버가 열 곳을 안 줬으면 참', () => {
    expect(goLiveOpensLicenseScreen(req({ key: 'license', done: false, action: '' }))).toBe(true);
    expect(goLiveOpensLicenseScreen(req({ key: 'license', done: false }))).toBe(true);
  });
  it('서버가 열 곳을 줬으면 서버가 이긴다', () => {
    expect(goLiveOpensLicenseScreen(req({ key: 'license', done: false, action: 'connect_broker' })))
      .toBe(false);
  });
  it('갖춰진 라이선스에는 붙이지 않는다 — 「갱신하세요」가 권유가 된다', () => {
    expect(goLiveOpensLicenseScreen(req({ key: 'license', done: true }))).toBe(false);
  });
  it('다른 준비물·모르는 key 에는 아무 말도 안 한다', () => {
    expect(goLiveOpensLicenseScreen(req({ key: 'connection', done: false }))).toBe(false);
    expect(goLiveOpensLicenseScreen(req({ key: 'practice', done: false }))).toBe(false);
    expect(goLiveOpensLicenseScreen(req({ key: '내일생길것', done: false }))).toBe(false);
    expect(goLiveOpensLicenseScreen(null)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 이 결함은 「함수는 있는데 부르는 곳이 0곳」 부류였다. 문구 시험만으로는 다시
// 나도 초록불이 뜨므로, **화면이 실제로 부르고 그리는지**를 소스로 읽어 본다.
// ─────────────────────────────────────────────────────────────────────────────
const panel = readFileSync(
  join(__dirname, '..', 'ui', 'PaperGoLivePanel.tsx'), 'utf-8',
);

describe('배선 — PaperGoLivePanel 이 실제로 부른다', () => {
  it('준비물 줄이 본문·방법 두 함수를 쓴다', () => {
    expect(panel).toContain("from '../lib/goLiveRequirementLine'");
    expect(panel).toContain('goLiveReqBodyText(rq)');
    expect(panel).toContain('goLiveReqHowLine(rq)');
  });
  it('방법 줄을 실제로 그린다', () => {
    // ★줄 높이가 배선으로 붙었다★ 큰글씨 고객에게는 `lineHeight` 가 배율만큼 같이
    //   커져야 해서 스타일이 배열이 됐다(`lib/paperGoLiveLineHeight`). 그 배선이
    //   빠지면 이 시험이 아니라 `paperGoLiveLineHeight.test.ts` 가 잡는다.
    expect(panel).toMatch(
      /\{!!howLine && <Text style=\{\[styles\.reqHow, reqHowLH\]\}>\{howLine\}<\/Text>\}/,
    );
  });
  it('준비물 줄의 연결 버튼은 서버가 아는 행동 지점만 연다', () => {
    expect(panel).toContain('ACTION_LABEL[rq.action]');
    // 갖춰진 줄에 연결 버튼을 다시 내지 않는다.
    expect(panel).toContain('const actionLabel = !rq.done ? ACTION_LABEL[rq.action] : undefined');
  });
  it('라이선스 줄이 「내 라이선스」 화면으로 잇는다', () => {
    // 판정이 조건 전체여야 한다 — 앞에 무엇을 덧붙여 꺼 두면 여기서 빨개진다.
    expect(panel).toMatch(/\{goLiveOpensLicenseScreen\(rq\) && \(/);
    expect(panel).toContain('router.push(LICENSE_EXPIRY_ROUTE as any)');
    expect(panel).toContain('{GO_LIVE_LICENSE_ACTION_LABEL}');
  });
  it('종전의 detail 직접 그리기는 남아 있지 않다 — 두 벌로 갈리지 않도록', () => {
    expect(panel).not.toContain('{!!rq.detail && <Text style={styles.reqDetail}>{rq.detail}</Text>}');
  });
});

describe('PC 사본과 같은 말을 한다 — 두 기기가 같은 글자를 읽어야 한다', () => {
  const pc = readFileSync(
    join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'goLiveLicenseAction.ts'),
    'utf-8',
  );
  it('버튼 글자가 PC 와 한 글자도 다르지 않다', () => {
    const m = pc.match(/GO_LIVE_LICENSE_ACTION_LABEL = '([^']+)'/);
    expect(m?.[1]).toBe(GO_LIVE_LICENSE_ACTION_LABEL);
  });
});

describe('서버 계약을 소스로 다시 센다 — 이 조각의 근거', () => {
  const svc = readFileSync(
    join(__dirname, '..', '..', '..', 'alpha-backend', 'app', 'services', 'go_live_service.py'),
    'utf-8',
  );
  it('백엔드는 준비물에 `how` 칸을 실어 보낸다', () => {
    expect(svc).toContain('"how": how');
  });
  it('라이선스 줄의 `action` 은 서버가 비워 둔다 — 그래서 화면이 이어야 한다', () => {
    // `_license_requirement` 의 세 `return` 은 `action=` 을 한 번도 넘기지 않는다.
    const body = svc.slice(svc.indexOf('def _license_requirement'),
                           svc.indexOf('def _connection_requirement'));
    expect(body).toContain('_req("license"');
    expect(body).not.toContain('action=');
  });
});
