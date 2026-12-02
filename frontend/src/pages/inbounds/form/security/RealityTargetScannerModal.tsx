import InboundEditorDialog from '@/pages/inbounds/InboundEditorDialog';
import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Space, Spin, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';

import { MobilePanelPageHost } from '@/components/MobilePanelSurface';
import type { RealityScanResult } from '@/generated/types';

// xray-core ML-DSA-65 REALITY min peer cert-chain size (not defined in this repo).
export const MLDSA65_MIN_CERT_CHAIN_BYTES = 3500;

interface RealityTargetScannerModalProps {
  open: boolean;
  onClose: () => void;
  scanRealityCandidates: (targets?: string) => Promise<RealityScanResult[]>;
  onPick: (result: RealityScanResult) => void;
  mldsa65Enabled?: boolean;
}

export default function RealityTargetScannerModal({
  open,
  onClose,
  scanRealityCandidates,
  onPick,
  mldsa65Enabled = false,
}: RealityTargetScannerModalProps) {
  const { t } = useTranslation();
  const descriptionId = useId();
  const mobile = useContext(MobilePanelPageHost) !== null;
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<RealityScanResult[]>([]);
  const scanRef = useRef(scanRealityCandidates);
  useEffect(() => {
    scanRef.current = scanRealityCandidates;
  });

  const applyScan = useCallback(async (targets?: string) => {
    try {
      setResults(await scanRef.current(targets));
    } finally {
      setLoading(false);
    }
  }, []);

  const runScan = useCallback(
    (targets?: string) => {
      setLoading(true);
      setResults([]);
      void applyScan(targets);
    },
    [applyScan],
  );

  // Clearing the previous results is done during render so the auto-scan effect
  // carries only the request itself.
  const [scannedOpen, setScannedOpen] = useState(false);
  if (open !== scannedOpen) {
    setScannedOpen(open);
    if (open) {
      setResults([]);
      setLoading(true);
    }
  }

  useEffect(() => {
    if (open) void applyScan();
  }, [open, applyScan]);

  function choose(row: RealityScanResult) {
    onPick(row);
    onClose();
  }

  function submitQuery() {
    if (!loading) runScan(query.trim() || undefined);
  }

  function mobileReview(row: RealityScanResult) {
    const smallChain = mldsa65Enabled && row.certChainBytes > 0 &&
      row.certChainBytes < MLDSA65_MIN_CERT_CHAIN_BYTES;
    const facts = [
      ['IP', row.ip],
      ['TLS', row.tlsVersion],
      ['ALPN', row.alpn],
      [t('pages.inbounds.form.scanCurve'), row.curveID],
      [t('pages.inbounds.form.scanCert'), row.certValid
        ? [row.certSubject, row.certIssuer].filter(Boolean).join(' · ')
        : t('pages.inbounds.form.scanCertInvalid')],
      [t('pages.inbounds.form.scanCertChain'), row.certChainBytes ? `${row.certChainBytes} B` : ''],
      [t('pages.inbounds.form.scanLatency'), row.latencyMs > 0 ? `${row.latencyMs} ms` : ''],
    ];
    return (
      <article key={row.target} className="vela-inbound-result-card">
        <header>
          <strong>{row.target}</strong>
          <span className="vela-inbound-result-state" data-warning={!row.feasible || undefined}>
            {t(row.feasible ? 'pages.inbounds.form.scanFeasible' : 'pages.inbounds.form.scanNotFeasible')}
          </span>
        </header>
        {!!row.reason && <p>{row.reason}</p>}
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
        {smallChain && (
          <p>{t('pages.inbounds.form.scanMldsaCertChainTooSmall', {
            length: row.certChainBytes,
            min: MLDSA65_MIN_CERT_CHAIN_BYTES,
          })}</p>
        )}
        <Button onClick={() => choose(row)}>{t('pages.inbounds.form.scanUse')}</Button>
      </article>
    );
  }

  const columns: ColumnsType<RealityScanResult> = [
    {
      title: t('pages.inbounds.form.target'),
      dataIndex: 'target',
      key: 'target',
      width: 200,
      render: (target: string, row) => (
        <Tooltip title={row.ip ? `${target} — ${row.ip}` : target}>
          <div style={{ lineHeight: 1.25 }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {target}
            </div>
            {row.ip ? <div style={{ color: '#999', fontSize: 12 }}>{row.ip}</div> : null}
          </div>
        </Tooltip>
      ),
    },
    {
      title: t('pages.inbounds.form.scanStatus'),
      dataIndex: 'feasible',
      key: 'feasible',
      width: 95,
      render: (feasible: boolean, row) =>
        feasible ? (
          <Tag color="success">{t('pages.inbounds.form.scanFeasible')}</Tag>
        ) : (
          <Tooltip title={row.reason}>
            <Tag color="warning">{t('pages.inbounds.form.scanNotFeasible')}</Tag>
          </Tooltip>
        ),
    },
    {
      title: 'TLS',
      dataIndex: 'tlsVersion',
      key: 'tlsVersion',
      width: 60,
      render: (v: string) => v || '—',
    },
    {
      title: 'ALPN',
      dataIndex: 'alpn',
      key: 'alpn',
      width: 75,
      render: (v: string) => v || '—',
    },
    {
      title: t('pages.inbounds.form.scanCurve'),
      dataIndex: 'curveID',
      key: 'curveID',
      width: 130,
      render: (v: string) => v || '—',
    },
    {
      title: t('pages.inbounds.form.scanCert'),
      dataIndex: 'certSubject',
      key: 'certSubject',
      width: 160,
      ellipsis: true,
      render: (_: string, row) =>
        row.certValid ? (
          <Tooltip title={`${row.certSubject} (${row.certIssuer})`}>
            <span>{row.certSubject || '—'}</span>
          </Tooltip>
        ) : (
          <Tag>{t('pages.inbounds.form.scanCertInvalid')}</Tag>
        ),
    },
    {
      title: t('pages.inbounds.form.scanCertChain'),
      dataIndex: 'certChainBytes',
      key: 'certChainBytes',
      width: 100,
      render: (bytes: number) => {
        if (!bytes) return '—';
        if (mldsa65Enabled && bytes < MLDSA65_MIN_CERT_CHAIN_BYTES) {
          return (
            <Tooltip
              title={t('pages.inbounds.form.scanMldsaCertChainTooSmall', {
                length: bytes,
                min: MLDSA65_MIN_CERT_CHAIN_BYTES,
              })}
            >
              <Tag color="warning">{bytes} B</Tag>
            </Tooltip>
          );
        }
        return `${bytes} B`;
      },
    },
    {
      title: t('pages.inbounds.form.scanLatency'),
      dataIndex: 'latencyMs',
      key: 'latencyMs',
      width: 85,
      render: (v: number) => (v > 0 ? `${v} ms` : '—'),
    },
    {
      title: '',
      key: 'action',
      width: 64,
      render: (_, row) => (
        <Button
          type="link"
          size="small"
          onClick={() => choose(row)}
        >
          {t('pages.inbounds.form.scanUse')}
        </Button>
      ),
    },
  ];

  return (
    <InboundEditorDialog
      open={open}
      onCancel={onClose}
      footer={[
        <Button key="rescan" onClick={() => runScan(query.trim() || undefined)} loading={loading}>
          {t('pages.inbounds.form.scanRescan')}
        </Button>,
        ...(!mobile ? [
          <Button key="close" type="primary" onClick={onClose}>{t('close')}</Button>,
        ] : []),
      ]}
      title={t('pages.inbounds.form.scanModalTitle')}
      width={1080}
    >
      <Space orientation="vertical" size={mobile ? 12 : 'small'} style={{ width: '100%' }}>
        <Typography.Paragraph id={descriptionId} type="secondary" style={{ marginBottom: 0 }}>
          {t('pages.inbounds.form.scanModalDesc')}
        </Typography.Paragraph>
        {mobile ? (
          <div className="vela-inbound-scan-controls">
            <Input
              aria-label={t('pages.inbounds.form.scanTargetInput')}
              aria-describedby={descriptionId}
              placeholder={t('pages.inbounds.form.scanTargetInput')}
              enterKeyHint="search"
              allowClear
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onPressEnter={(event) => {
                if (!event.nativeEvent.isComposing) submitQuery();
              }}
            />
            <button type="button" onClick={submitQuery} disabled={loading}>
              {t('pages.inbounds.form.scan')}
            </button>
          </div>
        ) : (
          <Input.Search
            aria-label={t('pages.inbounds.form.scanDiscoverPlaceholder')}
            allowClear
            enterButton={t('pages.inbounds.form.scan')}
            loading={loading}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onSearch={() => runScan(query.trim() || undefined)}
            placeholder={t('pages.inbounds.form.scanDiscoverPlaceholder')}
          />
        )}
        {mobile ? (
          <div className="vela-inbound-result-list" aria-busy={loading}>
            {loading ? <Spin /> : results.length ? results.map(mobileReview) : <p>{t('noData')}</p>}
          </div>
        ) : (
          <Table<RealityScanResult>
            size="small"
            rowKey="target"
            loading={loading}
            columns={columns}
            dataSource={results}
            pagination={false}
            scroll={{ y: 360 }}
          />
        )}
      </Space>
    </InboundEditorDialog>
  );
}
