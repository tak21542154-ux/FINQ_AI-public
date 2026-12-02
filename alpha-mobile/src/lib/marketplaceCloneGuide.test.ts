// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이다.
//
// ★이 조각(ᵈʳᵛ-o¹ᵇ¹⁰)이 지키는 것★ 전략마켓에서 «내 것으로 복제» 한 고객에게
// 폰이 「전략 등록은 **시스템 탭**에서 이 설정값으로 직접 입력하세요」 라고 시켰다.
// 그 탭 맨 위의 폼은 값이 폰 저장소에만 남고 매매 엔진으로 가지 않는다
// (`systemFormScope.ts` · 그 화면 스스로도 맨 위에 그렇게 띄운다) — 즉 안내대로
// 따라간 고객은 값을 손으로 옮겨 적고 [적용] 을 누른 뒤에야 헛일임을 알게 된다.
// 같은 화면에 한 번에 넣어 주는 버튼이 이미 서 있었는데도 그랬다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MARKETPLACE_PREFILL_BUTTON_LABEL,
  MARKETPLACE_STRATEGY_CLONE_SUB,
  marketplaceStrategyClonedText,
} from './marketplacePrefill';
import {
  SCHEDULED_FORM_TITLE, SCHEDULED_NEW_ROUTE, SCHEDULED_WHERE, SYSTEM_TAB_LABEL,
} from './scheduledResumeGuide';
import { SYSTEM_FORM_NOTICE_TITLE } from './systemFormScope';

const src = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf-8');
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('복제 안내가 «죽은 폼» 을 가리키지 않는다', () => {
  it('★이 조각의 알맹이★ 두 문구 어디에도 「시스템 탭」 이 없다', () => {
    for (const t of [MARKETPLACE_STRATEGY_CLONE_SUB, marketplaceStrategyClonedText()]) {
      expect(t).not.toContain(`${SYSTEM_TAB_LABEL} 탭`);
      expect(t).not.toContain('시스템 탭');
    }
  });

  it('그 탭의 폼이 «매매에 가지 않는» 것은 여전히 참이다 — 이 조각의 전제 자체', () => {
    // 화면 스스로 맨 위에 그렇게 띄운다. 이 줄이 사라지면 전제를 다시 재야 한다.
    expect(code('app/(tabs)/system.tsx')).toContain('SYSTEM_FORM_NOTICE_TITLE');
    expect(SYSTEM_FORM_NOTICE_TITLE).toBe('이 설정은 아직 매매에 적용되지 않습니다');
  });

  it('대신 «여기서 누를 것» 을 가리킨다 — 그 버튼 글자가 화면에 실재한다', () => {
    const detail = code('app/marketplace-detail.tsx');
    expect(detail).toContain('{MARKETPLACE_PREFILL_BUTTON_LABEL}');
    for (const t of [MARKETPLACE_STRATEGY_CLONE_SUB, marketplaceStrategyClonedText()]) {
      expect(t).toContain(MARKETPLACE_PREFILL_BUTTON_LABEL);
    }
  });

  it('그 버튼이 여는 화면 이름이 실재한다 — 등록 폼 머리글과 같은 한 벌이다', () => {
    expect(marketplaceStrategyClonedText()).toContain(SCHEDULED_FORM_TITLE);
    expect(code('app/scheduled-new.tsx')).toContain('title: SCHEDULED_FORM_TITLE');
    expect(code('app/marketplace-detail.tsx')).toContain('pathname: SCHEDULED_NEW_ROUTE');
    expect(SCHEDULED_NEW_ROUTE).toBe('/scheduled-new');
  });

  it('나중에 다시 찾아올 자리는 이미 있는 한 벌을 그대로 쓴다(새 이름 0개)', () => {
    expect(marketplaceStrategyClonedText()).toContain(SCHEDULED_WHERE);
    expect(SCHEDULED_WHERE).toBe('「시스템」 탭 › 「예약 매매」');
  });

  it('자동으로 등록된다고 말하지 않는다 — 종전의 정직 안내는 그대로다', () => {
    expect(marketplaceStrategyClonedText()).toContain('자동으로 등록되지 않습니다');
    expect(marketplaceStrategyClonedText()).toContain('직접 [등록] 하세요');
    expect(MARKETPLACE_STRATEGY_CLONE_SUB).toContain('자동 등록 없음');
  });

  it('★복제 직후 알림의 버튼은 방금 받은 payload 로 연다★ state 는 아직 안 바뀌었다', () => {
    const detail = code('app/marketplace-detail.tsx');
    expect(detail).toContain('openPrefilledForm(r.payload)');
    // 인자를 안 주면 화면에 담긴 것을 쓴다(아래 카드의 버튼).
    expect(detail).toContain('openPrefilledForm()');
  });
});
