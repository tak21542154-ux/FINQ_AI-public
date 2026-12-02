/**
 * instanceListEmptyState — 웹 왼쪽 기둥(220px) 「계좌 목록」의 ★빈 자리★ 가 무슨 말을
 * 할지 정하는 한 벌 (순수 · 웹)
 *
 * ★종전 결함 — 2026-10-17 에 소스로 셌다(§178 · 추측 0건)★
 *  ⑴ `MultiInstancePanel.tsx` 의 그 자리는 `{instances.map(...)}` ★하나★ 였다 —
 *    0건 갈래가 ⟪0줄⟫ 이다. 즉 계좌가 한 건도 없는 고객이 처음 보는 화면은
 *    ★아무 글자도 없는 빈 기둥★ 이었다(무엇이 없는지도, 어디서 만드는지도 0글자).
 *  ⑵ ★그보다 나쁜 갈래가 있었다★ 그 목록의 씨앗값은 `[]` 이고 `setInstances` 는
 *    ⟪조회에 성공했을 때만⟫ 불린다(`/api/instances` 가 401 이거나 네트워크가
 *    끊긴 회에는 `catch` 가 ⟪빈 목록 유지⟫ 다). ⇒ ⟪미로그인·불러오는 중·못 받은⟫
 *    회와 ⟪정말 0건⟫ 인 회가 화면에서 ★똑같이 생겼다★.
 *  ⑶ 그 기둥 밑에는 [새 인스턴스 추가] 단추가 ⟪조건 없이⟫ 서 있었다 — 계좌를 걸어
 *    둔 고객이 못 읽은 회에 그 빈 기둥을 보면 ⟪지워졌다⟫ 로 읽고 ★또 등록하러 간다★.
 *    PC 가 같은 피해를 겪고 고친 자리가 `alpha-desktop/src/lib/instanceListEmptyState.ts`
 *    이고, 그 파일 머리말이 ⟪'지워졌다 → 또 등록하러 갔다'⟫ 를 적어 두었다.
 *
 * ★이 한 벌이 하는 일★ 네 갈래를 가르고(미로그인 · 불러오는 중 · 못 받음 · 정말 0건),
 *  ⟪정말 0건⟫ 인 회에만 ★어디서 만드는지★ 를 짚는다.
 *
 * ★새 어휘를 0개 지었다★
 *  · ⟪정말 0건⟫ 의 머리줄은 폰 `noInstanceAlert().title` 과 ★한 글자도 같다★
 *    (`alpha-mobile/src/lib/noInstanceNotice.ts` — '등록된 계좌가 없습니다').
 *  · 짚는 자리·꼬리말은 ⟪이 앱의 `instanceAddGuide` 한 벌⟫ 을 ★그대로 다시 쓴다★ —
 *    같은 사실(웹에는 계좌를 만드는 길이 0건이다)을 두 자리가 다른 말로 하면
 *    고객이 두 문제로 읽는다. 그 한 벌이 PC·폰 소스를 읽는 계약시험으로 묶여 있어,
 *    두 기기의 그 자리 이름이 바뀌는 날 이 빈 자리도 같이 빨강이 된다.
 *  · ⟪미로그인·불러오는 중·못 받음⟫ 은 이 앱이 ★같은 세 갈래에 이미 쓰는 글자꼴⟫
 *    (`scheduledStrategyList.ts` 의 `STRATEGY_NOTE_*`)을 ⟪계좌⟫ 로 옮긴 것이다.
 *
 * ★플래그보다 데이터가 우선★ 줄이 하나라도 있으면 `loading`·`failed` 가 참이어도
 *  «있음»(`ready`)이다 — 다른 경로로 목록을 채우는 코드가 생겨도 ★실재하는 계좌를
 *  빈 자리로 덮지 않는다★(PC 한 벌과 같은 규칙).
 */
import { instanceAddGuide, type InstanceAddGuideStep } from "./instanceAddGuide.ts";

/** 미로그인 회 — ⟪0건⟫ 이라 단정하지 않는다. */
export const INSTANCE_LIST_NOTE_ANONYMOUS =
  "로그인하면 내 계좌가 여기 보입니다.";

/** 받아 오는 중. */
export const INSTANCE_LIST_NOTE_LOADING = "계좌 목록을 불러오는 중…";

/** 못 받아 온 회 — ⟪0건⟫ 과 ★구분해서★ 적는다(모르는 것을 0 이라 하지 않는다). */
export const INSTANCE_LIST_NOTE_FAILED =
  "계좌 목록을 불러오지 못했습니다 — 잠시 후 다시 시도해주세요.";

/**
 * 정말 0건인 회의 머리줄. 폰 `noInstanceAlert().title` 과 같은 글자다.
 *
 * ★PC 의 '등록된 포트폴리오가 없습니다. 우측 상단에서 추가하세요.' 를 베끼지 않는다★
 *  웹에는 ⟪추가하는 자리⟫ 가 없다 — 그 문장을 그대로 쓰면 ⟪여기서 추가하라⟫ 는
 *  거짓이 된다(§178). 어디서 하는지는 아래 `steps` 가 짚는다.
 */
export const INSTANCE_LIST_NOTE_EMPTY = "등록된 계좌가 없습니다";

export type InstanceListEmptyKind =
  /** 그릴 줄이 있다 — 빈 자리를 렌더하지 않는다. */
  | "ready"
  /** 로그인하지 않았다 — 없는 것인지 모른다. */
  | "anonymous"
  /** 아직 받아 오는 중이다 — 없는 것인지 모른다. */
  | "loading"
  /** 못 받았다 — 없는 것인지 모른다. */
  | "failed"
  /** 읽었고 정말로 하나도 없다. */
  | "empty";

export interface InstanceListEmptyView {
  kind: InstanceListEmptyKind;
  /** 빈 자리에 찍을 머리줄. `ready` 면 빈 글자(렌더하지 않는다). */
  text: string;
  /** 어디서 계좌를 만드는가 — ⟪정말 0건⟫ 인 회에만 길이가 있다. */
  steps: InstanceAddGuideStep[];
  /** 만든 뒤 이 화면에서 무엇이 일어나는가 — ⟪정말 0건⟫ 인 회에만 글자가 있다. */
  note: string;
  /**
   * 기둥 밑 [새 인스턴스 추가] 단추를 내는가.
   *
   * ★못 읽은 회에는 내지 않는다★ 위 머리말 ⑶ 의 그 피해(⟪지워졌다⟫ 로 읽고 또
   *  등록하러 간다)를 그 단추가 ★직접 유도한다★. 못 읽는 동안 고객이 할 일은
   *  ⟪더하는 것⟫ 이 아니라 ⟪로그인·연결을 확인하는 것⟫ 이다(PC 한 벌의 `showAdd`
   *  와 같은 판정이다).
   */
  showAddButton: boolean;
}

export interface InstanceListEmptyInput {
  /** 지금 그릴 줄 수. */
  count: number;
  /** 로그인 토큰을 쥐고 있는가. */
  loggedIn: boolean;
  /** `GET /api/instances` 의 답을 아직 기다리는가. */
  loading: boolean;
  /** 그 답을 못 받았는가(HTTP 실패 · 네트워크 끊김 · 배열이 아닌 본문). */
  failed: boolean;
}

export function instanceListEmptyView(
  input: InstanceListEmptyInput,
): InstanceListEmptyView {
  const blank = (kind: InstanceListEmptyKind, text: string): InstanceListEmptyView => ({
    kind,
    text,
    steps: [],
    note: "",
    showAddButton: false,
  });

  // ★데이터가 플래그보다 먼저다★ 줄이 있으면 빈 자리를 그리지 않는다.
  if ((input.count ?? 0) > 0) {
    return { kind: "ready", text: "", steps: [], note: "", showAddButton: true };
  }
  if (!input.loggedIn) return blank("anonymous", INSTANCE_LIST_NOTE_ANONYMOUS);
  if (input.loading) return blank("loading", INSTANCE_LIST_NOTE_LOADING);
  if (input.failed) return blank("failed", INSTANCE_LIST_NOTE_FAILED);

  // ⟪읽었고 정말 0건⟫ — 이 회에만 ⟪어디서 만드는지⟫ 를 짚는다.
  const guide = instanceAddGuide();
  return {
    kind: "empty",
    text: INSTANCE_LIST_NOTE_EMPTY,
    steps: guide.steps,
    note: guide.note,
    showAddButton: true,
  };
}
