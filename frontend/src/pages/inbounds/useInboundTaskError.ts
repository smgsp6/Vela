import { useContext } from 'react';
import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';

import { MobilePanelPageContext } from '@/components/MobilePanelSurface';

export function useInboundTaskError() {
  const page = useContext(MobilePanelPageContext);
  const [modal, errorHolder] = Modal.useModal();
  const { t } = useTranslation();

  function showError(content: string) {
    modal.error({
      title: t('somethingWentWrong'),
      content,
      okText: t('confirm'),
      mask: { closable: false },
    });
  }

  return { page, errorHolder, showError };
}
