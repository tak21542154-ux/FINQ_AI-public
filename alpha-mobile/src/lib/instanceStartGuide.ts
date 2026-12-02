// 멈춰 있는 계좌를 **어디서 다시 켜는지** — 화면과 분리한 이름 한 벌.
//
// ★종전에는 두 기기 어디에도 없는 이름을 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★
// `singleResumeWhileStopped` 의 확인 대화상자는 「계좌를 다시 쓰실 생각이면 **계좌**
// **화면**에서 [시작] 을 먼저 눌러 주세요」 라고 적었다. 폰 하단 탭은 「홈 · 시스템 ·
// 계좌 · 정보 · 시세」 라 「계좌」 라는 글자는 있지만, **그 탭은 잔고·보유 화면이고**
// [시작] 버튼이 한 개도 없다(`app/(tabs)/account.tsx`). 계좌를 켜는 버튼을 그리는
// 것은 「인스턴스」 화면 하나뿐이다(`app/(tabs)/instances.tsx` 의 `중지/시작`).
// 게다가 그 화면은 **탭이 아니라**(`_layout.tsx` 에서 `href: null`) 「시스템」 탭의
// 카드로 들어간다 — 즉 시킨 대로 「계좌」 탭에 가면 켤 자리가 없다.
//
// ★PC 에도 없는 이름이었다★ 이 문구는 PC 와 한 벌인데(`alpha-desktop/src/lib/
// singleResumeWhileStopped.ts` 가 같은 글자를 냈다) PC 상단 탭줄에도 「계좌 화면」 이
// 없다. 한쪽만 보는 회차는 못 찾는 꼴이다 —
// ★`ᵈʳᵛ-o¹ᵃ`(「등급 비교」)·`ᵈʳᵛ-o¹ᵇ²`(「전략 화면」)와 똑같다. 이 부류는 세 번째다★
//
// ★기기마다 실재하는 자리를 짚는다★ 두 기기의 화면 구성이 달라 PC 는
// 「통합 대시보드」 탭 계좌 표, 폰은 「시스템」 탭 › 「인스턴스」 다 —
// 한 글자를 양쪽에 박으면 한쪽에서 다시 «없는 이름» 이 된다
// (`scheduledResumeGuide` 가 버튼 이름을 일부러 안 적은 것과 같은 이유다).

// ★탭 이름은 여기서 «짓지» 않는다 — `scheduledResumeGuide` 한 벌을 가져다 쓴다★
//   종전에는 이 파일이 `SYSTEM_TAB_LABEL = '시스템'` 을 **따로 한 벌 더** 들고 있었다.
//   그런데 탭줄(`app/(tabs)/_layout.tsx`)이 그리는 것은 `scheduledResumeGuide` 쪽 한 벌이라,
//   탭 글자를 고치면 **탭줄만 바뀌고 아래 길안내들은 옛 글자를 그대로 가리켰다** —
//   이 파일이 잡으려던 바로 그 결함(«없는 이름을 짚는 안내»)을 이 파일이 되부를 참이었다.
import { SYSTEM_TAB_LABEL } from './scheduledResumeGuide';

/** 하단 탭 「시스템」 에 **그려지는 글자**(`app/(tabs)/_layout.tsx` 의 `title`). */
export { SYSTEM_TAB_LABEL };

/**
 * 계좌(인스턴스) 목록 화면이 **그리는 이름** — 화면 머리글과 「시스템」 탭 카드 제목.
 * 두 자리가 이 상수를 가져다 그리므로 이름을 고치면 안내도 같이 따라온다.
 */
export const INSTANCES_SCREEN_TITLE = '인스턴스';

/** 그 화면의 시작 버튼에 **그려지는 글자**(`app/(tabs)/instances.tsx`). */
export const INSTANCE_START_BUTTON_LABEL = '시작';

/**
 * 계좌를 **새로 만드는** 카드에 그려지는 글자(「시스템」 탭 격자 ·
 * `app/(tabs)/system.tsx` 가 `/instance-add` 로 보내는 그 칸).
 */
export const INSTANCE_ADD_CARD_TITLE = '새 인스턴스';

/** 계좌 목록이 서 있는 자리 — 상태를 «확인하러» 갈 곳. */
export const INSTANCE_LIST_WHERE = `「${SYSTEM_TAB_LABEL}」 탭 › 「${INSTANCES_SCREEN_TITLE}」`;

/** 멈춘 계좌를 «켜러» 갈 곳 — 위 자리의 그 버튼까지 짚는다. */
export const INSTANCE_START_WHERE = `${INSTANCE_LIST_WHERE} 에서 [${INSTANCE_START_BUTTON_LABEL}]`;

/**
 * 계좌를 «만들러» 갈 곳 — 목록이 아니라 **추가 카드**를 짚는다.
 *
 * ★목록과 갈라 둔다★ 「사유를 확인하라」는 `INSTANCE_LIST_WHERE`(목록)이고
 * 「계좌를 만들라」는 여기다. 없는 계좌를 목록에서 찾으라고 하면 빈 화면만 본다.
 */
export const INSTANCE_ADD_WHERE = `「${SYSTEM_TAB_LABEL}」 탭 › 「${INSTANCE_ADD_CARD_TITLE}」`;
