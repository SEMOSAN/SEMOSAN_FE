import { LocationIcon } from "@/components/icons/location-icon";
import { PinMarkerIcon } from "@/components/icons/pin-marker-icon";
import { colors } from "@/constants/colors";
import { isLiveActivityEnabled } from "@/constants/platform";
import {
  clearTrackingCuration,
  curationParams,
  getTrackingCuration,
  parseCurationSource,
  saveTrackingCuration,
  type CurationSource,
  type TrackingCuration,
} from "@/features/home/curation-analytics";
import { useProfile } from "@/features/mypage/hooks/use-profile";
import { CountdownOverlay } from "@/features/tracking/components/countdown-overlay";
import {
  COURSE_CAROUSEL_AREA_HEIGHT,
  CourseCarousel,
} from "@/features/tracking/components/course-carousel";
import {
  MountainDropdown,
  MountainOption,
} from "@/features/tracking/components/mountain-dropdown";
import { useMountains } from "@/features/mountains/hooks/use-mountains";
import { ChevronLeftIcon } from "@/components/icons/chevron-left-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FreeRecordConfirmModal } from "@/features/tracking/components/free-record-confirm-modal";
import { NoNearbyMountainModal } from "@/features/tracking/components/no-nearby-mountain-modal";
import { PhotoWindowBanner } from "@/features/tracking/components/photo-window-banner";
import { StopConfirmModal } from "@/features/tracking/components/stop-confirm-modal";
import { SummitSheet } from "@/features/tracking/components/summit-sheet";
import { TrackingStatusCard } from "@/features/tracking/components/tracking-status-card";
import { TrackingRail } from "@/features/tracking/components/tracking-rail";
import {
  Course,
  Difficulty,
  LOCATION_BUTTON_GAP,
  SHADOW,
  TRACKING_COURSE_CARD_TOP,
  TRACKING_SHEET_HEIGHT,
} from "@/features/tracking/constants";
import { useActiveTrackingSession } from "@/features/tracking/hooks/use-active-tracking-session";
import { useAbandonTrackingSession } from "@/features/tracking/hooks/use-abandon-tracking-session";
import { useCompleteTrackingSession } from "@/features/tracking/hooks/use-complete-tracking-session";
import { useMountainDetail } from "@/features/mountains/hooks/use-mountain-detail";
import { useCourseDetail } from "@/features/tracking/hooks/use-course-detail";
import { useLiveActivityCourse } from "@/features/tracking/hooks/use-live-activity-course";
import { useNearbyMountain } from "@/features/tracking/hooks/use-nearby-mountain";
import { usePauseTrackingSession } from "@/features/tracking/hooks/use-pause-tracking-session";
import { useResumeTrackingSession } from "@/features/tracking/hooks/use-resume-tracking-session";
import { useSaveTrackingPhoto } from "@/features/tracking/hooks/use-save-tracking-photo";
import { useStartTrackingSession } from "@/features/tracking/hooks/use-start-tracking-session";
import { useTrackingFcm } from "@/features/tracking/hooks/use-tracking-fcm";
import {
  PhotoWindowPayload,
  SummitReachedPayload,
  useTrackingSocket,
} from "@/features/tracking/hooks/use-tracking-socket";
import { calcCourseProgress } from "@/features/tracking/modules/course-progress";
import {
  setLocationTaskCallback,
  startLocationTask,
  stopLocationTask,
} from "@/features/tracking/tasks/location-task";
import {
  parseCoursePolyline,
  smoothCourseCoords,
} from "@/features/tracking/utils/parse-course-polyline";
import {
  haversineMeters,
  shouldAppendCoord,
  totalPathMeters,
} from "@/features/tracking/utils/track-path";
import { fetchSessionTrack } from "@/features/tracking/utils/fetch-session-track";
import {
  addLocalTrackingPhoto,
  clearLocalTrackingPhotos,
  restoreTrackingPhotos,
  TrackingPhoto,
} from "@/features/tracking/tracking-photo-storage";
import { uploadTrackingPhoto } from "@/features/tracking/utils/upload-tracking-photo";
import { useAppState } from "@/hooks/use-app-state";
import { toast } from "@/store/toast.store";
import {
  LiveActivity,
  addLiveActivityControlListener,
} from "@/modules/live-activity";
import {
  NaverMapMarkerOverlay,
  NaverMapPathOverlay,
  NaverMapView,
  type NaverMapViewRef,
} from "@mj-studio/react-native-naver-map";
import { logAnalyticsEvent } from "@/utils/analytics";
import { useFocusEffect } from "@react-navigation/native";
import { ApiError } from "@/lib/api";
import * as Sentry from "@sentry/react-native";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import {
  Tabs,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  LayoutChangeEvent,
  Linking,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Circle, Path, Svg } from "react-native-svg";

const DIFFICULTY_KO: Record<string, Difficulty> = {
  EASY: "초급",
  NORMAL: "중급",
  HARD: "고급",
};

const COLOR_WHITE = colors.common["100"]; // #ffffff
// 사용자가 지나간 경로 — 코스 위를 덮는다 (global/neutral/400)
const COLOR_TRAVELED = colors.neutral["400"];

// 경사 등급별 polyline 색상 (outline은 디자인 토큰 common-100 사용)
const SEGMENT_COLORS: Record<string, { color: string }> = {
  STEEP_DOWN: { color: "#2563EB" },
  MILD_DOWN: { color: "#93C5FD" },
  FLAT: { color: "#FFD40D" },
  MILD_UP: { color: "#FF8C49" },
  STEEP_UP: { color: "#DC2626" },
};

// 좌표 개수가 MIN_SEGMENT_COORDS 미만인 짧은 세그먼트를 앞 세그먼트에 흡수해 색 전환 빈도를 줄임
const MIN_SEGMENT_COORDS = 8;
const MAX_TRACKING_PHOTOS = 4; // 세션당 최대 인증 사진 촬영 횟수 — 라이브 액티비티 "남은 사진 장수" 계산 기준

// GPS 튐(outlier) 좌표 필터링 기준 — 누적 경로가 삐죽하게 그려지는 문제 방지
const MAX_LOCATION_ACCURACY_M = 30; // 정확도(m)가 이보다 나쁘면서 크게 튄 좌표는 버림
const MIN_JUMP_M = 20; // 이보다 작은 이동은 속도 판정에서 제외 (정지 시 노이즈)
const MAX_SPEED_MPS = 30; // 이보다 빠른 이동(≈108km/h)은 비현실적 → 튐 좌표로 간주

// 소켓 GPS 전송 최소 간격 — 경로 기록(2초)보다 낮은 해상도로 충분해 전송량만 줄임
const MIN_GPS_PUBLISH_INTERVAL_MS = 3000;

// 경로 배열에 좌표를 남길 최소 이동 거리. 정지 중에도 들어오는 좌표까지 모두 쌓으면
// 장시간 산행에서 배열이 수천 개로 불어나 매 갱신마다 복사·네이티브 전송 비용이 커진다.
const MIN_RECORD_DISTANCE_M = 10;

const POLYLINE_WIDTH = { colored: 6, base: 10 };

// GPS 응답 전 임시 중심 좌표 (서울시청)
const FALLBACK_CAMERA = { latitude: 37.5665, longitude: 126.978, zoom: 12 };

// 이보다 짧은 세션은 기록으로 남기지 않고 abandon 처리
const MIN_RECORD_DURATION_SEC = 60;

// 자유 기록을 산에 귀속시킬 최대 거리 — nearby API는 거리 무관하게 최근접 산을 돌려줌
// 산 좌표가 정상 기준이라 등산로 입구(정상까지 3~5km)를 감안해 넉넉히 잡음
const FREE_RECORD_MAX_DISTANCE_M = 5000;

function mergeShortSegments(
  segments: { startIdx: number; endIdx: number; grade: string }[],
): { startIdx: number; endIdx: number; grade: string }[] {
  return segments.reduce<{ startIdx: number; endIdx: number; grade: string }[]>(
    (acc, seg) => {
      const len = seg.endIdx - seg.startIdx + 1;
      const last = acc[acc.length - 1];
      if (last && len < MIN_SEGMENT_COORDS) {
        last.endIdx = seg.endIdx;
      } else {
        acc.push({ ...seg });
      }
      return acc;
    },
    [],
  );
}

/** URL 파라미터 등 문자열 ID — 유한한 양의 정수만 인정하고 나머지는 null (NaN 전파 방지) */
function parsePositiveIntId(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 기록 전 상단 컨트롤(뒤로가기·산 이름 칩) 높이 */
const HEADER_CONTROL_HEIGHT = 44;

export default function TrackingScreen() {
  const router = useRouter();
  // 이 화면의 라우트 파라미터를 지우는 용도 — 타입 추론이 setParams를 비워둬 직접 좁힌다
  const navigation = useNavigation<{
    setParams: (params: {
      courseId?: string;
      mountainId?: string;
      source?: string;
    }) => void;
  }>();
  const insets = useSafeAreaInsets();
  const {
    courseId: courseIdParameter,
    mountainId: mountainIdParameter,
    source: sourceParameter,
  } = useLocalSearchParams<{
    courseId?: string;
    mountainId?: string;
    source?: string;
  }>();
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(
    courseIdParameter ?? null,
  );
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isFreeMode, setIsFreeMode] = useState(false);
  // 캐러셀에서 "코스 선택 안 함" 카드를 고른 상태
  const [isFreeSelected, setIsFreeSelected] = useState(false);
  // 드롭다운에서 고르거나 코스 상세에서 넘어온 산. null이면 현재 위치 기반
  const [selectedMountainId, setSelectedMountainId] = useState<number | null>(
    () => parsePositiveIntId(mountainIdParameter),
  );
  // 코스 상세에서 파라미터를 달고 들어온 진입인지 — 탭 버튼 진입과 구분한다
  const enteredWithParamsRef = useRef(false);
  // 홈 큐레이션(설산·해돋이)에서 고른 산. 아직 시작 전이라 세션에 묶이지 않은 상태.
  // 코스 상세에서 넘어올 때마다 새로 정하고(일반 경로면 null), 탭 버튼 진입이나
  // 트래킹 시작 시 비운다 — 이전 탐색의 source가 다른 산행에 붙지 않게 한다.
  const pendingCurationRef = useRef<{
    source: CurationSource;
    mountainId: number;
  } | null>(null);
  // 진행 중인 세션에 확정된 큐레이션 유입. 완료 이벤트는 이 값만 쓴다.
  // 세션 복원 시 저장소 조회가 끝나기 전에 종료해도 유입이 빠지지 않도록 Promise로 둔다
  const sessionCurationRef = useRef<Promise<TrackingCuration | null> | null>(
    null,
  );
  // 포커스 콜백에서 최신 값을 보기 위한 미러 (sessionIdRef와 같은 방식)
  const isTrackingRef = useRef(false);
  isTrackingRef.current = isTracking;
  const countdownRef = useRef<number | null>(null);
  countdownRef.current = countdown;
  // state로 두면 매초 화면 전체가 리렌더된다. 표시는 ElapsedTime이 자기만 다시 그린다
  const elapsedSecondsRef = useRef(0);
  const [showSummitSheet, setShowSummitSheet] = useState(false);
  // 복원된 세션의 산 이름 — 서버가 준 값이 현재 위치 기반 추정보다 정확하다
  const [restoredMountainName, setRestoredMountainName] = useState<
    string | null
  >(null);
  // 자유기록 종료 후 코스 이름 입력 모달
  // 사용자가 입력한 자유기록 코스 이름 (미입력 시 null)
  const [trackingSheetHeight, setTrackingSheetHeight] = useState(
    TRACKING_SHEET_HEIGHT,
  );
  const [showStopModal, setShowStopModal] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [hasSummited, setHasSummited] = useState(false);
  const [photoWindow, setPhotoWindow] = useState<PhotoWindowPayload | null>(
    null,
  );
  // 이번 세션에서 촬영한 사진 수 (최대 4장) — 라이브 액티비티 "남은 사진 장수" 표시용
  const [photosTaken, setPhotosTaken] = useState(0);
  // 촬영→업로드→저장이 끝날 때까지 잠금. ref는 동기 재진입 차단, state는 버튼 비활성용
  const isSavingPhotoRef = useRef(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  // 레일에 보여줄 인증 사진. 개수(photosTaken)는 라이브 액티비티 계산용으로 따로 둔다
  const [trackingPhotos, setTrackingPhotos] = useState<TrackingPhoto[]>([]);
  // 업로드 완료 콜백에서 최신 촬영 수를 참조하기 위한 미러.
  // 렌더 중에는 쓰지 않는다 — React가 렌더를 버리거나 재실행할 수 있어
  // 커밋되지 않은 값이 새어나갈 수 있다. setPhotosTaken을 호출하는 세 지점
  // (세션 복원 / 촬영 성공 / 트래킹 종료)에서만 함께 갱신한다.
  const photosTakenRef = useRef(0);
  // 사진을 이미 남긴 마일스톤. 서버는 마일스톤당 1장만 받고 중복은 409로 거절하는데,
  // 프론트가 MinIO 업로드를 먼저 끝내는 구조라 거절 시점엔 이미 파일이 올라가 버린다.
  // 그래서 업로드 전에 여기서 막는다. photosTakenRef와 같은 세 지점에서 갱신한다.
  const capturedMilestonesRef = useRef<Set<number>>(new Set());
  // 정상 인증 시점의 photoWindow 저장 — 인증 후 photoWindow가 닫혀도 메타 업로드에 사용
  const summitPhotoWindowRef = useRef<PhotoWindowPayload | null>(null);
  // 위 ref의 렌더용 미러 — 정상 인증 창의 촬영 여부로 레일 카메라를 여닫는다
  const [summitMilestoneIndex, setSummitMilestoneIndex] = useState<
    number | null
  >(null);
  const [showFreeRecordModal, setShowFreeRecordModal] = useState(false);
  const [showNoNearbyMountainModal, setShowNoNearbyMountainModal] =
    useState(false);
  // 그라데이션 바 레이아웃 (map 영역 내 좌표)
  const [barLayout, setBarLayout] = useState<{
    top: number;
    height: number;
  } | null>(null);
  // 사용자 현재 위치 — 코스 진행률/고도 계산용 (실제 GPS에서만 업데이트)

  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
    altitude: number | null;
  } | null>(null);
  // 근처 산 조회(useNearbyMountain) 전용 좌표 — 진입 시 1회만 설정
  // 트래킹 중 GPS 틱마다 좌표가 바뀌면 쿼리 키가 매번 달라져 API가 반복 호출됨
  const [nearbyQueryCoord, setNearbyQueryCoord] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  // 현재 위치 마커 전용 — 시뮬/GPS 둘 다 업데이트 (잦은 리렌더 격리)
  const [markerCoord, setMarkerCoord] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  // 자유기록 실시간 경로 누적 (회색 polyline)
  const [recordedCoords, setRecordedCoords] = useState<
    { latitude: number; longitude: number }[]
  >([]);
  const backgroundedAtRef = useRef<number | null>(null);
  // 위치 업데이트 중복 방지 — foreground watch + background task 동시 수신 대비
  const lastLocationTsRef = useRef(0);
  // 소켓 GPS 전송 throttle — 마지막 전송 시각
  const lastPublishTsRef = useRef(0);
  // 직전에 채택된 좌표 — GPS 튐 좌표 필터링용 (누적 경로 왜곡 방지)
  const lastAcceptedCoordRef = useRef<{
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null>(null);
  // 경로 배열에 마지막으로 남긴 좌표 — 최소 이동 거리 판정 기준
  const lastRecordedCoordRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const mapRef = useRef<NaverMapViewRef>(null);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const isMountedRef = useRef(true);
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  // 코스 상세에서 넘어온 파라미터는 한 번만 쓰고 지운다. 탭 라우트에 남겨두면
  // 나중에 탭 버튼으로 들어와도 계속 적용되고, 같은 코스로 다시 들어올 때는
  // 값이 안 바뀌어 이 effect가 아예 돌지 않는다.
  useEffect(() => {
    if (!courseIdParameter && !mountainIdParameter) return;
    enteredWithParamsRef.current = true;
    // 기록 중이거나 카운트다운 중이면 선택을 덮어쓰지 않는다. 진행 중인 세션의
    // 코스와 지도 경로가 바뀌거나, 카운트다운이 다른 코스로 시작될 수 있다.
    // 파라미터는 이 경우에도 아래에서 지워 나중에 다시 적용되지 않게 한다.
    if (!isTrackingRef.current && countdownRef.current == null) {
      if (courseIdParameter) {
        setSelectedCourseId(courseIdParameter);
        // "코스 선택 안 함"을 고른 상태면 풀어줘야 고른 코스로 시작된다
        setIsFreeSelected(false);
      }
      const parsedMountainId = parsePositiveIntId(mountainIdParameter);
      if (parsedMountainId != null) setSelectedMountainId(parsedMountainId);
      // 진행 중인 세션의 유입 정보는 건드리지 않고, 다음 시작 후보만 바꾼다
      const parsedSource = parseCurationSource(sourceParameter);
      pendingCurationRef.current =
        parsedSource != null && parsedMountainId != null
          ? { source: parsedSource, mountainId: parsedMountainId }
          : null;
    }
    // 전역 router.setParams는 "현재 포커스된" 라우트를 건드리므로, 탭 전환
    // 타이밍에 엉뚱한 화면에 적용될 수 있다. 이 화면의 navigation을 쓴다.
    navigation.setParams({
      courseId: undefined,
      mountainId: undefined,
      source: undefined,
    });
  }, [courseIdParameter, mountainIdParameter, sourceParameter, navigation]);

  // 탭 버튼으로 들어오면 늘 기본 화면에서 시작한다. 코스 상세에서 넘어온
  // 진입은 위 effect가 표시해 두므로 그때는 고른 코스를 유지하고,
  // 진행 중인 세션이 있으면 어느 쪽이든 건드리지 않는다.
  useFocusEffect(
    useCallback(() => {
      if (enteredWithParamsRef.current) {
        enteredWithParamsRef.current = false;
        return;
      }
      if (isTrackingRef.current || countdownRef.current != null) return;
      setSelectedCourseId(null);
      setSelectedMountainId(null);
      setIsFreeSelected(false);
      pendingCurationRef.current = null;
    }, []),
  );

  // 위치 권한 요청 및 현재 위치 조회 (진입 시 1회)
  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") return;
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        setUserLocation({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          altitude: loc.coords.altitude,
        });
        setNearbyQueryCoord({
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
        });
        setMarkerCoord({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
      } catch (error) {
        console.warn("[Location] 현재 위치 조회 실패:", error);
      }
    })();
  }, []);

  const { data: nearbyData, isLoading: isNearbyLoading } = useNearbyMountain({
    lat: nearbyQueryCoord?.lat ?? null,
    lng: nearbyQueryCoord?.lng ?? null,
  });

  // 명시적으로 고른 산(드롭다운 선택 또는 코스 상세에서 진입). 없으면 null
  const chosenMountainId = selectedMountainId;

  // 세션이 생성되는 산 — 명시적으로 고른 산 > 현재 위치 기반
  const sessionMountainId = chosenMountainId ?? nearbyData?.mountain?.mountainId;

  // 고른 산은 근처 산과 다를 수 있어 이름·좌표·코스를 따로 조회한다.
  const { data: chosenMountainDetail, isLoading: isChosenMountainLoading } =
    useMountainDetail(chosenMountainId ?? 0);
  // 우선순위: 복원된 세션(서버 값) > 고른 산 조회 > 현재 위치 기반
  const sessionMountainName =
    restoredMountainName ??
    (chosenMountainId != null
      ? chosenMountainDetail?.mountain?.name
      : nearbyData?.mountain?.name);

  // 화면에 쓰는 산과 코스 — 고른 산이 있으면 그 산, 없으면 근처 산
  const activeMountain =
    chosenMountainId != null
      ? chosenMountainDetail?.mountain
      : nearbyData?.mountain;
  const activeCourses =
    chosenMountainId != null
      ? chosenMountainDetail?.courses
      : nearbyData?.courses;
  const isActiveLoading =
    chosenMountainId != null ? isChosenMountainLoading : isNearbyLoading;

  // 진입 시 첫 코스를 기본 선택 — 지도에 코스가 보이는 상태가 기본값이다.
  // "코스 선택 안 함"을 직접 고른 경우(isFreeSelected)와 트래킹 중에는 건드리지 않고,
  // 산을 바꾸면 선택이 초기화되므로 바뀐 산의 첫 코스가 다시 선택된다.
  useEffect(() => {
    if (isTracking || isFreeSelected || selectedCourseId != null) return;
    const firstCourseId = activeCourses?.find(
      (c) => c.courseId != null,
    )?.courseId;
    if (firstCourseId == null) return;
    setSelectedCourseId(String(firstCourseId));
  }, [activeCourses, isTracking, isFreeSelected, selectedCourseId]);

  // 드롭다운 후보 — 전체 산 목록에서 현재 위치에 가까운 순으로 3개. 활성 산은 항상 포함
  const { data: mountainsPage } = useMountains({ size: 100 });
  const mountainOptions = useMemo<MountainOption[]>(() => {
    const all = (mountainsPage?.content ?? []).filter(
      (m): m is typeof m & { mountainId: number; name: string } =>
        m.mountainId != null && m.name != null,
    );
    const origin = userLocation;
    const nearest = origin
      ? [...all]
          .filter((m) => m.latitude != null && m.longitude != null)
          .sort(
            (a, b) =>
              haversineMeters(origin, {
                latitude: a.latitude!,
                longitude: a.longitude!,
              }) -
              haversineMeters(origin, {
                latitude: b.latitude!,
                longitude: b.longitude!,
              }),
          )
      : all;
    const top = nearest.slice(0, 3);
    const activeId = activeMountain?.mountainId;
    if (
      activeId != null &&
      activeMountain?.name &&
      !top.some((m) => m.mountainId === activeId)
    ) {
      top.unshift({ mountainId: activeId, name: activeMountain.name });
    }
    return top.map(({ mountainId, name }) => ({ mountainId, name }));
  }, [mountainsPage, userLocation, activeMountain]);

  const handlePhotoWindow = useCallback((payload: PhotoWindowPayload) => {
    console.log("[PhotoWindow] 수신:", JSON.stringify(payload));
    if (payload.status === "OPEN") {
      setPhotoWindow(payload);
    } else {
      setPhotoWindow(null);
    }
  }, []);

  /**
   * 정상 도달(TRACKING_SUMMIT_REACHED) — 정상 인증 시트를 띄운다.
   *
   * 페이로드를 인증 사진 창으로 확보해 둔다. 백엔드 ±10% 윈도우 특성상
   * 4/4 촬영 창은 정상까지 거리의 90% 지점에서 열리는데, GPS가 드물어
   * 그 구간을 건너뛰면 photo 4/4가 발송되지 않는다. 정상 알림에 물려두면
   * 그 경우에도 정상 인증 사진을 찍을 수 있다.
   */
  const handleSummitReached = useCallback((payload: PhotoWindowPayload) => {
    console.log("[Summit] 정상 도달 수신:", JSON.stringify(payload));
    summitPhotoWindowRef.current = payload;
    setSummitMilestoneIndex(payload.milestoneIndex);
    setShowSummitSheet(true);
  }, []);

  // 소켓 페이로드는 milestoneDistanceM, FCM은 milestoneDistance로 필드명이 달라 변환한다
  const handleSocketSummitReached = useCallback(
    (payload: SummitReachedPayload) =>
      handleSummitReached({
        milestoneIndex: payload.milestoneIndex,
        milestoneDistance: payload.milestoneDistanceM,
        status: "OPEN",
        openedAt: payload.reachedAt ?? new Date().toISOString(),
      }),
    [handleSummitReached],
  );

  const {
    connect: connectSocket,
    disconnect: disconnectSocket,
    subscribePhotoWindow,
    publishGps,
  } = useTrackingSocket({
    onPhotoWindow: handlePhotoWindow,
    onSummitReached: handleSocketSummitReached,
  });

  // sessionId를 ref로 미러링 — 위치 콜백에서 항상 최신 값 참조
  const sessionIdRef = useRef<number | null>(null);
  sessionIdRef.current = sessionId;

  // 포어그라운드 watch + 백그라운드 task 공용 위치 업데이트 핸들러
  // 동일/과거 타임스탬프는 무시해 두 소스 동시 수신 시 좌표·publish 중복 방지
  const handleLocationUpdate = useCallback(
    (loc: {
      latitude: number;
      longitude: number;
      altitude: number | null;
      accuracy?: number | null;
      timestamp: number;
    }) => {
      if (loc.timestamp && loc.timestamp <= lastLocationTsRef.current) return;
      lastLocationTsRef.current = loc.timestamp || Date.now();

      const { latitude, longitude, altitude, accuracy, timestamp } = loc;

      // GPS 튐 좌표 제거 — 직전 채택 좌표 대비 비현실적 점프/저정확도 좌표는 버림
      const last = lastAcceptedCoordRef.current;
      if (last) {
        const dist = haversineMeters(last, { latitude, longitude });
        const dtSec = (timestamp - last.timestamp) / 1000;
        const speed = dtSec > 0 ? dist / dtSec : 0;
        const inaccurateJump =
          accuracy != null &&
          accuracy > MAX_LOCATION_ACCURACY_M &&
          dist > MAX_LOCATION_ACCURACY_M;
        const teleport = dist > MIN_JUMP_M && speed > MAX_SPEED_MPS;
        // 마커·경로·publish 모두 스킵 (다음 좌표는 마지막 정상 좌표 기준으로 재판정)
        if (inaccurateJump || teleport) return;
      }
      lastAcceptedCoordRef.current = { latitude, longitude, timestamp };

      setUserLocation({ latitude, longitude, altitude });
      setMarkerCoord({ latitude, longitude });

      // 마커는 매 좌표마다 움직이되, 경로는 일정 거리 이상 이동했을 때만 남긴다
      const coord = { latitude, longitude };
      if (
        shouldAppendCoord(
          lastRecordedCoordRef.current,
          coord,
          MIN_RECORD_DISTANCE_M,
        )
      ) {
        lastRecordedCoordRef.current = coord;
        setRecordedCoords((prev) => [...prev, coord]);
      }

      const sid = sessionIdRef.current;
      if (
        sid != null &&
        timestamp - lastPublishTsRef.current >= MIN_GPS_PUBLISH_INTERVAL_MS
      ) {
        lastPublishTsRef.current = timestamp;
        publishGps(sid, {
          lat: latitude,
          lng: longitude,
          altitude,
          recordedAt: new Date(timestamp).toISOString(),
        });
      }
    },
    [publishGps],
  );

  // 백그라운드 task 전용 핸들러 — 포어그라운드에서는 watch가 담당하므로 무시
  // (두 스트림이 동시에 처리되면 좌표·publish가 이중으로 발생)
  const handleBackgroundLocationUpdate = useCallback(
    (loc: {
      latitude: number;
      longitude: number;
      altitude: number | null;
      accuracy?: number | null;
      timestamp: number;
    }) => {
      if (AppState.currentState === "active") return;
      handleLocationUpdate(loc);
    },
    [handleLocationUpdate],
  );

  // 포어그라운드 여부 — 위치 스트림 배타 제어용 (active ↔ background/inactive)
  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState === "active",
  );
  useAppState(
    useCallback((state) => setIsAppActive(state === "active"), []),
  );

  // 포어그라운드 FCM 수신 (백그라운드는 OS가 시스템 알림으로 자동 처리)
  useTrackingFcm({
    enabled: isTracking,
    onPhotoWindow: handlePhotoWindow,
    onSummitReached: handleSummitReached,
  });

  const { mutate: startSession } = useStartTrackingSession();
  const { mutate: pauseSession } = usePauseTrackingSession();
  const { mutate: resumeSession } = useResumeTrackingSession();
  const { mutate: completeSession } = useCompleteTrackingSession();
  const { mutate: abandonSession } = useAbandonTrackingSession();
  const { mutateAsync: savePhoto } = useSaveTrackingPhoto();
  const { data: activeSession, refetch: refetchActiveSession } =
    useActiveTrackingSession();
  const { data: profile } = useProfile();

  // 트래킹 탭 진입 로깅 — 세션 복원과 무관하게 진입 시 1회
  useFocusEffect(
    useCallback(() => {
      logAnalyticsEvent("tracking_tab_view");
    }, []),
  );

  // 앱 재진입 시 진행 중인 세션 복원
  useFocusEffect(
    useCallback(() => {
      // 이미 트래킹 중이면 재조회 불필요
      if (isTracking) return;
      refetchActiveSession();
    }, [isTracking, refetchActiveSession]),
  );

  useEffect(() => {
    if (!activeSession?.sessionId) return;
    if (isTracking) return; // 이미 복원된 경우 무시

    const status = activeSession.status;
    if (status === "IN_PROGRESS" || status === "PAUSED") {
      setSessionId(activeSession.sessionId);
      setRestoredMountainName(activeSession.mountainName ?? null);
      // 강제 종료 후 재진입 시 시작 때 확정한 큐레이션 유입 복원 — 완료 이벤트용
      sessionCurationRef.current = getTrackingCuration(activeSession.sessionId);
      // 복원된 산행을 마친 뒤 이전 후보가 다음 산행에 붙지 않게 한다
      pendingCurationRef.current = null;
      setIsTracking(true);
      setIsPaused(status === "PAUSED");
      // 코스 정보 복원
      if (activeSession.isFreeRecording) {
        setIsFreeMode(true);
      } else if (activeSession.courseId != null) {
        setSelectedCourseId(String(activeSession.courseId));
        setIsFreeMode(false);
      }
      connectSocket(activeSession.sessionId);
      // GPS 추적 재시작 — 백그라운드 포함
      sessionIdRef.current = activeSession.sessionId;
      lastLocationTsRef.current = 0;
      lastPublishTsRef.current = 0;
      lastAcceptedCoordRef.current = null;
      lastRecordedCoordRef.current = null;
      setLocationTaskCallback(handleBackgroundLocationUpdate);
      startLocationTask().catch((err) =>
        console.warn("[Location] 백그라운드 위치 재시작 실패:", err),
      );
      // 강제 종료 후 재진입 시 이미 촬영한 사진 복원 — 레일 썸네일과
      // 라이브 액티비티 "남은 사진 장수" 둘 다. 서버 목록 기준, 로컬 파일이 있으면 붙인다
      {
        const restoringPhotoSessionId = activeSession.sessionId;
        restoreTrackingPhotos(restoringPhotoSessionId).then((photos) => {
          if (
            !isMountedRef.current ||
            sessionIdRef.current !== restoringPhotoSessionId
          )
            return;
          const restoredPhotos = photos.slice(0, MAX_TRACKING_PHOTOS);
          photosTakenRef.current = restoredPhotos.length;
          // 나갔다 들어와도 이미 찍은 마일스톤은 다시 못 찍게 한다
          capturedMilestonesRef.current = new Set(
            restoredPhotos.map((p) => p.milestoneIndex),
          );
          setPhotosTaken(restoredPhotos.length);
          setTrackingPhotos(restoredPhotos);
        });
      }
      // 강제 종료 후 재진입 시 저장된 이동 경로(회색 polyline) 복원.
      // 코스 모드도 지나간 구간을 덮어야 하므로 모드와 무관하게 복원한다
      {
        // 요청 시점의 세션 ID를 캡처 — 응답 지연 중 다른 세션으로 바뀌면 폐기
        const restoringSessionId = activeSession.sessionId;
        fetchSessionTrack(restoringSessionId).then((saved) => {
          if (
            !isMountedRef.current ||
            sessionIdRef.current !== restoringSessionId ||
            saved.length === 0
          )
            return;
          // fetch 지연 중 도착한 신규 좌표는 뒤에 유지
          setRecordedCoords((prev) =>
            prev.length ? [...saved, ...prev] : saved,
          );
        });
      }
      // 강제 종료 후 재진입 시 경과 시간을 서버 기준으로 복원 (0으로 초기화 방지)
      // 등산 시간 = (기준 시각 - 시작 시각) - 누적 일시정지 시간
      //   IN_PROGRESS: 기준 시각 = 현재, PAUSED: 기준 시각 = 일시정지 시각(시간 정지)
      elapsedSecondsRef.current = (() => {
        const startedMs = activeSession.startedAt
          ? new Date(activeSession.startedAt).getTime()
          : NaN;
        if (Number.isNaN(startedMs)) return 0;
        const pausedTotal = activeSession.pausedSecondsTotal ?? 0;
        const refMs =
          status === "PAUSED" && activeSession.pausedAt
            ? new Date(activeSession.pausedAt).getTime()
            : Date.now();
        if (Number.isNaN(refMs)) return 0;
        return Math.max(
          0,
          Math.floor((refMs - startedMs) / 1000) - pausedTotal,
        );
      })();
    }
  }, [activeSession]);

  const selectedCourseId_num = parsePositiveIntId(selectedCourseId);
  const { data: courseDetail } = useCourseDetail(
    isFreeMode ? null : selectedCourseId_num,
  );
  const { data: liveActivityCourse } = useLiveActivityCourse(
    isFreeMode ? null : selectedCourseId,
  );
  const courseCoords = useMemo(
    () => smoothCourseCoords(parseCoursePolyline(courseDetail?.polyline)),
    [courseDetail?.polyline],
  );

  // 서버 스펙상 세그먼트 필드가 모두 optional이다. 값이 빠진 세그먼트는 그릴 수
  // 없으므로 미리 걸러내고, 남은 게 없으면 단일 노란 경로로 폴백한다.
  const validCourseSegments = useMemo(
    () =>
      (courseDetail?.segments ?? []).filter(
        (
          s,
        ): s is {
          startIdx: number;
          endIdx: number;
          grade: NonNullable<(typeof s)["grade"]>;
        } => s.startIdx != null && s.endIdx != null && s.grade != null,
      ),
    [courseDetail?.segments],
  );

  // 코스 전체 거리·시간 — 한 출처에서 확정한다.
  // liveActivityCourse와 courseDetail은 서로 다른 쿼리라 도착 순서가 다르고
  // 값의 출처도 달라(polyline 누적 vs 코스 메타), 섞어 쓰면 전체 ≠ 정상 + 하산이 된다.
  const courseTotalDistanceM = Math.round(
    liveActivityCourse?.totalDistance ?? courseDetail?.distance ?? 0,
  );
  const courseTotalDurationMin = Math.round(
    liveActivityCourse?.estimatedTime ?? courseDetail?.duration ?? 0,
  );

  // 정상까지 거리.
  // 서버 값을 우선 쓴다 — 마일스톤 푸시가 오는 지점과 같은 값이라 화면 표시와
  // 알림 시점이 일치한다. 정상 좌표가 없어 서버가 계산하지 못한 코스는
  // "같은 출처"의 절반으로 폴백한다. courseDetail 기준으로 폴백하면
  // liveActivityCourse만 먼저 도착한 순간 정상 값이 0이 되어 하산이 코스 전체가 된다.
  const summitDistanceM = Math.round(
    liveActivityCourse?.summitDistance ?? courseTotalDistanceM / 2,
  );

  // 하산 구간 = 코스 전체 − 정상까지
  const descentDistanceM = Math.max(0, courseTotalDistanceM - summitDistanceM);

  // altitudes 문자열에서 최고 고도(m) 파싱
  const peakAltitudeM = useMemo(() => {
    const raw = courseDetail?.altitudes;
    console.log(
      "[Altitudes] raw type:",
      typeof raw,
      "isArray:",
      Array.isArray(raw),
      "value:",
      raw == null ? "NULL" : String(raw).slice(0, 50),
    );
    if (!raw) return null;
    try {
      const values: number[] = Array.isArray(raw)
        ? (raw as number[]).filter((n) => !isNaN(n) && n > 0)
        : String(raw)
            .replace(/^\[|\]$/g, "")
            .split(",")
            .map(Number)
            .filter((n) => !isNaN(n) && n > 0);
      console.log(
        "[Altitudes] values.length:",
        values.length,
        "max:",
        values.length > 0 ? Math.max(...values) : "N/A",
      );
      if (values.length > 0) return Math.round(Math.max(...values));
    } catch (e) {
      console.warn("[Altitudes] 파싱 실패:", e);
    }
    return null;
  }, [courseDetail?.altitudes]);

  const selectedCourse = useMemo(
    (): Course => ({
      id: String(courseDetail?.id ?? ""),
      name: courseDetail?.name ?? "",
      difficulty: DIFFICULTY_KO[courseDetail?.difficulty ?? ""] ?? "중급",
      altitudeNm: peakAltitudeM,
      distanceKm: Math.round(courseTotalDistanceM / 100) / 10,
      summitDistanceM,
      descentDistanceM,
      durationHours: Math.floor(courseTotalDurationMin / 60),
      durationMinutes: courseTotalDurationMin % 60,
      coordinates: [],
      centerLatitude: 0,
      centerLongitude: 0,
      zoom: 14,
    }),
    [
      courseDetail,
      peakAltitudeM,
      courseTotalDistanceM,
      courseTotalDurationMin,
      summitDistanceM,
      descentDistanceM,
    ],
  );

  // 코스 오버레이 — 코스가 바뀔 때만 다시 만든다 (실시간 좌표와 분리)
  const courseOverlays = useMemo(
    () => (
      <>
        {/* 코스 경로 — segments 경사 등급별 색상 / 없으면 단일 노란 polyline */}
        {courseCoords.length > 1 && (
          <>
            {validCourseSegments.length ? (
              <>
                {/* 흰색 베이스 — 가장자리 border 역할 */}
                <NaverMapPathOverlay
                  coords={courseCoords}
                  width={POLYLINE_WIDTH.base}
                  color={COLOR_WHITE}
                  outlineWidth={1}
                  outlineColor={COLOR_WHITE}
                />
                {/* 컬러 segments — 베이스 위에 얹어서 가장자리만 흰색으로 보임 */}
                {mergeShortSegments(validCourseSegments).map((seg, i) => {
                  const coords = courseCoords.slice(
                    seg.startIdx,
                    seg.endIdx + 1,
                  );
                  if (coords.length < 2) return null;
                  const { color } =
                    SEGMENT_COLORS[seg.grade] ?? SEGMENT_COLORS.FLAT;
                  return (
                    <NaverMapPathOverlay
                      key={i}
                      coords={coords}
                      width={POLYLINE_WIDTH.colored}
                      color={color}
                      outlineWidth={1}
                      outlineColor={color}
                    />
                  );
                })}
              </>
            ) : (
              <>
                <NaverMapPathOverlay
                  coords={courseCoords}
                  width={POLYLINE_WIDTH.base}
                  color={COLOR_WHITE}
                  outlineWidth={1}
                  outlineColor={COLOR_WHITE}
                />
                <NaverMapPathOverlay
                  coords={courseCoords}
                  width={POLYLINE_WIDTH.colored}
                  color="#FFD40D"
                  outlineWidth={1}
                  outlineColor="#FFD40D"
                />
              </>
            )}
            <NaverMapMarkerOverlay
              latitude={courseCoords[0].latitude}
              longitude={courseCoords[0].longitude}
              width={34}
              height={45}
              anchor={{ x: 0.5, y: 1 }}
            >
              <PinMarkerIcon fill="#507EF4" stroke="#2563EB" label="출발" />
            </NaverMapMarkerOverlay>
            <NaverMapMarkerOverlay
              latitude={courseCoords[courseCoords.length - 1].latitude}
              longitude={courseCoords[courseCoords.length - 1].longitude}
              width={34}
              height={45}
              anchor={{ x: 0.5, y: 1 }}
            >
              <PinMarkerIcon fill="#FF5249" stroke="#DC2626" label="도착" />
            </NaverMapMarkerOverlay>
            {/* 정상 마커 — 코스 거리의 1/2 지점 */}
            <NaverMapMarkerOverlay
              latitude={
                courseCoords[Math.floor(courseCoords.length / 2)].latitude
              }
              longitude={
                courseCoords[Math.floor(courseCoords.length / 2)].longitude
              }
              width={34}
              height={45}
              anchor={{ x: 0.5, y: 1 }}
            >
              <PinMarkerIcon fill="#00D864" stroke="#16A34A" label="정상" />
            </NaverMapMarkerOverlay>
          </>
        )}
      </>
    ),
    [courseCoords, validCourseSegments],
  );

  // 사용자가 지나간 경로 — 회색 polyline. 코스 모드에선 코스 색 구간 위를 덮고,
  // 자유기록에선 출발/도착 마커까지 함께 그린다
  const recordedPathOverlays = useMemo(
    () => (
      <>
        {recordedCoords.length > 1 && (
          <NaverMapPathOverlay
            coords={recordedCoords}
            width={POLYLINE_WIDTH.colored}
            color={COLOR_TRAVELED}
            outlineWidth={1}
            outlineColor={COLOR_WHITE}
            zIndex={1}
          />
        )}
        {isFreeMode && recordedCoords.length > 0 && (
          <>
            <NaverMapMarkerOverlay
              latitude={recordedCoords[0].latitude}
              longitude={recordedCoords[0].longitude}
              width={34}
              height={45}
              anchor={{ x: 0.5, y: 1 }}
            >
              <PinMarkerIcon fill="#507EF4" stroke="#2563EB" label="출발" />
            </NaverMapMarkerOverlay>
            {/* 도착 마커 — 트래킹 종료 후에만 표시 */}
            {!isTracking && recordedCoords.length > 1 && (
              <NaverMapMarkerOverlay
                latitude={recordedCoords[recordedCoords.length - 1].latitude}
                longitude={recordedCoords[recordedCoords.length - 1].longitude}
                width={34}
                height={45}
                anchor={{ x: 0.5, y: 1 }}
              >
                <PinMarkerIcon fill="#FF5249" stroke="#DC2626" label="도착" />
              </NaverMapMarkerOverlay>
            )}
          </>
        )}
      </>
    ),
    [isFreeMode, recordedCoords, isTracking],
  );

  // [DEV] 코스 좌표를 빠르게 publish — 백엔드 마일스톤 트리거 테스트용

  // 트래킹 시작 전, polyline 로드 시 전체 경로가 보이도록 카메라 맞춤 (코스 미리보기)
  // 트래킹 중에는 현위치 follow가 카메라를 담당하므로 전체 맞춤을 하지 않음
  useEffect(() => {
    if (isTracking) return;
    if (courseCoords.length < 2) return;

    const timer = setTimeout(() => {
      const lats = courseCoords.map((c) => c.latitude);
      const lngs = courseCoords.map((c) => c.longitude);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const padding = 0.15;
      mapRef.current?.animateCameraWithTwoCoords({
        coord1: {
          latitude: minLat - (maxLat - minLat) * padding,
          longitude: minLng - (maxLng - minLng) * padding,
        },
        coord2: {
          latitude: maxLat + (maxLat - minLat) * padding,
          longitude: maxLng + (maxLng - minLng) * padding,
        },
        duration: 500,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [courseDetail?.polyline, isTracking]);

  // 진입 시 카메라를 근처 산으로 1회 이동 — 근처 산이 없으면 현위치
  const didInitialCameraMoveRef = useRef(false);
  // 사용자가 먼저 지도를 움직였으면 뒤늦게 도착한 좌표로 덮어쓰지 않음
  const didUserMoveMapRef = useRef(false);
  useEffect(() => {
    if (didInitialCameraMoveRef.current || didUserMoveMapRef.current) return;
    // 트래킹이 시작되면 초기 이동은 포기 — 종료 후 카메라가 뒤늦게 튀는 것 방지
    if (isTracking) {
      didInitialCameraMoveRef.current = true;
      return;
    }
    // 코스가 선택돼 있으면 위 전체맞춤 effect가 담당 (polyline 로딩 중 이중 이동 방지)
    if (selectedCourseId != null || courseCoords.length >= 2) return;

    const target =
      activeMountain?.latitude != null && activeMountain?.longitude != null
        ? {
            latitude: activeMountain.latitude,
            longitude: activeMountain.longitude,
            zoom: 12,
          }
        : !isNearbyLoading && userLocation
          ? {
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
              zoom: 15,
            }
          : null;
    if (!target) return;

    didInitialCameraMoveRef.current = true;
    mapRef.current?.animateCameraTo({ ...target, duration: 500 });
  }, [
    selectedCourseId,
    activeMountain,
    isNearbyLoading,
    userLocation,
    isTracking,
    courseCoords.length,
  ]);

  // 드롭다운에서 산을 고르면 그 산으로 카메라 이동. 초기 이동 effect는 1회만 돌고
  // 잠기므로 따로 둔다. 상세 조회가 끝나 좌표가 생긴 뒤에 움직이고, 같은 산으로는
  // 다시 움직이지 않는다. 사용자가 고른 것이니 이전 지도 조작 여부는 무시한다.
  const cameraMovedToMountainIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (isTracking || selectedMountainId == null) return;
    if (cameraMovedToMountainIdRef.current === selectedMountainId) return;
    if (
      activeMountain?.mountainId !== selectedMountainId ||
      activeMountain.latitude == null ||
      activeMountain.longitude == null
    )
      return;

    cameraMovedToMountainIdRef.current = selectedMountainId;
    mapRef.current?.animateCameraTo({
      latitude: activeMountain.latitude,
      longitude: activeMountain.longitude,
      zoom: 12,
      duration: 500,
    });
  }, [selectedMountainId, activeMountain, isTracking]);

  // 트래킹 시작/종료 시 follow 모드 토글
  // 트래킹 중(코스·자유기록 공통): 현위치가 지도 중앙에 오도록 follow 활성
  // (사용자가 직접 지도를 조작하면 onCameraChanged에서 follow 해제)
  useEffect(() => {
    setIsFollowingUser(isTracking);
  }, [isTracking]);

  // 트래킹 중 실시간 위치 마커 카메라 추적 (사용자가 직접 조작하면 follow 해제)
  useEffect(() => {
    if (!isFollowingUser || !markerCoord) return;
    mapRef.current?.animateCameraTo({
      latitude: markerCoord.latitude,
      longitude: markerCoord.longitude,
      zoom: 15,
      duration: 800,
    });
  }, [markerCoord, isFollowingUser]);

  // 포어그라운드 실시간 위치 추적 — 앱이 열려 있는 동안 마커/경로 갱신을 담당.
  // 백그라운드 task는 "항상" 위치 권한이 있어야 시작되므로, 권한을 "앱 사용 중"만
  // 허용한 경우 마커가 갱신되지 않던 문제를 해결한다.
  // 백그라운드 진입 시에는 watch를 해제해 task와의 이중 GPS 스트림을 방지한다.
  useEffect(() => {
    if (!isTracking || !isAppActive) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;
        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 2000,
            distanceInterval: 5,
          },
          (loc) =>
            handleLocationUpdate({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              altitude: loc.coords.altitude,
              accuracy: loc.coords.accuracy,
              timestamp: loc.timestamp,
            }),
        );
        // await 도중 언마운트/트래킹 종료된 경우 즉시 해제
        if (cancelled) {
          sub.remove();
          sub = null;
        }
      } catch (err) {
        console.warn("[Location] 포어그라운드 위치 추적 실패:", err);
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [isTracking, isAppActive, handleLocationUpdate]);

  const startCountdown = (freeMode = false) => {
    setIsFreeMode(freeMode === true); // 이벤트 객체 등 non-boolean 방지
    setRestoredMountainName(null);
    setCountdown(3);
  };

  // 현위치 ~ 근처 산 거리(m), 좌표 없으면 null
  const activeMountainDistanceM = useMemo(() => {
    if (!userLocation) return null;
    const latitude = activeMountain?.latitude;
    const longitude = activeMountain?.longitude;
    if (latitude == null || longitude == null) return null;
    return haversineMeters(userLocation, { latitude, longitude });
  }, [userLocation, activeMountain]);

  const handleFreeRecord = () => {
    logAnalyticsEvent("free_record_start_click", {
      mountain_name: sessionMountainName,
    });

    // 산을 직접 고른 경우(드롭다운·코스 상세 진입)엔 거리 판정 제외
    if (chosenMountainId != null) {
      startCountdown(true);
      return;
    }
    if (
      activeMountain?.mountainId == null ||
      activeMountainDistanceM == null ||
      activeMountainDistanceM > FREE_RECORD_MAX_DISTANCE_M
    ) {
      setShowNoNearbyMountainModal(true);
      return;
    }
    startCountdown(true);
  };

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);

      // 트래킹 세션 시작 API 호출
      const mountainId = sessionMountainId;

      // 산이 없으면 세션 생성 불가 — isTracking만 켜면 GPS·소켓 없이 화면만 트래킹 중이 됨
      if (mountainId == null) {
        setIsFreeMode(false);
        setShowNoNearbyMountainModal(true);
        return;
      }

      setIsTracking(true);
      startSession(
        {
          mountainId,
          courseId: isFreeMode
            ? undefined
            : (selectedCourseId_num ?? undefined),
          isFreeRecording: isFreeMode,
        },
        {
          onSuccess: (data) => {
            if (!isMountedRef.current) return;
            if (data.sessionId != null) {
              const sid = data.sessionId;
              // 큐레이션에서 고른 산으로 시작한 경우에만 이 세션에 유입을 묶는다.
              // 드롭다운으로 다른 산을 골랐으면 큐레이션 산행이 아니다
              const pending = pendingCurationRef.current;
              pendingCurationRef.current = null;
              const curation: TrackingCuration | null =
                pending != null && pending.mountainId === mountainId
                  ? {
                      source: pending.source,
                      mountainId,
                      courseId: isFreeMode ? null : selectedCourseId_num,
                    }
                  : null;
              sessionCurationRef.current = Promise.resolve(curation);
              if (curation) void saveTrackingCuration(sid, curation);
              // sessionId가 없으면 소켓·위치 추적이 시작되지 않아 실질적으로
              // 기록이 시작된 것이 아니므로, 확정된 뒤에 기록한다
              logAnalyticsEvent("tracking_started", {
                tracking_type: isFreeMode ? "free" : "course",
                mountain_name: sessionMountainName,
                course_name: isFreeMode ? "" : selectedCourse.name,
                ...curationParams(curation),
              });
              setSessionId(sid);
              sessionIdRef.current = sid;
              // 세션 ID 확정 후 웹소켓 연결 및 photo-window 구독
              connectSocket(sid);
              // GPS 추적 시작 — 백그라운드 포함
              setRecordedCoords([]);
              lastLocationTsRef.current = 0;
              lastPublishTsRef.current = 0;
              lastAcceptedCoordRef.current = null;
              lastRecordedCoordRef.current = null;
              setLocationTaskCallback(handleBackgroundLocationUpdate);
              startLocationTask().catch((err) => {
                console.warn("[Location] 백그라운드 위치 시작 실패:", err);
              });
            }
          },
          onError: (err: any) => {
            if (!isMountedRef.current) return;
            console.warn(
              "[Tracking] 세션 시작 실패:",
              err?.response?.data ?? err?.message ?? err,
            );
            Sentry.captureException(new Error("TrackingSessionStartFailed"));
            // API 실패 시 트래킹 상태 롤백
            setIsTracking(false);
            setIsFreeMode(false);
          },
        },
      );
      return;
    }
    const timer = setTimeout(
      () => setCountdown((c) => (c !== null ? c - 1 : null)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [countdown]);

  // 트래킹 시작 시 Live Activity 시작
  useEffect(() => {
    if (!isTracking) return;

    if (isLiveActivityEnabled) {
      if (isFreeMode) {
        LiveActivity.start({ mode: "free" }).catch((e: unknown) => {
          console.warn("[LiveActivity] start(free) 실패:", e);
        });
      } else {
        const totalMeters =
          liveActivityCourse?.totalDistance ??
          Math.round(selectedCourse.distanceKm * 1000);
        const totalMinutes =
          liveActivityCourse?.estimatedTime ??
          selectedCourse.durationHours * 60 + selectedCourse.durationMinutes;
        LiveActivity.start({
          mode: "course",
          remainingMinutes: totalMinutes,
          remainingMeters: Math.round(totalMeters),
          progress: 0,
          remainingPhotos: MAX_TRACKING_PHOTOS - photosTaken,
        }).catch((e: unknown) => {
          console.warn("[LiveActivity] start(course) 실패:", e);
        });
      }
    } else {
      console.warn(
        "[LiveActivity] isLiveActivityEnabled=false — 환경변수 확인 필요",
      );
    }

    return () => {};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTracking, isFreeMode]);

  // 트래킹 중 경과 시간 카운트업 (일시정지 시 멈춤)
  useEffect(() => {
    if (!isTracking || isPaused) return;
    const interval = setInterval(() => {
      elapsedSecondsRef.current += 1;
    }, 1000);
    return () => clearInterval(interval);
  }, [isTracking, isPaused]);

  // 백그라운드 진입 시 시각 저장, 포어그라운드 복귀 시 차이만큼 누적
  useAppState(
    useCallback(
      (state) => {
        if (!isTracking || isPaused) return;
        if (state === "background" || state === "inactive") {
          backgroundedAtRef.current = Date.now();
        } else if (state === "active" && backgroundedAtRef.current != null) {
          const diffSeconds = Math.floor(
            (Date.now() - backgroundedAtRef.current) / 1000,
          );
          elapsedSecondsRef.current += diffSeconds;
          backgroundedAtRef.current = null;
        }
      },
      [isTracking, isPaused],
    ),
  );

  // Live Activity 업데이트 — 타이머는 timerStartEpoch로 위젯이 직접 굴리므로 매 초 보낼 필요가 없다
  useEffect(() => {
    if (!isTracking) return;

    if (isLiveActivityEnabled) {
      const elapsedSeconds = elapsedSecondsRef.current;
      // 실행 중일 때 가상 시작 시각 계산 (위젯 네이티브 타이머용)
      const timerStartEpoch = !isPaused
        ? Date.now() - elapsedSeconds * 1000
        : undefined;

      if (isFreeMode) {
        LiveActivity.update({
          elapsedSeconds,
          isRunning: !isPaused,
          mode: "free",
          timerStartEpoch,
        }).catch(() => {});
      } else {
        let progress = 0;
        let remainingMeters = 0;
        let remainingMinutes = 0;

        if (liveActivityCourse && userLocation) {
          const result = calcCourseProgress(
            userLocation,
            liveActivityCourse.coordinates,
            liveActivityCourse.totalDistance,
          );
          progress = result.progress;
          remainingMeters = Math.round(result.remainingMeters);
          remainingMinutes = Math.ceil(
            liveActivityCourse.estimatedTime * (1 - progress),
          );
        } else {
          const totalSeconds =
            (selectedCourse.durationHours * 60 +
              selectedCourse.durationMinutes) *
            60;
          const totalMeters = Math.round(selectedCourse.distanceKm * 1000);
          progress =
            totalSeconds > 0 ? Math.min(elapsedSeconds / totalSeconds, 1) : 0;
          remainingMinutes = Math.ceil(
            Math.max(0, totalSeconds - elapsedSeconds) / 60,
          );
          remainingMeters = Math.round(totalMeters * (1 - progress));
        }

        LiveActivity.update({
          elapsedSeconds,
          isRunning: !isPaused,
          mode: "course",
          timerStartEpoch,
          remainingMinutes,
          remainingMeters,
          progress,
          remainingPhotos: Math.max(0, MAX_TRACKING_PHOTOS - photosTaken),
        }).catch(() => {});
      }
    }
  }, [
    isTracking,
    isPaused,
    isFreeMode,
    selectedCourse,
    liveActivityCourse,
    userLocation,
    photosTaken,
  ]);

  const pauseTracking = () => {
    setIsPaused(true);
    if (sessionId != null) {
      pauseSession(sessionId, {
        onError: (err) => {
          console.warn("[Tracking] 일시정지 실패:", err);
          Sentry.captureException(new Error("TrackingSessionPauseFailed"));
          setIsPaused(false); // API 실패 시 UI 되돌리기
        },
      });
    }
  };
  const resumeTracking = () => {
    setIsPaused(false);
    if (sessionId != null) {
      resumeSession(sessionId, {
        onError: (err) => {
          console.warn("[Tracking] 재개 실패:", err);
          Sentry.captureException(new Error("TrackingSessionResumeFailed"));
          setIsPaused(true); // API 실패 시 UI 되돌리기
        },
      });
    }
  };

  // Live Activity 버튼(pause/resume) → 앱 동기화
  // refs로 항상 최신 함수를 참조 (리스너는 isTracking 변경 시에만 재등록)
  const pauseTrackingRef = useRef(pauseTracking);
  pauseTrackingRef.current = pauseTracking;
  const resumeTrackingRef = useRef(resumeTracking);
  resumeTrackingRef.current = resumeTracking;

  useEffect(() => {
    if (!isLiveActivityEnabled || !isTracking) return;
    const sub = addLiveActivityControlListener((action) => {
      if (action === "pause") pauseTrackingRef.current();
      else resumeTrackingRef.current();
    });
    return () => sub.remove();
  }, [isTracking]);

  useEffect(() => {
    if (!isLiveActivityEnabled || !isTracking) return;
    const handleURL = ({ url }: { url: string }) => {
      try {
        const action = new URL(url).searchParams.get("action");
        if (action === "pause") {
          // AppState보다 먼저 발화할 경우 백그라운드 추적 시간을 직접 누적 후 ref 초기화
          if (backgroundedAtRef.current != null) {
            const diff = Math.floor(
              (Date.now() - backgroundedAtRef.current) / 1000,
            );
            backgroundedAtRef.current = null;
            elapsedSecondsRef.current += diff;
          }
          pauseTrackingRef.current();
        } else if (action === "resume") {
          // 일시정지 중 쌓인 stale 값이 AppState에서 더해지지 않도록 초기화
          backgroundedAtRef.current = null;
          resumeTrackingRef.current();
        }
      } catch {}
    };
    const sub = Linking.addEventListener("url", handleURL);
    return () => sub.remove();
  }, [isTracking]);

  const requestStop = () => setShowStopModal(true);

  // 이미 사진을 남긴 마일스톤의 촬영 UI는 닫는다 — 배너를 내리고 카메라를 잠근다.
  // 촬영 성공/세션 복원 모두 trackingPhotos에 반영되므로 여기서 함께 파생된다.
  const capturedMilestones = useMemo(
    () => new Set(trackingPhotos.map((p) => p.milestoneIndex)),
    [trackingPhotos],
  );
  const isPhotoWindowOpen =
    photoWindow?.status === "OPEN" &&
    !capturedMilestones.has(photoWindow.milestoneIndex);
  // 정상 창은 인덱스를 아직 모를 수 있는데, 그때는 기존대로 열어둔다
  const isSummitPhotoOpen =
    hasSummited &&
    (summitMilestoneIndex == null ||
      !capturedMilestones.has(summitMilestoneIndex));

  const handleCameraPress = async () => {
    // 업로드·저장 완료 전 재진입 차단 — 상한 검사만으로는 연속 입력이 모두 통과해
    // 같은 세션에 5장째가 저장될 수 있다
    if (isSavingPhotoRef.current) return;
    isSavingPhotoRef.current = true;
    setIsSavingPhoto(true);
    try {
      // 카메라를 열기 전에 인증 창을 먼저 확정 — 촬영 도중 창이 닫혀 사진이
      // 조용히 버려지는 것을 막고, 이미 닫혔다면 촬영 전에 바로 안내한다.
      const isWindowOpen = photoWindow?.status === "OPEN";
      const activeWindow = isWindowOpen
        ? photoWindow
        : hasSummited
          ? summitPhotoWindowRef.current
          : null;

      if (activeWindow == null || sessionId == null) {
        toast.show("인증 사진을 찍을 수 있는 시간이 지났어요.", {
          type: "error",
        });
        return;
      }

      // 마일스톤당 1장. 서버는 중복을 409로 거절하지만 그때는 이미 MinIO에
      // 파일이 올라간 뒤라 고아 오브젝트가 남는다. 업로드 전에 여기서 끊는다.
      if (capturedMilestonesRef.current.has(activeWindow.milestoneIndex)) {
        toast.show("이 지점의 인증 사진은 이미 남겼어요.", { type: "error" });
        return;
      }

      // 상한 검사를 촬영 전에 한다. 카운터는 저장 성공 후에 오르므로, 검사가
      // 없으면 연속 촬영으로 4장을 넘겨 업로드할 수 있다.
      if (photosTakenRef.current >= MAX_TRACKING_PHOTOS) {
        toast.show(
          `인증 사진은 ${MAX_TRACKING_PHOTOS}장까지만 찍을 수 있어요.`,
          { type: "error" },
        );
        return;
      }

      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        console.warn("[Camera] 카메라 권한 거부됨");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      // 업로드/저장이 진행되는 동안 세션이 종료·교체될 수 있어 촬영 시점의 세션을 고정
      const capturedSessionId = sessionId;

      try {
        const capturedAt = new Date().toISOString();
        const imageUrl = await uploadTrackingPhoto(result.assets[0].uri);
        console.log("[Tracking] 인증 사진 업로드 완료:", imageUrl);

        await savePhoto({
          sessionId,
          body: {
            milestoneIndex: activeWindow.milestoneIndex,
            milestoneDistanceM: activeWindow.milestoneDistance,
            imageUrl,
            capturedAt,
            lat: userLocation?.latitude ?? 0,
            lng: userLocation?.longitude ?? 0,
            altitude: userLocation?.altitude ?? 0,
          },
        });
        console.log("[Tracking] 사진 메타 저장 완료");
        // 저장 완료 시점에 세션이 이미 바뀌었다면(종료 후 재시작 등) 새 세션 카운터에 반영하지 않음.
        // 이때는 isFreeMode·산 이름도 이미 초기화된 상태라 분석 이벤트도 함께 건너뛴다.
        const capturedPhoto: TrackingPhoto = {
          milestoneIndex: activeWindow.milestoneIndex,
          localUri: result.assets[0].uri,
          imageUrl,
        };
        // 세션을 나갔다 들어와도 썸네일이 남도록 로컬에도 둔다
        addLocalTrackingPhoto(capturedSessionId, capturedPhoto);

        if (sessionIdRef.current === capturedSessionId) {
          const nextPhotoCount = Math.min(
            photosTakenRef.current + 1,
            MAX_TRACKING_PHOTOS,
          );
          photosTakenRef.current = nextPhotoCount;
          capturedMilestonesRef.current.add(activeWindow.milestoneIndex);
          setPhotosTaken(nextPhotoCount);
          setTrackingPhotos((prev) =>
            [...prev, capturedPhoto].slice(0, MAX_TRACKING_PHOTOS),
          );

          const remainingPhotos = MAX_TRACKING_PHOTOS - nextPhotoCount;
          toast.show(
            remainingPhotos > 0
              ? `${remainingPhotos}장 더 찍을 수 있어요!`
              : "인증 사진을 모두 찍었어요!",
          );

          logAnalyticsEvent("clive_photo_taken", {
            tracking_type: isFreeMode ? "free" : "course",
            mountain_name: sessionMountainName,
            photo_order: activeWindow.milestoneIndex,
          });
        }
      } catch (err) {
        // 409 = 서버에 이 마일스톤 사진이 이미 있다. 재시도해도 같은 결과이고
        // 업로드만 또 나가므로, 이 마일스톤을 닫아 추가 업로드를 막는다.
        if (err instanceof ApiError && err.statusCode === 409) {
          console.warn(
            "[Tracking] 이미 저장된 마일스톤:",
            activeWindow.milestoneIndex,
          );
          capturedMilestonesRef.current.add(activeWindow.milestoneIndex);
          toast.show("이 지점의 인증 사진은 이미 남겼어요.", { type: "error" });
          return;
        }
        // 실제 에러를 그대로 올린다. 고정 문자열만 보내면 Sentry에 전부
        // 한 덩어리로 묶여 업로드 실패인지 중복(409)인지 구분할 수 없다.
        const statusCode = err instanceof ApiError ? err.statusCode : undefined;
        console.warn(
          `[Tracking] 인증 사진 처리 실패 (milestone=${activeWindow.milestoneIndex}, status=${statusCode ?? "-"}):`,
          err,
        );
        Sentry.captureException(err, {
          tags: { feature: "tracking-photo", statusCode: statusCode ?? "none" },
          extra: {
            sessionId: capturedSessionId,
            milestoneIndex: activeWindow.milestoneIndex,
            photosTaken: photosTakenRef.current,
          },
        });
        toast.show("사진 저장에 실패했어요. 다시 시도해주세요.", {
          type: "error",
        });
      }
    } finally {
      isSavingPhotoRef.current = false;
      if (isMountedRef.current) setIsSavingPhoto(false);
    }
  };

  /**
   * 세션을 COMPLETED로 마감한다.
   * 자유기록은 사용자가 입력한 기록 이름을 함께 보내고, 비워 보내면 서버가 기본 이름을 채운다.
   * 코스 기록은 코스명으로 표시되므로 이름을 보내지 않는다.
   */
  const runCompleteSession = () => {
    if (sessionId == null) return;

    // completeTracking이 상태를 초기화하므로 지표는 호출 전에 확정해 둔다
    const trackedMeters = totalPathMeters(recordedCoords);
    const finishedParams = {
      tracking_type: isFreeMode ? "free" : "course",
      mountain_name: sessionMountainName,
      course_name: isFreeMode ? "" : selectedCourse.name,
      distance_km: Number((trackedMeters / 1000).toFixed(2)),
      duration_min: Math.round(elapsedSecondsRef.current / 60),
    };
    // 시작 때 이 세션에 확정한 유입 — 이후 다른 큐레이션을 탐색해도 바뀌지 않는다
    const sessionCuration = sessionCurationRef.current;

    completeSession(
      { sessionId },
      {
        onSuccess: async () => {
          const curation = await sessionCuration;
          logAnalyticsEvent("tracking_finished", {
            ...finishedParams,
            ...curationParams(curation),
          });
          // 실패하면 세션이 복원될 수 있으므로 성공했을 때만 저장값을 지운다
          void clearTrackingCuration(sessionId);
        },
        onError: (err) => {
          console.warn("[Tracking] 세션 종료 실패:", err);
          Sentry.captureException(new Error("TrackingSessionCompleteFailed"));
        },
      },
    );
  };

  /** StopConfirmModal → 기록 이름 입력 후 종료 */
  const finishTracking = () => {
    setShowStopModal(false);

    // complete는 등산 기록을 생성하므로 짧은 세션은 abandon으로 폐기
    const tooShortToRecord =
      elapsedSecondsRef.current < MIN_RECORD_DURATION_SEC;

    // 기록이 남지 않으므로 이름 입력 단계도 건너뛴다
    if (tooShortToRecord) {
      if (sessionId != null) {
        abandonSession(sessionId, {
          onSuccess: () => void clearTrackingCuration(sessionId),
          onError: (err) => {
            console.warn("[Tracking] 세션 폐기 실패:", err);
            Sentry.captureException(new Error("TrackingSessionAbandonFailed"));
          },
        });
      }
      completeTracking();
      toast.show(
        `${MIN_RECORD_DURATION_SEC / 60}분 미만은 기록으로 저장되지 않아요`,
      );
      return;
    }

    runCompleteSession();
    completeTracking();
  };

  /** 트래킹 종료 후 상태 초기화 — 난이도 체감은 기록 상세 화면에서 최초 조회 시 물어본다 */
  const completeTracking = () => {
    if (isLiveActivityEnabled)
      LiveActivity.stop().catch((e: unknown) => {
        console.warn("[LiveActivity] stop() 실패:", e);
      });
    stopLocationTask().catch(() => {});
    disconnectSocket();
    setIsTracking(false);
    setIsPaused(false);
    setIsFreeMode(false);
    elapsedSecondsRef.current = 0;
    setShowSummitSheet(false);
    setHasSummited(false);
    // 세션이 끝났으니 로컬에 캐시한 인증 사진도 치운다
    if (sessionIdRef.current != null) {
      clearLocalTrackingPhotos(sessionIdRef.current);
    }
    // 완료·폐기 후 다음 산행으로 유입 정보가 새지 않게 한다.
    // 저장된 값은 서버가 종료를 확정한 뒤(complete/abandon 성공)에 지운다
    sessionCurationRef.current = null;
    pendingCurationRef.current = null;
    setSessionId(null);
    setRestoredMountainName(null);
    setPhotoWindow(null);
    setPhotosTaken(0);
    photosTakenRef.current = 0;
    capturedMilestonesRef.current = new Set();
    setTrackingPhotos([]);
    summitPhotoWindowRef.current = null;
    setSummitMilestoneIndex(null);
    // isFreeSelected는 일부러 초기화하지 않는다. 코스 기록을 마치면 그 코스가
    // 선택된 채로 남는 것과 같이, 자유 기록을 마치면 "코스 선택 안 함"이 남아야
    // 한다. 여기서 false로 되돌리면 selectedCourseId가 null인 상태와 겹쳐
    // 자동 선택 effect가 첫 코스를 다시 고른다.
    setRecordedCoords([]);
    lastRecordedCoordRef.current = null;
  };


  return (
    <View className="flex-1 bg-fill-stronger">
      {/* 트래킹 중 탭바 숨기기 */}
      <Tabs.Screen
        options={{ tabBarStyle: { display: "none" } }}
      />

      {/* 지도 영역 */}
      <View style={styles.mapContainer}>
        <NaverMapView
          ref={mapRef}
          style={styles.map}
          initialCamera={FALLBACK_CAMERA}
          isShowZoomControls={false}
          mapPadding={{
            bottom: isTracking
              ? trackingSheetHeight
              : COURSE_CAROUSEL_AREA_HEIGHT + insets.bottom,
            // 기록 전엔 뒤로가기·산 이름 칩 아래로 경로가 들어오게 여유를 둔다
            top: isTracking ? 0 : TRACKING_COURSE_CARD_TOP + HEADER_CONTROL_HEIGHT + 24,
            left: 0,
            right: 0,
          }}
          onCameraChanged={({ reason }) => {
            if (reason === "Gesture") {
              didUserMoveMapRef.current = true;
              setIsFollowingUser(false);
            }
          }}
        >
          {courseOverlays}
          {recordedPathOverlays}

          {/* 현재 사용자 위치 마커 — 삼각형(11×9) + 원(28×28), 삼각형이 원 위에 겹침 */}
          {markerCoord && isTracking && (
            <NaverMapMarkerOverlay
              latitude={markerCoord.latitude}
              longitude={markerCoord.longitude}
              width={28}
              height={34}
              anchor={{ x: 0.5, y: 0.47 }}
              onTap={() => setIsFollowingUser(true)}
            >
              {/* 총 높이: 삼각형 9 + 원 28 - 겹침 3 = 34 */}
              <View collapsable={false} style={{ width: 28, height: 34 }}>
                {/* 원 SVG — top: 6 (삼각형 9 - 겹침 3) */}
                <Svg
                  width={28}
                  height={28}
                  viewBox="0 0 28 28"
                  fill="none"
                  style={{ position: "absolute", top: 6, left: 0 }}
                >
                  <Circle cx={14} cy={10} r={7} fill="#00D864" />
                  <Circle
                    cx={14}
                    cy={10}
                    r={8.5}
                    stroke="white"
                    strokeWidth={3}
                  />
                </Svg>
                {/* 삼각형 SVG — top: 0, 가로 중앙 */}
                <Svg
                  width={11}
                  height={9}
                  viewBox="0 0 11 9"
                  fill="none"
                  style={{ position: "absolute", top: 0, left: (28 - 11) / 2 }}
                >
                  <Path
                    d="M4.28833 0.918945C4.68715 0.360597 5.51646 0.360596 5.91528 0.918945L9.51685 5.95996L9.5686 6.04004C9.80428 6.44189 9.70042 6.89069 9.48657 7.18262C9.25971 7.49219 8.83304 7.73339 8.34985 7.60645C7.44144 7.36779 6.26488 7.13965 5.10181 7.13965C3.93873 7.13965 2.76217 7.36779 1.85376 7.60645C1.37058 7.73339 0.943901 7.49219 0.717041 7.18262C0.488937 6.87123 0.386039 6.38098 0.686768 5.95996L4.28833 0.918945Z"
                    fill="#00D864"
                    stroke="white"
                  />
                </Svg>
              </View>
            </NaverMapMarkerOverlay>
          )}
        </NaverMapView>

        {/* 사진 윈도우 배너 — 지도 위 오버레이 */}
        {isTracking && isPhotoWindowOpen && (
          <View
            style={{
              position: "absolute",
              top: 124,
              left: 0,
              right: 0,
              alignItems: "center",
              zIndex: 10,
            }}
          >
            <PhotoWindowBanner
              milestoneDistance={photoWindow.milestoneDistance}
            />
          </View>
        )}
      </View>

      {/* 트래킹 중 — 우측 레일 (카메라 + 인증 사진 슬롯) */}
      {isTracking && !showSummitSheet && (
        <TrackingRail
          isPhotoWindowOpen={isPhotoWindowOpen || isSummitPhotoOpen}
          isBusy={isSavingPhoto}
          photos={trackingPhotos}
          onCameraPress={handleCameraPress}
        />
      )}

      {/* 위치 버튼 */}
      <TouchableOpacity
        className="absolute right-4 h-12 w-12 items-center justify-center rounded-full bg-fill-normal"
        style={{
          bottom: isTracking
            ? trackingSheetHeight + LOCATION_BUTTON_GAP
            : COURSE_CAROUSEL_AREA_HEIGHT + insets.bottom + LOCATION_BUTTON_GAP,
          ...SHADOW,
        }}
        onPress={() => {
          const coord = markerCoord ?? userLocation;
          if (coord) {
            mapRef.current?.animateCameraTo({
              latitude: coord.latitude,
              longitude: coord.longitude,
              zoom: 15,
            });
          }
        }}
      >
        <LocationIcon />
      </TouchableOpacity>

      {/* 기록 전 — 좌상단 뒤로가기 (탭바를 숨기므로 나갈 길이 필요) */}
      {!isTracking && (
        <TouchableOpacity
          className="absolute left-4 h-11 w-11 items-center justify-center rounded-full bg-fill-normal"
          style={{ top: TRACKING_COURSE_CARD_TOP, ...SHADOW }}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.navigate("/(tabs)");
          }}
        >
          <ChevronLeftIcon />
        </TouchableOpacity>
      )}

      {/* 기록 전 — 우상단 산 선택 드롭다운 */}
      {!isTracking && (
        <MountainDropdown
          selected={
            activeMountain?.mountainId != null && activeMountain.name
              ? { mountainId: activeMountain.mountainId, name: activeMountain.name }
              : undefined
          }
          options={mountainOptions}
          onSelect={(id) => {
            setSelectedMountainId(id);
            setSelectedCourseId(null);
            setIsFreeSelected(false);
          }}
          style={{ top: TRACKING_COURSE_CARD_TOP }}
        />
      )}

      {/* 기록 전 — 하단 코스 캐러셀 + 시작 버튼 */}
      {!isTracking && (
        <CourseCarousel
          courses={activeCourses}
          isLoading={isActiveLoading}
          selectedCourseId={isFreeSelected ? null : selectedCourseId_num}
          isFreeSelected={isFreeSelected}
          onSelectCourse={(id) => {
            setIsFreeSelected(false);
            setSelectedCourseId(String(id));
          }}
          onSelectFree={() => {
            setIsFreeSelected(true);
            setSelectedCourseId(null);
          }}
          onStart={() => {
            if (isFreeSelected) handleFreeRecord();
            else if (selectedCourseId_num != null) startCountdown(false);
          }}
          bottomInset={insets.bottom}
        />
      )}

      {/* 트래킹 중 하단 — 정상 시트 또는 상태 카드. 지도 위에 떠 있다 */}
      {isTracking && (
        <View
          className="absolute bottom-0 left-0 right-0"
          onLayout={(e: LayoutChangeEvent) =>
            setTrackingSheetHeight(e.nativeEvent.layout.height)
          }
        >
          {showSummitSheet ? (
            <SummitSheet
              onCertify={() => {
                // 정상 인증 → 인증 사진 창 확보 후 하산 시트로 전환.
                // 정상 알림으로 이미 확보해 둔 창이 있으면 유지하고(4/4 촬영
                // 창이 누락된 경우에도 촬영 가능), 없을 때만 현재 창을 쓴다.
                const summitWindow =
                  summitPhotoWindowRef.current ?? photoWindow;
                summitPhotoWindowRef.current = summitWindow;
                setSummitMilestoneIndex(summitWindow?.milestoneIndex ?? null);
                setHasSummited(true);
                setShowSummitSheet(false);
              }}
              onNotYet={() => setShowSummitSheet(false)}
            />
          ) : (
            <View style={{ paddingBottom: insets.bottom + 16 }}>
              <TrackingStatusCard
                course={isFreeMode ? null : selectedCourse}
                elapsedSecondsRef={elapsedSecondsRef}
                isPaused={isPaused}
                onPause={pauseTracking}
                onResume={resumeTracking}
                onStop={requestStop}
              />
            </View>
          )}
        </View>
      )}

      {/* 카운트다운 오버레이 */}
      {countdown !== null && countdown > 0 && (
        <CountdownOverlay
          countdown={countdown}
          onClose={() => setCountdown(null)}
        />
      )}

      {/* 자유 기록 시작 확인 모달 */}
      <FreeRecordConfirmModal
        visible={showFreeRecordModal}
        onCancel={() => setShowFreeRecordModal(false)}
        onConfirm={() => {
          setShowFreeRecordModal(false);
          startCountdown();
        }}
      />

      {/* 근처에 산이 없을 때 */}
      <NoNearbyMountainModal
        visible={showNoNearbyMountainModal}
        onClose={() => setShowNoNearbyMountainModal(false)}
      />

      {/* 기록 종료 확인 모달 */}
      <StopConfirmModal
        visible={showStopModal}
        onCancel={() => setShowStopModal(false)}
        onConfirm={finishTracking}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  mapContainer: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
});
