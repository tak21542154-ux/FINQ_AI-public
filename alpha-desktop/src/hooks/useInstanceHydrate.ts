// 인스턴스 백엔드 동기화 훅 (v9 — 2026-05-10)
//
// 트레이딩 화면 마운트 시 백엔드의 /api/instances 를 호출해서
// 로컬 store 의 인스턴스에 backendId / status / asset 을 채워넣음.
// (instance_sync WS 메시지가 backendId 매칭으로만 동작하기 때문에 필수)

import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import { listInstances, getAuthToken, getCryptoBalance } from '../api/backend'
import {
  BOOT_STEP_AUTO_START, BOOT_STEP_HYDRATE, autoStartStep, claimBootHydrateOnce,
  hydrateFailMessage, hydrateOkMessage, publishBootStep,
} from '../lib/bootProgressBus'
import {
  hydrateRecoveredMessage, hydrateRetryDelayMs, hydrateRetryMessage,
} from '../lib/hydrateRetryPlan'
import { registerBootStepRetry } from '../lib/bootStepRetry'
import { refreshCoinBalances } from '../lib/refreshCoinBalances'
import { mergeInstanceRows } from '../lib/mergeInstanceRows'

export function useInstanceHydrate() {
  const setInstances = useAppStore((s) => s.setInstances)
  const recompute = useAppStore((s) => s.recomputeDashboard)
  // 재시도를 다 쓰고도 못 읽었으면 **사유를 남긴다**(2026-09-17 · BACKLOG ˢʳˢ-c¹).
  //   종전에는 부팅 토스트에만 싣고 흘렸다 — 토스트는 곧 사라지는데, 계좌 상태를
  //   모른다는 사실은 그 뒤로도 계속 참이다. 전략별 [재개] 가 「지금 계좌를 읽지
  //   못했다」고 말하려면 클릭 시점에 물어볼 데가 있어야 한다.
  const setInstancesLoadError = useAppStore((s) => s.setInstancesLoadError)

  useEffect(() => {
    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    // 자동 재시도를 다 쓰고도 실패했을 때 고객이 직접 누를 자리(조각 ㋖).
    let offManualRetry: (() => void) | undefined

    // 인증 미시도 — 가짜 데이터 주입 없음(정직 원칙). 빈 상태/로컬 상태 그대로.
    if (!getAuthToken()) {
      recompute?.()
      return
    }

    // 부팅 토스트의 '📥 인스턴스 동기화' 단계 — 첫 동기화 한 번만 올린다(조각 ㋏⁵).
    // 결과는 `cancelled` 와 무관하게 올린다. 화면을 떠났다고 `pending` 을 남겨 두면
    // 토스트가 '진행중' 인 채로 영영 안 사라진다.
    const reportBoot = claimBootHydrateOnce()
    if (reportBoot) publishBootStep(BOOT_STEP_HYDRATE, 'pending', '인스턴스 목록 동기화 중...')

    // 실패하면 **다시 부른다**(조각 ㋕‴). 예전에는 한 번 실패하면 목록이 빈 채로 굳었고,
    // 화면은 그것을 「등록된 인스턴스가 없습니다」로 보여 줬다 — 계좌가 사라진 것처럼.
    const run = (attempt: number) => {
      listInstances()
        .then((rows) => {
          // 목록을 못 받은 것은 '인스턴스 0개' 가 아니다 — 실패로 다뤄 재시도로 보낸다.
          if (!rows) throw new Error('서버가 목록을 주지 않았습니다')
          // 살아났으면 [다시 시도] 는 치운다 — 다시 부를 이유가 없다.
          offManualRetry?.()
          offManualRetry = undefined
          if (reportBoot) {
            publishBootStep(
              BOOT_STEP_HYDRATE, 'ok',
              attempt > 1 ? hydrateRecoveredMessage(rows.length, attempt) : hydrateOkMessage(rows.length),
            )
            // 자동 시작은 백엔드(`auto_start_runner`)가 한다 — 여기서는 **관측만** 한다.
            const auto = autoStartStep(rows)
            publishBootStep(BOOT_STEP_AUTO_START, auto.status, auto.message)
          }
          if (cancelled) return
          // ★합치는 규약은 `mergeInstanceRows` 한 벌이다★ (2026-09-17 · ˢʳˢ-c¹ᵃ)
          //   종전에는 이 자리에 인라인이라 **부를 자리가 마운트 한 번뿐**이었다. 그래서
          //   목록을 읽다 실패하면 고객이 다시 읽을 길이 앱 재시작뿐이었다. 지금은 재개
          //   경고도 같은 것을 불러 그 자리에서 다시 읽는다(`reloadInstances`).
          setInstances(mergeInstanceRows(rows, useAppStore.getState().instances))
          recompute?.()

          // #20: 코인 인스턴스는 instance_sync(브릿지/주식 폴링)가 totalAsset 을 안 채워
          //   '보유자산 0' 으로 보였다. crypto-balance(예수금+코인평가=total_eval_krw)로 보정.
          //   미연결/실패는 0 유지(정직 원칙 — 가짜 잔고 금지).
          const token2 = getAuthToken()
          if (token2) {
            //   ★글로벌 거래소도 여기서 묻는다★ (2026-09-05 조각 ㋿¹⁹⁰ — BACKLOG 의 ㋿¹⁷³″)
            //   종전 조건은 `m.assetClass === 'crypto'` 였다. 그래서 바이낸스·바이비트·
            //   OKX·탭비트(`futures`)·바이낸스현물·코인베이스·크라켄·쿠코인(`spot`) 계좌는
            //   **앱을 켠 직후 잔고를 아예 안 물었고**, 남은 경로인 백엔드 동기화 스냅샷은
            //   `running`·`paused` 인스턴스만 대상이라(`instance_sync_engine`) 중지된 계좌는
            //   평가금액이 영영 오지 않았다.
            //   ★절차를 여기 적지 않는다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ¹)
            //   종전에는 「대상을 고르고 · 돌며 묻고 · 얹고 · 시각을 찍는」 네 걸음이 이
            //   파일에 인라인이었다. 그래서 **세 번째로 부를 자리가 없었고**, 탭줄이
            //   「값이 늙었다」고 말하면서도 그 자리에서 다시 묻지 못했다. 이제 그 절차는
            //   `refreshCoinBalances` 한 벌이고 탭줄의 [다시 읽기] 도 **같은 것**을 부른다.
            //   대상·해석·얹기·「읽었다」의 기준은 전부 종전 함수 그대로다.
            refreshCoinBalances({
              getInstances: () => useAppStore.getState().instances,
              setInstances,
              markCoinBalanceRead: useAppStore.getState().markCoinBalanceRead,
              fetchBalance: getCryptoBalance,
              now: () => Date.now(),
              // 언마운트된 화면이 스토어를 갈지 않는다(종전 `cancelled` 검사 그대로).
              shouldApply: () => !cancelled,
            }).then((r) => {
              if (r.applied) recompute?.()
            }).catch(() => { /* 미연결/실패 — 0 유지 */ })
          }
        })
        .catch((err) => {
          // 백엔드 미가동 — Mock 주입 없이 로컬 상태 그대로 유지 (정직 원칙).
          // 사유는 부팅 토스트에 남긴다(fail 이라 저절로 사라지지 않는다).
          const delay = cancelled ? null : hydrateRetryDelayMs(attempt, err)
          if (delay == null) {
            if (reportBoot) publishBootStep(BOOT_STEP_HYDRATE, 'fail', hydrateFailMessage(err))
            // ★화면을 떠나서 끝난 것은 실패가 아니다★ `cancelled` 면 위에서 `delay` 를
            //   강제로 null 로 만들어 이 갈래로 들어온다 — 그때 사유를 남기면 로그아웃
            //   뒤에도 「읽지 못했다」가 붙어 있는다.
            if (!cancelled) setInstancesLoadError(hydrateFailMessage(err))
            // 여기서 끝내면 고객이 다시 부를 길이 앱 재시작뿐이다(조각 ㋖ 의 실측:
            // `App.tsx` 가 매매 화면을 조건부 렌더해서 로그아웃 말고는 재마운트가 없다).
            // 토스트의 실패 줄에 [다시 시도] 를 붙여 준다 — 누르면 처음부터 다시 센다.
            if (reportBoot && !cancelled) {
              offManualRetry?.()
              offManualRetry = registerBootStepRetry(BOOT_STEP_HYDRATE, () => {
                if (cancelled) return
                publishBootStep(BOOT_STEP_HYDRATE, 'pending', '인스턴스 목록 동기화 중...')
                run(1)
              })
            }
            return
          }
          // 아직 재시도가 남았으면 'fail' 로 닫지 않는다 — 되살아날 자리를 실패로 적으면
          // 고객이 앱을 닫는다. 사유와 남은 횟수를 그대로 적고 기다린다.
          if (reportBoot) publishBootStep(BOOT_STEP_HYDRATE, 'pending', hydrateRetryMessage(err, attempt, delay))
          retryTimer = setTimeout(() => { if (!cancelled) run(attempt + 1) }, delay)
        })
    }
    run(1)

    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
      // 화면을 떠났으면 버튼도 치운다 — 죽은 클로저를 부르는 버튼은 남기지 않는다.
      // 내가 등록한 것만 지운다(`registerBootStepRetry` 가 그렇게 되돌려 준다).
      offManualRetry?.()
    }
  }, [setInstances, recompute, setInstancesLoadError])
}
