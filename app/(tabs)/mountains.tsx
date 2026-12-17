import { ResetIcon } from "@/components/icons/reset-icon";
import { SnowflakeIcon } from "@/components/icons/snowflake-icon";
import { SunriseIcon } from "@/components/icons/sunrise-icon";
import { MountainTheme } from "@/features/home/constants/theme-config";
import {
  DifficultyBottomSheet,
  DifficultyOption,
} from "@/features/mountains/components/difficulty-bottom-sheet";
import {
  DurationBottomSheet,
  formatDuration,
} from "@/features/mountains/components/duration-bottom-sheet";
import { FilterBottomSheet } from "@/features/mountains/components/filter-bottom-sheet";
import { FilterChip } from "@/features/mountains/components/filter-chip";
import { MountainList } from "@/features/mountains/components/mountain-list";
import { MountainSearchButton } from "@/features/mountains/components/mountain-search-button";
import {
  RegionFilterContent,
  Selection,
} from "@/features/mountains/components/region-filter-content";
import {
  SortBottomSheet,
  SortOption,
} from "@/features/mountains/components/sort-bottom-sheet";
import { useUserLocation } from "@/hooks/use-user-location";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type FilterKey = "인기순" | "지역" | "소요시간" | "난이도";

const SORT_LABELS: Record<SortOption, string> = {
  popularity: "인기순",
  nearby: "가까운순",
  height: "높이순",
};

function getDurationLabel(range: [number, number]): string {
  if (range[0] === 0 && range[1] === 7) return "소요시간";
  return `${formatDuration(range[0], true)}~${formatDuration(range[1], false)}`;
}

export default function MountainsScreen() {
  const insets = useSafeAreaInsets();
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const [activeThemeFilter, setActiveThemeFilter] = useState<MountainTheme | null>(null);
  const [sortOption, setSortOption] = useState<SortOption>("popularity");
  const [difficultyOptions, setDifficultyOptions] = useState<
    DifficultyOption[]
  >([]);
  const [durationRange, setDurationRange] = useState<[number, number]>([0, 7]);
  const [regionSelections, setRegionSelections] = useState<Selection[]>([]);

  const userLocation = useUserLocation();

  const resetFilters = (): void => {
    setSortOption("popularity");
    setDifficultyOptions([]);
    setDurationRange([0, 7]);
    setRegionSelections([]);
  };

  const hasActiveFilter =
    sortOption !== "popularity" ||
    difficultyOptions.length > 0 ||
    durationRange[0] !== 0 ||
    durationRange[1] !== 7 ||
    regionSelections.length > 0;

  return (
    <View className="flex-1 bg-fill-normal" style={{ paddingTop: insets.top }}>
      {/* Header */}
      <View className="h-14 flex-row items-center justify-between px-5">
        <Text className="flex-1 text-label-normal typo-headline-1-semi-bold">
          산 목록
        </Text>
        <MountainSearchButton />
      </View>

      {/* Filter bar */}
      <View style={{ height: 52 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 20,
            height: 52,
          }}
        >
          {hasActiveFilter && (
            <TouchableOpacity
              onPress={resetFilters}
              className="size-8 items-center justify-center rounded-full border border-line-subtle bg-fill-normal"
            >
              <ResetIcon />
            </TouchableOpacity>
          )}

          {/* 설산 명소 토글 칩 */}
          <TouchableOpacity
            onPress={() => setActiveThemeFilter((v) => v === "SNOW" ? null : "SNOW")}
            style={[styles.snowChip, activeThemeFilter === "SNOW" && styles.snowChipActive]}
          >
            <SnowflakeIcon size={16} />
            <Text style={[styles.snowChipLabel, activeThemeFilter === "SNOW" && styles.snowChipLabelActive]}>
              설산 명소
            </Text>
          </TouchableOpacity>

          {/* 해돋이 명소 토글 칩 */}
          <TouchableOpacity
            onPress={() => setActiveThemeFilter((v) => v === "SUNRISE" ? null : "SUNRISE")}
            style={[styles.snowChip, activeThemeFilter === "SUNRISE" && styles.snowChipActive]}
          >
            <SunriseIcon size={16} />
            <Text style={[styles.snowChipLabel, activeThemeFilter === "SUNRISE" && styles.snowChipLabelActive]}>
              해돋이 명소
            </Text>
          </TouchableOpacity>

          {(
            [
              { key: "인기순", label: SORT_LABELS[sortOption] },
              {
                key: "지역",
                label: "지역",
                isActive: regionSelections.length > 0,
                count: regionSelections.length,
              },
              {
                key: "소요시간",
                label: getDurationLabel(durationRange),
                isActive: durationRange[0] !== 0 || durationRange[1] !== 7,
              },
              {
                key: "난이도",
                label: "난이도",
                isActive: difficultyOptions.length > 0,
                count: difficultyOptions.length,
              },
            ] as {
              key: FilterKey;
              label: string;
              isActive?: boolean;
              count?: number;
            }[]
          )
            .slice()
            .sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0))
            .map(({ key, label, isActive, count }) => (
              <FilterChip
                key={key}
                label={label}
                isOpen={openFilter === key}
                isActive={isActive}
                count={count}
                onPress={() => setOpenFilter(key)}
              />
            ))}
        </ScrollView>
      </View>

      {/* 정렬 바텀시트 */}
      <SortBottomSheet
        visible={openFilter === "인기순"}
        onClose={() => setOpenFilter(null)}
        selected={sortOption}
        onSelect={setSortOption}
      />

      {/* 난이도 필터 바텀시트 */}
      <DifficultyBottomSheet
        visible={openFilter === "난이도"}
        onClose={() => setOpenFilter(null)}
        selected={difficultyOptions}
        onApply={(options) => {
          setDifficultyOptions(options);
          setOpenFilter(null);
        }}
      />

      {/* 소요시간 필터 바텀시트 */}
      <DurationBottomSheet
        visible={openFilter === "소요시간"}
        onClose={() => setOpenFilter(null)}
        low={durationRange[0]}
        high={durationRange[1]}
        onApply={(l, h) => {
          setDurationRange([l, h]);
          setOpenFilter(null);
        }}
      />

      {/* 지역 필터 바텀시트 */}
      <FilterBottomSheet
        visible={openFilter === "지역"}
        onClose={() => setOpenFilter(null)}
        title="지역"
      >
        <RegionFilterContent
          initialSelections={regionSelections}
          onApply={(selections) => {
            setRegionSelections(selections);
            setOpenFilter(null);
          }}
        />
      </FilterBottomSheet>

      <MountainList
        difficultyOptions={difficultyOptions}
        durationRange={durationRange}
        regionSelections={regionSelections}
        sortOption={sortOption}
        userLocation={userLocation}
        snowThemeActive={activeThemeFilter !== null}
        snowTheme={activeThemeFilter ?? "SNOW"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  snowChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#ffffff",
  },
  snowChipActive: {
    backgroundColor: "#464A57",
    borderColor: "#464A57",
  },
  snowChipLabel: {
    fontFamily: "Pretendard",
    fontSize: 13,
    fontWeight: "600",
    color: "#1A1B1F",
  },
  snowChipLabelActive: {
    color: "#ffffff",
  },
});
