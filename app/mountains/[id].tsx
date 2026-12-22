import { CaretLeftIcon } from "@/components/icons/caret-left-icon";
import { AmenityTab } from "@/features/mountains-detail/components/amenity-tab";
import { CourseTab } from "@/features/mountains-detail/components/course-tab";
import { MountainTabs } from "@/features/mountains-detail/components/mountain-tabs";
import { RestaurantTab } from "@/features/mountains-detail/components/restaurant-tab";
import { ReviewTab } from "@/features/mountains-detail/components/review-tab";
import { TransportTab } from "@/features/mountains-detail/components/transport-tab";
import { WeatherAccordion } from "@/features/mountains-detail/components/weather-accordion";
import {
  CURATION_EVENTS,
  parseCurationSource,
} from "@/features/home/curation-analytics";
import { MountainBookmarkButton } from "@/features/mountains/components/mountain-bookmark-button";
import { DIFFICULTY_LABEL } from "@/features/mountains/components/mountain-card";
import { COURSE_BADGE } from "@/features/mountains/constants/course-badge";
import { useMountainDetail } from "@/features/mountains/hooks/use-mountain-detail";
import { LoadingSpinner } from "@/components/loading-spinner";
import { logAnalyticsEvent } from "@/utils/analytics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type TabKey = "코스" | "교통 정보" | "편의시설" | "주변 맛집" | "등산 후기";
const TABS: TabKey[] = [
  "코스",
  "교통 정보",
  "편의시설",
  "주변 맛집",
  "등산 후기",
];
const SCREEN_WIDTH = Dimensions.get("window").width;

function ImageCarousel({
  imageUrls,
}: {
  imageUrls: string[];
}): React.JSX.Element {
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef<FlatList<string>>(null);

  function handleScroll(e: NativeSyntheticEvent<NativeScrollEvent>): void {
    const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setActiveIndex(index);
  }

  return (
    <View className="h-[284px] bg-fill-stronger">
      <FlatList
        ref={flatListRef}
        data={imageUrls}
        keyExtractor={(_, i) => String(i)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        renderItem={({ item }) => (
          item ? (
            <Image
              source={{ uri: item }}
              style={{ width: SCREEN_WIDTH, height: 284 }}
              contentFit="cover"
            />
          ) : (
            <View style={{ width: SCREEN_WIDTH, height: 284 }} className="bg-fill-stronger" />
          )
        )}
      />
      {imageUrls.length > 1 && (
        <View className="absolute bottom-[9px] left-0 right-0 flex-row justify-center gap-2">
          {Array.from({ length: Math.min(imageUrls.length, 3) }).map((_, i) => {
            const dotCount = Math.min(imageUrls.length, 3);
            const activeDot =
              imageUrls.length <= 2
                ? activeIndex
                : Math.round(
                    (activeIndex / (imageUrls.length - 1)) * (dotCount - 1),
                  );
            return (
              <View
                key={i}
                className={`size-[6px] rounded-full bg-white ${i === activeDot ? "" : "opacity-40"}`}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

export default function MountainDetailScreen() {
  const { id, source: sourceParam } = useLocalSearchParams<{
    id: string;
    source?: string;
  }>();
  const { data, isPending, isError } = useMountainDetail(Number(id));
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TabKey>("코스");

  // 홈 큐레이션(설산·해돋이)에서 들어온 경우 산 정보가 실제로 표시된 시점에
  // 명소 확인 이벤트를 1회 보낸다. 재조회·리렌더로는 다시 보내지 않고,
  // 닫았다 다시 열면 화면이 새로 마운트되어 정상적으로 다시 수집된다.
  const curationSource = parseCurationSource(sourceParam);
  const loadedMountainId = data?.mountain?.mountainId;
  const loadedMountainName = data?.mountain?.name;
  const loggedMountainViewIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (curationSource == null || isError || loadedMountainId == null) return;
    if (loggedMountainViewIdRef.current === loadedMountainId) return;
    loggedMountainViewIdRef.current = loadedMountainId;
    logAnalyticsEvent(CURATION_EVENTS[curationSource].mountainView, {
      source: curationSource,
      mountain_id: loadedMountainId,
      mountain_name: loadedMountainName,
    });
  }, [curationSource, isError, loadedMountainId, loadedMountainName]);

  if (isPending) return <LoadingSpinner fullScreen />;
  if (isError) return null;

  const visibleTabs = TABS.filter((tab) => {
    if (tab === "코스") return !!data.courses?.length;
    if (tab === "교통 정보") {
      const { publicTransport, parking } = data.transportations ?? {};
      return (
        Object.keys(publicTransport ?? {}).length > 0 ||
        Object.keys(parking ?? {}).length > 0
      );
    }
    if (tab === "편의시설") return Object.keys(data.amenities ?? {}).length > 0;
    if (tab === "주변 맛집") return !!data.restaurantSections?.length;
    if (tab === "등산 후기") return !!data.reviews?.length;
    return true;
  });

  return (
    <>
      <View className="flex-1 bg-fill-normal">
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        >
          {/* Image carousel */}
          <ImageCarousel imageUrls={data.mountain?.imageUrls ?? []} />

          {/* Content card - overlaps image with rounded top */}
          <View className="-mt-5 rounded-tl-[20px] rounded-tr-[20px] bg-fill-normal">
            {/* Mountain info */}
            <View className="gap-[7px] px-5 pt-5">
              <View className="flex-row items-center justify-between">
                <View className="mr-3 flex-1 flex-row items-end gap-3">
                  <Text className="shrink-0 text-label-normal typo-title-2-bold">
                    {data.mountain?.name}
                  </Text>
                  <Text
                    className="flex-1 pb-px text-label-subtler typo-body-2-normal-regular"
                    numberOfLines={1}
                  >
                    {data.mountain?.address}
                  </Text>
                </View>
                <MountainBookmarkButton
                  mountainId={Number(id)}
                  liked={data.mountain?.likedByMe ?? false}
                  mountainData={data.mountain ?? undefined}
                />
              </View>

              <View className="flex-row items-center gap-2">
                <Text className="text-label-subtle typo-body-2-normal-medium">
                  고도 {data.mountain?.altitude}m
                </Text>
                <View className="size-[2px] rounded-full bg-label-subtler" />
                {data.mountain?.difficulty && (
                  <Text
                    className={`typo-body-2-normal-semi-bold ${data.mountain?.difficulty && COURSE_BADGE[data.mountain.difficulty].style.text}`}
                  >
                    난이도 {DIFFICULTY_LABEL[data.mountain?.difficulty]}
                  </Text>
                )}
              </View>
            </View>

            {/* Weather accordion */}
            {data.mountain?.latitude && data.mountain?.longitude && (
              <WeatherAccordion
                latitude={data.mountain.latitude}
                longitude={data.mountain.longitude}
              />
            )}

            {/* Tab section */}
            <View className="gap-6 py-6">
              <MountainTabs
                tabs={visibleTabs}
                activeTab={activeTab}
                onTabChange={(tab) => setActiveTab(tab as TabKey)}
              />

              {/* Tab content */}

              {activeTab === "코스" && <CourseTab />}
              {activeTab === "교통 정보" && <TransportTab />}
              {activeTab === "편의시설" && <AmenityTab />}
              {activeTab === "주변 맛집" && <RestaurantTab />}
              {activeTab === "등산 후기" && <ReviewTab />}
            </View>
          </View>
        </ScrollView>

        {/* Top gradient overlay (non-interactive) */}
        <LinearGradient
          colors={["rgba(255,255,255,0.9)", "transparent"]}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 108,
          }}
          pointerEvents="none"
        />

        {/* Header with back button */}
        <View
          className="absolute left-0 right-0 top-0"
          style={{ paddingTop: insets.top }}
          pointerEvents="box-none"
        >
          <View
            className="h-14 flex-row items-center px-5"
            pointerEvents="box-none"
          >
            <Pressable onPress={() => router.back()} hitSlop={8}>
              <CaretLeftIcon />
            </Pressable>
          </View>
        </View>
      </View>
    </>
  );
}
