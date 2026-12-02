import type { TFunction } from 'i18next';

import { formatInboundIssue } from './formatValidationError';

export interface InboundValidationIssue {
  path: PropertyKey[];
  message: string;
}

export interface MobileInboundIssue {
  text: string;
  section: string;
  detail?: string;
  field?: string;
}

const basicFields = {
  shareAddr: 'pages.inbounds.form.shareAddr',
  port: 'pages.inbounds.port',
  trafficResetDay: 'pages.inbounds.periodicTrafficResetDay',
} as const;

export type BasicValidatedField = keyof typeof basicFields;

export function inboundFieldIssues(value: unknown, path: PropertyKey[] = []): InboundValidationIssue[] {
  if (!value || typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  if (typeof record.type === 'string') {
    return [{ path, message: typeof record.message === 'string' ? record.message : '' }];
  }
  return Object.keys(record).flatMap((key) =>
    inboundFieldIssues(record[key], [...path, Array.isArray(value) ? Number(key) : key]));
}

export function tabForValidationPath(path: PropertyKey[]): string {
  if (path[0] === 'settings') return 'protocol';
  if (path[0] === 'sniffing') return 'sniffing';
  if (path[0] === 'streamSettings') {
    return ['security', 'realitySettings', 'tlsSettings'].includes(String(path[1]))
      ? 'security' : 'stream';
  }
  return 'basic';
}

function detailForPath(path: PropertyKey[]) {
  const [, branch, field, setting] = path;
  if (path[0] !== 'streamSettings') return;
  if (branch === 'tlsSettings') {
    if (field === 'certificates') return 'certificates';
    if (field === 'echSockopt' || field === 'echServerKeys' || setting === 'echConfigList') return 'ech';
    if (setting === 'pinnedPeerCertSha256' || setting === 'verifyPeerCertByName') return 'peer';
    if (field !== 'serverName' && setting !== 'fingerprint') return 'handshake';
  }
  if (branch === 'realitySettings') {
    if (field === 'limitFallbackDownload' || field === 'limitFallbackUpload') return 'fallback-limits';
    if (['shortIds', 'privateKey', 'mldsa65Seed'].includes(String(field)) ||
      setting === 'publicKey' || setting === 'mldsa65Verify') return 'keys';
    if (field !== 'target' && field !== 'serverNames' && setting !== 'fingerprint') return 'reality-options';
  }
}

export function mobileInboundIssues(
  issues: InboundValidationIssue[], values: unknown, t: TFunction,
): MobileInboundIssue[] {
  return issues.map((issue) => {
    const [name, , field, index] = issue.path;
    let text = formatInboundIssue(issue, values, t);
    if (typeof name === 'string' && Object.hasOwn(basicFields, name)) {
      text = t('pages.inbounds.toasts.checkBasicField', { field: t(basicFields[name as BasicValidatedField]) });
    }
    if (field === 'certificates' && typeof index === 'number') {
      if (issue.message === 'pages.inbounds.form.tlsCertificateRequired') {
        text = t('pages.inbounds.form.mobileFeedback.missingCertificate', { index: index + 1 });
      } else if (issue.message === 'pages.inbounds.form.tlsPrivateKeyRequired') {
        text = t('pages.inbounds.form.mobileFeedback.missingKey', { index: index + 1 });
      }
    }
    return {
      section: tabForValidationPath(issue.path),
      detail: detailForPath(issue.path),
      field: issue.path.map(String).join('.'),
      text,
    };
  });
}
