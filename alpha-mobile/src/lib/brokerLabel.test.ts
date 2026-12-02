import { describe, it, expect } from 'vitest';
import { brokerLabel, EXTRA_BROKER_NAMES } from './brokerLabel';
import { BROKERS } from '../api/client';

describe('brokerLabel — 화면은 내부 id 가 아니라 사람이 읽는 이름을 적는다', () => {
  it('고를 수 있는 증권사는 「인스턴스 추가」에서 고를 때와 같은 이름이다', () => {
    // ★어휘가 두 벌이 되지 않는지 표 전체로 못박는다★ 새 증권사가 `BROKERS` 에
    //   들어와도 이 파일을 안 고쳐서 이름이 갈리는 일이 없어야 한다.
    for (const b of BROKERS) {
      expect(brokerLabel(b.id), b.id).toBe(b.name);
    }
  });

  it('카드 메타 줄에 나가던 내부 id 가 실제로 이름으로 바뀐다', () => {
    expect(brokerLabel('kiwoom')).toBe('키움증권');
    expect(brokerLabel('korea')).toBe('한국투자증권');
    expect(brokerLabel('kis_us')).toBe('한국투자 해외주식');
    expect(brokerLabel('nxt')).toBe('넥스트레이드 (NXT)');
  });

  it('폰이 고르게 하지 않지만 서버가 줄 수 있는 id 도 정식 명칭이다', () => {
    // PC 에서 만들어 둔 계좌가 그대로 남아 있다(유안타·KB).
    expect(brokerLabel('yuanta')).toBe('유안타증권');
    expect(brokerLabel('kb')).toBe('KB증권');
  });

  it('해외주식 어댑터 0건인 셋도 정식 명칭이다 — 백엔드 표기를 그대로 옮겼다', () => {
    // `public_candles.py:500` BROKER_NAMES · PC `deadInstanceNotice` 와 같은 이름.
    expect(brokerLabel('ibkr')).toBe('인터랙티브 브로커스');
    expect(brokerLabel('schwab')).toBe('Charles Schwab');
    expect(brokerLabel('tdameritrade')).toBe('TD Ameritrade');
  });

  it('PC 에서만 만들 수 있는 국내 선물옵션(KIS) 계좌도 정식 명칭이다', () => {
    // PC `types/index.ts` 의 `{ id: 'kis', name: '한국투자 선물옵션(KIS)' }` 와 같은 이름.
    // 폰은 이 계좌를 만들지 않지만 `GET /api/instances` 로 받아 그린다.
    expect(brokerLabel('kis')).toBe('한국투자 선물옵션(KIS)');
  });

  it('★모르는 id 는 이름을 지어내지 않는다(§178)★ 내부 id 를 그대로 적는다', () => {
    expect(brokerLabel('처음보는증권사')).toBe('처음보는증권사');
    expect(brokerLabel('some_new_broker')).toBe('some_new_broker');
  });

  it('빈 값은 빈 문자열이다 — 「-」 같은 표기는 화면이 정한다', () => {
    expect(brokerLabel(null)).toBe('');
    expect(brokerLabel(undefined)).toBe('');
    expect(brokerLabel('   ')).toBe('');
  });

  it('대소문자·앞뒤 공백이 섞여도 같은 이름이다', () => {
    expect(brokerLabel(' Kiwoom ')).toBe('키움증권');
    expect(brokerLabel('YUANTA')).toBe('유안타증권');
  });

  it('NXT 회원 증권사 아홉 곳도 정식 명칭이다 — 저장소 안의 두 표를 그대로 옮겼다', () => {
    // `_homepage_cafe24/trial.php` 신청 폼 · `images/brokers/brokers.manifest.json`
    // 둘이 같은 id 로 적는 이름이다. 하나만 고치고 다른 하나를 두면 신청 폼과 앱의
    // 증권사 이름이 갈린다 — 여기서 못박는다.
    expect(brokerLabel('shinhan')).toBe('신한투자증권');
    expect(brokerLabel('hana')).toBe('하나증권');
    expect(brokerLabel('ibk')).toBe('IBK투자증권');
    expect(brokerLabel('hyundai')).toBe('현대차증권');
    expect(brokerLabel('kyobo')).toBe('교보증권');
    expect(brokerLabel('hi')).toBe('하이투자증권');
    expect(brokerLabel('meritz')).toBe('메리츠증권');
    expect(brokerLabel('sk')).toBe('SK증권');
    expect(brokerLabel('daol')).toBe('다올투자증권');
  });

  it('★원본이 0건인 둘은 이름을 지어내지 않는다★ `korea_post`·`etoro`', () => {
    // 저장소 어디에도 이 둘의 한글 이름이 없다. 근거가 생기기 전에는 적지 않는다(§178).
    // ★2026-09-11 — 서버가 이제 이 둘을 주지 않는다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ)★ 넥스트레이드
    // 공시 「NXT 참여 증권사」(36곳)에 0건이어서 백엔드 `NXT_MEMBER_BROKERS` 에서 빠졌다.
    // 그래도 이 줄은 남긴다 — 이름을 «지어내지 않는다» 는 규칙 자체는 id 와 무관하다.
    expect(brokerLabel('korea_post')).toBe('korea_post');
    expect(brokerLabel('etoro')).toBe('etoro');
  });

  it('보충 표는 `BROKERS` 와 겹치지 않는다 — 겹치면 어느 이름이 이기는지 모르게 된다', () => {
    const ids = new Set(BROKERS.map((b) => b.id.toLowerCase()));
    for (const id of Object.keys(EXTRA_BROKER_NAMES)) {
      expect(ids.has(id), id).toBe(false);
    }
  });
});
