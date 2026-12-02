// 「알림 채널 관리」 테스트 발송 결과 판정 — 회귀 시험.
//
// ★무엇을 못 박나★ ⑴ 등록은 됐는데 스위치만 꺼 둔 고객에게 「먼저 채널을
// 등록하세요」 라고 하지 않는다 ⑵ 채널 이름을 영문 id 로 적지 않는다
// ⑶ 사유를 모르는 회에 사유를 지어내지 않는다(§178) ⑷ 설정을 못 읽은 회에
// 어느 채널이 꺼져 있다고 단정하지 않는다 ⑸ 부르는 자리가 실제로 이 판정을 쓴다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALERT_CHANNEL_LABEL,
  alertChannelLabel,
  alertChannelTestNote,
  untriedChannelLine,
} from './alertChannelTestNote';
import type { AlertChannels, AlertTestResult } from '../api/client';

const NOTHING_TRIED: AlertTestResult = {
  telegram: null, discord: null, slack: null,
  channels_tried: [], channels_ok: [],
};

function channels(over: Partial<AlertChannels> = {}): AlertChannels {
  return {
    telegram: { enabled: false, chat_id_set: false },
    discord: { enabled: false, webhook_set: false },
    slack: { enabled: false, webhook_set: false },
    ...over,
  };
}

describe('한 통도 안 나간 회', () => {
  it('★등록해 둔 고객에게 「등록하세요」 라고 하지 않는다★ 꺼진 스위치를 짚는다', () => {
    const note = alertChannelTestNote(
      channels({ telegram: { enabled: false, chat_id_set: true } }),
      NOTHING_TRIED,
    );
    expect(note.body).toContain('「텔레그램」');
    expect(note.body).toContain('스위치가 꺼져 있습니다');
    expect(note.body).not.toContain('먼저 채널을 등록하세요');
  });

  it('등록된 webhook 이 있는 디스코드도 「등록되지 않았습니다」 라고 하지 않는다', () => {
    const note = alertChannelTestNote(
      channels({ discord: { enabled: false, webhook_set: true } }),
      NOTHING_TRIED,
    );
    const discordLine = note.body.split('\n').find((l) => l.includes('「디스코드」')) ?? '';
    expect(discordLine).toContain('등록되어 있지만');
    expect(discordLine).not.toContain('아직 등록되지 않았습니다');
  });

  it('진짜 미등록 채널은 「아직 등록되지 않았습니다」 다', () => {
    const note = alertChannelTestNote(channels(), NOTHING_TRIED);
    for (const name of ['텔레그램', '디스코드', '슬랙']) {
      expect(note.body).toContain(`「${name}」 — 아직 등록되지 않았습니다.`);
    }
  });

  it('한 통도 안 보냈다는 사실을 먼저 적는다(「없습니다」 단언이 아니다)', () => {
    const note = alertChannelTestNote(channels(), NOTHING_TRIED);
    expect(note.body.split('\n')[0]).toBe('보낼 수 있는 채널이 없어 한 통도 보내지 않았습니다.');
  });

  it('★설정을 못 읽은 회는 어느 채널이 꺼졌다고 단정하지 않는다(§178)★', () => {
    const note = alertChannelTestNote(null, NOTHING_TRIED);
    expect(note.body).toContain('아직 읽지 못해');
    expect(note.body).not.toContain('스위치가 꺼져 있습니다');
    expect(note.body).not.toContain('아직 등록되지 않았습니다');
  });

  it('등록 여부를 모르는 칸(구버전 백엔드)은 그 채널을 아예 말하지 않는다', () => {
    const note = alertChannelTestNote(
      { telegram: { enabled: false }, discord: { enabled: false }, slack: { enabled: false } },
      NOTHING_TRIED,
    );
    expect(note.body).not.toContain('「텔레그램」');
    expect(note.body).not.toContain('「디스코드」');
    expect(note.body).not.toContain('「슬랙」');
  });

  it('켜져 있는데 서버가 시도하지 않은 회는 두 사실만 적는다', () => {
    const line = untriedChannelLine('telegram', { enabled: true, chat_id_set: true });
    expect(line).toContain('화면에는 켜져 있는데 서버는 시도하지 않았습니다');
  });

  it('제목은 종전 그대로 「테스트」 다', () => {
    expect(alertChannelTestNote(channels(), NOTHING_TRIED).title).toBe('테스트');
  });
});

describe('시도한 회', () => {
  const result = (tried: string[], ok: string[]): AlertTestResult => ({
    telegram: null, discord: null, slack: null,
    channels_tried: tried, channels_ok: ok,
  });

  it('★채널 이름을 영문 id 로 적지 않는다★', () => {
    const note = alertChannelTestNote(channels(), result(['telegram', 'discord'], ['discord']));
    expect(note.body).toContain('시도: 텔레그램, 디스코드');
    expect(note.body).toContain('성공: 디스코드');
    expect(note.body).not.toContain('telegram');
    expect(note.body).not.toContain('discord');
  });

  it('실패한 채널을 이름으로 따로 적는다', () => {
    const note = alertChannelTestNote(channels(), result(['telegram', 'slack'], ['slack']));
    expect(note.body).toContain('실패: 텔레그램');
  });

  it('★사유를 지어내지 않는다(§178) — 모른다고 적는다★', () => {
    const note = alertChannelTestNote(channels(), result(['telegram'], []));
    expect(note.body).toContain('서버가 알려주지 않아');
    // 봇 차단·토큰 같은 «짐작» 을 한 글자도 싣지 않는다.
    expect(note.body).not.toContain('차단');
    expect(note.body).not.toContain('토큰');
  });

  it('전부 성공한 회에는 「실패」 줄이 0곳이다', () => {
    const note = alertChannelTestNote(channels(), result(['telegram'], ['telegram']));
    expect(note.body).not.toContain('실패');
    expect(note.title).toBe('테스트 결과');
  });

  it('하나도 성공하지 못한 회의 성공 줄은 종전 글자 「없음」 그대로다', () => {
    const note = alertChannelTestNote(channels(), result(['slack'], []));
    expect(note.body).toContain('성공: 없음');
  });

  it('모르는 키가 와도 버리지 않고 그대로 적는다', () => {
    expect(alertChannelLabel('kakao')).toBe('kakao');
  });
});

describe('화면과 같은 한 벌을 쓴다', () => {
  const screen = readFileSync(
    join(__dirname, '..', '..', 'app', 'alert-channels.tsx'),
    'utf-8',
  );

  it('★부르는 자리가 실제로 이 판정을 쓴다★', () => {
    expect(screen).toContain('alertChannelTestNote');
    // 종전의 거짓말이 화면에 **문자열로** 남아 있지 않다.
    // ★따옴표까지 함께 본다★ 위 머리말 주석이 그 문구를 «인용» 하므로 날글자만
    //   찾으면 주석에 걸려 빨개진다(고객에게 나가는 것은 문자열 리터럴뿐이다).
    expect(screen).not.toContain("'활성화된 채널이 없습니다");
  });

  it('채널 이름 셋은 그 화면에 **그려지는** 카드 제목 글자다', () => {
    for (const name of Object.values(ALERT_CHANNEL_LABEL)) {
      expect(screen).toContain(`cardTitle}>${name}<`);
    }
  });
});

// ── 실패 «사유» 가 화면에 서는가 (2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵) ──────────
//
// ★종전에 고객이 읽던 막다른 길★ 디스코드 webhook 을 지운 고객은 실패한 채널
//   이름과 「실패한 까닭은 서버가 알려주지 않아 … 잠시 후 다시 시도해주세요.」만
//   읽고, 영영 안 될 주소를 몇 번이고 다시 눌렀다. 그 채널로 오는 「라이선스 만료
//   안내」를 못 받은 채 이용이 끊겼다.
describe('alertChannelTestNote — 실패 사유', () => {
  const allOn: AlertChannels = {
    telegram: { enabled: true, chat_id_set: true },
    discord: { enabled: true, webhook_set: true },
    slack: { enabled: true, webhook_set: true },
  };

  it('사유가 오면 그 한 줄을 적는다 — 고객이 스스로 되돌릴 수 있다', () => {
    const note = alertChannelTestNote(allOn, {
      telegram: null,
      discord: false,
      slack: null,
      channels_tried: ['discord'],
      channels_ok: [],
      channel_reasons: {
        discord: '받는 쪽이 「그런 주소가 없다」 고 답했습니다 — 다시 등록해주세요.',
      },
    });
    expect(note.body).toContain('실패: 디스코드');
    expect(note.body).toContain('· 「디스코드」 — 받는 쪽이 「그런 주소가 없다」');
    expect(note.body).toContain('다시 등록해주세요');
    // ★막다른 길 문장은 사라진다★
    expect(note.body).not.toContain('서버가 알려주지 않아');
  });

  it('사유를 모르는 회는 종전 글자 그대로다 — 한 글자도 지어내지 않는다', () => {
    const note = alertChannelTestNote(allOn, {
      telegram: null,
      discord: false,
      slack: null,
      channels_tried: ['discord'],
      channels_ok: [],
    });
    expect(note.body).toContain(
      '실패한 까닭은 서버가 알려주지 않아 이 화면에서는 알 수 없습니다. 잠시 후 다시 시도해주세요.',
    );
  });

  it('구버전 서버(칸이 없음)에도 터지지 않는다', () => {
    const note = alertChannelTestNote(allOn, {
      telegram: false,
      discord: false,
      slack: null,
      channels_tried: ['telegram', 'discord'],
      channels_ok: [],
      channel_reasons: undefined,
    });
    expect(note.body).toContain('실패: 텔레그램, 디스코드');
    expect(note.body).toContain('서버가 알려주지 않아');
  });

  it('섞인 회 — 아는 채널은 사유를, 모르는 채널은 이름만 짚는다', () => {
    const note = alertChannelTestNote(allOn, {
      telegram: false,
      discord: false,
      slack: true,
      channels_tried: ['telegram', 'discord', 'slack'],
      channels_ok: ['slack'],
      channel_reasons: { discord: '받는 쪽에 닿지 못했습니다 — 잠시 후 다시 시도해주세요.' },
    });
    expect(note.body).toContain('성공: 슬랙');
    expect(note.body).toContain('· 「디스코드」 — 받는 쪽에 닿지 못했습니다');
    // 텔레그램만 모른다 — 그 이름을 짚어 말한다(셋 다 모르는 회와 글자가 다르다).
    expect(note.body).toContain('「텔레그램」 가 실패한 까닭은 서버가 알려주지 않아');
    expect(note.body).not.toContain('「디스코드」 가 실패한 까닭은');
  });

  it('성공만 한 회는 글자가 한 자도 안 늘었다', () => {
    const note = alertChannelTestNote(allOn, {
      telegram: null,
      discord: true,
      slack: null,
      channels_tried: ['discord'],
      channels_ok: ['discord'],
      channel_reasons: {},
    });
    expect(note.body).toBe('시도: 디스코드\n성공: 디스코드');
  });

  it('사유 글자는 서버가 지은 것을 그대로 쓴다 — 화면이 다시 짓지 않는다', () => {
    const server = '받는 쪽이 「권한이 없다」 고 답했습니다 — 「슬랙」 에서 webhook 을 새로 만들어 다시 등록해주세요.';
    const note = alertChannelTestNote(allOn, {
      telegram: null,
      discord: null,
      slack: false,
      channels_tried: ['slack'],
      channels_ok: [],
      channel_reasons: { slack: server },
    });
    expect(note.body).toContain(`· 「슬랙」 — ${server}`);
  });
});
