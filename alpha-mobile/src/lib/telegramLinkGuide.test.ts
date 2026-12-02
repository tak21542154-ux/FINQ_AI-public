// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SETTINGS_SCREEN_TITLE, TELEGRAM_LINK_SCREEN_TITLE, TELEGRAM_LINK_ROW_LABEL,
  TELEGRAM_LINK_ROUTE, TELEGRAM_LINK_WHERE, TELEGRAM_LINK_ACTION_LABEL,
  TELEGRAM_LINKED_LABEL, TELEGRAM_UNLINKED_LABEL,
  telegramChannelHint, telegramLinkedHint, maskTelegramChatId,
} from './telegramLinkGuide';

const src = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf-8');
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('★전제 자체★ 「텔레그램 등록 화면」은 폰에 안 그려지고, 「텔레그램 연동」은 그려진다', () => {
  it('고객 화면 어디에도 「텔레그램 등록」 이라는 글자가 없다', () => {
    for (const f of ['app/alert-channels.tsx', 'app/settings.tsx', 'app/telegram-link.tsx']) {
      expect(code(f)).not.toContain('텔레그램 등록');
    }
  });

  it('설정 화면은 그 줄을 상수로 그리고, 상수가 짚는 경로로 보낸다', () => {
    const s = code('app/settings.tsx');
    expect(s).toContain('label={TELEGRAM_LINK_ROW_LABEL}');
    expect(s).toContain('router.push(TELEGRAM_LINK_ROUTE');
    // 손으로 적은 사본이 남아 있으면 한쪽이 낡는다.
    expect(s).not.toContain("'/telegram-link'");
  });

  it('그 화면의 머리글도 같은 상수다', () => {
    expect(code('app/_layout.tsx')).toContain('title: TELEGRAM_LINK_SCREEN_TITLE');
  });

  it('상수가 짚는 경로에 실제 화면 파일이 있다', () => {
    expect(TELEGRAM_LINK_ROUTE).toBe('/telegram-link');
    expect(() => src('app/telegram-link.tsx')).not.toThrow();
    // 그 화면이 정말 chat_id 를 채우는 길이다(6자리 코드 → 봇 인증).
    expect(src('app/telegram-link.tsx')).toContain('telegram/link-code');
  });
});

describe('★이 조각의 알맹이★ 안내가 실재하는 이름만 짚는다', () => {
  it('미등록 회 — 없는 이름을 안 짚고, 누를 자리를 준다', () => {
    const h = telegramChannelHint(false);
    expect(h.text).not.toContain('텔레그램 등록 화면');
    expect(h.text).toContain(TELEGRAM_LINK_ACTION_LABEL);
    expect(h.text).toContain(TELEGRAM_LINK_WHERE);
    expect(h.action).toEqual({ label: TELEGRAM_LINK_ACTION_LABEL, route: TELEGRAM_LINK_ROUTE });
  });

  it('자리 이름은 실재하는 글자를 엮어 만든다', () => {
    expect(TELEGRAM_LINK_WHERE).toContain(SETTINGS_SCREEN_TITLE);
    expect(TELEGRAM_LINK_WHERE).toContain(TELEGRAM_LINK_ROW_LABEL);
    expect(TELEGRAM_LINK_ROW_LABEL).toContain(TELEGRAM_LINK_SCREEN_TITLE);
  });

  it('등록된 회에는 길안내가 0줄이다 — 할 일이 없는 고객에게 안 적는다', () => {
    const h = telegramChannelHint(true);
    expect(h.action).toBeNull();
    expect(h.text).not.toContain(SETTINGS_SCREEN_TITLE);
    expect(h.text).toContain(TELEGRAM_LINKED_LABEL);
  });

  it('아직 못 읽은 회를 「미연동」이라 단정하지 않는다(§178)', () => {
    for (const v of [null, undefined]) {
      const h = telegramChannelHint(v);
      expect(h.text).not.toContain(TELEGRAM_UNLINKED_LABEL);
      expect(h.text).not.toContain('미등록');
      expect(h.text).toContain('아직');
      // 모르는 회에도 등록하러 가는 길은 열어 둔다.
      expect(h.action?.route).toBe(TELEGRAM_LINK_ROUTE);
    }
  });
});

describe('★이 조각★ 서버 칸 이름(`chat_id`)이 고객 화면에 0건이다', () => {
  it('세 갈래 어디에도 `chat_id` 가 없다 — 되돌리면 걸린다', () => {
    for (const v of [true, false, null, undefined] as const) {
      const h = telegramChannelHint(v);
      expect(h.text).not.toContain('chat_id');
      // 버튼 글자도 같이 본다 — 누르는 자리도 고객이 읽는 자리다.
      expect(h.action?.label ?? '').not.toContain('chat_id');
    }
  });

  it('상태 이름은 제품이 이미 쓰는 「연동」 낱말이다 — 새 어휘를 지어내지 않았다', () => {
    expect(TELEGRAM_LINKED_LABEL).toBe('연동됨');
    expect(TELEGRAM_UNLINKED_LABEL).toBe('미연동');
    // 같은 문장 안의 버튼 글자와 같은 뿌리를 쓴다(「텔레그램 연동 하러 가기」).
    expect(TELEGRAM_LINK_ACTION_LABEL).toContain('연동');
  });

  it('두 갈래가 상수를 **엮어** 만든다 — 손으로 적은 사본이 0곳이다', () => {
    const s = code('src/lib/telegramLinkGuide.ts');
    expect(s).toContain('${TELEGRAM_LINKED_LABEL} — 토글로 켜기/끄기');
    expect(s).toContain('⚠ ${TELEGRAM_UNLINKED_LABEL} — 아래 [${TELEGRAM_LINK_ACTION_LABEL}]');
  });

  it('★글자가 짧아졌다 — 줄이 늘어날 수 없는 방향이다★', () => {
    expect(telegramChannelHint(true).text.length).toBe(15);   // 종전 23자
    expect(telegramChannelHint(false).text.length).toBe(94);  // 종전 102자
  });
});

describe('알림 채널 화면이 그 한 벌을 실제로 쓴다', () => {
  const s = code('app/alert-channels.tsx');

  it('손으로 적은 안내 문구가 0곳이다', () => {
    expect(s).toContain('telegramChannelHint(');
    expect(s).toContain('{telegramHint.text}');
    expect(s).not.toContain('chat_id 미등록.');
  });

  it('누를 자리가 있는 회에만 버튼을 그린다', () => {
    expect(s).toContain('telegramHint.action !== null');
    expect(s).toContain('telegramHint.action.label');
  });

  it('★연동하고 돌아오면 다시 읽는다★ 안 그러면 토글이 잠긴 채 「미등록」이 남는다', () => {
    expect(s).toContain('useFocusEffect(useCallback(() => { load(); }, [load]))');
  });
});

describe('★이 조각★ 연동 완료 안내도 서버 칸 이름을 안 적고, PC 처럼 값을 가린다', () => {
  it('`chat_id` 가 0건이다 — 되돌리면 걸린다', () => {
    for (const v of ['123456789', '42', null, undefined]) {
      expect(telegramLinkedHint(v)).not.toContain('chat_id');
    }
    // 화면에 손으로 적힌 사본도 0곳이다(주석은 걷고 센다).
    expect(code('app/telegram-link.tsx')).not.toContain('chat_id:');
  });

  it('★PC `maskChatId` 와 같은 규칙이다 — 뒤 4자리만 남는다★', () => {
    expect(maskTelegramChatId('123456789')).toBe('****6789');
    expect(maskTelegramChatId('6789')).toBe('****');   // 짧으면 전부 가린다
    expect(maskTelegramChatId('')).toBe('****');
    expect(maskTelegramChatId(null)).toBe('****');
    // 아홉 자리 실물 꼴이 통째로 실리지 않는다.
    expect(telegramLinkedHint('123456789')).not.toContain('123456789');
    expect(telegramLinkedHint('123456789')).toContain('****6789');
  });

  it('값을 못 받은 회에는 식별자 자리를 아예 안 만든다(§178)', () => {
    for (const v of [null, undefined, '']) {
      expect(telegramLinkedHint(v)).toBe('이 계정에 텔레그램이 연결되어 있습니다.');
      expect(telegramLinkedHint(v)).not.toContain('****');
    }
  });

  it('★글자가 짧아졌다 — 310px/fs12 에서 2줄이 1줄로 펴진다(늘어난 칸 0개)★', () => {
    // 종전 「이 계정에 텔레그램이 연결되어 있습니다 (chat_id: 123456789).」 43자
    expect(telegramLinkedHint('123456789')).toHaveLength(31);
    expect(telegramLinkedHint('123456789')).toBe(
      '이 계정에 텔레그램 ****6789가 연결되어 있습니다.',
    );
    // 값이 없는 갈래는 한 글자도 안 바꿨다.
    expect(telegramLinkedHint(null)).toHaveLength(22);
  });

  it('화면이 그 한 벌을 실제로 쓴다 — 배선이 빠지면 고객 화면은 그대로다', () => {
    const s = code('app/telegram-link.tsx');
    expect(s).toContain('telegramLinkedHint(chatId)');
    // ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 `from '…'` 꼴을
    //   정규식으로 긁어 **이 시험 파일의 import** 로 읽는다 — 조각으로 조립한다.
    expect(s).toContain(['from ', "'", '../src/lib/', 'telegramLinkGuide', "'"].join(''));
  });

  it('새 제품 어휘를 0개 지어냈다 — 종전 문장에 있던 낱말만 쓴다', () => {
    const h = telegramLinkedHint('123456789');
    for (const w of ['이 계정에', '텔레그램', '연결되어 있습니다']) {
      expect(h).toContain(w);
    }
  });
});
