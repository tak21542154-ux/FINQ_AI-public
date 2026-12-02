/**
 * 「이 자산군을 내 등급으로 쓸 수 있나」를 **세 갈래**로 가른다 (2026-09-16).
 *
 * ── 왜 생겼나 ──────────────────────────────────────────────────────────────
 * 에뮬레이터 실측. 무료체험 계정으로 「내 라이선스 › 허용 자산군」을 열었더니 —
 *
 *     🇰🇷 국내주식   🇺🇸 해외주식 🔒   🪙 코인 KR
 *     ₿ 코인 현물 🔒   ⚡ 코인 선물 🔒
 *
 * 자물쇠 셋. 그런데 그 셋은 **모의투자에서 실제로 열려 있다** —
 * 백엔드 `LICENSE_TIERS['trial']['asset_classes_mock']` 이 다섯 개를 다 담고 있고,
 * 홈페이지는 「무료체험(모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다」
 * 라고 **약속**한다. 즉 화면이 **가진 것을 없다고 말하고 있었다.**
 *
 * 체험 고객은 이 자물쇠를 보고 「체험으로는 선물을 못 보는구나」 하고 안 써 본다.
 * 7일 안에 제품을 보여 주는 것이 체험의 전부인데, 그 화면이 스스로 문을 닫았다.
 *
 * ── 왜 화면이 아니라 여기인가 ──────────────────────────────────────────────
 * 같은 판정이 「내 라이선스」 말고도 필요해질 자리다(인스턴스 만들기·업그레이드
 * 안내). 화면마다 `includes` 를 흩뿌리면 한쪽만 고쳐지는 날이 온다.
 *
 * ── §178 — 모르면 «잠겼다» 고 말하지 않는다 ────────────────────────────────
 * `asset_classes_mock` 은 이번에 새로 생긴 칸이라, 낡은 백엔드는 주지 않는다.
 * 그때는 **종전 그대로** 실계좌 목록만으로 가른다 — 없는 칸을 「모의로는 된다」로
 * 지어내지도, 「모의로도 안 된다」로 단정하지도 않는다.
 *
 * ── ★2026-10-01 — 같은 화면이 두 말을 하고 있었다 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹`) ──
 * 월요금을 **이미 낸** 회원(`License.type="paid"`)·이관 유료회원의 응답을 그대로 넣어
 * 세어 봤다(백엔드 `instance_manager` 를 직접 불렀다 · 추측 0건) ::
 *
 *     mock_only = true          ← 「모의투자 전용 (실전 주문 불가)」
 *     asset_classes      = ['stock', 'crypto']
 *     asset_classes_mock = ['stock', 'crypto']   ← 같다(표에 없는 등급이라 확장이 없다)
 *
 * ★2026-10-01 — 그 셋째 줄은 **고쳐졌다**(`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`)★ 백엔드
 * `get_allowed_asset_classes` 의 `is_mock` 갈래가 «표에 없는 등급은 체험 기준» 이라는
 * 제 기본값을 안 봐서, 모의밖에 못 하는 고객이 무료체험보다 셋을 적게 받고 있었다.
 * 이제 그 줄은 다섯 자산군이고, 이 함수가 셋을 `locked` 대신 `mock-only` 로 돌려준다.
 * ★위 두 줄(`mock_only`·`asset_classes`)은 0줄 그대로라 아래 판정은 안 바뀐다★ —
 * `live` 로 그려지는 칸은 여전히 0개다(`licenseAssetAccessMockOnly.test.ts` 가 센다).
 *
 * 그래서 이 함수는 국내주식·코인 KR 을 **`live`** 로 돌려줬다 — 꼬리표도 자물쇠도
 * 없는 «실계좌로 쓸 수 있다» 칸이다. ★그런데 그 고객은 실계좌 인스턴스를 한 개도
 * 못 만든다★(`instance_manager._check_license_limits` 가 `is_mock_only` 로 막는다 —
 * 「… 등급은 실계좌를 쓸 수 없는 상태입니다」). 한 화면에서 두 줄 위는 「실전 주문
 * 불가」라고 적고, 자산군 칸은 「실계좌로 된다」고 적고 있었다.
 *
 * ★이 갈래가 켜지는 회는 «등급이 권한표에 없을 때» 뿐이다 — 셌다★
 * `LICENSE_TIERS` 의 여덟 등급(trial·master·gold·platinum·starter·pro·vip·diamond)은
 * **전부 `mock_only: false`** 다. `mock_only=true` 는 `is_mock_only()` 의 **기본값**이
 * 먹히는 때, 곧 표에 없는 등급(`"paid"`)뿐이다. 그래서 표에 있는 등급의 화면은
 * 0글자도 바뀌지 않는다.
 *
 * ★권한을 한 개도 열거나 닫지 않았다★ 이 파일은 **그리는 말**만 고친다. `"paid"` 가
 * 어느 권한인가는 실자금이 걸린 «사람이 정할 몫» 이다(`ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`).
 */

/** 화면이 그릴 수 있는 세 갈래. */
export type AssetAccess =
  /** 실계좌로 쓸 수 있다. */
  | 'live'
  /** 실계좌로는 못 쓰지만 **모의투자에서는 쓸 수 있다**. */
  | 'mock-only'
  /** 이 등급으로는 못 쓴다. */
  | 'locked';

export interface LicenseAssetLimits {
  /** 실계좌에서 허용되는 자산군. */
  asset_classes?: readonly string[] | null;
  /** 모의투자에서 허용되는 자산군. 낡은 백엔드는 안 준다(=모름). */
  asset_classes_mock?: readonly string[] | null;
  /**
   * ★서버가 «실전 주문 불가» 라고 **말했을 때만** `true` 다★
   * 불리언이 아니면(낡은 백엔드·못 읽은 회) 우리가 대신 답하지 않는다 — 그때 이
   * 파일은 고침 전과 글자 하나까지 같게 동작한다(§178).
   */
  mock_only?: boolean | null;
  /** 문자열이면 «그 등급이 권한표에 없어 체험 기준이 걸려 있다»(`unknown_grade_note` 와 한 쌍). */
  unknown_grade?: string | null;
  unknown_grade_note?: string | null;
}

function has(list: readonly string[] | null | undefined, ac: string): boolean {
  return Array.isArray(list) && list.includes(ac);
}

/**
 * 자산군 한 개의 갈래를 정한다.
 *
 * ★`mock-only` 는 «실계좌엔 없고 모의엔 있을 때» 뿐이다★ 둘 다 있으면 `live` 다 —
 * 실계좌로 되는 것을 「모의에서만 됩니다」라고 말하면 그것도 거짓이다.
 */
export function assetAccess(limits: LicenseAssetLimits | null | undefined, ac: string): AssetAccess {
  if (!limits) return 'locked';
  const live = has(limits.asset_classes, ac);
  const mock = has(limits.asset_classes_mock, ac);
  // ★서버가 «실전 주문 불가» 라고 말한 회에는 어느 자산군도 `live` 가 아니다★
  //   (2026-10-01 · `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹`) 돈을 낸 회원이 `mock_only=true` 로 떨어졌을 때
  //   이 함수가 국내주식·코인 KR 을 `live` 로 돌려줬는데, 그 고객은 실계좌 인스턴스를
  //   한 개도 못 만든다 — 같은 화면이 두 줄 위에서 「실전 주문 불가」라고 적고 있었다.
  //   ★불리언 `true` 일 때만★ 이 갈래로 간다(§178 — 안 준 칸으로 단정하지 않는다).
  if (limits.mock_only === true) return live || mock ? 'mock-only' : 'locked';
  if (live) return 'live';
  if (mock) return 'mock-only';
  return 'locked';
}

/** 「모의투자에서만 되는」 자산군이 하나라도 있나 — 안내 한 줄을 켤지 정한다. */
export function hasMockOnlyAssets(
  limits: LicenseAssetLimits | null | undefined,
  all: readonly string[],
): boolean {
  return all.some((ac) => assetAccess(limits, ac) === 'mock-only');
}

/** 자물쇠 옆에 붙는 꼬리표. `live` 에는 아무것도 안 붙는다. */
export const ASSET_ACCESS_BADGE: Record<AssetAccess, string> = {
  live: '',
  'mock-only': '모의',
  locked: '🔒',
};

/**
 * 「모의에서만 되는 것이 있다」를 고객 말로 한 줄.
 * ★없으면 빈 문자열★ 화면은 빈 문자열이면 그 줄을 아예 안 그린다(§178).
 */
export function mockOnlyAssetsNote(
  limits: LicenseAssetLimits | null | undefined,
  all: readonly string[],
): string {
  if (!hasMockOnlyAssets(limits, all)) return '';
  const head = '「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다.';
  // ★돈을 낸 고객에게 «등급을 올리셔야 합니다» 라고 말하지 않는다★
  //   (2026-10-01 · `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹` · `fab6f9924`·`12a166c08`·`167e73469` 와 같은 규율)
  //   등급이 **권한표에 없어** 모의로 떨어진 회는 이미 결제한 회원이다. 그 원인은 서버가
  //   준 문장으로 **이 화면이 이미 말하고 있다**(아래 「모의투자만 가능합니다」 상자 ·
  //   PC 는 같은 자리의 `licenseUnknownTierNote`) — 그래서 여기서는 **같은 말을 두 번
  //   하지도, 살 것을 권하지도 않는다**. 둘째 문장을 빼는 것이 전부고 ★새 문장은 0벌★ 이다.
  if (hasUnknownGradeTier(limits)) return head;
  return head + ' 실계좌 매매는 등급을 올리셔야 합니다.';
}

/**
 * «내 등급이 권한표에 없어 체험 기준이 걸려 있다»고 서버가 말했나.
 *
 * ★근거는 서버가 준 칸 하나뿐이다★ `unknown_grade`(권한표 `LICENSE_TIERS` 가 모르는
 * 등급 이름)가 **공백 아닌 문자열**일 때만 참이다. 낡은 백엔드는 이 칸을 안 주므로
 * 거짓이고, 그때 문구는 고침 전과 글자 하나까지 같다(§178).
 *
 * ★두 표를 섞지 않는다★ `order_limits.unknown_grade` 는 주문 **금액** 한도표
 * (`DEFAULT_LIMITS`)고 이 칸은 **권한표**다 — 한쪽을 다른 쪽의 근거로 쓰면 두 표가
 * 갈라지는 날 거짓이 된다(`src/lib/myLicenseUnknownTier.ts` 와 같은 규율).
 */
export function hasUnknownGradeTier(
  limits: LicenseAssetLimits | null | undefined,
): boolean {
  if (!limits || typeof limits !== 'object') return false;
  const raw = limits.unknown_grade;
  return typeof raw === 'string' && raw.trim().length > 0;
}
