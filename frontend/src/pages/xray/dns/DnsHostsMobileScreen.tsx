import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import FormSelect from '@/components/form/FormSelect';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import type { HostRow } from './types';

export default function DnsHostsMobileScreen({
  hosts, onChange, onBack, onSave, saveDisabled, saving,
}: {
  hosts: HostRow[];
  onChange: (value: HostRow[]) => void;
  onBack: () => void;
  onSave: () => void;
  saveDisabled: boolean;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const domainLabel = t('pages.xray.dns.hostDomainLabel', { defaultValue: 'Domain' });
  const valuesLabel = t('pages.xray.dns.hostValueLabel', { defaultValue: 'IP or domain' });

  function update(index: number, changes: Partial<HostRow>) {
    onChange(hosts.map((row, rowIndex) => rowIndex === index ? { ...row, ...changes } : row));
  }

  function save() {
    if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
    onSave();
  }

  return (
    <MobilePanelSurface
      mode="screen"
      className="vela-management-task vela-xray-form-screen"
      title={t('pages.xray.dns.hosts')}
      bottomBack
      onClose={onBack}
      closeDisabled={saving}
      footer={
        <button type="button" disabled={saveDisabled || saving} aria-busy={saving} onClick={save}>
          {t('pages.xray.save')}
        </button>
      }
    >
      <div className="vela-client-mobile-stack">
        <ClientMobileGroup>
          <ClientMobileEntry icon={<PlusOutlined />} next={false}
            onClick={() => onChange([...hosts, { domain: '', values: [] }])}>
            {t('add')}
          </ClientMobileEntry>
        </ClientMobileGroup>
        {!hosts.length && <p className="vela-xray-task-note" role="status">{t('pages.xray.dns.hostsEmpty')}</p>}
        {hosts.map((host, index) => (
          <ClientMobileGroup key={index}>
            <label className="vela-xray-task-field">
              <span>{domainLabel}</span>
              <input value={host.domain} placeholder="domain:example.com"
                autoCapitalize="none" autoCorrect="off" spellCheck={false}
                onChange={(event) => update(index, { domain: event.target.value })} />
            </label>
            <div className="vela-xray-task-field">
              <span>{valuesLabel}</span>
              <FormSelect mode="tags" aria-label={valuesLabel} value={host.values} tokenSeparators={[',']}
                onChange={(values) => update(index, { values })} />
            </div>
            <ClientMobileEntry icon={<DeleteOutlined />} danger next={false}
              onClick={() => onChange(hosts.filter((_, rowIndex) => rowIndex !== index))}>
              {t('delete')}
            </ClientMobileEntry>
          </ClientMobileGroup>
        ))}
        {!!hosts.length && <p className="vela-xray-task-note">{t('pages.settings.infoDesc')}</p>}
      </div>
    </MobilePanelSurface>
  );
}
