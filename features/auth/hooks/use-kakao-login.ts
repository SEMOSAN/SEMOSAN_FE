import { logSignUpIfNewUser } from "@/features/auth/sign-up-analytics";
import { api } from "@/lib/api";
import { startSession } from "@/lib/auth/session";
import { ENDPOINTS, OAuthLoginResponse } from "@/types/api.generated";
import { login } from "@react-native-kakao/user";
import { useMutation } from "@tanstack/react-query";
import { Platform } from "react-native";

export function useKakaoLogin() {
  return useMutation({
    mutationFn: async (): Promise<OAuthLoginResponse> => {
      const { accessToken } = await login();

      const deviceType = Platform.OS.toUpperCase() as "IOS" | "ANDROID";

      const { data } = await api.post<OAuthLoginResponse>({
        path: ENDPOINTS.OAUTH_KAKAO_LOGIN,
        body: { accessToken, deviceType },
      });

      return data;
    },
    onSuccess: async (data) => {
      logSignUpIfNewUser(data, "kakao");

      const { accessToken, refreshToken } = data;
      if (accessToken && refreshToken) {
        await startSession(accessToken, refreshToken);
      }
    },
  });
}
