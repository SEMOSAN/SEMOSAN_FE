import SnowSvg from "@/assets/icon-snow.svg";

type Props = {
  size?: number;
};

export function SnowflakeIcon({ size = 36 }: Props) {
  return <SnowSvg width={size} height={size} />;
}
