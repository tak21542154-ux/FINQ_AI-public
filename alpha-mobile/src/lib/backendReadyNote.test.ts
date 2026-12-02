import { describe, it, expect } from 'vitest';
import {
  backendReadyVerdict,
  backendReadyNote,
  BACKEND_DB_DOWN_NOTE,
} from './backendReadyNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

/** 운영에서 DB 가 죽었을 때 `GET /api/health/ready` 가 실제로 내는 꼴
 *  (`alpha-backend/app/api/routes/health.py:44~55` — `fail: <예외종류>`). */
const DB_DOWN_BODY = {
  ready: false,
  checks: { database: 'fail: OperationalError', ai_modules: 'ok (12 workflows)' },
  timestamp: '2026-09-24T04:40:00+00:00',
};

const READY_BODY = {
  ready: true,
  checks: { database: 'ok', ai_modules: 'ok (12 workflows)' },
  timestamp: '2026-09-24T04:40:00+00:00',
};

describe('backendReadyVerdict', () => {
  it('DB 가 못 붙은 503 은 db-down 이다', () => {
    expect(backendReadyVerdict(503, DB_DOWN_BODY)).toBe('db-down');
  });

  it('DB 가 붙은 200 은 ready 다', () => {
    expect(backendReadyVerdict(200, READY_BODY)).toBe('ready');
  });

  it('★DB 는 멀쩡한데 다른 것만 안 된 503 에는 「로그인할 수 없다」고 말하지 않는다★', () => {
    // 로그인이 타는 것은 DB 하나다 — ai_modules 실패로 고객을 막아 세우지 않는다.
    expect(
      backendReadyVerdict(503, {
        ready: false,
        checks: { database: 'ok', ai_modules: 'fail: ImportError' },
      }),
    ).toBe('unknown');
  });

  it('★구버전 백엔드(404·405)는 모른다고 한다 — 없는 고장을 그리지 않는다★', () => {
    expect(backendReadyVerdict(404, { detail: 'Not Found' })).toBe('unknown');
    expect(backendReadyVerdict(405, null)).toBe('unknown');
  });

  it('본문을 못 읽은 회는 상태코드만으로 단정하지 않는다(§178)', () => {
    expect(backendReadyVerdict(503, null)).toBe('unknown');
    expect(backendReadyVerdict(200, 'Service Unavailable')).toBe('unknown');
    expect(backendReadyVerdict(503, { ready: false })).toBe('unknown');
  });

  it('checks.database 가 문자열이 아니면 모른다고 한다', () => {
    expect(backendReadyVerdict(503, { checks: { database: null } })).toBe('unknown');
    expect(backendReadyVerdict(503, { checks: 'nope' })).toBe('unknown');
  });

  it('★`ready` 플래그가 아니라 `checks.database` 를 본다★', () => {
    // 서버가 200 을 줬어도 DB 칸이 실패면 로그인은 못 한다.
    expect(backendReadyVerdict(200, { ready: true, checks: { database: 'fail: OperationalError' } }))
      .toBe('db-down');
  });
});

describe('backendReadyNote', () => {
  it('db-down 에만 말이 붙는다', () => {
    expect(backendReadyNote('db-down')).toBe(BACKEND_DB_DOWN_NOTE);
    expect(backendReadyNote('ready')).toBeNull();
    expect(backendReadyNote('unknown')).toBeNull();
  });

  it('★새 어휘를 짓지 않았다 — 백엔드가 이 상황에서 이미 보내는 말 그대로다★', () => {
    // `alpha-backend/app/services/db_outage_text.py` 의 `_HEAD`
    expect(BACKEND_DB_DOWN_NOTE).toContain('서버가 데이터베이스 작업을 끝내지 못했습니다.');
    // `alpha-backend/app/services/upstream_error_text.py` 의 `DATA_AUTH_HINT`
    expect(BACKEND_DB_DOWN_NOTE).toContain(
      '고객님 설정 문제가 아닙니다. 잠시 후 다시 시도해 주시고, 계속되면 문의해 주세요.',
    );
  });

  it('★예외 원문·접속 호스트는 한 글자도 안 싣는다★', () => {
    expect(BACKEND_DB_DOWN_NOTE).not.toContain('OperationalError');
    expect(BACKEND_DB_DOWN_NOTE).not.toMatch(/neon|psycopg2|quota/i);
  });

  it('★닿지 못한 회의 말과 겹치지 않는다 — 판정을 두 벌로 두지 않는다★', () => {
    // 서버에 닿지도 못한 회는 이 판정이 `unknown` 이라 한 글자도 안 그리고,
    // 누른 뒤 `loginFailNote` 의 `NETWORK_FAIL_TEXT` 가 종전 그대로 말한다.
    expect(backendReadyNote('unknown')).toBeNull();
    expect(BACKEND_DB_DOWN_NOTE).not.toBe(NETWORK_FAIL_TEXT);
  });
});
