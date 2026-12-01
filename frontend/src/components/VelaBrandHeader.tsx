import VelaBrandMark from '@/components/VelaBrandMark';

import './VelaBrandHeader.css';

export default function VelaBrandHeader({ panel = false }: { panel?: boolean }) {
  return (
    <header className="vela-brand-header" data-panel={panel || undefined}>
      <VelaBrandMark size={panel ? 26 : 34} />
      <span>Vela</span>
    </header>
  );
}
