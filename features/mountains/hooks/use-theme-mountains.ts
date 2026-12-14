import { api } from "@/lib/api";
import { ENDPOINTS, MountainListResponse } from "@/types/api.generated";
import { useQuery } from "@tanstack/react-query";

async function getThemeMountains(
  theme: string,
): Promise<MountainListResponse[]> {
  const res = await api.get<{ content?: MountainListResponse[] }>({
    path: ENDPOINTS.MOUNTAINS,
    params: { theme, size: 30 },
  });
  return res.data.content ?? [];
}

export function useThemeMountains(theme: string | null) {
  return useQuery({
    queryKey: [ENDPOINTS.MOUNTAINS, { theme }],
    queryFn: () => getThemeMountains(theme!),
    enabled: theme != null,
  });
}
