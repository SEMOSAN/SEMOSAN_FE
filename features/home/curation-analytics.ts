import { MountainTheme } from "@/features/home/constants/theme-config";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * 홈 지도 시즌 큐레이션(설산·해돋이 명소 모음)으로 들어온 탐색의 유입 경로.
 * GA4 퍼널에서 큐레이션을 거친 산행만 골라내는 데 쓴다.
 */
export type CurationSource = "home_snow" | "home_sunrise";

export const CURATION_SOURCE_BY_THEME: Record<MountainTheme, CurationSource> = {
  SNOW: "home_snow",
  SUNRISE: "home_sunrise",
};

/** 큐레이션별 GA4 이벤트명 — 설산/해돋이 퍼널을 이벤트 단계에서 나눈다 */
export const CURATION_EVENTS: Record<
  CurationSource,
  { mountainView: string; courseClick: string }
> = {
  home_snow: {
    mountainView: "snow_mountain_view",
    courseClick: "snow_course_click",
  },
  home_sunrise: {
    mountainView: "sunrise_mountain_view",
    courseClick: "sunrise_course_click",
  },
};

/** 라우트 파라미터 등 외부 문자열을 검증한다. 모르는 값은 null(일반 경로) */
export function parseCurationSource(
  raw: string | string[] | null | undefined,
): CurationSource | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "home_snow" || value === "home_sunrise" ? value : null;
}

/** 트래킹 세션 하나에 묶이는 큐레이션 유입 정보. 시작 시점에 확정한다 */
export type TrackingCuration = {
  source: CurationSource;
  mountainId: number;
  /** 자유 기록으로 시작했으면 null */
  courseId: number | null;
};

/** tracking_started / tracking_finished에 덧붙일 파라미터. 일반 경로면 빈 객체 */
export function curationParams(curation: TrackingCuration | null) {
  if (!curation) return {};
  return {
    source: curation.source,
    mountain_id: curation.mountainId,
    course_id: curation.courseId,
  };
}

// ── 세션별 저장 ───────────────────────────────────────────────
// 앱이 강제 종료된 뒤 진행 중인 세션을 복원해도 완료 이벤트가 시작 때와 같은
// 유입 정보를 쓰도록 세션 ID 단위로 저장한다. 전역 "마지막 source" 하나로 두면
// 다른 산행에 잘못 붙을 수 있어 세션마다 따로 둔다.

function storageKey(sessionId: number): string {
  return `@tracking_curation:${sessionId}`;
}

export async function saveTrackingCuration(
  sessionId: number,
  curation: TrackingCuration,
): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(sessionId), JSON.stringify(curation));
  } catch (error) {
    console.warn("[Analytics] 큐레이션 유입 저장 실패:", error);
  }
}

export async function getTrackingCuration(
  sessionId: number,
): Promise<TrackingCuration | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrackingCuration>;
    const source = parseCurationSource(parsed.source);
    if (source == null || typeof parsed.mountainId !== "number") return null;
    return {
      source,
      mountainId: parsed.mountainId,
      courseId: typeof parsed.courseId === "number" ? parsed.courseId : null,
    };
  } catch (error) {
    console.warn("[Analytics] 큐레이션 유입 조회 실패:", error);
    return null;
  }
}

export async function clearTrackingCuration(sessionId: number): Promise<void> {
  try {
    await AsyncStorage.removeItem(storageKey(sessionId));
  } catch (error) {
    console.warn("[Analytics] 큐레이션 유입 삭제 실패:", error);
  }
}
