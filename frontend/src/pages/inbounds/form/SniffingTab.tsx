import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Controller, useFormContext } from 'react-hook-form';

import Select from '@/components/form/FormSelect';
import { SniffingField } from '@/lib/xray/forms/fields';
import type { InboundFormValues } from '@/schemas/forms/inbound-form';
import { SNIFFING_OPTION, SniffingSchema, type Sniffing } from '@/schemas/primitives';
import { StreamToggleRow } from './transport/MobileStreamFields';

const defaultSniffing = SniffingSchema.parse({});

export default function SniffingTab({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const { control } = useFormContext<InboundFormValues>();
  return (
    <Controller
      control={control}
      name="sniffing"
      render={({ field }) => mobile ? (
        <MobileSniffing value={field.value ?? defaultSniffing} onChange={field.onChange} />
      ) : (
        <SniffingField value={field.value} onChange={field.onChange} enableLabel={t('enable')} />
      )}
    />
  );
}

function MobileSniffing({ value, onChange }: { value: Sniffing; onChange: (next: Sniffing) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const dest = value.destOverride ?? defaultSniffing.destOverride;
  return (
    <div className="vela-protocol-list">
      <div className="vela-basic-fields" data-sniffing-settings>
        <StreamToggleRow label={t('enable')} checked={Boolean(value.enabled)}
          onChange={(enabled) => onChange({ ...value, enabled })} />
        {value.enabled && (
          <>
            <div className="vela-basic-field">
              <span id={`${id}-destination`} className="vela-sniffing-label">
                {t('pages.inbounds.sniffingDestOverride')}
              </span>
              <div className="vela-sniffing-options" role="group" aria-labelledby={`${id}-destination`}>
                {Object.entries(SNIFFING_OPTION).map(([label, option]) => {
                  const selected = dest.includes(option);
                  return (
                    <button key={option} type="button" className="vela-protocol-action"
                      aria-pressed={selected} onClick={() => onChange({
                        ...value,
                        destOverride: selected ? dest.filter((entry) => entry !== option) : [...dest, option],
                      })}>
                      <span>{option === 'fakedns' ? 'FakeDNS' : label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <StreamToggleRow label={t('pages.inbounds.sniffingMetadataOnly')} checked={Boolean(value.metadataOnly)}
              onChange={(metadataOnly) => onChange({ ...value, metadataOnly })} />
            <StreamToggleRow label={t('pages.inbounds.sniffingRouteOnly')} checked={Boolean(value.routeOnly)}
              onChange={(routeOnly) => onChange({ ...value, routeOnly })} />
          </>
        )}
      </div>
      {value.enabled && (
        <div className="vela-basic-fields" data-sniffing-exclusions>
          <div className="vela-basic-field">
            <label htmlFor={`${id}-ip`}>{t('pages.inbounds.sniffingIpsExcluded')}</label>
            <Select<string[]> id={`${id}-ip`} mode="tags" tokenSeparators={[',']}
              placeholder="IP/CIDR/geoip:*/ext:*" value={value.ipsExcluded ?? []}
              onChange={(ipsExcluded) => onChange({ ...value, ipsExcluded })} />
          </div>
          <div className="vela-basic-field">
            <label htmlFor={`${id}-domain`}>{t('pages.inbounds.sniffingDomainsExcluded')}</label>
            <Select<string[]> id={`${id}-domain`} mode="tags" tokenSeparators={[',']}
              placeholder="domain:*/ext:*" value={value.domainsExcluded ?? []}
              onChange={(domainsExcluded) => onChange({ ...value, domainsExcluded })} />
          </div>
        </div>
      )}
    </div>
  );
}
