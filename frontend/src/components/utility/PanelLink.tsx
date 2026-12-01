import type { ReactNode } from 'react';

export function panelLinkUrl(href: string): string | undefined {
  if (!href) return;
  try {
    const url = new URL(href, window.location.href);
    if (url.origin === window.location.origin && ['http:', 'https:'].includes(url.protocol)) {
      return url.href;
    }
  } catch {
    // Invalid or external addresses are available as text.
  }
}

export default function PanelLink({
  href,
  children,
  className,
  title,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const url = panelLinkUrl(href);
  return url ? (
    <a href={url} className={className} title={title} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <span className={className} title={title}>
      {children}
    </span>
  );
}
