import type { ReactNode } from 'react';

export function catTabLabel(icon: ReactNode, text: ReactNode, isMobile: boolean): ReactNode {
  if (isMobile) return text;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {icon}
      <span>{text}</span>
    </span>
  );
}
