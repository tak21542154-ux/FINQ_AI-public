import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { aiPickLimitCap } from './aiPickLimitCap';
import { aiModeHalt, AI_MODE_HALT, AI_MODE_RUN, AI_MODE_OPTIONS } from './aiModeHalt';
import { AI_PICKS_CAP_NOTE_LINE_HEIGHTS } from './aiPicksCapNoteLineHeight';
import { scaledLineHeight } from './scaledLineHeight';
import { DEFAULT_SETTINGS } from '../store/settings';

/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿʳᶜᵛˡⁱᵐ` — 폰 「추천 종목수 제한」이 ⟪처음으로 실제로 걸린다⟫★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 세 갈래가 적은 만큼만 하는가(1 이상은 자른다 · 0 이하는 안 자르고 말한다 ·
 *      빈칸은 입을 다문다).
 *   ⑵ ★안 건드린 고객이 0픽셀인가★ — 폰 기본값으로 재서 못 박는다.
 *   ⑶ ★가리키는 길이 ⟪실제로 도는 길⟫ 인가★ — 2026-10-08 까지는 「AI 모드」가 누를 수
 *      없는 칸이라 가리켜서는 안 됐고, 조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` 가 그 칸을 살린 뒤
 *      조각 `ᵈʳᵛ-ᵖʰⁿᶜᵛˡⁱᵐᵃⁱ` 가 ★가리키게★ 했다. 여기서 재는 것은 ⟪가리키는 말이
 *      그 칸·그 값과 실제로 맞는가⟫ 다 — 어긋나면 고객은 없는 값을 찾는다.
 *   ⑷ ★화면이 그 계산을 실제로 부르는가★ — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

const SCREEN = 'app/ai-picks.tsx';
const SETTINGS_SCREEN = 'app/(tabs)/system.tsx';
const FORM_ROW = 'src/ui/FormRow.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('⑴ 세 갈래 — 적은 만큼만 한다', () => {
  it('1 이상은 그 수로 자르고, 뺀 장수를 말한다', () => {
    const r = aiPickLimitCap('5', 12);
    expect(r.cap).toBe(5);
    expect(r.kept).toBe(5);
    expect(r.trimmed).toBe(7);
    expect(r.note).toContain('추천 종목수 제한 5개');
    expect(r.note).toContain('7개');
  });

  it('후보가 한도보다 적으면 자른 것이 0개이고 입을 다문다(0픽셀)', () => {
    const r = aiPickLimitCap('10', 3);
    expect(r.cap).toBe(10);
    expect(r.kept).toBe(3);
    expect(r.trimmed).toBe(0);
    expect(r.note).toBeNull();
  });

  it('소수는 내림하고 ★말없이 고쳐 놓지 않는다★', () => {
    const r = aiPickLimitCap('2.7', 2);
    expect(r.cap).toBe(2);
    expect(r.trimmed).toBe(0);
    expect(r.note).toContain('2.7');
    expect(r.note).toContain('2개로 봅니다');
  });

  it('0·음수는 ⟪끄기⟫ 가 아니다 — 자르지 않고 그 사실을 적는다(0장 화면 금지)', () => {
    for (const raw of ['0', '-3', ' 0 ']) {
      const r = aiPickLimitCap(raw, 9);
      expect(r.cap, raw).toBeNull();
      expect(r.kept, raw).toBe(9);
      expect(r.trimmed, raw).toBe(0);
      expect(r.note, raw).toContain('줄이지 않습니다');
      expect(r.note, raw).toContain('1 이상');
    }
  });

  it('빈칸·숫자아님은 한 글자도 안 적고 종전 동작이다', () => {
    for (const raw of ['', '   ', 'abc', '다섯개', null, undefined]) {
      const r = aiPickLimitCap(raw as any, 7);
      expect(r.cap, String(raw)).toBeNull();
      expect(r.kept, String(raw)).toBe(7);
      expect(r.note, String(raw)).toBeNull();
    }
  });

  it('그릴 후보가 0건이면 제한 얘기를 꺼내지 않는다 — 빈 상태 문구가 이미 서 있다', () => {
    for (const total of [0, -1, NaN]) {
      const r = aiPickLimitCap('5', total);
      expect(r.note, String(total)).toBeNull();
      expect(r.kept, String(total)).toBe(0);
    }
  });
});

describe('⑵ 안 건드린 고객은 0픽셀이다', () => {
  it('폰 저장소 기본값은 ★빈칸★ 이다 — PC 의 「10」 과 다르다', () => {
    expect(DEFAULT_SETTINGS.recommendLimit).toBe('');
  });

  it('그 기본값으로는 자르지도 말하지도 않는다', () => {
    const r = aiPickLimitCap(DEFAULT_SETTINGS.recommendLimit, 10);
    expect(r.cap).toBeNull();
    expect(r.trimmed).toBe(0);
    expect(r.note).toBeNull();
  });
});

/**
 * ★전제가 2026-10-08 에 ⟪두 번⟫ 바뀌었다 — 고쳐 적는다★
 * ㊀ 조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ`(`f89e1887f`) 가 폰 「AI 모드」 를 ⟪고를 수 있게⟫ 하고
 *    「정지」가 실제로 포착을 멈추게 했다 ⟹ 「누를 수 없는 칸이다」 가 거짓이 됐다.
 * ㊁ 조각 `ᵈʳᵛ-ᵖʰⁿᶜᵛˡⁱᵐᵃⁱ`(이 회차) 가 `cap <= 0` 안내를 ★그 칸으로 가리키게★ 했다
 *    ⟹ 「이 안내는 그 칸을 가리키지 않는다」 도 거짓이 됐다.
 * 그래서 여기서 재는 것은 ★가리키는 말이 그 칸·그 값·그 순서와 맞는가★ 다 —
 * 시험을 지우지 않고 ⟪사실⟫ 로 고쳐 적는다(§178).
 */
describe('⑶ 「제한 0」 안내는 ⟪실제로 도는 길⟫ 을 가리킨다 — 「AI 모드」 › 「정지」', () => {
  it('폰의 「AI 모드」 칸은 ★손잡이가 있다★ — 죽은 `DropTrigger` 가 아니다', () => {
    const code = src(SETTINGS_SCREEN);
    const 행 = code.slice(code.indexOf('label="AI 모드"'));
    const 그행만 = 행.slice(0, 행.indexOf('</FormRow>'));
    expect(그행만).not.toContain('DropTrigger');
    expect(그행만).toContain('onPress={() => setAiMode(opt)}');
    // 손잡이 없는 `DropTrigger` 는 ▾ 조차 안 그린다는 잣대는 그대로다(다른 여섯 칸).
    expect(src(FORM_ROW)).toContain('if (!onPress) {');
  });

  it('「제한 0」 안내가 ★아예 받지 않는 길★ 을 적는다 — 종전에는 0글자였다', () => {
    const note = aiPickLimitCap('0', 9).note;
    expect(note).not.toBeNull();
    // 줄이는 길(이 칸)과 아예 안 받는 길(그 칸)이 ★둘 다★ 서 있다.
    expect(note).toContain('1 이상');
    expect(note).toContain('「AI 모드」');
    expect(note).toContain(`「${AI_MODE_HALT}」`);
    // 음수도 같은 갈래다 — 0 하나만 고쳐 놓지 않는다.
    expect(aiPickLimitCap('-3', 9).note).toContain('「AI 모드」');
  });

  it('가리키는 ★값★ 이 그 칸에 실제로 있는 값이다 — 없는 값을 찾게 하지 않는다', () => {
    const note = aiPickLimitCap('0', 9).note!;
    // 그 칸이 내놓는 두 칩 중 하나여야 한다(문자열을 베껴 적은 것이 아니다).
    expect(AI_MODE_OPTIONS).toContain(AI_MODE_HALT);
    expect(note).toContain(`「${AI_MODE_HALT}」`);
    // 그리고 그 값이 ★실제로 멈춘다★ — 안내가 참인지 판정으로 센다.
    expect(aiModeHalt(AI_MODE_HALT).halted).toBe(true);
    expect(aiModeHalt(AI_MODE_RUN).halted).toBe(false);
  });

  it('가리키는 ★자리★ 가 맞다 — 「AI 모드」 는 「추천 종목수 제한」 ★바로 위★ 행이다', () => {
    const code = src(SETTINGS_SCREEN);
    const ai = code.indexOf('label="AI 모드"');
    const cap = code.indexOf('label="추천 종목수 제한"');
    expect(ai).toBeGreaterThan(-1);
    expect(cap).toBeGreaterThan(-1);
    expect(ai).toBeLessThan(cap);
    // 그 사이에 다른 `FormRow` 가 끼면 「바로 위」 가 거짓이 된다.
    expect(code.slice(ai, cap)).not.toContain('<FormRow label=');
    expect(aiPickLimitCap('0', 9).note).toContain('바로 위 「AI 모드」');
  });

  it('★자르는 갈래★ 는 여전히 ⟪자기 칸⟫ 만 가리킨다 — 멈추라고 말하지 않는다', () => {
    // 후보를 뺐을 뿐인 회에 「정지」를 권하면 ⟪더 보고 싶은 고객⟫ 을 반대로 몬다.
    const notes = [aiPickLimitCap('5', 12).note, aiPickLimitCap('2.7', 2).note];
    for (const note of notes) {
      expect(note).not.toBeNull();
      expect(note).not.toContain('AI 모드');
      expect(note).not.toContain(AI_MODE_HALT);
    }
  });

  it('안내는 ⟪폰 화면 이름 그대로⟫ 그 칸이 있는 곳을 가리킨다', () => {
    expect(aiPickLimitCap('5', 12).note).toContain('「시스템」 탭 › 시스템 트레이딩 설정');
    // 그 화면에 실제로 그 이름의 칸이 있다(안내가 가리키는 곳이 존재한다).
    expect(src(SETTINGS_SCREEN)).toContain('label="추천 종목수 제한"');
  });
});

describe('⑷ 화면이 그 계산을 실제로 부른다', () => {
  it('제한값을 ⟪화면에 들어올 때마다⟫ 다시 읽는다 — 다른 탭에서 고치고 돌아온다', () => {
    const code = src(SCREEN);
    expect(code).toContain("import { loadSystemSettings } from '../src/store/settings';");
    expect(code).toContain('setRecommendLimit(s.recommendLimit)');
    expect(code).toContain('}, [focusEpoch]);');
  });

  it('★못 읽은 회를 「제한 없음」으로 읽지 않는다★ 시작값이 `null` 이다', () => {
    expect(src(SCREEN)).toContain(
      'const [recommendLimit, setRecommendLimit] = useState<string | null>(null);',
    );
    // `null` 은 세 갈래 중 ⟪입을 다무는⟫ 쪽으로 간다(자르지 않는다).
    expect(aiPickLimitCap(null, 9).note).toBeNull();
    expect(aiPickLimitCap(null, 9).cap).toBeNull();
  });

  it('무시([아니오]) 뒤의 수를 기준으로 자른다 — 무시한 카드가 한도를 먹지 않는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const visible = items.filter((i) => !dismissed.has(i.code));');
    expect(code).toContain('const limit = aiPickLimitCap(recommendLimit, visible.length);');
    expect(code).toContain(
      'const shown = limit.cap === null ? visible : visible.slice(0, limit.cap);',
    );
  });

  it('카드와 머리줄 장수가 ★자른 뒤의 수★ 를 쓴다 — 한쪽만 바뀌면 수가 어긋난다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{shown.map((item) => {');
    expect(code).toContain('· {shown.length}종목');
    // 옛 배선이 남아 있지 않다(남으면 센 수와 그린 수가 갈린다).
    expect(code).not.toContain('{visible.map((item) => {');
    expect(code).not.toContain('{visible.length}종목');
  });

  it('빈 상태 판정은 ★자르기 전 수★ 로 한다 — 제한이 「포착 0건」으로 읽히면 안 된다', () => {
    const code = src(SCREEN);
    expect(code).toContain(') : visible.length === 0 ? (');
    // 그리고 `cap <= 0` 갈래는 애초에 자르지 않으므로 0장 화면이 생길 길이 없다.
    expect(aiPickLimitCap('0', 4).kept).toBe(4);
  });

  it('안내는 ★카드 위★ 에 서고, 비면 한 픽셀도 안 그린다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{limit.note ? (');
    expect(code).toContain('<Text style={[styles.capNote, capNoteLH]}>{limit.note}</Text>');
    const notePos = code.indexOf('{limit.note ? (');
    const cardPos = code.indexOf('{shown.map((item) => {');
    expect(notePos).toBeGreaterThan(-1);
    expect(notePos).toBeLessThan(cardPos);
  });

  it('그 줄의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'const capNoteLH = { lineHeight: scaledLineHeight(AI_PICKS_CAP_NOTE_LINE_HEIGHTS.capNote, fontScale) };',
    );
    const calls = (code.match(/AI_PICKS_CAP_NOTE_LINE_HEIGHTS\.capNote(?![A-Za-z0-9_])/g) ?? [])
      .length;
    expect(calls).toBe(1);
  });

  it('줄 높이를 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('\n  capNote: {');
    expect(at).toBeGreaterThan(-1);
    const end = code.indexOf('},', at);
    expect(code.slice(at, end).includes('lineHeight')).toBe(false);
  });

  it('실자금이 걸리는 등록 배선은 한 글자도 안 바뀌었다', () => {
    const code = src(SCREEN);
    expect(code).toContain('consent_accepted: true');
    expect(code).toContain('if (!consent) {');
  });
});

describe('줄 높이 — 큰글씨 고객 화면에서 붙는다', () => {
  it('기준값이 한 곳에만 적혀 있다', () => {
    expect(AI_PICKS_CAP_NOTE_LINE_HEIGHTS).toEqual({ capNote: 18 });
  });

  it('배율 1 에서는 한글 줄상자보다 넉넉하고, 145% 에서는 좁아진다(잘림 아니라 붙음)', () => {
    const base = AI_PICKS_CAP_NOTE_LINE_HEIGHTS.capNote;
    const fs = 12; // FontSize.sm
    expect(base / fs).toBeGreaterThanOrEqual(1.3);
    const ratio = base / (fs * 1.45);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.3);
    expect(ratio).toBeCloseTo(1.034, 2);
  });

  it('배율만큼 키우면 줄상자를 되찾고, 배율 1 고객은 0픽셀이다', () => {
    const base = AI_PICKS_CAP_NOTE_LINE_HEIGHTS.capNote;
    expect(scaledLineHeight(base, 1.45) / (12 * 1.45)).toBeGreaterThanOrEqual(1.3);
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, undefined)).toBe(base);
  });

  it('어느 갈래든 336px 한 줄(약 28자)을 넘어 여러 줄이 된다', () => {
    const notes = [
      aiPickLimitCap('5', 12).note!,
      aiPickLimitCap('0', 9).note!,
      aiPickLimitCap('2.7', 2).note!,
    ];
    for (const note of notes) {
      expect(note.length, note).toBeGreaterThan(28);
    }
  });
});
