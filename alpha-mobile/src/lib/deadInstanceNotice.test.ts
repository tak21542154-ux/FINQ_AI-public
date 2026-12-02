import { describe, it, expect } from 'vitest';
import {
  deadInstanceNotice,
  deadInstanceLines,
  isDeadInstance,
  firstLiveInstance,
  brokerLabel,
  DEAD_INSTANCE_MARK,
} from './deadInstanceNotice';
import { instanceStartVerdict } from './instanceStartResult';

describe('deadInstanceNotice — 「실행중」이라고 말하지만 주문이 한 건도 안 나가는 계좌', () => {
  it('백엔드에 어댑터가 없는 증권사(유안타·KB)는 고지하고 시작을 막는다', () => {
    for (const id of ['yuanta', 'kb']) {
      const n = deadInstanceNotice({ broker_type: id });
      expect(n, id).not.toBeNull();
      expect(n!.mark).toBe(DEAD_INSTANCE_MARK);
      expect(n!.text).toContain('아직 연동되지 않았습니다');
      expect(n!.text).toContain('실행중');
      expect(isDeadInstance({ broker_type: id }), id).toBe(true);
    }
  });

  it('증권사 칸에 섞여 있던 거래소(nxt)도 시작할 수 없다 — 사유는 거래소 쪽 문장이다', () => {
    const n = deadInstanceNotice({ broker_type: 'nxt' });
    expect(n).not.toBeNull();
    expect(n!.text).toContain('대체거래소');
  });

  it('붙을 수 있는 증권사에는 아무 말도 하지 않는다', () => {
    // 2026-09-10: samsung·mirae 가 빠졌다 — 두 접속 방식이 모두 벽이라 아래에서
    // 따로 못박는다(㋐-4′ᵇ).
    for (const id of ['kiwoom', 'korea', 'ebest', 'mock',
                      'upbit', 'bithumb', 'coinone', 'binance', 'bybit', 'okx',
                      'tapbit', 'kis_us', 'alpaca', 'binance_spot', 'bybit_spot',
                      'coinbase', 'kraken', 'kucoin']) {
      expect(deadInstanceNotice({ broker_type: id }), id).toBeNull();
      expect(isDeadInstance({ broker_type: id }), id).toBe(false);
    }
  });

  it('삼성·미래에셋 계좌는 이제 사실을 말한다 (2026-09-10 · ㋐-4′ᵇ)', () => {
    // 이미 만들어져 있는 계좌는 지워지지 않는다 — 목록에서 그 계좌를 볼 때
    // 「실행중」이 아니라 왜 안 되는지가 떠야 한다.
    for (const id of ['samsung', 'mirae']) {
      const n = deadInstanceNotice({ broker_type: id });
      expect(n, id).not.toBeNull();
      expect(isDeadInstance({ broker_type: id }), id).toBe(true);
      expect(n!.text, id).toContain('키움 OpenAPI+ 에만 붙습니다');
      // 없는 길을 가리키지 않는다 — 「연동되면」 뒤에 갈 곳을 적는다.
      expect(n!.text, id).toContain('고를 수 있는 증권사로 다시 등록');
    }
  });

  it('모르는 증권사는 죽었다고 말하지 않는다 — 근거 없이 막지 않는다(§178)', () => {
    expect(deadInstanceNotice({ broker_type: '처음보는증권사' })).toBeNull();
    expect(deadInstanceNotice({ broker_type: '' })).toBeNull();
    expect(deadInstanceNotice({})).toBeNull();
    expect(deadInstanceNotice(null)).toBeNull();
    expect(deadInstanceNotice(undefined)).toBeNull();
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(isDeadInstance({ broker_type: ' Yuanta ' })).toBe(true);
  });
});

describe('증권사 이름 — 지어내지 않는다', () => {
  it('폰 목록에 없는 id 라도 정식 명칭을 적는다', () => {
    expect(brokerLabel('yuanta')).toBe('유안타증권');
    expect(brokerLabel('kb')).toBe('KB증권');
  });

  it('모르는 id 는 그대로 적는다 — 이름을 만들어 내지 않는다', () => {
    expect(brokerLabel('처음보는증권사')).toBe('처음보는증권사');
    expect(brokerLabel(null)).toBe('');
  });

  it('고지 문장이 내부 id 가 아니라 사람이 읽는 이름으로 시작한다', () => {
    expect(deadInstanceNotice({ broker_type: 'yuanta' })!.text.startsWith('유안타증권 는')).toBe(true);
  });
});

describe('거래소(nxt)와 미연동 증권사는 다른 사실이다 — 뒷문장을 갈라 적는다(§178)', () => {
  it('거래소에는 「연동되면 다시 열립니다」라고 하지 않는다 — 영영 오지 않을 것을 기다리게 한다', () => {
    const n = deadInstanceNotice({ broker_type: 'nxt' })!;
    expect(n.text).not.toContain('연동되면 다시 열립니다');
    expect(n.text).not.toContain('목록에서 고를 수 있는 증권사로');
    expect(n.text).toContain('이 계좌는 지우시고 증권사로 다시 등록해 주세요.');
  });

  it('미연동 증권사의 뒷문장은 그대로다 — 어댑터가 생기면 실제로 열린다(회귀 잠금)', () => {
    for (const id of ['yuanta', 'kb']) {
      const n = deadInstanceNotice({ broker_type: id })!;
      expect(n.text, id).toContain('목록에서 고를 수 있는 증권사로 다시 등록해 주세요 — 연동되면 다시 열립니다.');
    }
  });

  it('거래소 이름을 두 번 적지 않는다 — 「nxt 는 넥스트레이드(NXT)는 …」 이었다', () => {
    expect(brokerLabel('nxt')).toBe('넥스트레이드 (NXT)');
    const t = deadInstanceNotice({ broker_type: 'nxt' })!.text;
    expect(t.startsWith('넥스트레이드 (NXT) 는 증권사가 아니라 대체거래소(ATS)입니다')).toBe(true);
    expect(t).not.toContain('넥스트레이드(NXT)는');
    expect(t.startsWith('nxt 는')).toBe(false);
  });

  it('두 사유는 요약 줄에서도 따로 묶인다', () => {
    const lines = deadInstanceLines([
      { name: 'NXT 계좌', broker_type: 'nxt' },
      { name: '유안타 실전', broker_type: 'yuanta' },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0].text).toContain('대체거래소');
    expect(lines[0].text).not.toContain('연동되면 다시 열립니다');
    expect(lines[1].text).toContain('연동되면 다시 열립니다');
  });

  it('이름이 빈 nxt 계좌는 요약 줄에 정식 명칭으로 적힌다', () => {
    expect(deadInstanceLines([{ name: '', broker_type: 'nxt' }])[0].names).toEqual(['넥스트레이드 (NXT)']);
  });
});

describe('목록 끝 요약 — 카드가 많으면 위쪽 고지가 스크롤 밖으로 밀린다', () => {
  it('시작할 수 없는 계좌가 없으면 아무 줄도 만들지 않는다', () => {
    expect(deadInstanceLines([{ name: 'A', broker_type: 'kiwoom' }])).toEqual([]);
    expect(deadInstanceLines([])).toEqual([]);
  });

  it('같은 문장끼리 묶고 계좌 이름을 나열한다 — 사유는 증권사 이름을 포함하므로 증권사별로 한 줄이다', () => {
    const lines = deadInstanceLines([
      { name: '유안타 실전', broker_type: 'yuanta' },
      { name: '키움 실전', broker_type: 'kiwoom' },
      { name: '유안타 둘째', broker_type: 'yuanta' },
      { name: 'KB 실전', broker_type: 'kb' },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0].names).toEqual(['유안타 실전', '유안타 둘째']);
    expect(lines[0].text).toContain('유안타증권');
    expect(lines[1].names).toEqual(['KB 실전']);
    // 붙을 수 있는 계좌는 어느 줄에도 안 들어간다
    expect(lines.some((l) => l.names.includes('키움 실전'))).toBe(false);
  });

  it('이름이 비면 증권사 이름으로, 그것도 없으면 그렇다고 적는다', () => {
    expect(deadInstanceLines([{ name: '  ', broker_type: 'kb' }])[0].names).toEqual(['KB증권']);
  });
});

describe('해외주식 IBKR·Schwab·TD — 폰만 여태 초록이었다 (BACKLOG ㋐-3′ᵃ¹ᵖ)', () => {
  const US = ['ibkr', 'schwab', 'tdameritrade'];

  it('세 증권사 계좌는 고지가 붙고 [시작] 이 잠긴다', () => {
    for (const id of US) {
      const n = deadInstanceNotice({ broker_type: id });
      expect(n, id).not.toBeNull();
      expect(n!.mark, id).toBe(DEAD_INSTANCE_MARK);
      expect(n!.buttonLabel, id).toBe('시작 불가');
      expect(isDeadInstance({ broker_type: id }), id).toBe(true);
    }
  });

  it('내부 id 가 아니라 백엔드가 쓰는 정식 명칭으로 시작한다 — 지어내지 않았다', () => {
    expect(deadInstanceNotice({ broker_type: 'ibkr' })!.text.startsWith('인터랙티브 브로커스 는')).toBe(true);
    expect(deadInstanceNotice({ broker_type: 'schwab' })!.text.startsWith('Charles Schwab 는')).toBe(true);
    expect(deadInstanceNotice({ broker_type: 'tdameritrade' })!.text.startsWith('TD Ameritrade 는')).toBe(true);
  });

  it('★[시작] 을 눌렀을 때 나는 일을 국내 갈래와 갈라 적는다(§178)★', () => {
    // 실계좌는 `start_instance` 의 `rt.broker is None && !is_mock` 게이트가
    // DB 를 'stopped' 로 되돌린다 — 「실행중」이 되지 않는다. 국내 문장을
    // 그대로 가져다 쓰면 그 계좌에 대해 거짓말이 된다.
    for (const id of US) {
      const t = deadInstanceNotice({ broker_type: id })!.text;
      expect(t, id).toContain('실계좌는 [시작] 을 눌러도 「시작 실패」로 되돌아오고');
      // ★없는 이름으로 되돌아가지 않는다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★
      //   「증권사 연결 실패」는 폰 어느 화면에도 뜨지 않는 글자였다.
      expect(t, id).not.toContain('증권사 연결 실패');
      expect(t, id).toContain('모의계좌는');
      expect(t, id).not.toContain('상태만 「실행중」으로 바뀔 뿐');
    }
  });

  it('★고지가 가리키는 이름 = 그때 실제로 뜨는 Alert 제목이다 (조각 ʷʳᵈ-a⁵ᵃ′)★', () => {
    // 백엔드는 이 다섯 갈래에 **같은 답 한 가지**를 준다(`{"status":"error"}` —
    // `instance_manager.py:1965`). 그 답을 고객 말로 옮기는 자가 띄우는 제목이
    // 곧 고객이 보게 될 글자다 — 고지가 다른 이름을 적으면 찾아도 안 나온다.
    const shown = instanceStartVerdict({ status: 'error' }).title;
    for (const id of [...US, 'yuanta', 'kb', 'nxt']) {
      const t = deadInstanceNotice({ broker_type: id })!.text;
      expect(t, id).toContain(`「${shown}」`);
    }
  });

  it('해외주식 고지에 OCX 가 한 글자도 없다 — 국내주식 전용 경로다', () => {
    for (const id of US) {
      expect(deadInstanceNotice({ broker_type: id })!.text, id).not.toContain('OCX');
    }
  });

  it('갈 곳은 폰 목록에 실제로 있는 해외주식 둘이다', () => {
    const t = deadInstanceNotice({ broker_type: 'ibkr' })!.text;
    expect(t).toContain('한국투자 해외주식 또는 Alpaca (미국)');
    expect(t).toContain('연동되면 목록에서 다시 열립니다');
  });

  it('★국내 미연동(유안타·KB)·거래소(nxt) 도 실계좌는 「시작 실패」로 되돌아온다(§178)★', () => {
    // 2026-09-10 실측(BACKLOG 3-a1k): `start_instance` 의
    // `rt.broker is None && !is_mock` 게이트는 자산군을 가리지 않는다.
    // 이 넷은 폴백 `get_broker(bt)` 가 **대입 전에** ValueError 로 터져
    // `rt.broker` 가 None 으로 남으므로 게이트가 'stopped' 로 되돌린다 —
    // 「상태만 실행중으로 바뀔 뿐」은 그 계좌에 대해 **거짓**이다.
    for (const id of ['yuanta', 'kb', 'nxt']) {
      const t = deadInstanceNotice({ broker_type: id })!.text;
      expect(t, id).toContain('실계좌는 [시작] 을 눌러도 「시작 실패」로 되돌아와');
      expect(t, id).toContain('모의계좌는');
      expect(t, id).not.toContain('상태만 「실행중」으로 바뀔 뿐');
    }
    // 사유 문장(앞부분)은 이 조각이 안 건드렸다 — 회귀 잠금
    for (const id of ['yuanta', 'kb']) {
      expect(deadInstanceNotice({ broker_type: id })!.text, id)
        .toContain('앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두');
    }
    expect(deadInstanceNotice({ broker_type: 'nxt' })!.text).toContain('대체거래소');
  });

  it('★OCX 전용 갈래(삼성·미래에셋·대신·NH)만 「실행중으로 바뀔 뿐」 이 아직 참이다★', () => {
    // 여기만 폴백 표에 id 가 **있어서** 어댑터 객체가 먼저 대입되고, connect()
    // 가 실패해도 `rt.broker` 는 None 이 아니라 게이트를 지나간다 → 지금도
    // 「실행중」이 된다. 이 갈래에 「시작 실패」라 적으면 그것이 거짓말이 된다.
    for (const id of ['samsung', 'samsungpop', 'mirae', 'miraeasset',
                      'daishin', 'cybos', 'nh', 'nhqv']) {
      const t = deadInstanceNotice({ broker_type: id })!.text;
      expect(t, id).toContain('[시작] 을 눌러도 상태만 「실행중」으로 바뀔 뿐');
      expect(t, id).not.toContain('「시작 실패」로 되돌아와');
    }
  });

  it('요약 줄에서 국내·해외·거래소가 따로 묶인다', () => {
    const lines = deadInstanceLines([
      { name: 'IBKR 계좌', broker_type: 'ibkr' },
      { name: '유안타 실전', broker_type: 'yuanta' },
      { name: 'NXT 계좌', broker_type: 'nxt' },
      { name: '키움 실전', broker_type: 'kiwoom' },
    ]);
    expect(lines).toHaveLength(3);
    expect(lines[0].names).toEqual(['IBKR 계좌']);
    expect(lines[0].text).toContain('인터랙티브 브로커스');
    expect(lines.some((l) => l.names.includes('키움 실전'))).toBe(false);
  });

  it('이름이 빈 계좌는 요약 줄에 정식 명칭으로 적힌다', () => {
    expect(deadInstanceLines([{ name: '', broker_type: 'schwab' }])[0].names).toEqual(['Charles Schwab']);
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(isDeadInstance({ broker_type: ' Ibkr ' })).toBe(true);
  });
});

describe('firstLiveInstance — 주문 화면이 죽은 계좌를 기본값으로 세우지 않는다', () => {
  // ★이 함수가 없던 동안 무슨 일이 났나★ AI 픽 진입 등록(`app/ai-picks.tsx`)은
  // 자산군이 맞는 첫 계좌(`match[0]`)를 그냥 골라 두었다. 그 첫 계좌가 IBKR·
  // 유안타·NXT 면 고객은 계좌 칸을 건드리지 않고 [등록] 을 눌러, 화면은
  // 「등록 완료」라고 말하는데 주문은 영영 안 나가는 예약을 만들었다.
  it('앞에 죽은 계좌가 있어도 살아 있는 첫 계좌를 고른다', () => {
    const rows = [
      { id: 1, broker_type: 'ibkr' },
      { id: 2, broker_type: 'yuanta' },
      { id: 3, broker_type: 'kiwoom' },
      { id: 4, broker_type: 'kis' },
    ];
    expect(firstLiveInstance(rows)?.id).toBe(3);
  });

  it('전부 죽었으면 null 이다 — 죽은 것 하나를 대신 세우지 않는다', () => {
    expect(firstLiveInstance([{ id: 1, broker_type: 'nxt' }, { id: 2, broker_type: 'schwab' }])).toBeNull();
  });

  it('빈 목록도 null 이다', () => {
    expect(firstLiveInstance([])).toBeNull();
  });

  it('모르는 broker_type 은 살아 있다고 본다 — 근거 없이 막지 않는다(§178)', () => {
    expect(firstLiveInstance([{ id: 9, broker_type: 'some_new_broker' }])?.id).toBe(9);
  });
});
