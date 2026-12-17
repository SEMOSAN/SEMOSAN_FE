import { MountainMapItem } from "@/features/mountains/hooks/use-mountains-map";
import { MountainTheme, THEME_CONFIG } from "@/features/home/constants/theme-config";
import { MountainListResponse } from "@/types/api.generated";
import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";

type Props = {
  theme: MountainTheme;
  mountains: MountainListResponse[];
  totalElements?: number;
  scrollEnabled?: boolean;
  onMountainPress?: (mountain: MountainMapItem) => void;
};

export function ThemeBottomSheet({ theme, mountains, totalElements, scrollEnabled = false, onMountainPress }: Props) {
  const count = totalElements ?? mountains.length;
  return (
    <View className="w-full flex-1">
      <ScrollView
        className="w-full flex-1"
        contentContainerClassName="w-full px-4 pt-3 pb-4 flex-grow"
        showsVerticalScrollIndicator={false}
        scrollEnabled={scrollEnabled}
      >
        <View className="mb-3 flex-row items-center gap-1">
          <Text className="text-label-normal typo-headline-1-semi-bold">
            {THEME_CONFIG[theme].label}
          </Text>
          <Text className="text-secondary-normal typo-headline-1-semi-bold">
            {count}
          </Text>
        </View>

        <View className="w-full gap-y-3">
          {mountains.map((mountain) => (
            <ThemeMountainCard
              key={mountain.mountainId}
              mountain={mountain}
              onPress={() =>
                onMountainPress?.({
                  id: mountain.mountainId ?? 0,
                  name: mountain.name ?? "",
                  latitude: mountain.latitude ?? 0,
                  longitude: mountain.longitude ?? 0,
                  visited: false,
                  visitCount: 0,
                  themes: ["SNOW"],
                })
              }
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function ThemeMountainCard({
  mountain,
  onPress,
}: {
  mountain: MountainListResponse;
  onPress: () => void;
}) {
  const photo = mountain.imageUrls?.[0];

  return (
    <Pressable
      className="flex-row items-center gap-3"
      onPress={onPress}
      accessibilityRole="button"
    >
      <View className="h-16 w-16 overflow-hidden rounded-[10px] bg-fill-stronger">
        {photo ? (
          <Image
            source={{ uri: photo }}
            style={{ width: 64, height: 64 }}
            contentFit="cover"
          />
        ) : null}
      </View>

      <View className="flex-1 gap-0.5">
        <Text className="text-label-normal typo-body-1-normal-semi-bold" numberOfLines={1}>
          {mountain.name}
        </Text>
        <Text className="text-label-subtler typo-caption-1-medium" numberOfLines={1}>
          {mountain.address}
        </Text>
        {mountain.altitude != null && (
          <Text className="text-label-alternative typo-caption-1-medium">
            {mountain.altitude}m
          </Text>
        )}
      </View>
    </Pressable>
  );
}
