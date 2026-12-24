import type { OAuthLoginResponse } from "@/types/api.generated";
import { logAnalyticsEvent } from "@/utils/analytics";

type SignUpMethod = "kakao" | "apple";

/** isNewUser: 이번 로그인으로 계정이 새로 생성됐으면 true (탈퇴 후 재가입 포함) */
type LoginResult = OAuthLoginResponse & { isNewUser?: boolean };

/** 신규 가입일 때만 GA4 sign_up 이벤트를 보낸다. 기존 계정 로그인은 보내지 않는다. */
export function logSignUpIfNewUser(
  { isNewUser }: LoginResult,
  method: SignUpMethod,
): void {
  if (isNewUser !== true) return;
  logAnalyticsEvent("sign_up", { method });
}
