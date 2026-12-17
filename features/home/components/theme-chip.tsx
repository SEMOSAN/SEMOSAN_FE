import { CloseSmallIcon } from "@/components/icons/close-small-icon";
import { SnowflakeIcon } from "@/components/icons/snowflake-icon";
import { SunriseIcon } from "@/components/icons/sunrise-icon";
import { MountainTheme, THEME_CONFIG } from "@/features/home/constants/theme-config";
import { StyleSheet, Text, TouchableOpacity } from "react-native";

type Props = {
  theme: MountainTheme;
  active: boolean;
  onPress: () => void;
  onClose: () => void;
};

function ThemeIcon({ theme, size }: { theme: MountainTheme; size: number }) {
  if (theme === "SUNRISE") return <SunriseIcon size={size} />;
  return <SnowflakeIcon size={size} />;
}

export function ThemeChip({ theme, active, onPress, onClose }: Props) {
  return (
    <TouchableOpacity
      onPress={active ? undefined : onPress}
      activeOpacity={active ? 1 : 0.7}
      style={[styles.chip, active && styles.chipActive]}
    >
      <ThemeIcon theme={theme} size={18} />
      <Text style={[styles.label, active && styles.labelActive]}>
        {THEME_CONFIG[theme].label}
      </Text>
      {active && (
        <TouchableOpacity
          onPress={onClose}
          hitSlop={8}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="테마 닫기"
        >
          <CloseSmallIcon size={14} color="#ffffff" />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    boxShadow: "0px 2px 4px 0px rgba(0, 0, 0, 0.15)",
  },
  chipActive: {
    backgroundColor: "#464A57",
  },
  label: {
    fontFamily: "Pretendard",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    color: "#464A57",
  },
  labelActive: {
    color: "#ffffff",
  },
  closeBtn: {
    marginLeft: 2,
  },
});
