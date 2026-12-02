import { useTranslation } from 'react-i18next';
import { rhfZodValidate } from '@/components/form/rhf';
import {
  REALITY_FINGERPRINT_OPTIONS, useXhttpDownload, XHTTP_DOWNLOAD_PATH,
} from '@/lib/xray/forms/transport/XhttpDownloadForm';
import { validateSessionIDLength, validateSessionIDTable } from '@/lib/xray/xhttp-session-id';
import { XHttpChunkSizeSchema, xhttpUplinkMethods, XHTTP_SESSION_ID_TABLES } from '@/schemas/protocols/stream/xhttp';
import { antdValidatorToRhf, useXhttpSettings } from './xhttp';
import { StreamFieldCard, StreamHeaders, StreamToggleRow, streamNumber, streamOptions, streamSelect, streamText, streamToggle } from './MobileStreamFields';

export function XhttpDownloadFields() {
  const { t } = useTranslation();
  const { download, security, securityBlock, toggleDownload, changeSecurity } = useXhttpDownload();
  const { xhttpMode } = useXhttpSettings();
  const root = XHTTP_DOWNLOAD_PATH;
  const label = (key: string) => t(`pages.inbounds.form.${key}`);

  return (
    <StreamFieldCard>
      <StreamToggleRow label={label('separateDownload')} checked={Boolean(download)}
        disabled={!download && xhttpMode === 'stream-one'} onChange={toggleDownload} />
      {download && (
        <>
          {streamText(`${root}.address`, t('pages.inbounds.address'), {
            rules: {
              required: 'pages.xray.outboundForm.addressRequired',
              validate: (value) => !!String(value).trim() || 'pages.xray.outboundForm.addressRequired',
            },
          })}
          {streamNumber(`${root}.port`, t('pages.inbounds.port'), {
            min: 1, max: 65535, constrainOnBlur: false,
            rules: { required: 'pages.xray.outboundForm.portRequired', min: 1, max: 65535 },
          })}
          {streamText(`${root}.xhttpSettings.host`, t('host'))}
          {streamText(`${root}.xhttpSettings.path`, t('path'), { placeholder: '/' })}
          {streamSelect(`${root}.security`, t('security'), streamOptions('none', 'tls', 'reality'), { onSelect: changeSecurity })}
          {(security === 'tls' || security === 'reality') && streamText(`${root}.${securityBlock}.serverName`, 'SNI')}
          {security === 'reality' && (
            <>
              {streamText(`${root}.realitySettings.${download.realitySettings?.publicKey !== undefined &&
                !download.realitySettings?.password ? 'publicKey' : 'password'}`, t('pages.inbounds.publicKey'), {
                rules: {
                  required: true,
                  pattern: { value: /^[A-Za-z0-9_-]{43}$/, message: 'Enter a 32-byte unpadded base64url REALITY public key.' },
                },
              })}
              {streamSelect(`${root}.realitySettings.fingerprint`, label('fingerprint'), REALITY_FINGERPRINT_OPTIONS)}
              {streamText(`${root}.realitySettings.shortId`, t('pages.xray.outboundForm.shortId'), {
                rules: { pattern: { value: /^(?:[0-9a-fA-F]{2}){0,8}$/, message: 'Enter up to 8 hexadecimal bytes.' } },
              })}
            </>
          )}
        </>
      )}
    </StreamFieldCard>
  );
}

export default function MobileXhttp({ section }: { section: 'address' | 'connection' | 'headers' | 'session' | 'xmux' }) {
  const { t } = useTranslation();
  const {
    xhttpMode, xhttpObfsMode, xhttpSessionIDPlacement, xhttpSessionIDTable,
    xhttpSeqPlacement, xhttpUplinkPlacement, method, hasDownload, enableXmux,
    onXmuxToggle, onXmuxMaxConcurrencyChange, onXmuxMaxConnectionsChange,
  } = useXhttpSettings();
  const prefix = 'streamSettings.xhttpSettings';
  const label = (key: string) => t(`pages.inbounds.form.${key}`);
  const outbound = (key: string) => t(`pages.xray.outboundForm.${key}`);
  const choices = (defaultValue: string, ...options: string[]) => [
    { value: '', label: `Default (${defaultValue})` }, ...streamOptions(...options),
  ];

  if (section === 'address') {
    return (
      <StreamFieldCard>
        {streamText(`${prefix}.host`, t('host'))}
        {streamText(`${prefix}.path`, t('path'))}
        {streamSelect(`${prefix}.mode`, t('pages.inbounds.info.mode'),
          streamOptions('auto', 'packet-up', 'stream-up', 'stream-one').map((option) => ({
            ...option,
            disabled: (option.value === 'stream-one' && hasDownload) ||
              Boolean(xhttpUplinkMethods(option.value).find((entry) => entry.value === method)?.disabled),
          })))}
      </StreamFieldCard>
    );
  }

  if (section === 'connection') {
    return (
      <StreamFieldCard>
        {streamSelect(`${prefix}.uplinkHTTPMethod`, label('uplinkHttpMethod'), xhttpUplinkMethods(xhttpMode))}
        {(xhttpMode === 'auto' || xhttpMode === 'packet-up') && (
          <>
            {streamText(`${prefix}.scMaxEachPostBytes`, label('maxUploadSize'))}
            {streamText(`${prefix}.scMinPostsIntervalMs`, outbound('minUploadInterval'), { placeholder: '50-150' })}
          </>
        )}
        {['auto', 'packet-up', 'stream-up'].includes(xhttpMode ?? '') &&
          streamNumber(`${prefix}.scMaxBufferedPosts`, label('maxBufferedUpload'))}
        {xhttpMode === 'stream-up' && streamText(`${prefix}.scStreamUpServerSecs`, label('streamUpServer'))}
      </StreamFieldCard>
    );
  }

  if (section === 'headers') {
    return (
      <div className="vela-protocol-list">
        <StreamFieldCard>
          {streamNumber(`${prefix}.serverMaxHeaderBytes`, label('serverMaxHeaderBytes'), { min: 0, placeholder: '0' })}
          {streamToggle(`${prefix}.noSSEHeader`, label('noSseHeader'))}
          {['auto', 'stream-up', 'stream-one'].includes(xhttpMode ?? '') &&
            streamToggle(`${prefix}.noGRPCHeader`, outbound('noGrpcHeader'))}
        </StreamFieldCard>
        <section aria-label={label('headers')}>
          <h2 className="vela-stream-subtitle">{label('headers')}</h2>
          <StreamHeaders name={`${prefix}.headers`} />
        </section>
      </div>
    );
  }

  if (section === 'xmux') {
    return (
      <StreamFieldCard>
        {streamToggle(`${prefix}.enableXmux`, 'XMUX', { onToggle: onXmuxToggle })}
        {enableXmux && (
          <>
            {streamText(`${prefix}.xmux.maxConcurrency`, outbound('maxConcurrency'), {
              placeholder: '16-32', onTextChange: onXmuxMaxConcurrencyChange,
            })}
            {streamText(`${prefix}.xmux.maxConnections`, outbound('maxConnections'), {
              placeholder: '0', onTextChange: onXmuxMaxConnectionsChange,
            })}
            {streamText(`${prefix}.xmux.cMaxReuseTimes`, outbound('maxReuseTimes'))}
            {streamText(`${prefix}.xmux.hMaxRequestTimes`, outbound('maxRequestTimes'), { placeholder: '600-900' })}
            {streamText(`${prefix}.xmux.hMaxReusableSecs`, outbound('maxReusableSecs'), { placeholder: '1800-3000' })}
            {streamNumber(`${prefix}.xmux.hKeepAlivePeriod`, outbound('keepAlivePeriod'), { min: 0 })}
          </>
        )}
      </StreamFieldCard>
    );
  }

  const placement = choices('path', 'path', 'header', 'cookie', 'query');
  return (
    <div className="vela-protocol-list">
      <StreamFieldCard>
        {streamText(`${prefix}.xPaddingBytes`, label('paddingBytes'))}
        {streamToggle(`${prefix}.xPaddingObfsMode`, label('paddingObfsMode'))}
        {xhttpObfsMode && (
          <>
            {streamText(`${prefix}.xPaddingKey`, label('paddingKey'), { placeholder: 'x_padding' })}
            {streamText(`${prefix}.xPaddingHeader`, label('paddingHeader'), { placeholder: 'X-Padding' })}
            {streamSelect(`${prefix}.xPaddingPlacement`, label('paddingPlacement'),
              choices('queryInHeader', 'queryInHeader', 'header', 'cookie', 'query'))}
            {streamSelect(`${prefix}.xPaddingMethod`, label('paddingMethod'), choices('repeat-x', 'repeat-x', 'tokenish'))}
          </>
        )}
      </StreamFieldCard>
      <StreamFieldCard>
        {streamSelect(`${prefix}.sessionIDPlacement`, label('sessionPlacement'), placement)}
        {xhttpSessionIDPlacement && xhttpSessionIDPlacement !== 'path' &&
          streamText(`${prefix}.sessionIDKey`, label('sessionKey'), { placeholder: 'x_session' })}
        {streamText(`${prefix}.sessionIDTable`, label('sessionIDTable'), {
          note: label('sessionIDTableHint'), placeholder: 'Base62', suggestions: [...XHTTP_SESSION_ID_TABLES],
          rules: { validate: antdValidatorToRhf(validateSessionIDTable) },
        })}
        {Boolean(xhttpSessionIDTable) && streamText(`${prefix}.sessionIDLength`, label('sessionIDLength'), {
          note: label('sessionIDLengthHint'), placeholder: '8-16',
          rules: { validate: antdValidatorToRhf(validateSessionIDLength) },
        })}
        {streamSelect(`${prefix}.seqPlacement`, label('sequencePlacement'), placement)}
        {xhttpSeqPlacement && xhttpSeqPlacement !== 'path' &&
          streamText(`${prefix}.seqKey`, label('sequenceKey'), { placeholder: 'x_seq' })}
        {xhttpMode === 'packet-up' && (
          <>
            {streamSelect(`${prefix}.uplinkDataPlacement`, label('uplinkDataPlacement'), choices('auto', 'auto', 'body', 'header', 'cookie'))}
            {xhttpUplinkPlacement && xhttpUplinkPlacement !== 'body' && (
              <>
                {streamText(`${prefix}.uplinkDataKey`, label('uplinkDataKey'), { placeholder: 'x_data' })}
                {streamText(`${prefix}.uplinkChunkSize`, outbound('uplinkChunkSize'), {
                  placeholder: '512-1024', rules: { validate: rhfZodValidate(XHttpChunkSizeSchema) },
                })}
              </>
            )}
          </>
        )}
      </StreamFieldCard>
    </div>
  );
}
