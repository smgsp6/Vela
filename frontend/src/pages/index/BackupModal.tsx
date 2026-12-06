import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Modal, Switch } from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { ClientMobileEntry, ClientMobileGroup } from '@/components/clients/ClientMobileCards';
import { useMediaQuery } from '@/hooks/useMediaQuery';

import { HttpUtil, PromiseUtil } from '@/utils';
import OverviewDialogFooter from './OverviewDialogFooter';
import './BackupModal.css';

interface BusyEvent {
  busy: boolean;
  tip?: string;
}

interface BackupModalProps {
  open: boolean;
  basePath: string;
  onClose: () => void;
  onBusy: (e: BusyEvent) => void;
}

export default function BackupModal({
  open,
  basePath: _basePath,
  onClose,
  onBusy,
}: BackupModalProps) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const isPostgres = window.X_UI_DB_TYPE === 'postgres';
  const [keepHostSettings, setKeepHostSettings] = useState(true);

  function exportDb() {
    window.location.href = (window.X_UI_BASE_PATH || '') + 'panel/api/server/getDb';
  }

  function exportMigration() {
    window.location.href = (window.X_UI_BASE_PATH || '') + 'panel/api/server/getMigration';
  }

  function importDb() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.dump,.db';
    fileInput.addEventListener('change', async (e) => {
      const dbFile = (e.target as HTMLInputElement).files?.[0];
      if (!dbFile) return;

      const formData = new FormData();
      formData.append('db', dbFile);
      formData.append('keepHostSettings', String(keepHostSettings));

      onClose();
      onBusy({ busy: true, tip: `${t('pages.index.importDatabase')}…` });

      const upload = await HttpUtil.post('/panel/api/server/importDB', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (!upload?.success) {
        onBusy({ busy: false });
        return;
      }

      // importDB schedules the panel restart server-side; wait it out, then reload.
      onBusy({ busy: true, tip: `${t('pages.settings.restartPanel')}…` });
      await PromiseUtil.waitForPanel(window.location.href);
      window.location.reload();
    });
    fileInput.click();
  }

  if (isMobile) {
    return (
      <Modal
        open={open}
        title={t('pages.index.backupTitle')}
        rootClassName="vela-management-task"
        closable={false}
        footer={<OverviewDialogFooter onBack={onClose} />}
        onCancel={onClose}
      >
        <div className="vela-client-mobile-stack">
          {isPostgres && <p className="backup-mobile-note">{t('pages.index.backupPostgresNote')}</p>}
          <ClientMobileGroup>
            <ClientMobileEntry icon={<DownloadOutlined />} next={false} onClick={exportDb}
              detail={t(isPostgres ? 'pages.index.exportDatabasePgDesc' : 'pages.index.exportDatabaseDesc')}>
              {t('pages.index.exportDatabase')}
            </ClientMobileEntry>
            {isPostgres && (
              <ClientMobileEntry icon={<DownloadOutlined />} next={false} onClick={exportMigration}
                detail={t('pages.index.migrationDownloadPgDesc')}>
                {t('pages.index.migrationDownload')}
              </ClientMobileEntry>
            )}
            <ClientMobileEntry icon={<UploadOutlined />} next={false} onClick={importDb}
              detail={t(isPostgres ? 'pages.index.importDatabasePgDesc' : 'pages.index.importDatabaseDesc')}>
              {t('pages.index.importDatabase')}
            </ClientMobileEntry>
          </ClientMobileGroup>
          <ClientMobileGroup>
            <div className="backup-mobile-option">
              <label className="backup-mobile-option-label">
                <span>{t('pages.index.importKeepHostSettings')}</span>
                <Switch checked={keepHostSettings} onChange={setKeepHostSettings}
                  aria-label={t('pages.index.importKeepHostSettings')} />
              </label>
              <p>{t('pages.index.importKeepHostSettingsDesc')}</p>
            </div>
          </ClientMobileGroup>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} title={t('pages.index.backupTitle')} footer={null} onCancel={onClose}>
      {isPostgres && (
        <div className="backup-description" style={{ marginBottom: 16 }}>
          {t('pages.index.backupPostgresNote')}
        </div>
      )}
      <div className="backup-list">
        <div className="backup-item">
          <div className="backup-meta">
            <div className="backup-title">{t('pages.index.exportDatabase')}</div>
            <div className="backup-description">
              {isPostgres
                ? t('pages.index.exportDatabasePgDesc')
                : t('pages.index.exportDatabaseDesc')}
            </div>
          </div>
          <Button
            type="primary"
            aria-label={t('pages.index.exportDatabase')}
            onClick={exportDb}
            icon={<DownloadOutlined aria-hidden />}
          />
        </div>

        {isPostgres && (
          <div className="backup-item">
            <div className="backup-meta">
              <div className="backup-title">{t('pages.index.migrationDownload')}</div>
              <div className="backup-description">{t('pages.index.migrationDownloadPgDesc')}</div>
            </div>
            <Button
              type="primary"
              aria-label={t('pages.index.migrationDownload')}
              onClick={exportMigration}
              icon={<DownloadOutlined aria-hidden />}
            />
          </div>
        )}

        <div className="backup-item">
          <div className="backup-meta">
            <div className="backup-title">{t('pages.index.importDatabase')}</div>
            <div className="backup-description">
              {isPostgres
                ? t('pages.index.importDatabasePgDesc')
                : t('pages.index.importDatabaseDesc')}
            </div>
          </div>
          <Button
            type="primary"
            aria-label={t('pages.index.importDatabase')}
            onClick={importDb}
            icon={<UploadOutlined aria-hidden />}
          />
        </div>

        <div className="backup-item">
          <div className="backup-meta">
            <Checkbox
              checked={keepHostSettings}
              onChange={(e) => setKeepHostSettings(e.target.checked)}
            >
              {t('pages.index.importKeepHostSettings')}
            </Checkbox>
            <div className="backup-description">{t('pages.index.importKeepHostSettingsDesc')}</div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
