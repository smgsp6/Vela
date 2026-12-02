import { useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownOutlined, ArrowUpOutlined, RightOutlined } from '@ant-design/icons';
import MobilePanelSurface from '@/components/MobilePanelSurface';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import type FallbacksCard from '../FallbacksCard';
import InboundSettingChoices from '../InboundSettingChoices';

export default function MobileProtocolFallbacks({
  canAdd,
  fallbacks,
  fallbackChildOptions,
  addFallback,
  addAllFallbacks,
  updateFallback,
  moveFallback,
  removeFallback,
}: ComponentProps<typeof FallbacksCard>) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState<string>();
  const current = fallbacks.find(({ rowKey }) => rowKey === picking);
  const closePicker = () => setPicking(undefined);
  const choose = (value: number) => {
    if (!current) return;
    updateFallback(current.rowKey, { childId: value || null });
    if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
    closePicker();
  };

  return (
    <div className="vela-protocol-list">
      {fallbacks.length === 0 && <p className="vela-protocol-note">{t('pages.inbounds.fallbacks.empty')}</p>}
      {fallbacks.map((record, index) => (
        <section key={record.rowKey} className="vela-basic-fields vela-protocol-list-item" data-protocol-fallback>
          <button type="button" className="vela-protocol-target" onClick={() => setPicking(record.rowKey)}>
            {fallbackChildOptions.find(({ value }) => value === record.childId)?.label ??
              (record.childId ? `#${record.childId}` : t('pages.inbounds.fallbacks.pickInbound'))}
            <RightOutlined aria-hidden />
          </button>
          {([
            ['name', 'SNI', t('pages.inbounds.fallbacks.matchAny')],
            ['alpn', 'ALPN', t('pages.inbounds.fallbacks.matchAny')],
            ['path', 'Path', '/'],
            ['dest', 'Dest', t('pages.inbounds.fallbacks.destPlaceholder')],
          ] as const).map(([key, label, placeholder]) => (
            <label key={key}>
              {label}
              <input autoCapitalize="none" spellCheck={false} value={record[key]} placeholder={placeholder}
                onChange={(event) => updateFallback(record.rowKey, { [key]: event.currentTarget.value })} />
            </label>
          ))}
          <label>
            xver
            <select value={record.xver} onChange={(event) =>
              updateFallback(record.rowKey, { xver: Number(event.currentTarget.value) })}>
              {[0, 1, 2].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <div className="vela-protocol-actions">
            <button type="button" className="vela-protocol-action" aria-label={t('pages.inbounds.form.moveUp')}
              disabled={index === 0} onClick={() => moveFallback(index, -1)}><ArrowUpOutlined aria-hidden /></button>
            <button type="button" className="vela-protocol-action" aria-label={t('pages.inbounds.form.moveDown')}
              disabled={index === fallbacks.length - 1} onClick={() => moveFallback(index, 1)}><ArrowDownOutlined aria-hidden /></button>
            <button type="button" className="vela-protocol-action" onClick={() => removeFallback(index)}>{t('delete')}</button>
          </div>
        </section>
      ))}
      <div className="vela-protocol-actions">
        <button type="button" className="vela-protocol-action" disabled={!canAdd} onClick={addFallback}>
          {t('pages.inbounds.fallbacks.add')}
        </button>
        <button type="button" className="vela-protocol-action" title={t('pages.inbounds.form.addAllFallbackTooltip')}
          disabled={!canAdd || fallbacks.length >= fallbackChildOptions.length} onClick={addAllFallbacks}>
          {t('pages.inbounds.form.addAll')}
        </button>
      </div>
      {current && (
        <MobilePanelSurface nestedPage mode="screen" telegramBack={false}
          title={t('pages.inbounds.fallbacks.pickInbound')} onClose={closePicker}>
          <InboundSettingChoices
            options={[{ value: 0, label: t('clear') }, ...fallbackChildOptions]}
            value={current.childId ?? 0}
            label={t('pages.inbounds.fallbacks.pickInbound')}
            readOnly={false}
            searchable={fallbackChildOptions.length > 5}
            onChoose={choose}
          />
        </MobilePanelSurface>
      )}
    </div>
  );
}
