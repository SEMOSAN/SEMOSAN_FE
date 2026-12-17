export type MountainTheme = "SNOW" | "SUNRISE";

export const THEME_CONFIG: Record<MountainTheme, { label: string }> = {
  SNOW: { label: "설산 명소 모음" },
  SUNRISE: { label: "해돋이 명소 모음" },
};

export function isMountainTheme(value: string): value is MountainTheme {
  return value === "SNOW" || value === "SUNRISE";
}
