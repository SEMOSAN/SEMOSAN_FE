import { api } from "@/lib/api";
import {
  ENDPOINTS,
  MountainRecommendationResponse,
} from "@/types/api.generated";
import { useQuery, UseQueryResult } from "@tanstack/react-query";

const RECOMMENDATION_COUNT = 3;

/** Fisher–Yates 셔플 후 앞에서 count 개를 뽑는다. */
function pickRandom<T>(items: T[], count: number): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

async function getMountainRecommendations(
  lat: number,
  lng: number,
): Promise<MountainRecommendationResponse[]> {
  const res = await api.get<MountainRecommendationResponse[]>({
    path: ENDPOINTS.MOUNTAINS_RECOMMENDATIONS,
    params: { lat, lng },
  });
  // queryFn 안에서 뽑아야 리렌더마다 순서가 바뀌지 않고, 새로 조회할 때만 바뀐다
  return pickRandom(res.data ?? [], RECOMMENDATION_COUNT);
}

export function useMountainRecommendations(
  lat: number | undefined,
  lng: number | undefined,
): UseQueryResult<MountainRecommendationResponse[]> {
  return useQuery({
    queryKey: [ENDPOINTS.MOUNTAINS_RECOMMENDATIONS, lat, lng],
    queryFn: () => getMountainRecommendations(lat!, lng!),
    enabled:
      typeof lat === "number" &&
      lat !== 0 &&
      typeof lng === "number" &&
      lng !== 0,
  });
}
