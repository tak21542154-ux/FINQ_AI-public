// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  INFO_TAB_LABEL, CONDITION_SEARCH_SCREEN_TITLE, CONDITION_SEARCH_ROUTE,
  CONDITION_SEARCH_WHERE, CONDITION_SEARCH_ACTION_LABEL, retargetCondsHint,
} from './conditionSearchGuide';

const src = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf-8');
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('★전제 자체★ 「조건검색」 은 탭이 아니라 「정보」 탭 안의 줄이다', () => {
  it('하단 탭줄에 「조건검색」 이라는 탭이 없다 — 탭은 다섯이다', () => {
    const l = code('app/(tabs)/_layout.tsx');
    expect(l).not.toContain(CONDITION_SEARCH_SCREEN_TITLE);
    // 「정보」 탭은 실재하고, 그 글자를 이 상수로 그린다(손으로 적은 사본 0건).
    expect(l).toContain('title: INFO_TAB_LABEL');
    expect(l).not.toContain("title: '정보'");
  });

  it('「정보」 탭이 그 줄을 상수로 그리고, 상수가 짚는 경로로 보낸다', () => {
    const i = code('app/(tabs)/info.tsx');
    expect(i).toContain('{CONDITION_SEARCH_SCREEN_TITLE}');
    expect(i).toContain('router.push(CONDITION_SEARCH_ROUTE');
    // 손으로 적은 사본이 남아 있으면 한쪽이 낡는다.
    expect(i).not.toContain("'/condition-search'");
  });

  it('그 화면의 머리글도 같은 상수다', () => {
    expect(code('app/condition-search.tsx')).toContain('title: CONDITION_SEARCH_SCREEN_TITLE');
  });

  it('상수가 짚는 경로에 실제 화면 파일이 있고, 거기서 조건식을 만든다', () => {
    expect(CONDITION_SEARCH_ROUTE).toBe('/condition-search');
    expect(() => src('app/condition-search.tsx')).not.toThrow();
    // 그 화면이 정말 «만드는» 자리다(조건식 편집기를 연다).
    expect(src('app/condition-search.tsx')).toContain('ConditionEditorModal');
  });
});

describe('★이 조각의 알맹이★ 안내가 «어느 탭» 까지 짚고, 그 자리에서 곧장 보낸다', () => {
  it('고를 조건식이 0개 — 없는 자리를 안 짚고, 누를 자리를 준다', () => {
    const h = retargetCondsHint(0, '');
    expect(h).not.toBeNull();
    expect(h!.text).not.toContain('조건검색 화면에서');
    expect(h!.text).toContain(CONDITION_SEARCH_ACTION_LABEL);
    expect(h!.text).toContain(CONDITION_SEARCH_WHERE);
    expect(h!.action).toEqual({
      label: CONDITION_SEARCH_ACTION_LABEL,
      route: CONDITION_SEARCH_ROUTE,
    });
  });

  it('자리 이름은 실재하는 글자를 엮어 만든다 — 탭 한 걸음을 빼먹지 않는다', () => {
    expect(CONDITION_SEARCH_WHERE).toContain(INFO_TAB_LABEL);
    expect(CONDITION_SEARCH_WHERE).toContain(CONDITION_SEARCH_SCREEN_TITLE);
    expect(CONDITION_SEARCH_WHERE).toContain('탭');
  });

  it('고를 것이 있는 회에는 길안내가 0줄이다 — 할 일이 없는 고객에게 안 적는다', () => {
    expect(retargetCondsHint(3, '')).toBeNull();
  });

  it('아직 안 읽은 회에는 아무 말도 안 한다(§178)', () => {
    expect(retargetCondsHint(null, '')).toBeNull();
  });

  it('못 읽은 회를 「조건식이 없다」 로 단정하지 않고, 만들러 보내지도 않는다(§178)', () => {
    const h = retargetCondsHint(0, '서버에 닿지 못했습니다');
    expect(h).not.toBeNull();
    expect(h!.text).toContain('읽지 못했습니다');
    expect(h!.text).toContain('서버에 닿지 못했습니다');
    expect(h!.text).not.toContain('저장된 조건식이 없습니다');
    expect(h!.action).toBeNull();
  });
});

describe('★예약 매매 목록이 그 한 벌을 쓴다★', () => {
  const s = code('app/(tabs)/scheduled.tsx');

  it('없는 자리(「조건검색 화면」)를 더는 안 짚는다', () => {
    expect(s).not.toContain('조건검색 화면에서');
  });

  it('사유 문장을 손으로 안 적고 상수 한 벌을 쓴다', () => {
    expect(s).toContain('retargetCondsHint(');
    expect(s).not.toContain('저장된 조건식이 없습니다');
  });

  it('그 자리에서 곧장 보내는 버튼을 그린다', () => {
    expect(s).toContain('condsHint.action');
    expect(s).toContain('router.push(condsHint.action!.route');
  });

  it('돌아오면 조건식 목록을 다시 읽는다 — 만들고 와도 칸이 비면 반쪽이다', () => {
    expect(s).toContain('useFocusEpoch');
    expect(s).toContain('condsEpoch');
  });
});
