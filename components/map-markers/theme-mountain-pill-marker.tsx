import { SnowflakeIcon } from "@/components/icons/snowflake-icon";
import { SunriseIcon } from "@/components/icons/sunrise-icon";
import { MountainTheme } from "@/features/home/constants/theme-config";
import { StyleSheet } from "react-native";
import { MountainMarkerTextBox } from "./mountain-marker-textbox";

export const THEME_MOUNTAIN_PILL_MARKER_WIDTH = 100;
export const THEME_MOUNTAIN_PILL_MARKER_HEIGHT = 24;

type Props = {
  name: string;
  theme?: MountainTheme;
  selected?: boolean;
};

const SELECTED_BG = "#464A57";

function PillLeadingIcon({ theme, size }: { theme: MountainTheme; size: number }) {
  if (theme === "SUNRISE") return <SunriseIcon size={size} />;
  return <SnowflakeIcon size={size} />;
}

export function ThemeMountainPillMarker({ name, theme = "SNOW", selected = false }: Props) {
  return (
    <MountainMarkerTextBox
      name={name}
      leading={<PillLeadingIcon theme={theme} size={14} />}
      nameColor={selected ? "#ffffff" : "#464A57"}
      style={[styles.container, selected ? { backgroundColor: SELECTED_BG } : undefined]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: "flex-start",
    height: THEME_MOUNTAIN_PILL_MARKER_HEIGHT,
    backgroundColor: "#ffffff",
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 3,
    paddingBottom: 3,
    paddingLeft: 4,
    paddingRight: 7,
    boxShadow: "0px 1px 4px 0px rgba(0, 0, 0, 0.2)",
  },
});
