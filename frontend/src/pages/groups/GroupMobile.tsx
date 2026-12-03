import TrafficBreakdown from '@/components/utility/TrafficBreakdown';
import { useState, type ReactNode } from 'react';
import { CheckOutlined, ReloadOutlined, TagsOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { MobileDirectorySearch } from '@/components/MobileDirectory';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import MobileSlideAdd from '@/components/MobileSlideAdd';
import ManagementMobilePage from '@/components/ManagementMobilePage';
import PanelLoading from '@/components/feedback/PanelLoading';
import type { ClientRecord, GroupSummary } from '@/schemas/client';
import { SizeFormatter } from '@/utils';
import HostGroupSelect from './HostGroupSelect';
import './GroupMobile.css';

export function GroupMobileDirectory({
  groups, counts, traffic, loading, error, retry, onCreate, onSelect, slideOpen,
}: {
  groups: GroupSummary[];
  counts: { groups: number; clients: number };
  traffic: { download: number; upload: number; total: number };
  loading: boolean;
  error: string;
  retry: () => void;
  onCreate: () => void;
  onSelect: (group: GroupSummary) => void;
  slideOpen: boolean;
}) {
  const { t } = useTranslation();
  return (
    <ManagementMobilePage title={t('menu.groups')}>
      <div className="vela-group-mobile-directory">
        <MobileSlideAdd
          variant="management"
          label={t('pages.groups.addGroup')}
          caption={t('appearance.slideToAdd', { action: t('pages.groups.addGroup') })}
          editorOpen={slideOpen}
          onAdd={onCreate}
        />
        {loading ? <PanelLoading /> : error ? (
          <ClientMobileGroup>
            <p className="vela-group-mobile-note" role="alert">{error}</p>
            <ClientMobileEntry icon={<ReloadOutlined />} next={false} onClick={retry}>{t('refresh')}</ClientMobileEntry>
          </ClientMobileGroup>
        ) : (
          <>
            <ClientMobileGroup>
              <TrafficBreakdown download={traffic.download} upload={traffic.upload} />
              <dl className="vela-group-mobile-totals">
                <div><dt>{t('pages.groups.totalGroups')}</dt><dd>{counts.groups}</dd></div>
                <div><dt>{t('pages.groups.totalGroupedClients')}</dt><dd>{counts.clients}</dd></div>
                <div><dt>{t('pages.groups.totalTraffic')}</dt><dd>{SizeFormatter.sizeFormat(traffic.total)}</dd></div>
              </dl>
            </ClientMobileGroup>
            {groups.length ? groups.map((group) => (
              <ClientMobileGroup key={group.name}>
                <ClientMobileEntry icon={<TagsOutlined />} onClick={() => onSelect(group)}
                  detail={`${t('pages.groups.clientCount')} ${group.clientCount}`}>
                  {group.name}
                </ClientMobileEntry>
                <TrafficBreakdown download={group.down} upload={group.up} />
              </ClientMobileGroup>
            )) : <p className="vela-group-mobile-note" role="status">{t('noData')}</p>}
          </>
        )}
      </div>
    </ManagementMobilePage>
  );
}

export function GroupMobileScreen({
  title, children, onClose, action, save, disabled, busy, danger,
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  action?: string;
  save?: () => void;
  disabled?: boolean;
  busy?: boolean;
  danger?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <MobilePanelSurface mode="screen" className="vela-management-task" bottomBack title={title}
      onClose={onClose} closeDisabled={busy} footer={save && (
        <button type="button" data-danger={danger || undefined} aria-busy={busy || undefined}
          onClick={save} disabled={disabled || busy}>{action ?? t('save')}</button>
      )}>
      <div className="vela-client-mobile-stack">{children}</div>
    </MobilePanelSurface>
  );
}

export function GroupMobileFields({
  name, onNameChange, hosts, onHostsChange,
}: {
  name?: string;
  onNameChange?: (value: string) => void;
  hosts: string[];
  onHostsChange: (value: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <ClientMobileGroup>
      {onNameChange && (
        <label className="vela-group-mobile-field">
          <span>{t('pages.groups.name')}</span>
          <input value={name} onChange={(event) => onNameChange(event.target.value)}
            autoComplete="off" placeholder={t('pages.clients.groupPlaceholder')} />
        </label>
      )}
      <div className="vela-group-mobile-field">
        <span>{t('pages.groups.hostRules')}</span>
        <HostGroupSelect value={hosts} onChange={onHostsChange} />
        <small>{t('pages.groups.hostRulesHint')}</small>
      </div>
    </ClientMobileGroup>
  );
}

export function GroupMobileMembers({
  groupName, records, remove, onClose, onSubmit, loading,
}: {
  groupName: string;
  records: ClientRecord[];
  remove: boolean;
  onClose: () => void;
  onSubmit: (emails: string[]) => Promise<{ affected?: number } | null>;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  const q = search.trim().toLowerCase();
  const available = new Set(records.map((record) => record.email));
  const emails = selected.filter((email) => available.has(email));
  const rows = records.filter((record) => record.email &&
    [record.email, record.comment, remove ? '' : record.group]
      .some((value) => value?.toLowerCase().includes(q)));

  async function submit() {
    if (!emails.length || busy) return;
    setBusy(true);
    setFailure(false);
    try {
      if (await onSubmit(emails)) onClose();
      else setFailure(true);
    } catch {
      setFailure(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GroupMobileScreen title={t(remove ? 'pages.groups.removeFromGroupTitle' : 'pages.groups.addToGroupTitle', { name: groupName })}
      onClose={onClose} action={t(remove ? 'remove' : 'add')} save={() => void submit()}
      busy={busy} disabled={!emails.length || loading} danger={remove}>
      <p className="vela-group-mobile-note">{t(remove ? 'pages.groups.removeFromGroupDesc' : 'pages.groups.addToGroupDesc')}</p>
      <MobileDirectorySearch value={search} onChange={setSearch}
        placeholder={t('pages.inbounds.attachClientsSearchPlaceholder')} />
      <p className="vela-group-mobile-note" role="status">
        {t('pages.inbounds.attachClientsSelectedCount', { selected: emails.length, total: records.length })}
      </p>
      {failure && <p className="vela-group-mobile-note" role="alert">{t('somethingWentWrong')}</p>}
      {loading ? <PanelLoading /> : rows.length ? (
        <ClientMobileGroup>
          {rows.map((record) => {
            const picked = selected.includes(record.email);
            const status = t(record.enable === false ? 'pages.inbounds.attachClientsStatusDisabled' : 'enable');
            return (
              <ClientMobileEntry key={record.email} next={false} pressed={picked}
                detail={[record.comment, !remove && record.group, status].filter(Boolean).join(' · ')}
                endIcon={picked ? <CheckOutlined /> : undefined}
                disabled={busy}
                onClick={() => setSelected((list) => picked ? list.filter((email) => email !== record.email) : [...list, record.email])}>
                {record.email}
              </ClientMobileEntry>
            );
          })}
        </ClientMobileGroup>
      ) : <p className="vela-group-mobile-note">{t(!remove && !records.length ? 'pages.groups.addToGroupEmpty' : 'noData')}</p>}
    </GroupMobileScreen>
  );
}
