/**
 * 상단 탭줄의 「부가서비스」 도구 탭을 **고객이 접을 수 있다** — 그 선택이 저장된다.
 *
 * ★왜 생겼나(실측 `_tabrow_shrink_measured.json` · 빌드된 실제 CSS)★
 *   상단 탭줄은 `flex-wrap` 이라 좁은 창·큰글씨에서 줄이 늘어난다.
 *   창 최소폭 1280(`electron/main.ts`) × 큰글씨 145% 에서 **네 줄 132.9px** 이고,
 *   그 창의 전체 높이는 720px 이다. 그 높이는 `shrink-0` 라 차트·호가에서 그대로 빠진다.
 *   여덟 개 도구 탭은 **새 창으로 여는 부가 기능**이라(`openToolWindow`) 매매 중에
 *   늘 필요하지 않은데도 자리를 늘 차지했고, 접을 길이 **0개**였다.
 *
 * ★기본은 펼침이다(§178)★ 기본을 접어 두면 여덟 개 도구가 말없이 사라진 것처럼 보인다.
 *   접는 것은 고객이 고르고, 고른 뒤에는 앱을 다시 켜도 남는다.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useLayoutStore } from './useLayoutStore'

const KEY = 'alpha-layout-v2'

describe('useLayoutStore — 부가서비스 도구 탭 접기', () => {
  beforeEach(() => {
    useLayoutStore.getState().resetLayout()
  })

  it('★기본은 펼침★ — 처음 켠 고객에게서 도구 탭이 사라져 있지 않다', () => {
    expect(useLayoutStore.getState().toolTabsCollapsed).toBe(false)
  })

  it('누르면 접히고 다시 누르면 펴진다', () => {
    useLayoutStore.getState().toggleToolTabs()
    expect(useLayoutStore.getState().toolTabsCollapsed).toBe(true)
    useLayoutStore.getState().toggleToolTabs()
    expect(useLayoutStore.getState().toolTabsCollapsed).toBe(false)
  })

  it('★접어 둔 선택은 저장된다★ — 앱을 다시 켤 때마다 다시 접게 하지 않는다', () => {
    useLayoutStore.getState().toggleToolTabs()
    const raw = globalThis.localStorage?.getItem(KEY)
    expect(raw, '레이아웃 저장값이 없다 — persist 가 안 걸렸다').toBeTruthy()
    expect(JSON.parse(raw as string).state.toolTabsCollapsed).toBe(true)
  })

  it('레이아웃 초기화를 누르면 펼침으로 돌아온다', () => {
    useLayoutStore.getState().toggleToolTabs()
    expect(useLayoutStore.getState().toolTabsCollapsed).toBe(true)
    useLayoutStore.getState().resetLayout()
    expect(useLayoutStore.getState().toolTabsCollapsed).toBe(false)
  })
})
