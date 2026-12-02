/**
 * appSignOutSteps — 「나가는 길」의 **유일한 배선** · 폰 (2026-09-30, 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹)
 *
 * `src/lib/signOut.ts` 는 판정만 한다(React·라우터·저장소를 모른다). 실제로 무엇을
 * 부를지는 **이 파일 한 곳**에만 적는다 — 설정 화면과 상단줄이 같은 것을 쓴다.
 * 두 벌로 갈리면 한쪽만 따라가는 날이 온다(접속기록 한 줄이 `auth.logout` 에 달려
 * 있어, 베껴 쓴 쪽은 그 줄을 조용히 빠뜨린다).
 */
import auth from '../store/auth';
import biometricService from '../services/biometric';
import type { SignOutSteps } from './signOut';

export const appSignOutSteps: SignOutSteps = {
  endSession: () => auth.logout(),
  clearStoredLogin: () => biometricService.deleteRefreshToken(),
  readBiometricEnabled: () => biometricService.isEnabled(),
};

export default appSignOutSteps;
