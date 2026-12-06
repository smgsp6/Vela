import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import PanelLoading from '@/components/feedback/PanelLoading';
import './ManagementMobile.css';

export default function ManagementMobileDirectory({
  title, add, onAdd, addDisabled, backTo, open, loading, error, retry, metrics, children,
}: {
  title: string;
  add?: string;
  addDisabled?: boolean;
  backTo?: string;
  onAdd?: () => void;
  open?: boolean;
  loading?: boolean;
  error?: string;
  retry?: () => void;
  metrics?: [string, ReactNode][];
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <ManagementMobilePage title={title} backTo={backTo}>
      <div className="vela-management-resource">
        {add && onAdd && !addDisabled && <MobileSlideAdd variant="management" label={add} caption={t('appearance.slideToAdd', { action: add })}
          onAdd={onAdd} editorOpen={open} />}
        {loading ? <PanelLoading /> : error ? (
          <ClientMobileGroup>
            <p className="vela-management-note" role="alert">{error}</p>
            {retry && <ClientMobileEntry next={false} onClick={retry}>{t('refresh')}</ClientMobileEntry>}
          </ClientMobileGroup>
        ) : (
          <>
            {metrics && (
              <ClientMobileGroup>
                <dl className="vela-management-metrics">
                  {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              </ClientMobileGroup>
            )}
            {children}
          </>
        )}
      </div>
    </ManagementMobilePage>
  );
}
