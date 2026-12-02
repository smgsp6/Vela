import { useContext, useState } from 'react';

import { MobilePanelPageContext } from '@/components/MobilePanelSurface';
import InboundMobileFailure from './InboundMobileFailure';

export function useInboundTaskError() {
  const page = useContext(MobilePanelPageContext);
  const [error, showError] = useState<string | null>(null);

  return {
    page,
    showError,
    errorHolder: error && <InboundMobileFailure text={error} onClose={() => showError(null)} />,
  };
}
