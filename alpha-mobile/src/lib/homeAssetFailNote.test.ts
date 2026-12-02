import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import {
  homeAssetFailNote,
  HOME_ASSET_FAIL_TITLE,
  HOME_ASSET_FAIL_CHIP,
  HOME_ASSET_RETRY_LABEL,
} from './homeAssetFailNote';
import { DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

// ★스토어가 실제로 넘기는 모양으로 쓴다★ `src/store/instances.tsx:157` 은
// `e?.message ?? '백엔드에 연결하지 못했습니다.'` 라 화면에 닿는 값은 **문자열**이다.
const AUTH = '인증 만료';
const COLD =
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.';
const DETAIL500 = 'API Error: 500 — 인스턴스 조회에 실패했습니다';
const NETWORK = 'Network request failed';

describe('homeAssetFailNote — 폰 홈 자산카드가 인스턴스 목록을 못 받았을 때', () => {
  // 이 회차가 고친 자리다. 종전에는 네 갈래가 전부 「백엔드 연결 실패 · 다시 시도」였다.
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    const note = homeAssetFailNote(AUTH);
    expect(note).toContain('인증 만료');
    expect(note).not.toContain('연결 실패');
  });

  it('연결은 됐고 서버가 거절한 갈래는 백엔드가 지은 사유를 그대로 전한다', () => {
    const note = homeAssetFailNote(DETAIL500);
    expect(note).toContain('인스턴스 조회에 실패했습니다');
    expect(note).not.toContain('연결 실패');
  });

  it('콜드스타트는 기다리면 풀릴 일이라고 말한다', () => {
    expect(homeAssetFailNote(COLD)).toContain('절전에서 깨어나는 중일 수 있습니다');
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const note = homeAssetFailNote(NETWORK);
    expect(note.startsWith(NETWORK_FAIL_TEXT)).toBe(true);
    expect(note).not.toContain('Network request failed');
  });

  // 상태코드뿐인 갈래에서만 종전 문구가 맞다 — 그 갈래를 잃지 않는다.
  it('한글이 없는 기술 문자열은 기존 문구를 앞세우고 코드는 남긴다', () => {
    const note = homeAssetFailNote('API Error: 404');
    expect(note.startsWith(DEFAULT_QUOTE_FAIL_HINT)).toBe(true);
    expect(note).toContain('API Error: 404');
  });

  // 인스턴스 탭과 같은 스토어·같은 라우트다. 어디가 막혔는지 문의 한 줄로 갈린다.
  it('어느 요청이 막혔는지 항상 붙는다', () => {
    for (const e of [AUTH, COLD, DETAIL500, NETWORK]) {
      expect(homeAssetFailNote(e)).toContain('요청: 인스턴스 목록 /api/instances');
    }
  });

  it('카드 첫 줄과 칩이 원인을 단정하지 않는다', () => {
    expect(HOME_ASSET_FAIL_TITLE).toBe('자산을 불러오지 못했습니다');
    expect(HOME_ASSET_FAIL_TITLE).not.toContain('연결');
    expect(HOME_ASSET_FAIL_CHIP).not.toContain('연결');
  });

  // 사유를 해석해 버튼을 숨기지 않는다 — 네트워크 갈래 고객이 재시도할 자리를 잃는다.
  it('재시도 라벨은 그대로 남는다', () => {
    expect(HOME_ASSET_RETRY_LABEL).toBe('다시 시도');
  });
});
