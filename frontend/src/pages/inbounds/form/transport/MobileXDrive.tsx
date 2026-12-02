import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  GOOGLE_DRIVE_SECRETS, GOOGLE_DRIVE_TUNING_DEFAULTS, S3_SECRETS,
  SERVICE_LABEL_KEYS, SERVICE_NAMES, TUNING_FIELDS,
} from '@/lib/xray/forms/transport/XDriveForm';
import { XDriveServiceSchema } from '@/schemas/protocols/stream/xdrive';
import { AdvancedSliceEditor } from '../advanced-editors';
import { ProtocolStringList } from '../protocols/MobileProtocolLists';
import { StreamFieldCard, streamNumber, streamSelect, streamText, streamToggle } from './MobileStreamFields';

export default function MobileXDrive({
  section,
  onInvalidTemplate,
}: { section: 'connection' | 'tuning'; onInvalidTemplate: (invalid: boolean) => void }) {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const root = 'streamSettings.xdriveSettings';
  const service = useWatch({ control, name: `${root}.service` });
  const label = (key: string) => t(`pages.inbounds.form.xdrive.${key}`);

  if (section === 'tuning') {
    return (
      <StreamFieldCard>
        {TUNING_FIELDS.map(([key, translation, coreDefault]) => (
          <div className="vela-protocol-field" key={key}>
            {streamNumber(`${root}.${key}`, label(translation), {
              min: 0, placeholder: String((service === 'google-drive' && GOOGLE_DRIVE_TUNING_DEFAULTS[key]) || coreDefault),
            })}
          </div>
        ))}
      </StreamFieldCard>
    );
  }

  const credentials = service === 'google-drive' ? GOOGLE_DRIVE_SECRETS :
    service === 's3' ? S3_SECRETS.map(([key]) => key) : [];
  return (
    <div className="vela-protocol-list">
      <StreamFieldCard>
        {streamSelect(`${root}.service`, label('service'), XDriveServiceSchema.options.map((value) => ({
          value,
          label: SERVICE_LABEL_KEYS[value] ? t(SERVICE_LABEL_KEYS[value]) : SERVICE_NAMES[value] ?? value,
        })))}
        {streamText(`${root}.remoteFolder`, label('remoteFolder'), {
          placeholder: service === 'local' ? '/var/lib/xdrive' : service === 's3' ? 'xdrive' : 'xray-tunnel',
        })}
        {credentials.map((key, index) => (
          <div className="vela-protocol-field" key={key}>
            {streamText(`${root}.secrets.${index}`, label(key), { secret: index > 0 })}
          </div>
        ))}
        {service === 's3' && (
          <>
            {streamText(`${root}.s3.endpoint`, label('s3Endpoint'), { placeholder: 'https://s3.amazonaws.com' })}
            {streamText(`${root}.s3.region`, label('s3Region'), { placeholder: 'us-east-1' })}
            {streamText(`${root}.s3.bucket`, label('s3Bucket'))}
            {streamToggle(`${root}.s3.pathStyle`, label('s3PathStyle'), { defaultOn: true, note: label('s3PathStyleDesc') })}
          </>
        )}
        {service !== 'local' && (
          <>
            {streamText('streamSettings.address', label('front'), {
              note: label('frontDesc'), transformText: (value) => value.trim() || undefined,
            })}
            {streamNumber('streamSettings.port', label('frontPort'), { min: 1, max: 65535, placeholder: '443' })}
          </>
        )}
      </StreamFieldCard>
      {service === 'template' && (
        <>
          <ProtocolStringList name={`${root}.secrets`} label={label('secrets')} hint={label('secretsDesc')}
            separator={/,/} secret />
          <section aria-label={label('template')}>
            <h2 className="vela-stream-subtitle">{label('template')}</h2>
            <AdvancedSliceEditor path={`${root}.template`} minHeight="160px" maxHeight="360px"
              onInvalidChange={onInvalidTemplate} />
          </section>
        </>
      )}
    </div>
  );
}
