/*
  조건식 «저장·삭제·복제» 가 실패했을 때 화면이 무엇을 말해야 하는가 — 한 곳에서 정한다.

  ★왜 뽑아냈나(2026-09-07)★ PC 조건검색 좌열의 세 갈래(`handleSave`·`handleDelete`·
  `handleClonePreset`)는 실패를 `toastError` **하나로만** 알렸다. 토스트는 몇 초 뒤
  사라지는데 화면은 그대로 서 있다 — 그래서 실패한 뒤의 화면이 성공한 뒤의 화면과
  구분되지 않았다. 가장 나쁜 갈래가 «수정 저장» 이다:

    · 고객이 저장된 조건식을 [편집] 으로 불러와 규칙을 고친다.
    · [수정 저장] 이 실패한다. 토스트가 뜨고 몇 초 뒤 사라진다.
    · 빌더에는 **고친 규칙**이 그대로 있고 「✏️ 편집 중 (#id)」 도 그대로다.
    · 그런데 아래 목록 카드에는 **옛 규칙**이 들어 있다. 그 카드의 [▶ 실행] 은
      `condition_id` 를 보내므로 서버에 저장된 **옛 규칙**으로 훑는다.
    → 고객은 고친 조건으로 훑었다고 믿고 그 결과 종목을 예약매매로 등록한다(§178).

  실패를 사라지지 않는 자리에 남기고, **실패한 뒤 서버에 남아 있는 상태**를 같이
  적는다. 「무엇이 실패했다」만으로는 다음에 무엇을 눌러야 하는지 갈리지 않는다.
  스캔 결과칸에 같은 일을 한 것이 `conditionScanFailure.ts` 다 — 같은 규칙이다.
*/

/** 실패한 동작. `create`(새로 저장)와 `update`(수정 저장)는 뒷일이 다르다. */
export type ConditionEditAction = 'create' | 'update' | 'delete' | 'clone'

export interface ConditionEditFailure {
  action: ConditionEditAction
  /** 서버가 준 사유. 우리 문장으로 덮지 않는다(§178). */
  reason: string
  /** 대상 이름. 없으면 문장에서 이름을 빼고 적는다 — 지어내지 않는다. */
  name?: string
  /** 수정 저장이 실패한 조건식 id. 목록 카드에 「아직 옛 규칙」을 다는 데 쓴다. */
  conditionId?: number
}

const TITLE: Record<ConditionEditAction, string> = {
  create: '조건식을 저장하지 못했습니다',
  update: '수정한 내용을 저장하지 못했습니다',
  delete: '조건식을 삭제하지 못했습니다',
  clone: '프리셋을 복제하지 못했습니다',
}

export function editFailureTitle(action: ConditionEditAction): string {
  return TITLE[action]
}

/**
 * 실패한 «뒤» 서버에 남아 있는 상태.
 *
 * 이름은 고객이 지은 값이라 조사(은/는·이/가)를 붙이면 받침에 따라 틀린다 —
 * 줄표로 끊어 조사를 쓰지 않는다.
 */
export function editFailureConsequence(f: ConditionEditFailure): string {
  const named = f.name?.trim()
  switch (f.action) {
    case 'create':
      return '이 조건식은 저장되지 않았습니다 — 아래 「저장된 조건식」 목록에 없습니다.'
        + ' 위 [▶ 실행] 은 저장 없이 지금 빌더의 규칙으로 한 번 훑습니다.'
    case 'update':
      return (named ? `「${named}」 — 목록에는 아직 고치기 전 규칙이 들어 있습니다.` : '목록에는 아직 고치기 전 규칙이 들어 있습니다.')
        + ' 그 카드의 [▶ 실행] 은 옛 규칙으로 훑습니다.'
        + ' 위 [▶ 실행] 은 지금 고친 규칙으로 훑지만, 그래도 저장은 되지 않습니다.'
    case 'delete':
      return (named ? `「${named}」 — 아직 목록에 남아 있습니다.` : '그 조건식은 아직 목록에 남아 있습니다.')
        + ' 예약매매·조건검색에서 그대로 쓰입니다.'
    case 'clone':
      return '복제본이 만들어지지 않았습니다 — 목록에 새 조건식이 생기지 않았습니다.'
        + ' 프리셋 원본은 그대로입니다.'
  }
}

/** [다시 …] 버튼 글자. 무엇을 다시 하는지가 버튼에 적혀야 잘못 누르지 않는다. */
export const EDIT_RETRY_LABEL: Record<ConditionEditAction, string> = {
  create: '다시 저장',
  update: '다시 저장',
  delete: '다시 삭제',
  clone: '다시 복제',
}

export function editRetryLabel(action: ConditionEditAction): string {
  return EDIT_RETRY_LABEL[action]
}

/** 좌열에서 이 실패 블록이 설 자리. */
export type ConditionEditSlot = 'builder' | 'saved' | 'presets'

/**
 * 실패 블록을 어디에 그릴 것인가.
 *
 * 좌열은 세로로 길고 스크롤된다(`overflow-y-auto`) — 실패를 한 곳에 몰아 두면
 * **실패한 버튼이 화면 밖**에 있을 때 아무 데도 안 보인다. 실패가 난 자리 옆에
 * 남긴다: 저장은 빌더 안, 삭제는 「저장된 조건식」 위, 복제는 「프리셋」 위.
 */
export function editFailureSlot(action: ConditionEditAction): ConditionEditSlot {
  if (action === 'create' || action === 'update') return 'builder'
  return action === 'delete' ? 'saved' : 'presets'
}

/**
 * 목록 카드에 「아직 옛 규칙」 배지를 달아야 하는가.
 *
 * 수정 저장이 실패한 **그 조건식**에만 단다. 빌더의 실패 블록과 목록 카드가 서로
 * 멀리 떨어져 있어도, 어느 카드가 옛 규칙인지 카드 자체가 말해야 한다.
 */
export function isStaleAfterFailedUpdate(
  f: ConditionEditFailure | null,
  conditionId: number,
): boolean {
  return !!f && f.action === 'update' && f.conditionId === conditionId
}
