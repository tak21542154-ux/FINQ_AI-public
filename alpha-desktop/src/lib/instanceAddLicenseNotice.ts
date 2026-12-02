/**
 * instanceAddLicenseNotice — PC 「증권사 인스턴스 추가」 폼이 ★고객이 치기 전에★
 * 말해야 하는 등급 제약 한 줄 (2026-10-03, 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ`)
 *
 * ★고객이 겪던 것(소스로 셌다 · 추측 0건)★
 *   백엔드 `instance_manager._check_license_limit` 는 계좌 등록을 ★세 문★ 으로 막는다 ::
 *     ⑴ 자산군  — `can_use_asset_class(license_type, asset_class, is_mock)` 가 거짓이면
 *                 「{등급} 등급은 {자산군} 자산군을 사용할 수 없습니다」
 *     ⑵ 모의전용 — `is_mock_only(license_type)` 이고 실계좌면
 *                 「{등급} 등급은 모의투자만 사용할 수 있습니다」
 *     ⑶ 개수    — `current_count >= get_max_instances(license_type)` 이면
 *                 「현재 등급({등급})의 최대 인스턴스 수({N}개)에 도달했습니다」
 *   ★세 문 전부 «등록을 누른 뒤» 에만 열린다★ — 그 폼(`InstanceAddModal.tsx`)에
 *   등급·한도·자산군을 적은 글자는 ★0자★ 였다(grep 실측 — `한도`·`limit`·`등급`·
 *   `license` 0건). 그래서 고객은 ⟪대분류 고르기 → 증권사 고르기 → 로그인 방식 고르기
 *   → ★증권사 App Key·Secret 을 받아 와 붙여넣기★⟫ 를 전부 끝내고 [연결 테스트] 를
 *   누른 ★그때★ 처음 「쓸 수 없습니다」를 읽었다. 키를 발급받는 길은 증권사 홈페이지라
 *   앱 밖이다 — 되돌아올 수 없는 수고다.
 *
 * ★같은 사실을 이 앱은 이미 두 화면에서 적고 있었다 — 추가 폼만 빠져 있었다★
 *   · PC 「내 라이선스」(`MyLicenseModal.tsx:289~301`) — 「이용 가능 자산군 …」·
 *     `licenseMockAssetsNote`·`licenseMockOnlyText`·`licenseUsageRows`.
 *   · 폰 「내 라이선스」(`alpha-mobile/app/my-license.tsx:258`) — 같은 수를 적는다.
 *   ⇒ 여기서 ★새 규칙을 짓지 않는다★ 전부 `myLicenseView` 한 벌에 되묻는다.
 *     ★새 낱말 0개★ 자산군 이름·「모의」 꼬리표·「모의투자 전용 (실전 주문 불가)」·
 *     「트레이딩 인스턴스」·「무제한」 은 그 한 벌이 쓰는 글자 ★그대로★ 다.
 *
 * ★§178 — 모르면 아무 말도 하지 않는다★
 *   · 서버가 안 준 칸은 줄이 ★0개★ 다. 세 줄 다 비면 이 함수가 `null` 을 돌려주고
 *     폼은 ★0픽셀★ — 고침 전과 한 픽셀도 같다(라이선스 조회가 실패한 회도 같다).
 *   · 「무제한」은 서버가 `max_instances: null` 로 ★명시했을 때만★ 하는 말이다.
 *   · ★막지 않는다 — 말만 한다★ 이 줄은 [연결 테스트]·[추가] 를 ★잠그지 않는다★.
 *     까닭은 하나다 :: `_check_license_limit` 는 `is_admin` 이면 세 문을 ★전부
 *     건너뛴다★(`instance_manager.py:1947`). 그런데 `GET /api/account/license` 응답에
 *     `is_admin` 칸은 ★없다★ — 즉 화면은 ⟪이 사람이 면제인가⟫ 를 ★모른다★. 모르는
 *     것으로 단추를 잠그면 운영자의 계좌 등록을 우리가 막는 셈이다(§178).
 *   · ★예고하지 않고 사실만 적는다★ 같은 까닭으로 「등록이 거절됩니다」라고 쓰지
 *     않는다 — 우리가 아는 것은 ⟪한도를 다 썼다⟫ 뿐이다.
 *   · ★이미 낸 돈을 또 내라고 하지 않는다★ 그래서 어느 줄에도 「등급을 올리세요」가
 *     없다. `"paid"`(이관 유료회원)는 권한표에 없어 한도 기본값으로 떨어진 회원이고,
 *     그 사람에게 업그레이드를 권한 문장을 커밋 `fab6f9924`·`12a166c08` 이 이미
 *     걷어냈다. 살 곳을 말하는 자리는 「내 라이선스」(`licensePurchaseGuide`)다.
 */
import {
  licenseAssetClassLabels,
  licenseMockAssetsNote,
  licenseMockOnlyText,
  licenseUsageRows,
  type MyLicenseViewDto,
} from './myLicenseView'

export interface InstanceAddLicenseNotice {
  /** 「국내주식 · 코인 KR · 해외주식 (모의)」 — 서버가 자산군을 말했을 때만. */
  assetLabels: string[] | null
  /** 「모의」 꼬리표가 하나라도 붙은 회의 뜻풀이. 꼬리표가 없으면 `null`. */
  mockAssetsNote: string | null
  /** 「모의투자 전용 (실전 주문 불가)」 / 「실전 매매 가능」. 모르면 `null`. */
  mockOnlyText: string | null
  /** 「트레이딩 인스턴스」 — `licenseUsageRows` 의 그 줄 이름 그대로. */
  instanceLabel: string
  /** 「2개 / 5개」·「2개」·「무제한」 — 아는 쪽만 적는다. 둘 다 모르면 `null`. */
  instanceText: string | null
  /** 한도를 다 썼다. 서버가 ★한도와 사용량을 둘 다★ 말한 회만 참이 될 수 있다. */
  instanceReached: boolean
  /** `instanceReached` 인 회에만 서는 한 줄. 권하지 않고 ★사실만★ 적는다. */
  instanceReachedText: string | null
}

/** 한도를 다 쓴 회에 적는 한 줄 — 예고도 권유도 하지 않는다(머리말 §178 참조). */
export const INSTANCE_LIMIT_REACHED_TEXT =
  '현재 등급의 트레이딩 인스턴스 한도를 다 쓰셨습니다.'

/**
 * 추가 폼 맨 위에 세울 등급 제약. ★말할 것이 하나도 없으면 `null`★ (폼은 0픽셀).
 */
export function instanceAddLicenseNotice(
  dto: MyLicenseViewDto | null | undefined,
): InstanceAddLicenseNotice | null {
  const assetLabels = licenseAssetClassLabels(dto)
  const mockAssetsNote = licenseMockAssetsNote(dto)
  const mockOnlyText = licenseMockOnlyText(dto)

  // ★인스턴스 줄은 「내 라이선스」와 **같은 한 벌**에서 꺼낸다★ 한도 없는 칸·사용량
  //   없는 칸의 판정(`countOrNull`·`무제한`·`reached`)을 여기서 다시 쓰지 않는다.
  const row = licenseUsageRows(dto).find((r) => r.key === 'instances') ?? null
  const instanceLabel = row?.label ?? '트레이딩 인스턴스'
  const instanceText =
    row === null ? null
      : row.usedText !== null && row.limitText !== null ? `${row.usedText} / ${row.limitText}`
        : row.usedText ?? row.limitText
  const instanceReached = row?.reached === true

  if (assetLabels === null && mockOnlyText === null && instanceText === null) return null

  return {
    assetLabels,
    mockAssetsNote,
    mockOnlyText,
    instanceLabel,
    instanceText,
    instanceReached,
    instanceReachedText: instanceReached ? INSTANCE_LIMIT_REACHED_TEXT : null,
  }
}
