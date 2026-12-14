import { MountainListResponse } from "@/types/api.generated";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";

type Props = {
  mountains: MountainListResponse[];
  scrollEnabled?: boolean;
};

export function ThemeBottomSheet({ mountains, scrollEnabled = false }: Props) {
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
            설산 명소 모음
          </Text>
          <Text className="text-secondary-normal typo-headline-1-semi-bold">
            {mountains.length}
          </Text>
        </View>

        <View className="w-full gap-y-3">
          {mountains.map((mountain) => (
            <ThemeMountainCard
              key={mountain.mountainId}
              mountain={mountain}
              onPress={() => router.push(`/mountains/${mountain.mountainId}`)}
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
