import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, SwapOutlined } from '@ant-design/icons';

import { useInboundOptions } from '@/api/queries/useInboundOptions';
import { ClientMobileEntry, ClientMobileGroup, ClientMobileValue } from '@/components/clients/ClientMobileCards';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { buildRemarkByTag, inboundTagsDisplayTitle, isApiRule, ruleCriteriaChips } from './helpers';
import type { RuleRow } from './types';

interface RuleCardListProps {
  rows: RuleRow[];
  openEdit: (idx: number) => void;
  moveUp: (idx: number) => void;
  moveDown: (idx: number) => void;
  confirmDelete: (idx: number) => void;
  toggleRule: (idx: number, enabled: boolean) => void;
}

export default function RuleCardList({ rows, openEdit, moveUp, moveDown, confirmDelete, toggleRule }: RuleCardListProps) {
  const { t } = useTranslation();
  const { data: inboundOptions } = useInboundOptions();
  const remarkByTag = useMemo(() => buildRemarkByTag(inboundOptions || []), [inboundOptions]);
  const [activeKey, setActiveKey] = useState<number | null>(null);
  const index = rows.findIndex((rule) => rule.key === activeKey);
  const active = rows[index];
  const title = (rule: RuleRow, position: number) => rule.comment || rule.outboundTag || rule.balancerTag || '#' + (position + 1);
  if (!rows.length) return <p className="vela-management-note">{t('noData')}</p>;

  return (
    <>
      <ClientMobileGroup>
        {rows.map((rule, position) => (
          <ClientMobileEntry key={rule.key} icon={<SwapOutlined />}
            detail={[
              rule.inboundTag ? inboundTagsDisplayTitle(rule.inboundTag, remarkByTag) : '',
              rule.outboundTag || rule.balancerTag || '',
              t(rule.enabled === false ? 'disabled' : 'enable'),
            ].filter(Boolean).join(' · ')}
            onClick={() => setActiveKey(rule.key)}>{title(rule, position)}</ClientMobileEntry>
        ))}
      </ClientMobileGroup>
      {active && (
        <MobilePanelSurface mode="screen" title={title(active, index)} className="vela-management-task" bottomBack
          onClose={() => setActiveKey(null)}>
          <div className="vela-client-mobile-stack">
            <ClientMobileGroup>
              <div className="vela-management-switch-row">
                <span>{t('enable')}</span>
                <Switch checked={active.enabled !== false} disabled={isApiRule(active)} aria-label={t('enable')}
                  onChange={(checked) => toggleRule(index, checked)} />
              </div>
              <ClientMobileValue label={t('pages.xray.Inbounds')}>
                {active.inboundTag ? inboundTagsDisplayTitle(active.inboundTag, remarkByTag) : '—'}
              </ClientMobileValue>
              <ClientMobileValue label={t(active.balancerTag ? 'pages.xray.rules.balancer' : 'pages.xray.Outbounds')}>
                {active.outboundTag || active.balancerTag || '—'}
              </ClientMobileValue>
              {ruleCriteriaChips(active).map((chip) => <ClientMobileValue key={chip.label} label={chip.label}>{chip.value}</ClientMobileValue>)}
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<EditOutlined />} onClick={() => openEdit(index)}>{t('edit')}</ClientMobileEntry>
              <ClientMobileEntry icon={<ArrowUpOutlined />} next={false} disabled={index <= 0}
                onClick={() => { moveUp(index); setActiveKey(rows[index - 1]?.key ?? null); }}>{t('pages.inbounds.form.moveUp')}</ClientMobileEntry>
              <ClientMobileEntry icon={<ArrowDownOutlined />} next={false} disabled={index >= rows.length - 1}
                onClick={() => { moveDown(index); setActiveKey(rows[index + 1]?.key ?? null); }}>{t('pages.inbounds.form.moveDown')}</ClientMobileEntry>
            </ClientMobileGroup>
            <ClientMobileGroup>
              <ClientMobileEntry icon={<DeleteOutlined />} danger next={false}
                onClick={() => { confirmDelete(index); setActiveKey(null); }}>{t('delete')}</ClientMobileEntry>
            </ClientMobileGroup>
          </div>
        </MobilePanelSurface>
      )}
    </>
  );
}
