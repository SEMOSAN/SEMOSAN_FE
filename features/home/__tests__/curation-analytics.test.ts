import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CURATION_EVENTS,
  CURATION_SOURCE_BY_THEME,
  clearTrackingCuration,
  curationParams,
  getTrackingCuration,
  parseCurationSource,
  saveTrackingCuration,
} from "../curation-analytics";

jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn((k: string) => Promise.resolve(store.get(k) ?? null)),
    setItem: jest.fn((k: string, v: string) => {
      store.set(k, v);
      return Promise.resolve();
    }),
    removeItem: jest.fn((k: string) => {
      store.delete(k);
      return Promise.resolve();
    }),
    __store: store,
  };
});

const store = (AsyncStorage as unknown as { __store: Map<string, string> })
  .__store;

beforeEach(() => {
  store.clear();
});

describe("parseCurationSource", () => {
  it("알려진 source만 통과시킨다", () => {
    expect(parseCurationSource("home_snow")).toBe("home_snow");
    expect(parseCurationSource("home_sunrise")).toBe("home_sunrise");
    expect(parseCurationSource(["home_snow"])).toBe("home_snow");
  });

  it("모르는 값과 빈 값은 일반 경로(null)로 본다", () => {
    expect(parseCurationSource("search")).toBeNull();
    expect(parseCurationSource("")).toBeNull();
    expect(parseCurationSource(undefined)).toBeNull();
    expect(parseCurationSource(null)).toBeNull();
  });
});

describe("테마 → source / 이벤트명 매핑", () => {
  it("설산과 해돋이는 서로 다른 source와 이벤트를 쓴다", () => {
    expect(CURATION_SOURCE_BY_THEME.SNOW).toBe("home_snow");
    expect(CURATION_SOURCE_BY_THEME.SUNRISE).toBe("home_sunrise");
    expect(CURATION_EVENTS.home_snow).toEqual({
      mountainView: "snow_mountain_view",
      courseClick: "snow_course_click",
    });
    expect(CURATION_EVENTS.home_sunrise).toEqual({
      mountainView: "sunrise_mountain_view",
      courseClick: "sunrise_course_click",
    });
  });
});

describe("curationParams", () => {
  it("일반 경로면 아무 파라미터도 붙이지 않는다", () => {
    expect(curationParams(null)).toEqual({});
  });

  it("큐레이션 경로면 source와 산·코스 ID를 붙인다", () => {
    expect(
      curationParams({ source: "home_snow", mountainId: 12, courseId: 32 }),
    ).toEqual({ source: "home_snow", mountain_id: 12, course_id: 32 });
  });
});

describe("세션별 저장", () => {
  it("세션마다 따로 저장하고 복원한다", async () => {
    await saveTrackingCuration(1, {
      source: "home_snow",
      mountainId: 12,
      courseId: 32,
    });
    await saveTrackingCuration(2, {
      source: "home_sunrise",
      mountainId: 21,
      courseId: null,
    });

    await expect(getTrackingCuration(1)).resolves.toEqual({
      source: "home_snow",
      mountainId: 12,
      courseId: 32,
    });
    await expect(getTrackingCuration(2)).resolves.toEqual({
      source: "home_sunrise",
      mountainId: 21,
      courseId: null,
    });
    await expect(getTrackingCuration(3)).resolves.toBeNull();
  });

  it("지우면 더 이상 복원되지 않는다", async () => {
    await saveTrackingCuration(1, {
      source: "home_snow",
      mountainId: 12,
      courseId: 32,
    });
    await clearTrackingCuration(1);
    await expect(getTrackingCuration(1)).resolves.toBeNull();
  });

  it("손상된 값은 null로 처리한다", async () => {
    store.set("@tracking_curation:1", "{not json");
    store.set(
      "@tracking_curation:2",
      JSON.stringify({ source: "search", mountainId: 1 }),
    );
    await expect(getTrackingCuration(1)).resolves.toBeNull();
    await expect(getTrackingCuration(2)).resolves.toBeNull();
  });
});
