/**
 * coinBalanceStorePatch — `crypto-balance` 조회 결과를 **스토어 인스턴스에 얹는 규칙 한 벌**.
 *
 * 왜 있나(2026-09-07 조각 ⓒ-2‴, BACKLOG 「실계좌 매매 최종 검증」 — 소스 실측):
 * - 직전 조각 ⓒ-2″(`5f3dfe7ff`)가 탭줄 「전체」 옆에 「이 합에 지금 값이 아닌 계좌가
 *   섞였다」는 `⚠` 를 달았다. 그 근거(`coinConnected`·`coinBalanceReason`)를 채우는
 *   곳은 `useInstanceHydrate` **하나**였고, 그것은 매매 화면을 마운트할 때 한 번 돈다.
 * - 그런데 통합 대시보드는 같은 라우트를 **30초마다** 다시 묻고(`liveBalances`), 그
 *   결과를 자기 컴포넌트 state 에만 담았다. 그래서 앱을 켠 «뒤» 거래소 키가 끊기면
 *   대시보드 표·KPI 는 곧 사실대로 말하는데, 바로 위 탭줄은 다음 하이드레이트
 *   (=앱 재시작/재마운트)까지 옛 합계를 아무 말 없이 그대로 보여 줬다(§178).
 * - 반대 방향도 같다. 키를 다시 걸어 조회가 살아나도 탭줄의 `⚠` 는 안 사라졌다.
 *
 * ★판정을 두 벌로 만들지 않는다★ 이 파일이 하는 일은 하이드레이트가 **이미 쓰고 있던
 * 규칙을 그대로 옮겨 담은 것**뿐이다(값을 받았으면 `coinConnected`, 못 받았으면 사유).
 * 두 호출부가 각자 적으면 그때부터 화면마다 갈린다 — 바로 그것이 이 자리의 병이었다.
 *
 * ★값을 받았는가 = `total_eval_krw` 가 왔는가★ 백엔드는 실패를 `_empty(reason)` 으로
 * 주고 그때 `total_eval_krw` 는 `null` 이다(`app/api/routes/instances.py`). 그래서
 * **0원도 읽은 값**이다 — 빈 계좌를 「아직 못 받음」으로 뭉개지 않는다.
 *
 * ★실패는 금액을 건드리지 않는다★ 마지막으로 실제 받았던 값은 남긴다(빼면 총자산이
 * 실제보다 작아 보인다). 대신 사유가 실려 탭줄·표가 「지금 값이 아니다」라고 말한다.
 */

/** 한 인스턴스의 조회 결과. `total` 이 있으면 거래소를 실제로 읽은 것이다(0원 포함). */
export interface CoinBalanceOutcome {
  /** 스토어 인스턴스 id(백엔드 id 아님 — 스토어가 키로 쓰는 그 값). */
  id: string
  /** `total_eval_krw`. 못 읽었으면 `null`. */
  total: number | null
  /**
   * 서버가 200 으로 준 사유 원문(`no_keys` / `mock_adapter` / `error: …`).
   * 호출 자체가 던진 회차는 사유를 못 받은 것이므로 `null` 이다 — 지어내지 않는다.
   */
  reason: string | null
}

/** 이 함수가 건드리는 칸만. 스토어 타입 전체를 끌어오지 않는다(테스트가 가벼워진다). */
interface CoinBalanceFields {
  id: string
  totalAsset?: number
  coinConnected?: boolean
  coinBalanceReason?: string | null
}

/**
 * 조회 결과를 인스턴스 목록에 얹는다.
 *
 * ★바뀐 것이 없으면 **같은 배열 참조**를 돌려준다★ 부르는 쪽은 그때 `setInstances` 를
 * 아예 건너뛴다. 이 경로는 30초마다 도는 폴링이라, 안 바뀐 회차까지 스토어를 갈면
 * 매매 화면 전체가 30초마다 다시 그려진다(저사양 PC 에서 그대로 체감된다).
 */
export function applyCoinBalanceOutcomes<T extends CoinBalanceFields>(
  instances: T[],
  outcomes: CoinBalanceOutcome[],
): T[] {
  if (outcomes.length === 0) return instances
  let changed = false
  const next = instances.map((inst) => {
    const u = outcomes.find((o) => o.id === inst.id)
    if (!u) return inst
    if (u.total != null) {
      if (
        inst.totalAsset === u.total
        && inst.coinConnected === true
        && (inst.coinBalanceReason ?? null) === null
      ) return inst
      changed = true
      return { ...inst, totalAsset: u.total, coinConnected: true, coinBalanceReason: null }
    }
    const reason = u.reason ?? null
    if (inst.coinConnected === false && (inst.coinBalanceReason ?? null) === reason) return inst
    changed = true
    return { ...inst, coinConnected: false, coinBalanceReason: reason }
  })
  return changed ? next : instances
}

/**
 * `crypto-balance` 응답 한 건 → 위 함수가 먹는 결과 한 줄.
 *
 * 왜 있나(2026-09-12 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ — 소스 실측):
 * 계좌를 **만드는** 두 자리(PC 온보딩 `Step2Broker` · 둘째 계좌 `InstanceAddModal`)도
 * 이미 이 라우트를 한 번 부른다(등록 직후 READ-ONLY 확인). 그런데 그 응답을 화면
 * 문구로만 쓰고 **스토어에는 한 칸도 얹지 않아**, 방금 「예수금 …원을 읽었습니다」라고
 * 말한 계좌가 계좌 목록에서는 `totalAsset 0` · 플래그 0개 — 즉 「아직 못 받음」으로
 * 섰다. 특히 둘째 계좌는 `useInstanceHydrate` 가 **마운트 때 한 번만** 도는 훅이라
 * 다시 물어볼 사람도 없다(매매 화면에 이미 들어와 있는 고객이다).
 *
 * ★값을 꺼내는 규칙도 한 벌로 둔다★ 종전에는 `useInstanceHydrate` 안에 인라인으로
 * 적혀 있었다. 부르는 자리가 셋이 되는 순간 그 사본이 갈린다 — 이 파일이 막으려던
 * 바로 그 병이다. 호출이 던진 회차(`resp == null`)는 사유를 **못 받은** 것이므로
 * `reason` 도 `null` 이다. 지어내지 않는다(§178).
 */
export function outcomeFromCryptoBalance(
  id: string,
  resp: { total_eval_krw?: number | null; reason?: string | null } | null | undefined,
): CoinBalanceOutcome {
  return {
    id,
    total: resp && resp.total_eval_krw != null ? resp.total_eval_krw : null,
    reason: resp ? (resp.reason ?? null) : null,
  }
}

/**
 * 이 회차에 **실제로 거래소를 읽은** 계좌 id 만.
 *
 * 왜 있나(2026-09-12 조각 ᵃ²ᵇ¹ᵇ — 소스 실측): 「언제 읽었나」를 적으려면 «읽었다» 의
 * 기준이 필요한데, 그 기준은 이 파일이 이미 갖고 있다 —
 * `applyCoinBalanceOutcomes` 가 `total != null` 일 때만 `coinConnected: true` 를 켠다.
 * 부르는 자리(하이드레이트·대시보드 폴링·계좌 생성 두 곳)에서 각자 `total != null` 을
 * 적으면 그 사본이 넷이 되고, 그 순간 「연결됨」과 「시각」이 서로 다른 계좌를 가리킬
 * 수 있다. 실패한 회차는 시각을 갱신하지 않는다 — 못 읽은 순간을 읽은 시각으로
 * 적으면 낡은 값이 방금 읽은 값처럼 보인다(§178).
 */
export function succeededOutcomeIds(outcomes: CoinBalanceOutcome[]): string[] {
  return outcomes.filter((o) => o.total != null).map((o) => o.id)
}
