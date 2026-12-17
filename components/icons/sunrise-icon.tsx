import SunriseSvg from "@/assets/icon-sunrise.svg";

type Props = { size?: number };

export function SunriseIcon({ size = 36 }: Props) {
  return <SunriseSvg width={size} height={size} />;
}
