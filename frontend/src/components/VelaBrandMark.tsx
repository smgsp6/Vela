import darkArtwork from '@/assets/vela-brand-halo-dark.svg';
import lightArtwork from '@/assets/vela-brand-halo-light.svg';
import { useTheme } from '@/hooks/useTheme';

export default function VelaBrandMark({ size, className }: { size: number; className?: string }) {
  const { isDark } = useTheme();
  return <img className={className} src={isDark ? darkArtwork : lightArtwork} alt="" width={size} height={size} />;
}
