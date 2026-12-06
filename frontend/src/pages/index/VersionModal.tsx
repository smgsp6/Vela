import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Collapse, Modal, Radio, Spin, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';

import { HttpUtil, SizeFormatter } from '@/utils';
import { activateOnKey } from '@/utils/a11y';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { Status } from '@/models/status';
import GeodataSection from './GeodataSection';
import OverviewDialogFooter from './OverviewDialogFooter';
import './VersionModal.css';

interface BusyEvent {
  busy: boolean;
  tip?: string;
}

interface VersionModalProps {
  open: boolean;
  status: Status;
  fixed?: boolean;
  onClose: () => void;
  onBusy: (e: BusyEvent) => void;
}

const GEOFILES = [
  'geosite.dat',
  'geoip.dat',
  'geosite_IR.dat',
  'geoip_IR.dat',
  'geosite_RU.dat',
  'geoip_RU.dat',
];

export default function VersionModal(props: VersionModalProps) {
  if (props.fixed || /^dev\+vela/i.test(window.X_UI_CUR_VER || '')) {
    return <FixedVersionModal open={props.open} status={props.status} onClose={props.onClose} />;
  }
  return <LegacyVersionModal {...props} />;
}

type GeoFile = { name: string; size: number; error?: string };

function FixedVersionModal({ open, status, onClose }: Pick<VersionModalProps, 'open' | 'status' | 'onClose'>) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const files = useQuery({
    queryKey: ['vela-installed-geofiles'],
    enabled: open,
    retry: false,
    queryFn: async () => {
      const result = await HttpUtil.get<GeoFile[]>('/panel/api/xray/geodata/files', undefined, { silent: true });
      if (!result?.success || !Array.isArray(result.obj)) throw new Error(result?.msg);
      return result.obj;
    },
  });
  return <Modal
    open={open}
    title={t('velaFixedXrayTitle')}
    closable={!isMobile}
    footer={isMobile ? (
      <OverviewDialogFooter onBack={onClose}>
        {files.isError && <button type="button" onClick={() => void files.refetch()}>{t('refresh')}</button>}
      </OverviewDialogFooter>
    ) : null}
    onCancel={onClose}
  >
    <dl className="vela-fixed-versions">
      <div><dt>{t('velaFixedXrayCore')}</dt><dd>{status.xray.version || '—'}</dd></div>
      <div><dt>{t('velaFixedSource')}</dt><dd>Vela</dd></div>
      <div><dt>{t('velaFixedGeoSchedule')}</dt><dd>{t('disabled')}</dd></div>
    </dl>
    <h3 className="vela-fixed-versions-title">{t('velaFixedGeoFiles')}</h3>
    {files.isError ? (
      isMobile
        ? <p className="vela-fixed-versions-note" role="status">{t('velaFixedGeoUnreadable')}</p>
        : <Button onClick={() => void files.refetch()}>{t('refresh')}</Button>
    ) :
      files.isPending ? <Spin /> :
      files.data.length ? <ul className="vela-fixed-versions vela-fixed-version-files">
        {files.data.map((file) => <li key={file.name}>
          <span>{file.name}</span><span>{file.error ? t('velaFixedGeoUnreadable') : SizeFormatter.sizeFormat(file.size)}</span>
        </li>)}
      </ul> : <p className="vela-fixed-versions-note">{t('velaFixedGeoEmpty')}</p>}
    <p className="vela-fixed-versions-note">{t('velaFixedAssetsUpgrade')}</p>
  </Modal>;
}

function LegacyVersionModal({ open, status, onClose, onBusy }: VersionModalProps) {
  const { t } = useTranslation();
  const [modal, modalContextHolder] = Modal.useModal();
  const [activeKey, setActiveKey] = useState<string | string[]>('1');
  const [versions, setVersions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchVersions = useCallback(async () => {
    try {
      const msg = await HttpUtil.get<string[]>('/panel/api/server/getXrayVersion');
      if (msg?.success) setVersions(msg.obj || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setLoading(true);
  }

  useEffect(() => {
    if (open) void fetchVersions();
  }, [open, fetchVersions]);

  function switchXrayVersion(version: string) {
    modal.confirm({
      title: t('pages.index.xraySwitchVersionDialog'),
      content: t('pages.index.xraySwitchVersionDialogDesc').replace('#version#', version),
      okText: t('confirm'),
      cancelText: t('cancel'),
      onOk: async () => {
        onClose();
        onBusy({ busy: true, tip: t('pages.index.dontRefresh') });
        try {
          await HttpUtil.post(`/panel/api/server/installXray/${version}`);
        } finally {
          onBusy({ busy: false });
        }
      },
    });
  }

  function updateGeofile(fileName: string) {
    const isSingle = !!fileName;
    modal.confirm({
      title: t('pages.index.geofileUpdateDialog'),
      content: isSingle
        ? t('pages.index.geofileUpdateDialogDesc').replace('#filename#', fileName)
        : t('pages.index.geofilesUpdateDialogDesc'),
      okText: t('confirm'),
      cancelText: t('cancel'),
      onOk: async () => {
        onClose();
        onBusy({ busy: true, tip: t('pages.index.dontRefresh') });
        const url = isSingle
          ? `/panel/api/server/updateGeofile/${fileName}`
          : '/panel/api/server/updateGeofile';
        try {
          await HttpUtil.post(url);
        } finally {
          onBusy({ busy: false });
        }
      },
    });
  }

  const activeKeyStr = Array.isArray(activeKey) ? activeKey[0] : activeKey;

  return (
    <Modal open={open} title={t('pages.index.xrayUpdates')} footer={null} onCancel={onClose}>
      {modalContextHolder}
      <Spin aria-live="off" spinning={loading}>
        <Collapse
          accordion
          activeKey={activeKey}
          onChange={setActiveKey}
          items={[
            {
              key: '1',
              label: 'Xray',
              children: (
                <>
                  <Alert
                    type="warning"
                    className="mb-12"
                    title={t('pages.index.xraySwitchClickDesk')}
                    showIcon
                  />
                  <div className="version-list">
                    {versions.map((version, index) => (
                      <div key={version} className="version-list-item">
                        <Tag color={index % 2 === 0 ? 'purple' : 'green'}>{version}</Tag>
                        <Radio
                          checked={version === `v${status?.xray?.version}`}
                          onClick={() => switchXrayVersion(version)}
                        />
                      </div>
                    ))}
                  </div>
                </>
              ),
            },
            {
              key: '2',
              label: 'Geofiles',
              children: (
                <>
                  <div className="version-list">
                    {GEOFILES.map((file, index) => (
                      <div key={file} className="version-list-item">
                        <Tag color={index % 2 === 0 ? 'purple' : 'green'}>{file}</Tag>
                        <Tooltip title={t('update')}>
                          <ReloadOutlined
                            className="reload-icon"
                            role="button"
                            tabIndex={0}
                            aria-label={t('update')}
                            onClick={() => updateGeofile(file)}
                            onKeyDown={activateOnKey(() => updateGeofile(file))}
                          />
                        </Tooltip>
                      </div>
                    ))}
                  </div>
                  <div className="actions-row">
                    <Button onClick={() => updateGeofile('')}>
                      {t('pages.index.geofilesUpdateAll')}
                    </Button>
                  </div>
                </>
              ),
            },
            {
              key: '3',
              label: t('pages.index.geodataTitle'),
              children: (
                <GeodataSection active={activeKeyStr === '3'} onBusy={onBusy} onClose={onClose} />
              ),
            },
          ]}
        />
      </Spin>
    </Modal>
  );
}
