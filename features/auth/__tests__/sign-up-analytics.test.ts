import { logAnalyticsEvent } from "@/utils/analytics";
import { logSignUpIfNewUser } from "../sign-up-analytics";

jest.mock("@/utils/analytics", () => ({ logAnalyticsEvent: jest.fn() }));

const mockLog = logAnalyticsEvent as jest.Mock;

describe("logSignUpIfNewUser", () => {
  beforeEach(() => mockLog.mockClear());

  it.each(["kakao", "apple"] as const)(
    "신규 가입이면 sign_up을 1회 보낸다 (%s)",
    (method) => {
      logSignUpIfNewUser({ isNewUser: true }, method);
      expect(mockLog).toHaveBeenCalledTimes(1);
      expect(mockLog).toHaveBeenCalledWith("sign_up", { method });
    },
  );

  it("기존 계정 로그인이면 보내지 않는다", () => {
    logSignUpIfNewUser({ isNewUser: false }, "kakao");
    expect(mockLog).not.toHaveBeenCalled();
  });

  it("응답에 isNewUser가 없으면 보내지 않는다", () => {
    logSignUpIfNewUser({ onboardingCompleted: false }, "apple");
    expect(mockLog).not.toHaveBeenCalled();
  });
});
