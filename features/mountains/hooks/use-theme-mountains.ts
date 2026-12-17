import { api } from "@/lib/api";
import { ENDPOINTS, MountainListResponse } from "@/types/api.generated";
import { useQuery } from "@tanstack/react-query";

type ThemeMountainsResult = {
  content: MountainListResponse[];
  totalElements: number;
};

async function getThemeMountains(theme: string): Promise<ThemeMountainsResult> {
  const res = await api.get<{
    content?: MountainListResponse[];
    totalElements?: number;
  }>({
    path: ENDPOINTS.MOUNTAINS,
    params: { theme, size: 30 },
  });
  return {
    content: res.data.content ?? [],
    totalElements: res.data.totalElements ?? 0,
  };
}

export function useThemeMountains(theme: string | null) {
  return useQuery({
    queryKey: [ENDPOINTS.MOUNTAINS, { theme }],
    queryFn: () => getThemeMountains(theme!),
    enabled: theme != null,
  });
}
