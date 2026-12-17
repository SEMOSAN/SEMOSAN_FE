import { MountainCard } from "@/features/mountains/components/mountain-card";
import { useRouter } from "expo-router";
import { LoadingSpinner } from "@/components/loading-spinner";
import {
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { useMountains } from "../hooks/use-mountains";
import { useThemeMountains } from "../hooks/use-theme-mountains";
import {
  Coordinates,
  filterByDifficulty,
  filterByDuration,
  filterByRegions,
  sortMountains,
} from "../modules/sort-mountains";
import { DifficultyOption } from "./difficulty-bottom-sheet";
import { Selection } from "./region-filter-content";
import { SortOption } from "./sort-bottom-sheet";

const MOUNTAIN_LIST_PAGE_SIZE = 1000;

type Props = {
  sortOption: SortOption;
  userLocation: Coordinates | undefined;
  regionSelections: Selection[];
  difficultyOptions: DifficultyOption[];
  durationRange: [number, number];
  snowThemeActive?: boolean;
};

export function MountainList({
  sortOption,
  userLocation,
  regionSelections,
  difficultyOptions,
  durationRange,
  snowThemeActive = false,
}: Props) {
  const router = useRouter();

  const { data, isPending, isError } = useMountains({
    size: MOUNTAIN_LIST_PAGE_SIZE,
  });
  const { data: snowMountains = [], isPending: snowPending } = useThemeMountains(
    snowThemeActive ? "SNOW" : null,
  );

  if (snowThemeActive) {
    if (snowPending) return <LoadingSpinner fullScreen />;
    return (
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        <View className="gap-5 px-5 py-3">
          {snowMountains.map((mountain) => (
            <TouchableOpacity
              key={mountain.mountainId}
              onPress={() => router.push(`/mountains/${mountain.mountainId}`)}
              activeOpacity={0.7}
            >
              <MountainCard mountain={mountain} />
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    );
  }

  if (isPending) return <LoadingSpinner fullScreen />;
  if (isError) return null;
  if (!data?.content) return null;

  const mountains = sortMountains(
    data?.content ?? [],
    sortOption,
    userLocation,
  );

  const filteredMountains = filterByDifficulty(
    filterByDuration(
      filterByRegions(mountains, regionSelections),
      durationRange,
    ),
    difficultyOptions,
  );

  return (
    <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
      <View className="gap-5 px-5 py-3">
        {filteredMountains.map((mountain) => (
          <TouchableOpacity
            key={mountain.mountainId}
            onPress={() => router.push(`/mountains/${mountain.mountainId}`)}
            activeOpacity={0.7}
          >
            <MountainCard mountain={mountain} />
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}
