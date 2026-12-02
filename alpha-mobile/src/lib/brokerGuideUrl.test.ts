import { describe, it, expect } from 'vitest';
import {
  brokerGuide,
  brokerGuideStep,
  BROKER_GUIDE_URL,
  GUIDE_STEP_LINES,
  NO_GUIDE_REASON,
} from './brokerGuideUrl';
import { BROKERS } from '../api/client';
import { brokerLabel } from './brokerLabel';

describe('brokerGuideUrl — 고른 곳의 키 발급 페이지를 폰이 직접 열어 준다', () => {
  it('고를 수 있는 모든 거래소는 «발급 페이지» 아니면 «없는 사유» 를 가진다', () => {
    // ★이번 결함이 바로 이 꼴로 숨어 있었다★ 폰은 스물셋을 고르게 하면서
    //   안내는 여덟 곳 것만 적고 있었다. 새 거래소가 들어오면 여기서 깨진다.
    for (const b of BROKERS) {
      const covered = b.id in BROKER_GUIDE_URL || b.id in NO_GUIDE_REASON;
      expect(covered, `${b.id} 에 발급 페이지도 사유도 없다`).toBe(true);
    }
  });

  it('둘 다 가진 id 는 없다 — 「없는 것이 맞다」와 「있다」가 겹치면 안 된다', () => {
    for (const id of Object.keys(NO_GUIDE_REASON)) {
      expect(BROKER_GUIDE_URL[id], id).toBeUndefined();
    }
  });

  it('주소는 전부 https 다 — 키를 받는 페이지를 평문으로 열지 않는다', () => {
    for (const [id, url] of Object.entries(BROKER_GUIDE_URL)) {
      expect(url.startsWith('https://'), `${id}: ${url}`).toBe(true);
    }
  });

  it('누를 줄에는 고를 때와 같은 이름이 나온다(어휘가 두 벌이 되지 않게)', () => {
    const g = brokerGuide('upbit');
    expect(g?.label).toBe(`${brokerLabel('upbit')} 키 발급 페이지 열기`);
    expect(g?.url).toBe('https://upbit.com/mypage/open_api_management');
  });

  it('고객이 «어디로 가는지» 보고 누르도록 호스트를 따로 준다', () => {
    expect(brokerGuide('kiwoom')?.host).toBe('openapi.kiwoom.com');
    expect(brokerGuide('binance')?.host).toBe('www.binance.com');
    expect(brokerGuide('coinone')?.host).toBe('coinone.co.kr');
  });

  it('2026-09-16 실측으로 고친 두 곳은 죽은 옛 주소로 돌아가지 않는다', () => {
    // 옛 값 `www.bithumb.com/openapi` 는 404, `coinone.co.kr/api-keys` 는
    // `coinone.co.kr/404` 로 보내졌다 — 눌러도 없는 페이지가 열렸다.
    expect(BROKER_GUIDE_URL.bithumb).not.toContain('/openapi');
    expect(BROKER_GUIDE_URL.coinone).not.toContain('/api-keys');
    expect(brokerGuide('bithumb')?.url).toBe('https://www.bithumb.com/react/api-support/management-api');
    expect(brokerGuide('coinone')?.url).toBe('https://coinone.co.kr/mypage/api');
  });

  it('DB증권은 인증서 경고가 나던 옛 주소로 돌아가지 않는다', () => {
    // 옛 값 `https://openapi.db-fi.com/` 은 인증서 호스트 불일치라 브라우저가
    // 경고를 냈다 — 눌러도 「연결이 비공개가 아닙니다」가 먼저 떴다.
    expect(BROKER_GUIDE_URL.db).not.toContain('db-fi.com');
    expect(brokerGuide('db')?.url).toBe('https://openapi.dbsec.co.kr/about-openapi');
    expect(brokerGuide('db')?.host).toBe('openapi.dbsec.co.kr');
  });

  it('모의투자·NXT 는 null 이다 — 없는 주소를 지어내지 않는다', () => {
    expect(brokerGuide('mock')).toBeNull();
    expect(brokerGuide('nxt')).toBeNull();
  });

  it('모르는 id·빈 값에도 아무것도 지어내지 않는다', () => {
    expect(brokerGuide('없는거래소')).toBeNull();
    expect(brokerGuide('')).toBeNull();
    expect(brokerGuide(null)).toBeNull();
    expect(brokerGuide(undefined)).toBeNull();
  });
});

describe('brokerGuideStep — 고른 곳의 절차 한 줄만 낸다', () => {
  it('종전 다섯 줄은 한 자도 바뀌지 않았다 — 지어낸 절차가 0건이다', () => {
    // ★이 다섯 줄은 `app/instance-add.tsx` 가 «어느 곳을 골랐든» 내보내던 글자
    //   그대로다★ 여기서 글자를 손대면 고객에게 나가는 절차가 달라진다.
    expect(GUIDE_STEP_LINES).toEqual([
      '키움: openapi.kiwoom.com → OpenAPI+ 신청',
      '한투: apiportal.koreainvestment.com → KIS REST',
      '이베스트/LS: xingAPI',
      '업비트: 마이페이지 → Open API',
      'Binance/Bybit/OKX: Account → API Management',
    ]);
  });

  it('절차 줄이 붙은 id 는 전부 «고를 수 있는 곳» 이다 — 유령 id 0건', () => {
    const selectable = new Set(BROKERS.map((b) => b.id));
    for (const b of BROKERS) {
      const step = brokerGuideStep(b.id);
      if (step) expect(GUIDE_STEP_LINES).toContain(step);
    }
    // 표에 적어 둔 id 가 고를 수 없는 것이면, 아무에게도 안 닿는 줄이 된다.
    for (const id of ['kiwoom', 'korea', 'ebest', 'upbit', 'binance', 'bybit', 'okx']) {
      expect(selectable.has(id), `${id} 를 폰에서 고를 수 없다`).toBe(true);
      expect(brokerGuideStep(id)).not.toBeNull();
    }
  });

  it('절차 줄이 있는 곳은 발급 페이지도 있다 — 절차만 알려 주고 주소를 안 주지 않는다', () => {
    for (const b of BROKERS) {
      if (brokerGuideStep(b.id)) {
        expect(BROKER_GUIDE_URL[b.id], `${b.id}`).toBeTruthy();
      }
    }
  });

  it('한투의 같은 포털을 쓰는 셋은 같은 줄을 쓴다', () => {
    expect(brokerGuideStep('kis_us')).toBe(brokerGuideStep('korea'));
    // 폰 표에 `kis` 는 없지만 백엔드에는 있다 — 들어오는 날 같은 줄을 쓴다.
    expect(brokerGuideStep('kis')).toBe(brokerGuideStep('korea'));
    expect(BROKER_GUIDE_URL.kis_us).toBe(BROKER_GUIDE_URL.korea);
  });

  it('모르는 곳·안 고른 곳에는 아무 줄도 지어내지 않는다', () => {
    expect(brokerGuideStep('samsung')).toBeNull();
    expect(brokerGuideStep('bithumb')).toBeNull();
    expect(brokerGuideStep(null)).toBeNull();
    expect(brokerGuideStep(undefined)).toBeNull();
    expect(brokerGuideStep('')).toBeNull();
  });
});
