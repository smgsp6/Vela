import { finalMaskSections } from '@/lib/xray/forms/transport/FinalMaskForm';
import { quicBandwidthIssue } from '@/lib/xray/quic-bandwidth';
import { mobileStreamGroups, type StreamGroup } from './transport/mobileStreamGroups';
import MobileSockopt from './transport/MobileSockopt';
import InboundMobileSettings from './InboundMobileSettings';
import { inboundFieldIssues, mobileInboundIssues, tabForValidationPath, type MobileInboundIssue, type BasicValidatedField } from './mobileValidation';
import InboundSettingField from './InboundSettingField';
import { mobileProtocolGroups } from './protocols/mobileProtocolGroups';
import MobileProtocolFallbacks from './protocols/MobileProtocolFallbacks';
import InboundSettingChoices from './InboundSettingChoices';
import { dismissMobileKeyboard } from '@/utils/mobileKeyboardViewport';
import { requestTelegramHideKeyboard } from '@/utils/telegramViewport';
import { NativeSelect } from '@/components/form/NativeSelect';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Fragment, useEffect, useRef, useState, useId } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import {
  ApartmentOutlined,
  ControlOutlined,
  DownOutlined,
  PartitionOutlined,
  RetweetOutlined,
  CloudServerOutlined,
  NodeIndexOutlined,
  RightOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import dayjs from 'dayjs';
import {
  Alert,
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Switch,
  Tabs,
  message,
} from 'antd';
import Select, { MobileChoiceContext } from '@/components/form/FormSelect';
import { Controller, FormProvider, useForm, useWatch, type FieldPath } from 'react-hook-form';

import { HttpUtil, NumberFormatter, RandomUtil, SizeFormatter, Wireguard } from '@/utils';
import type { RealityScanResult, RealityWatchEntry } from '@/generated/types';
import {
  rawInboundToFormValues,
  formValuesToWirePayload,
  withoutClients,
} from '@/lib/xray/inbound-form-adapter';
import { createDefaultInboundSettings } from '@/lib/xray/inbound-defaults';
import { generateAwgObfuscation } from '@/lib/xray/amneziawg-obfuscation';
import { composeInboundTag, isAutoInboundTag, type InboundTagInput } from '@/lib/xray/inbound-tag';
import {
  canEnableReality,
  canEnableSniffing,
  canEnableStream,
  canEnableTls,
  isSS2022,
} from '@/lib/xray/protocol-capabilities';
import {
  InboundDbFieldsSchema,
  InboundFormBaseSchema,
  InboundFormSchema,
  type InboundFormValues,
} from '@/schemas/forms/inbound-form';
import { FormField, rhfZodValidate } from '@/components/form/rhf';
import { Protocols, TRAFFIC_RESETS } from '@/schemas/primitives';
import { SockoptStreamSettingsSchema } from '@/schemas/protocols/stream/sockopt';
import { HysteriaStreamSettingsSchema } from '@/schemas/protocols/stream/hysteria';
import {
  createHysteriaTlsSettingsWithDefaultCert,
  createMasqueTlsSettingsWithDefaultCert,
} from '@/lib/xray/inbound-tls-defaults';
import { MASQUE_DEFAULT_PATH } from '@/schemas/protocols/stream/masque';
import { NODE_ELIGIBLE_PROTOCOLS } from '@/lib/xray/node-protocols';
import { VLESS_AUTH_LABEL_KEYS, vlessEncryptionAuthKind } from '@/lib/xray/vless-encryption';
import { SniffingSchema } from '@/schemas/primitives/sniffing';
import { TcpStreamSettingsSchema } from '@/schemas/protocols/stream/tcp';
import { KcpStreamSettingsSchema } from '@/schemas/protocols/stream/kcp';
import { WsStreamSettingsSchema } from '@/schemas/protocols/stream/ws';
import { GrpcStreamSettingsSchema } from '@/schemas/protocols/stream/grpc';
import { HttpUpgradeStreamSettingsSchema } from '@/schemas/protocols/stream/httpupgrade';
import { XHttpStreamSettingsSchema } from '@/schemas/protocols/stream/xhttp';
import { XDriveStreamSettingsSchema } from '@/schemas/protocols/stream/xdrive';
import { DateTimePicker } from '@/components/form';
import { FinalMaskField } from '@/lib/xray/forms/fields';
import XDriveForm from '@/lib/xray/forms/transport/XDriveForm';
import './InboundFormModal.css';
import { useInboundConfirmation } from '../useInboundConfirmation';
import '../InboundEditorDialog.css';

import { AdvancedAllEditor, AdvancedSliceEditor } from './advanced-editors';
import { formatInboundIssue, formatInboundValidation } from './formatValidationError';
import {
  AmneziawgFields,
  HttpFields,
  HysteriaFields,
  MasqueSettingsFields,
  MasqueStreamFields,
  MixedFields,
  MtprotoFields,
  ShadowsocksFields,
  TuicFields,
  TunFields,
  TunnelFields,
  VlessFields,
  WireguardFields,
} from './protocols';
import {
  GrpcForm,
  HttpUpgradeForm,
  KcpForm,
  RawForm,
  SockoptForm,
  WsForm,
  XhttpForm,
} from './transport';
import { RealityForm, TlsForm } from './security';
import { securityPageLabel } from './security/MobileSecurityPanels';
import { useNodeCertificates } from '@/api/queries/useNodeCertificates';
import { useSecurityActions } from './useSecurityActions';
import { useInboundFallbacks } from './useInboundFallbacks';
import FallbacksCard from './FallbacksCard';
import SniffingTab from './SniffingTab';

import type { DBInbound } from '@/models/dbinbound';
import type { NodeRecord } from '@/api/queries/useNodesQuery';

const PROTOCOL_OPTIONS = Object.values(Protocols).map((p) => ({ value: p, label: p }));
const NODE_PROTOCOL_OPTIONS = PROTOCOL_OPTIONS.filter(({ value }) => NODE_ELIGIBLE_PROTOCOLS[value]);

const SHARE_ADDR_STRATEGIES = ['node', 'listen', 'custom'] as const;
const SHARE_ADDR_HOSTNAME_RE =
  /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*$/;

function inboundPopupContainer(trigger?: HTMLElement): HTMLElement {
  return (
    trigger?.closest<HTMLElement>('.vela-mobile-panel-scroll, .ant-modal-body, .ant-drawer-section') ??
    trigger?.parentElement ??
    document.body
  );
}

function loopInboundFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab') return;
  const first = event.currentTarget.querySelector<HTMLButtonElement>(
    '.ant-modal-close:not(:disabled)',
  );
  const last = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      '.ant-modal-footer button:not(:disabled)',
    ),
  ).at(-1);
  if (first && last && event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

function isValidShareAddrInput(value: string): boolean {
  const v = value.trim();
  if (v.length === 0) return true;
  if (v.includes('://') || v.startsWith('//') || /[/?#@]/.test(v)) return false;
  if (v.startsWith('[')) {
    if (!v.endsWith(']')) return false;
    try {
      new URL(`http://${v}`);
      return true;
    } catch {
      return false;
    }
  }
  if (v.includes(':')) {
    try {
      new URL(`http://[${v}]`);
      return true;
    } catch {
      return false;
    }
  }
  return SHARE_ADDR_HOSTNAME_RE.test(v);
}

type MobileValidation = { issues: MobileInboundIssue[]; source: 'schema' | 'field' | 'rule' | 'draft'; draft?: string };

interface InboundFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  mode: 'add' | 'edit';
  dbInbound: DBInbound | null;
  dbInbounds: DBInbound[];
  availableNodes?: NodeRecord[];
  availableNodesFetched?: boolean;
  targetNodeId?: number;
  editSection?: string;
  onEditSectionChange?: (section: string, detail?: string) => void;
  editDetail?: string;
  onDetailChange?: (key: string) => void;
  onEditNotice?: (notice: string) => void;
}

function buildAddModeValues(targetNodeId?: number): InboundFormValues {
  const settings = createDefaultInboundSettings('vless') ?? undefined;
  return rawInboundToFormValues({
    protocol: 'vless',
    nodeId: targetNodeId || null,
    settings,
    streamSettings: {
      network: 'tcp',
      security: 'none',
      tcpSettings: TcpStreamSettingsSchema.parse({ header: { type: 'none' } }),
    },
    sniffing: SniffingSchema.parse({}),
    port: RandomUtil.randomInteger(10000, 60000),
    listen: '',
    tag: '',
    enable: true,
    trafficReset: 'never',
  });
}

/*
 * Switching `network` swaps which per-network key (tcpSettings, wsSettings,
 * grpcSettings, ...) appears on the wire. Seed each network's blob with its
 * Zod schema defaults so every field inside the network sub-form has a
 * defined starting value (KCP needs MTU=1350 etc., XHTTP needs the ""
 * sentinels so the "Default" option shows instead of blank).
 */
function newStreamSlice(n: string): Record<string, unknown> {
  switch (n) {
    case 'tcp':
      return TcpStreamSettingsSchema.parse({ header: { type: 'none' } });
    case 'kcp':
      return KcpStreamSettingsSchema.parse({});
    case 'ws':
      return WsStreamSettingsSchema.parse({});
    case 'grpc':
      return GrpcStreamSettingsSchema.parse({});
    case 'httpupgrade':
      return HttpUpgradeStreamSettingsSchema.parse({});
    case 'xhttp':
      return XHttpStreamSettingsSchema.parse({});
    case 'xdrive':
      return XDriveStreamSettingsSchema.parse({});
    default:
      return {};
  }
}

export default function InboundFormModal({
  open,
  onClose,
  onSaved,
  mode,
  dbInbound,
  dbInbounds,
  availableNodes,
  availableNodesFetched = true,
  targetNodeId,
  editSection,
  onEditSectionChange,
  editDetail,
  onDetailChange,
  onEditNotice,
}: InboundFormModalProps) {
  const { t } = useTranslation();
  const uid = useId();
  const [messageApi, messageContextHolder] = message.useMessage();
  const [modal, modalContextHolder] = Modal.useModal();
  const useSettingsDirectory = editSection !== undefined && onEditSectionChange !== undefined;
  const remoteTarget = targetNodeId !== undefined && targetNodeId > 0;
  const protocolOptions = remoteTarget ? NODE_PROTOCOL_OPTIONS : PROTOCOL_OPTIONS;
  const methods = useForm<InboundFormValues>({
    defaultValues: buildAddModeValues(targetNodeId),
    shouldFocusError: !useSettingsDirectory,
  });
  const setV = methods.setValue as unknown as (name: string, value: unknown) => void;
  const getV = methods.getValues as unknown as (name?: string) => unknown;
  const control = methods.control;
  const [saving, setSaving] = useState(false);
  const savedInboundId = useRef<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<RealityScanResult | null>(null);
  const { isMobile } = useMediaQuery();
  const [localTab, setLocalTab] = useState('basic');
  const [advancedSlice, setAdvancedSlice] = useState('all');
  const [invalidAdvancedDrafts, setInvalidAdvancedDrafts] = useState<Set<string>>(() => new Set());
  const invalidXDriveTemplate = useRef(false);
  const [validation, setValidation] = useState<MobileValidation | null>(null);
  const [failure, setFailure] = useState<{ text: string; saving: boolean } | null>(null);
  const activeTab = editSection ?? localTab;
  const editBasicDetail = activeTab === 'basic' ? editDetail : undefined;
  const setActiveTab = onEditSectionChange ?? setLocalTab;
  const quicParams = useWatch({ control, name: 'streamSettings.finalmask.quicParams' });
  const activeIssues = validation?.source === 'field'
    ? validation.issues.filter(({ field }) =>
      !field || methods.getFieldState(field as FieldPath<InboundFormValues>, methods.formState).invalid)
    : validation?.issues;

  useEffect(() => {
    if (validation?.source !== 'schema') return;
    let pending: ReturnType<typeof setTimeout>;
    const unsubscribe = methods.subscribe({
      formState: { values: true },
      callback: () => {
        clearTimeout(pending);
        pending = setTimeout(() => {
          const values = methods.getValues();
          const result = InboundFormSchema.safeParse(values);
          setValidation((current) => {
            if (current !== validation) return current;
            if (result.success) return null;
            const issues = mobileInboundIssues(result.error.issues, values, t);
            const same = issues.length === current.issues.length && issues.every((issue, index) =>
              issue.field === current.issues[index].field && issue.text === current.issues[index].text);
            return same ? current : { ...current, issues };
          });
        }, 180);
      },
    });
    return () => {
      unsubscribe();
      clearTimeout(pending);
    };
  }, [methods, t, validation]);

  function clearDraftIssue(draft: string) {
    setValidation((current) => current?.source === 'draft' && current.draft === draft ? null : current);
  }

  useEffect(() => {
    if (validation?.draft === 'quic-bandwidth' && !quicBandwidthIssue(quicParams)) {
      clearDraftIssue('quic-bandwidth');
    }
  }, [quicParams, validation?.draft]);

  const trackAdvancedDraft = (key: string) => useSettingsDirectory
    ? (invalid: boolean) => {
        setInvalidAdvancedDrafts((current) => {
          if (current.has(key) === invalid) return current;
          const next = new Set(current);
          if (invalid) next.add(key);
          else next.delete(key);
          return next;
        });
        if (!invalid) clearDraftIssue(key);
      }
    : undefined;

  const {
    fallbacks,
    hasStoredFallbacks,
    fallbacksLoaded,
    fallbackChildOptions,
    loadFallbacks,
    saveFallbacks,
    addFallback,
    updateFallback,
    removeFallback,
    moveFallback,
    addAllFallbacks,
  } = useInboundFallbacks(dbInbound, dbInbounds, useSettingsDirectory);

  function reportError(text: string, section?: string) {
    if (useSettingsDirectory) {
      if (section) setValidation({ source: 'rule', issues: [{ text, section }] });
      else setFailure({ text, saving: false });
    } else {
      if (section) setLocalTab(section);
      messageApi.error(text);
    }
  }

  function reportSaveFailure(text: string) {
    if (useSettingsDirectory) setFailure({ text, saving: true });
    else reportError(text);
  }

  function validateQuicBandwidth() {
    const issue = quicBandwidthIssue(methods.getValues('streamSettings.finalmask.quicParams'));
    if (!issue) {
      clearDraftIssue('quic-bandwidth');
      return true;
    }
    const field = issue.field === 'brutalUp' ? 'Brutal Up' : 'Brutal Down';
    const text = t('pages.inbounds.form.quicRate.' + issue.reason, { field });
    if (useSettingsDirectory) {
      setValidation({ source: 'draft', draft: 'quic-bandwidth', issues: [{ text, section: 'stream', detail: 'mask-quic' }] });
    } else reportError(text, 'stream');
    return false;
  }

  const selectableNodes = (availableNodes || []).filter((n) => n.enable);
  const protocol = (useWatch({ control, name: 'protocol' }) ?? '') as string;
  const isNodeEligible = !!NODE_ELIGIBLE_PROTOCOLS[protocol];
  /*
   * The `node` share-address strategy only means something when the inbound can
   * actually live on a node — otherwise the node address it would resolve to is
   * always empty. Offer it only then; `listen`/`custom` work for local inbounds.
   */
  const nodeShareOptionAvailable = selectableNodes.length > 0 && isNodeEligible;
  const vlessDecryption = useWatch({ control, name: 'settings.decryption' }) ?? '';
  const vlessEncryption = useWatch({ control, name: 'settings.encryption' }) ?? '';
  const ssMethod = useWatch({ control, name: 'settings.method' });
  const isSSWith2022 = isSS2022({
    protocol,
    settings: typeof ssMethod === 'string' ? { method: ssMethod } : {},
  });
  const mixedUdpOn = (useWatch({ control, name: 'settings.udp' }) ?? false) as boolean;
  const network = (useWatch({ control, name: 'streamSettings.network' }) ?? '') as string;
  const security = (useWatch({ control, name: 'streamSettings.security' }) ?? 'none') as string;
  const streamEnabled = canEnableStream({ protocol });
  const sniffingSupported = canEnableSniffing({ protocol });
  useEffect(() => {
    setInvalidAdvancedDrafts((current) => {
      const next = new Set([...current].filter((key) =>
        (key !== 'stream' || streamEnabled) && (key !== 'sniffing' || sniffingSupported)));
      return next.size === current.size ? current : next;
    });
  }, [streamEnabled, sniffingSupported]);
  /*
   * Wireguard (always a UDP listener) and Tunnel (dokodemo-door) expose no
   * user-selectable transport — their stream tab is just sockopt, which is all
   * Tunnel's TProxy/redirect mode needs (sockopt.tproxy). Hysteria carries its
   * own dedicated transport form. For all of these the RAW/mKCP/WS/... network
   * picker and the per-network sub-forms are hidden.
   */
  const hasSelectableTransport =
    protocol !== Protocols.HYSTERIA &&
    protocol !== Protocols.MASQUE &&
    protocol !== Protocols.WIREGUARD &&
    protocol !== Protocols.TUNNEL &&
    protocol !== Protocols.TUIC;

  const rawHttp = useWatch({ control, name: 'streamSettings.tcpSettings.header.type' }) === 'http';
  const sockoptValue = useWatch({ control, name: 'streamSettings.sockopt' });
  const protocolAccounts = useWatch({ control, name: 'settings.accounts' });
  const wSortIndex = useWatch({ control, name: 'subSortIndex' });
  const wExcludeFromSub = useWatch({ control, name: 'excludeFromSub' });
  const wPort = useWatch({ control, name: 'port' });
  const wListen = (useWatch({ control, name: 'listen' }) ?? '') as string;
  const isUdsListen = wListen.startsWith('/') || wListen.startsWith('@');
  const wNodeId = useWatch({ control, name: 'nodeId' }) ?? null;
  const shareAddrStrategy = useWatch({ control, name: 'shareAddrStrategy' }) ?? 'node';
  const wTag = (useWatch({ control, name: 'tag' }) ?? '') as string;
  const wSsNetwork = useWatch({ control, name: 'settings.network' });
  const wTunnelNetwork = useWatch({ control, name: 'settings.allowedNetwork' });
  const wTotal = (useWatch({ control, name: 'total' }) as number | undefined) ?? 0;
  const wExpiry = (useWatch({ control, name: 'expiryTime' }) as number | undefined) ?? 0;
  const trafficReset = useWatch({ control, name: 'trafficReset' }) ?? 'never';
  const appliedLoginCertificate = useRef(false);
  const localTrojanTLS = open && mode === 'add' && !wNodeId && !targetNodeId &&
    protocol === Protocols.TROJAN && security === 'tls';
  const certificateInventory = useNodeCertificates(null, localTrojanTLS);
  const loginCertificate = certificateInventory.data?.find(
    (cert) => cert.source === 'panel-ip' && cert.state === 'ready' && cert.path,
  );
  const autoTagRef = useRef(true);
  const lastWrittenTagRef = useRef('');
  const realityWatchDraft = useRef<RealityWatchEntry | null>(null);
  const currentTagInput = (): InboundTagInput => ({
    port: typeof wPort === 'number' ? wPort : 0,
    nodeId: typeof wNodeId === 'number' ? wNodeId : null,
    protocol,
    streamSettings: { network },
    settings: { network: wSsNetwork, allowedNetwork: wTunnelNetwork, udp: mixedUdpOn },
  });
  const hasVlessDecryption =
    protocol === Protocols.VLESS && vlessDecryption !== '' && vlessDecryption !== 'none';
  const isFallbackHost =
    !hasVlessDecryption &&
    (protocol === Protocols.VLESS || protocol === Protocols.TROJAN) &&
    network === 'tcp' &&
    (security === 'tls' || security === 'reality');

  const { confirm: confirmSecurityAction, dialog: securityConfirmation } = useInboundConfirmation(useSettingsDirectory, modal, messageApi);
  const {
    genRealityKeypair,
    clearRealityKeypair,
    genMldsa65,
    clearMldsa65,
    scanRealityTarget,
    scanRealityCandidates,
    applyRealityScanResult,
    randomizeShortIds,
    randomizeSpiderX,
    getNewEchCert,
    clearEchCert,
    pinFromCert,
    pinFromRemote,
    clearCertFiles,
    onSecurityChange,
  } = useSecurityActions({
    methods,
    setSaving,
    messageApi,
    confirm: confirmSecurityAction,
    setScanResult,
    setScanning,
  });

  const toggleSockopt = (on: boolean) => {
    if (on) {
      setV('streamSettings.sockopt', SockoptStreamSettingsSchema.parse({}));
    } else {
      setV('streamSettings.sockopt', undefined);
    }
  };
  const wgSecretKey = useWatch({ control, name: 'settings.secretKey' });
  const wgPubKey =
    typeof wgSecretKey === 'string' && wgSecretKey.length > 0
      ? Wireguard.generateKeypair(wgSecretKey).publicKey
      : '';

  const regenInboundWg = () => {
    const kp = Wireguard.generateKeypair();
    setV('settings.secretKey', kp.privateKey);
  };

  // AmneziaWG uses the same Curve25519 keys as WireGuard, just nested under
  // settings.server instead of flat on settings — see amneziawg.ts. Unlike
  // WireGuard's Xray-native inbound (which re-derives its public key at
  // runtime and never stores one), AmneziaWG's server.publicKey is a real,
  // persisted field the Go backend reads directly, so it must be kept in
  // sync even when the user free-types a new private key instead of using
  // the regenerate button.
  const awgPrivateKey = useWatch({ control, name: 'settings.server.privateKey' });
  const awgPubKey =
    typeof awgPrivateKey === 'string' && awgPrivateKey.length > 0
      ? Wireguard.generateKeypair(awgPrivateKey).publicKey
      : '';

  useEffect(() => {
    if (protocol === Protocols.AMNEZIAWG) {
      setV('settings.server.publicKey', awgPubKey);
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [awgPubKey, protocol]);

  const regenInboundAwg = () => {
    const kp = Wireguard.generateKeypair();
    setV('settings.server.privateKey', kp.privateKey);
    setV('settings.server.publicKey', kp.publicKey);
  };

  // Randomizes the AmneziaWG 3.1 obfuscation set client-side; the shared
  // generator mirrors the Go backend's amneziawg.GenerateObfuscation31.
  const regenInboundAwgObfuscation = () => {
    const obf = generateAwgObfuscation();
    for (const [field, value] of Object.entries(obf)) {
      setV(`settings.server.${field}`, value);
    }
  };

  const matchesVlessAuth = (
    block: { id?: string; label?: string } | undefined | null,
    authId: string,
  ) => {
    if (block?.id === authId) return true;
    const label = (block?.label || '').toLowerCase().replace(/[-_\s]/g, '');
    if (authId === 'mlkem768')
      return label.includes('mlkem768') && !label.includes('xorpub') && !label.includes('random');
    if (authId === 'x25519')
      return label.includes('x25519') && !label.includes('xorpub') && !label.includes('random');
    if (authId === 'mlkem768_xorpub') return label.includes('mlkem768') && label.includes('xorpub');
    if (authId === 'mlkem768_random') return label.includes('mlkem768') && label.includes('random');
    if (authId === 'x25519_xorpub') return label.includes('x25519') && label.includes('xorpub');
    if (authId === 'x25519_random') return label.includes('x25519') && label.includes('random');
    return false;
  };

  const getNewVlessEnc = async (authId: string) => {
    if (!authId) return;
    setSaving(true);
    try {
      const msg = await HttpUtil.get('/panel/api/server/getNewVlessEnc', undefined, { silent: useSettingsDirectory });
      if (!msg?.success) {
        if (useSettingsDirectory) reportError(msg?.msg || t('somethingWentWrong'));
        return;
      }
      const obj = msg.obj as {
        auths?: { decryption: string; encryption: string; label?: string; id?: string }[];
      };
      const block = (obj.auths || []).find((a) => matchesVlessAuth(a, authId));
      if (!block) return;
      setV('settings.decryption', block.decryption);
      setV('settings.encryption', block.encryption);
    } finally {
      setSaving(false);
    }
  };

  const clearVlessEnc = () => {
    setV('settings.decryption', 'none');
    setV('settings.encryption', 'none');
  };

  const vlessAuthKind = vlessEncryptionAuthKind(
    typeof vlessEncryption === 'string' ? vlessEncryption : '',
  );
  const selectedVlessAuth = (() => {
    const enc = typeof vlessEncryption === 'string' ? vlessEncryption : '';
    if (!enc || enc === 'none') return 'None';
    if (!vlessAuthKind) return t('pages.inbounds.vlessAuthCustom');
    return t(VLESS_AUTH_LABEL_KEYS[vlessAuthKind]);
  })();

  useEffect(() => {
    if (!open) return;
    const initial =
      mode === 'edit' && dbInbound
        ? withoutClients(rawInboundToFormValues(dbInbound))
        : buildAddModeValues(targetNodeId);
    methods.reset(initial);
    appliedLoginCertificate.current = false;
    realityWatchDraft.current = null;
    savedInboundId.current = null;
    setScanResult(null);
    setLocalTab('basic');
    setInvalidAdvancedDrafts(new Set());
    invalidXDriveTemplate.current = false;
    setAdvancedSlice('all');
    const initialTag = (initial.tag ?? '') as string;
    autoTagRef.current = isAutoInboundTag(initialTag, {
      port: initial.port ?? 0,
      nodeId: initial.nodeId ?? null,
      protocol: initial.protocol,
      streamSettings: (initial.streamSettings ?? {}) as Record<string, unknown>,
      settings: (initial.settings ?? {}) as Record<string, unknown>,
    });
    lastWrittenTagRef.current = initialTag;
    if (
      mode === 'edit' &&
      dbInbound &&
      (dbInbound.protocol === Protocols.VLESS || dbInbound.protocol === Protocols.TROJAN)
    ) {
      loadFallbacks(dbInbound.id);
    } else {
      loadFallbacks(null);
    }

    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, mode, dbInbound, methods, targetNodeId]);

  useEffect(() => {
    if (!localTrojanTLS || !loginCertificate?.path || appliedLoginCertificate.current) return;
    const get = methods.getValues as unknown as (name: string) => unknown;
    const set = methods.setValue as unknown as (name: string, value: unknown, options?: { shouldDirty: boolean }) => void;
    const base = 'streamSettings.tlsSettings';
    const cert = `${base}.certificates.0`;
    if (get('nodeId') || get('protocol') !== Protocols.TROJAN || get('streamSettings.security') !== 'tls' ||
        !get(`${cert}.useFile`) || get(`${cert}.certificateFile`) || get(`${cert}.keyFile`) ||
        get(`${base}.serverName`)) return;
    appliedLoginCertificate.current = true;
    const options = { shouldDirty: true };
    set(`${cert}.certificateFile`, loginCertificate.path, options);
    set(`${cert}.keyFile`, loginCertificate.path, options);
    set(`${cert}.oneTimeLoading`, false, options);
    set(`${base}.serverName`, loginCertificate.domain, options);
    set(`${base}.rejectUnknownSni`, false, options);
  }, [localTrojanTLS, loginCertificate, methods]);

  useEffect(() => {
    if (!open) return;
    if (wTag === lastWrittenTagRef.current) return;
    autoTagRef.current = isAutoInboundTag(wTag, currentTagInput());
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, wTag]);

  useEffect(() => {
    if (!open || !autoTagRef.current) return;
    const next = composeInboundTag(currentTagInput());
    if (next !== ((getV('tag') as string | undefined) ?? '')) {
      lastWrittenTagRef.current = next;
      setV('tag', next);
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, wPort, wNodeId, protocol, network, mixedUdpOn, wSsNetwork, wTunnelNetwork]);

  /*
   * Keep the strategy value inside the visible option set: when `node` isn't
   * offered (no node, or a protocol that can't deploy to one) fall back to
   * `listen`, which yields the same link for a local inbound. Mirrors how the
   * protocol reset drops a nodeId that no longer applies.
   * Only downgrade once the inputs this decision depends on are settled, so a
   * persisted `node` strategy is never clobbered by transient mount state (#5375).
   */
  useEffect(() => {
    if (!open) return;
    if (!protocol) return;
    const current = getV('shareAddrStrategy') as InboundFormValues['shareAddrStrategy'] | undefined;
    if (protocol === Protocols.MTPROTO) {
      if (current !== 'listen') setV('shareAddrStrategy', 'listen');
      if (getV('shareAddr')) setV('shareAddr', '');
      return;
    }
    if (!availableNodesFetched) return;
    if (!nodeShareOptionAvailable && (current ?? 'node') === 'node') {
      setV('shareAddrStrategy', 'listen');
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, availableNodesFetched, protocol, nodeShareOptionAvailable, shareAddrStrategy]);

  /*
   * Protocol picker reset cascades through the form — clearing the settings DU
   * branch and dropping a nodeId that no longer applies. Only a real user
   * change (type === 'change') triggers it; programmatic setValue (advanced
   * JSON edits, open reset) must not, matching the legacy onValuesChange.
   */
  useEffect(() => {
    if (mode === 'edit') return;
    /* eslint-disable-next-line react-hooks/incompatible-library */
    const sub = methods.watch((_value, { name, type }) => {
      if (name !== 'protocol' || type !== 'change') return;
      const next = getV('protocol') as string;
      const settings = createDefaultInboundSettings(next) ?? undefined;
      setV('settings', settings);
      if (!NODE_ELIGIBLE_PROTOCOLS[next]) {
        setV('nodeId', null);
      }
      if (next !== Protocols.VLESS) {
        setV('disableFlow', false);
      }
      if (next === Protocols.HYSTERIA) {
        setV('streamSettings', {
          network: 'hysteria',
          security: 'tls',
          hysteriaSettings: HysteriaStreamSettingsSchema.parse({}),
          tlsSettings: createHysteriaTlsSettingsWithDefaultCert(),
          finalmask: {
            tcp: [],
            udp: [
              {
                type: 'salamander',
                settings: { password: RandomUtil.randomLowerAndNum(16) },
              },
            ],
          },
        });
      } else if (next === Protocols.MASQUE) {
        setV('streamSettings', {
          network: 'masque',
          security: 'tls',
          masqueSettings: { path: MASQUE_DEFAULT_PATH },
          tlsSettings: createMasqueTlsSettingsWithDefaultCert(),
        });
      } else if (next === Protocols.WIREGUARD || next === Protocols.TUNNEL) {
        setV('streamSettings', { security: 'none' });
      } else {
        const current = getV('streamSettings') as { network?: string } | undefined;
        if (current?.network === 'hysteria' || current?.network === 'masque' || !current?.network) {
          setV('streamSettings', { network: 'tcp', security: 'none', tcpSettings: {} });
        }
      }
    });
    return () => sub.unsubscribe();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [mode, methods]);

  const saveValues = async () => {
    // settings.fallbacks has no bound field; shouldUnregister=false keeps it from
    // the reset object. An edit sends no clients: the server keeps the stored ones.
    const values = methods.getValues() as InboundFormValues;
    if (targetNodeId !== undefined) {
      if (remoteTarget && (!NODE_ELIGIBLE_PROTOCOLS[values.protocol] || !availableNodes?.some(
        (node) => node.id === targetNodeId && node.enable && !node.transitive,
      ))) {
        reportError(t('velaServers.unavailable'), 'basic');
        return;
      }
      values.nodeId = targetNodeId || null;
    }
    const parsed = InboundFormSchema.safeParse(values);
    if (!parsed.success) {
      const issues = parsed.error.issues;
      if (useSettingsDirectory) setValidation({ source: 'schema', issues: mobileInboundIssues(issues, values, t) });
      else reportError(formatInboundValidation(issues, values, t), tabForValidationPath(issues[0].path));
      return;
    }
    if (saving || !validateQuicBandwidth()) return;
    if (!fallbacksLoaded) {
      reportSaveFailure(t('pages.inbounds.fallbacks.saveFailed'));
      return;
    }
    if (!isFallbackHost && fallbacks.length > 0) {
      reportError(
        t(
          hasVlessDecryption
            ? 'pages.inbounds.fallbacks.decryptionConflict'
            : 'pages.inbounds.fallbacks.needsTls',
        ),
        'protocol',
      );
      return;
    }
    setSaving(true);
    try {
      // Persist an explicit removal before the backend checks the new decryption setting.
      if (!isFallbackHost && hasStoredFallbacks && dbInbound) {
        if (!(await saveFallbacks(dbInbound.id))) {
          reportSaveFailure(t('pages.inbounds.fallbacks.saveFailed'));
          return;
        }
      }
      const existingId = mode === 'edit' ? dbInbound?.id : savedInboundId.current;
      const payload = formValuesToWirePayload(parsed.data, { omitClients: !!existingId });
      const url = existingId
        ? `/panel/api/inbounds/update/${existingId}`
        : '/panel/api/inbounds/add';
      const msg = await HttpUtil.post(url, payload, { silent: useSettingsDirectory });
      if (useSettingsDirectory && !msg?.success) reportSaveFailure(msg?.msg || t('somethingWentWrong'));
      if (msg?.success) {
        const obj = msg.obj as { id?: number; Id?: number; nodePending?: boolean } | null;
        const masterId = existingId ?? obj?.id ?? obj?.Id ?? 0;
        if (isFallbackHost && masterId) {
          savedInboundId.current = masterId;
          if (!(await saveFallbacks(masterId))) {
            reportSaveFailure(t('pages.inbounds.fallbacks.saveFailed'));
            return;
          }
        }
        const watch = realityWatchDraft.current;
        if (
          mode === 'add' &&
          masterId &&
          parsed.data.streamSettings?.security === 'reality' &&
          watch &&
          (watch.auto || watch.spares.length)
        ) {
          await HttpUtil.post(`/panel/api/realityWatch/save/${masterId}`, watch, {
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (useSettingsDirectory && obj?.nodePending) {
          onEditNotice?.(t('pages.inbounds.toasts.savedNodeOfflineWillSync'));
        }
        onSaved();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const submitForm = methods.handleSubmit(saveValues, (errors) => {
    const issues = inboundFieldIssues(errors);
    const [first] = issues;
    if (!first) return;
    const values = methods.getValues();
    if (useSettingsDirectory) {
      setValidation({ source: 'field', issues: mobileInboundIssues(issues, values, t) });
    } else {
      reportError(formatInboundIssue(first, values, t), tabForValidationPath(first.path));
    }
  });

  function submit() {
    if (useSettingsDirectory) {
      setFailure(null);
      if (network === 'xdrive' && getV('streamSettings.xdriveSettings.service') === 'template' && invalidXDriveTemplate.current) {
        setValidation({ source: 'draft', draft: 'xdrive-template', issues: [{
          text: t('pages.inbounds.form.xdrive.templateInvalid'), section: 'stream', detail: 'connection',
        }] });
        return Promise.resolve();
      }
      const invalidSlice = advancedItems.find(({ key }) => invalidAdvancedDrafts.has(key));
      if (invalidSlice) {
        setAdvancedSlice(invalidSlice.key);
        setValidation({ source: 'draft', draft: invalidSlice.key, issues: [{
          text: t('pages.inbounds.advanced.invalidDraft', {
            slice: invalidSlice.label,
            defaultValue: '{slice}: fix the JSON before saving.',
          }),
          section: 'advanced',
        }] });
        return Promise.resolve();
      }
      setValidation(null);
    }
    return submitForm();
  }

  const title =
    mode === 'edit' ? t('pages.inbounds.modifyInbound') : t('pages.inbounds.addInbound');

  const okText = mode === 'edit' ? t('pages.clients.submitEdit') : t('create');

  const portField = (
    <FormField
      name="port"
      label={t('pages.inbounds.port')}
      rules={{ validate: rhfZodValidate(InboundFormBaseSchema.shape.port) }}
    >
      <InputNumber min={isUdsListen ? 0 : 1} max={65535} />
    </FormField>
  );

  const deployOptions = selectableNodes.map((node) => ({
    value: node.id,
    label: `${node.name}${node.status === 'online' ? '' : ` (${node.status || 'offline'})`}`,
    disabled: node.status !== 'online',
  }));
  const shareStrategyOptions = SHARE_ADDR_STRATEGIES.filter(
    (strategy) => strategy !== 'node' || nodeShareOptionAvailable,
  ).map((strategy) => ({
    value: strategy,
    label: t(`pages.inbounds.form.shareAddrStrategyOptions.${strategy}`),
  }));
  const trafficResetOptions = TRAFFIC_RESETS.map((reset) => ({
    value: reset,
    label: t(`pages.inbounds.periodicTrafficReset.${reset}`),
  }));
  const shareAddressRule = {
    validate: (value: unknown) =>
      isValidShareAddrInput(String(value ?? '')) || t('pages.inbounds.form.shareAddrHelp'),
  };

  const basicEnable = (
    <>
      {mode === 'add' && (
        <FormField name="enable" label={t('enable')} valueProp="checked">
          <Switch id="inbound-enable" />
        </FormField>
      )}
    </>
  );

  const basicRemark = (
    <>
      <FormField name="remark" label={t('pages.inbounds.remark')}>
        <Input />
      </FormField>
    </>
  );

  const basicNode = (
    <>
      {selectableNodes.length > 0 && isNodeEligible && (
        <FormField name="nodeId" label={t('pages.inbounds.deployTo')}>
          <Select
            showSearch
            disabled={mode === 'edit' || targetNodeId !== undefined}
            placeholder={t('pages.inbounds.localPanel')}
            allowClear
            options={deployOptions}
          />
        </FormField>
      )}
    </>
  );

  const basicProtocol = (
    <>
      <FormField name="protocol" label={t('pages.inbounds.protocol')}>
        {isMobile ? (
          <Select
            id="protocol"
            aria-label={t('pages.inbounds.protocol')}
            className="vela-protocol-select"
            classNames={{ popup: { root: 'vela-protocol-options' } }}
            disabled={mode === 'edit'}
            options={protocolOptions}
            virtual={false}
            listHeight={264}
          />
        ) : (
          <NativeSelect id="protocol" disabled={mode === 'edit'} options={protocolOptions} />
        )}
      </FormField>
    </>
  );

  const basicListen = (
    <>
      <FormField
        name="listen"
        label={t('pages.inbounds.address')}
        tooltip={t('pages.inbounds.form.listenHelp')}
      >
        <Input placeholder={t('pages.inbounds.monitorDesc')} />
      </FormField>
    </>
  );

  const basicShare = (
    <>
      {protocol !== Protocols.MTPROTO && (
        <>
          <FormField
            name="shareAddrStrategy"
            label={t('pages.inbounds.form.shareAddrStrategy')}
            tooltip={t('pages.inbounds.form.shareAddrStrategyHelp')}
          >
            <NativeSelect
              options={shareStrategyOptions}
            />
          </FormField>

          {shareAddrStrategy === 'custom' && (
            <FormField
              name="shareAddr"
              label={t('pages.inbounds.form.shareAddr')}
              tooltip={t('pages.inbounds.form.shareAddrHelp')}
              rules={shareAddressRule}
            >
              <Input placeholder="edge.example.com" />
            </FormField>
          )}
        </>
      )}
    </>
  );

  const basicSubscription = (
    <>
      <FormField
        name="subSortIndex"
        label={t('pages.inbounds.form.subSortIndex')}
        tooltip={t('pages.inbounds.form.subSortIndexHelp')}
      >
        <InputNumber />
      </FormField>

      <FormField
        name="excludeFromSub"
        valueProp="checked"
        label={t('pages.inbounds.form.excludeFromSub')}
        tooltip={t('pages.inbounds.form.excludeFromSubHelp')}
      >
        <Switch />
      </FormField>

      {protocol === Protocols.VLESS && (
        <FormField
          name="disableFlow"
          valueProp="checked"
          label={t('pages.inbounds.form.disableFlow')}
          tooltip={t('pages.inbounds.form.disableFlowHelp')}
        >
          <Switch />
        </FormField>
      )}
    </>
  );

  const basicTraffic = (
    <>
      <Form.Item
        htmlFor={`${uid}-totalFlow`}
        label={t('pages.inbounds.totalFlow')}
        tooltip={t('pages.inbounds.meansNoLimit')}
      >
        <InputNumber
          id={`${uid}-totalFlow`}
          aria-describedby={`${uid}-totalFlow-hint`}
          value={wTotal ? Math.round((wTotal / SizeFormatter.ONE_GB) * 100) / 100 : 0}
          min={0}
          step={1}
          onChange={(v) => {
            const bytes = NumberFormatter.toFixed((Number(v) || 0) * SizeFormatter.ONE_GB, 0);
            setV('total', bytes);
          }}
        />
        <span id={`${uid}-totalFlow-hint`} hidden>
          {t('pages.inbounds.meansNoLimit')}
        </span>
      </Form.Item>

      <FormField name="trafficReset" label={t('pages.inbounds.periodicTrafficResetTitle')}>
        <Select options={trafficResetOptions} presentation="sheet" />
      </FormField>

      {trafficReset === 'monthly' && (
        <FormField
          name="trafficResetDay"
          label={t('pages.inbounds.periodicTrafficResetDay')}
          rules={{ validate: rhfZodValidate(InboundDbFieldsSchema.shape.trafficResetDay) }}
        >
          <InputNumber min={1} max={31} />
        </FormField>
      )}

      {trafficReset !== 'never' && (
        <FormField
          name="preserveClientTraffic"
          valueProp="checked"
          label={t('pages.inbounds.preserveClientTraffic')}
          tooltip={
            <span style={{ whiteSpace: 'pre-line' }}>
              {t('pages.inbounds.preserveClientTrafficHelp')}
            </span>
          }
        >
          <Switch />
        </FormField>
      )}
    </>
  );

  const basicExpiry = (
    <>
      <Form.Item
        htmlFor={`${uid}-expiryTime`}
        label={t('pages.inbounds.expireDate')}
        tooltip={t('pages.inbounds.leaveBlankToNeverExpire')}
      >
        <DateTimePicker
          id={`${uid}-expiryTime`}
          nativeOnMobile
          aria-describedby={`${uid}-expiryTime-hint`}
          value={wExpiry > 0 ? dayjs(wExpiry) : null}
          onChange={(d) => setV('expiryTime', d ? d.valueOf() : 0)}
        />
        <span id={`${uid}-expiryTime-hint`} hidden>
          {t('pages.inbounds.leaveBlankToNeverExpire')}
        </span>
      </Form.Item>
    </>
  );

  type BasicSetting = {
    key: string;
    label: string;
    content: ReactNode;
    validation?: BasicValidatedField;
    hidden?: boolean;
  } & ({ link: { value: string; icon: ReactNode } } | { link?: never });
  const leaveBasicChoice = () => {
    if (dismissMobileKeyboard()) requestTelegramHideKeyboard();
    onDetailChange?.('');
  };

  const basicEntries: BasicSetting[] = [
    { key: 'remark', label: t('pages.inbounds.remark'),
      content: (
        <>
          {mode === 'add' && <InboundSettingField name="enable" kind="toggle" label={t('enable')} />}
          <InboundSettingField name="remark" kind="text" label={t('pages.inbounds.remark')}
            placeholder={t('pages.inbounds.form.basicRemarkPlaceholder')} />
        </>
      ) },
    { key: 'node', label: t('pages.inbounds.deployTo'),
      link: {
        value: selectableNodes.find(({ id }) => id === wNodeId)?.name ?? t('pages.inbounds.localPanel'),
        icon: <CloudServerOutlined />,
      },
      hidden: !nodeShareOptionAvailable,
      content: editBasicDetail === 'node' && (
        <Controller
          name="nodeId"
          control={control}
          render={({ field }) => (
            <InboundSettingChoices
              options={[{ value: 0, label: t('pages.inbounds.localPanel') }, ...deployOptions]}
              value={field.value ?? 0}
              label={t('pages.inbounds.deployTo')}
              readOnly={mode === 'edit' || targetNodeId !== undefined}
              onChoose={(choice) => {
                field.onChange(choice || null);
                leaveBasicChoice();
              }}
            />
          )}
        />
      ) },
    { key: 'protocol', label: t('pages.inbounds.protocol'),
      link: { value: protocol, icon: <NodeIndexOutlined /> }, content: editBasicDetail === 'protocol' && (
        <Controller
          name="protocol"
          control={control}
          render={({ field }) => (
            <InboundSettingChoices
              options={protocolOptions}
              value={field.value}
              label={t('pages.inbounds.protocol')}
              readOnly={mode === 'edit'}
              onChoose={(choice) => {
                field.onChange(choice);
                leaveBasicChoice();
              }}
            />
          )}
        />
      ) },
    { key: 'listen', label: t('pages.inbounds.form.basicListenGroup'),
      validation: 'port',
      content: (
        <>
          <InboundSettingField name="listen" kind="text" label={t('pages.inbounds.address')} technical
            placeholder={t('pages.inbounds.form.basicListenAny')} />
          <InboundSettingField name="port" kind="number" label={t('pages.inbounds.port')}
            min={isUdsListen ? 0 : 1} max={65535}
            rules={{ validate: rhfZodValidate(InboundFormBaseSchema.shape.port) }} />
          <p className="vela-basic-detail-note">{t('pages.inbounds.form.basicListenSocketHint')}</p>
        </>
      ) },
    { key: 'share', label: t('pages.inbounds.form.shareAddrStrategy'),
      hidden: protocol === Protocols.MTPROTO,
      validation: shareAddrStrategy === 'custom' ? 'shareAddr' : undefined,
      content: (
        <>
          <InboundSettingField name="shareAddrStrategy" kind="select" options={shareStrategyOptions}
            label={t('pages.inbounds.form.shareAddrStrategy')} />
          {shareAddrStrategy === 'custom' && (
            <InboundSettingField name="shareAddr" kind="text" label={t('pages.inbounds.form.shareAddr')} technical
              placeholder="edge.example.com" rules={shareAddressRule} />
          )}
          <p className="vela-basic-detail-note">
            {t(shareAddrStrategy === 'custom' ? 'pages.inbounds.form.shareAddrHelp' : 'pages.inbounds.form.shareAddrStrategyHelp')}
          </p>
        </>
      ) },
    { key: 'subscription', label: t('pages.inbounds.form.basicSubscriptionGroup'),
      link: {
        value: wExcludeFromSub ? t('pages.inbounds.form.excludeFromSub') :
          t('pages.inbounds.form.basicSubscriptionOrder', { index: String(wSortIndex ?? 0) }),
        icon: <UnorderedListOutlined />,
      },
      content: (
        <>
          <InboundSettingField name="subSortIndex" kind="number" label={t('pages.inbounds.form.subSortIndex')}
            note={t('pages.inbounds.form.subSortIndexHelp')} />
          <InboundSettingField name="excludeFromSub" kind="toggle" label={t('pages.inbounds.form.excludeFromSub')} />
          {protocol === Protocols.VLESS && (
            <InboundSettingField name="disableFlow" kind="toggle" label={t('pages.inbounds.form.disableFlow')} />
          )}
        </>
      ) },
    { key: 'traffic', label: t('pages.inbounds.form.basicTrafficGroup'),
      validation: trafficReset === 'monthly' ? 'trafficResetDay' : undefined,
      content: (
        <>
          <InboundSettingField name="total" kind="number" min={0} step={0.01} scale={SizeFormatter.ONE_GB} trimLeadingZeros
            label={`${t('pages.inbounds.totalFlow')} (GB)`} note={t('pages.inbounds.form.basicZeroMeansUnlimited')} />
          <InboundSettingField name="trafficReset" kind="select" label={t('pages.inbounds.periodicTrafficResetTitle')}
            options={trafficResetOptions} presentation="sheet" />
          {trafficReset === 'monthly' && (
            <InboundSettingField name="trafficResetDay" kind="number" min={1} max={31}
              label={t('pages.inbounds.periodicTrafficResetDay')}
              rules={{ validate: rhfZodValidate(InboundDbFieldsSchema.shape.trafficResetDay) }} />
          )}
          {trafficReset !== 'never' && (
            <InboundSettingField name="preserveClientTraffic" kind="toggle" label={t('pages.inbounds.preserveClientTraffic')} />
          )}
        </>
      ) },
    { key: 'expiry', label: t('pages.inbounds.expireDate'),
      content: <InboundSettingField name="expiryTime" kind="date" label={t('pages.inbounds.expireDate')}
        note={t('pages.inbounds.leaveBlankToNeverExpire')} /> },
  ];
  const basicSettings = basicEntries.filter(({ hidden }) => !hidden);
  const activeBasicSetting = activeTab === 'basic' && editBasicDetail
    ? basicSettings.find(({ key }) => key === (editBasicDetail === 'enable' && mode === 'add' ? 'remark' : editBasicDetail))
    : undefined;
  const mobileDetail = activeBasicSetting && {
    key: activeBasicSetting.key,
    label: activeBasicSetting.label,
    back: () => onDetailChange?.(''),
    complete: ['protocol', 'node'].includes(activeBasicSetting.key) ? undefined : async () => {
      const { validation } = activeBasicSetting;
      if (validation && !await methods.trigger(validation, { shouldFocus: false })) return;
      onDetailChange?.('');
    },
  };

  const basicTab = useSettingsDirectory ? (
    <div className={activeBasicSetting ? undefined : 'vela-basic-directory'}>
      {basicSettings.map(({ key, label, link, content }) => (
        <Fragment key={key}>
          {!activeBasicSetting && link && (
            <button type="button" data-basic-link={key} disabled={saving} onClick={() => onDetailChange?.(key)}>
              <span className="vela-basic-setting-icon" aria-hidden>{link.icon}</span>
              <span className="vela-basic-setting-label">
                <span>{label}</span>
                <span className="vela-basic-setting-value">{link.value}</span>
              </span>
              <RightOutlined aria-hidden />
            </button>
          )}
          <div data-basic-detail={key} data-basic-inline={!link || undefined}
            hidden={activeBasicSetting ? key !== activeBasicSetting.key : Boolean(link)}>
            {key === 'protocol' || key === 'node' ? content : (
              <div className={link ? 'vela-basic-fields' : 'vela-basic-fields vela-inline-settings'}>{content}</div>
            )}
          </div>
        </Fragment>
      ))}
    </div>
  ) : (
    <>
      {basicEnable}
      {basicRemark}
      {basicNode}
      {basicProtocol}
      {basicListen}
      {basicShare}
      {basicSubscription}
      {portField}
      {basicTraffic}
      {basicExpiry}
    </>
  );

  const fallbackSettings = {
    canAdd: isFallbackHost && fallbacksLoaded,
    fallbacks,
    fallbackChildOptions,
    addFallback,
    updateFallback,
    removeFallback,
    moveFallback,
    addAllFallbacks,
  };

  const protocolGroups = useSettingsDirectory ? mobileProtocolGroups(t, {
    protocol,
    network,
    security,
    mixedUdpOn,
    isSSWith2022,
    accountCount: Array.isArray(protocolAccounts) ? protocolAccounts.length : 0,
    vless: { saving, selectedVlessAuth, vlessAuthKind, getNewVlessEnc, clearVlessEnc },
    wireguard: { publicKey: wgPubKey, regenerate: regenInboundWg },
    amneziawg: {
      publicKey: awgPubKey,
      regenerate: regenInboundAwg,
      regenerateParameters: regenInboundAwgObfuscation,
    },
    onShadowsocksMethodChange: (value) => setV('settings.password', RandomUtil.randomShadowsocksPassword(value)),
  }) : [];
  if (useSettingsDirectory && (isFallbackHost || fallbacks.length > 0)) {
    protocolGroups.push({
      key: 'fallbacks',
      title: t('pages.inbounds.fallbacks.title'),
      description: t('pages.inbounds.protocolMobile.fallbackCount', { count: fallbacks.length }),
      icon: <RetweetOutlined />,
      content: activeTab === 'protocol' && editDetail === 'fallbacks'
        ? <MobileProtocolFallbacks {...fallbackSettings} />
        : null,
    });
  }
  const activeProtocolGroup = activeTab === 'protocol'
    ? protocolGroups.find((group) => group.key === editDetail)
    : undefined;
  const protocolDetail = activeProtocolGroup && {
    key: activeProtocolGroup.key,
    label: activeProtocolGroup.title,
    back: () => onDetailChange?.(''),
    complete: async () => onDetailChange?.(''),
  };
  const fallbackNotice = hasVlessDecryption
    ? t('pages.inbounds.fallbacks.decryptionConflict')
    : (protocol === Protocols.VLESS || protocol === Protocols.TROJAN) &&
        network === 'tcp' && !isFallbackHost
      ? t('pages.inbounds.protocolMobile.fallbackNeedsSecurity')
      : null;

  const mobileProtocol = (
    <>
      <div className={activeProtocolGroup ? undefined : 'vela-protocol-directory'}>
        {protocolGroups.map((group) => (
          <Fragment key={group.key}>
            {!activeProtocolGroup && !group.inline && (
              <button type="button" data-protocol-link={group.key} disabled={saving}
                onClick={() => onDetailChange?.(group.key)}>
                <span className="vela-basic-setting-icon" aria-hidden>{group.icon}</span>
                <span className="vela-basic-setting-label">
                  <span>{group.title}</span>
                  <span className="vela-basic-setting-value">{group.description}</span>
                </span>
                <RightOutlined aria-hidden />
              </button>
            )}
            <div data-protocol-detail={group.key} data-protocol-inline={group.inline || undefined}
              className={group.inline ? 'vela-inline-settings' : undefined}
              hidden={activeProtocolGroup ? group.key !== activeProtocolGroup.key : !group.inline}>
              {group.content}
            </div>
          </Fragment>
        ))}
      </div>
      {!activeProtocolGroup && fallbackNotice && <p className="vela-protocol-note" role="status">{fallbackNotice}</p>}
    </>
  );

  const protocolTab = (
    <>
      {protocol === Protocols.WIREGUARD && (
        <WireguardFields wgPubKey={wgPubKey} regenInboundWg={regenInboundWg} />
      )}

      {protocol === Protocols.AMNEZIAWG && (
        <AmneziawgFields
          awgPubKey={awgPubKey}
          regenInboundAwg={regenInboundAwg}
          regenInboundAwgObfuscation={regenInboundAwgObfuscation}
        />
      )}

      {protocol === Protocols.TUIC && <TuicFields />}

      {protocol === Protocols.MASQUE && <MasqueSettingsFields />}

      {protocol === Protocols.TUN && <TunFields />}

      {protocol === Protocols.TUNNEL && <TunnelFields />}

      {protocol === Protocols.HTTP && <HttpFields />}
      {protocol === Protocols.MIXED && <MixedFields mixedUdpOn={mixedUdpOn} />}

      {protocol === Protocols.MTPROTO && <MtprotoFields />}

      {protocol === Protocols.SHADOWSOCKS && <ShadowsocksFields isSSWith2022={isSSWith2022} />}

      {protocol === Protocols.VLESS && (
        <VlessFields
          saving={saving}
          selectedVlessAuth={selectedVlessAuth}
          vlessAuthKind={vlessAuthKind}
          network={network}
          security={security}
          getNewVlessEnc={getNewVlessEnc}
          clearVlessEnc={clearVlessEnc}
        />
      )}

      {(isFallbackHost || fallbacks.length > 0) && <FallbacksCard {...fallbackSettings} />}
      {hasVlessDecryption && (
        <Alert
          className="mt-12"
          type="warning"
          showIcon
          title={t('pages.inbounds.fallbacks.decryptionConflict')}
        />
      )}
      {(protocol === Protocols.VLESS || protocol === Protocols.TROJAN) &&
        network === 'tcp' &&
        !hasVlessDecryption &&
        !isFallbackHost && (
          <Alert
            className="mt-12"
            type="info"
            showIcon
            title={t('pages.inbounds.fallbacks.needsTls')}
          />
        )}
    </>
  );

  /*
   * Switching `network` swaps which per-network key appears on the wire. Clear
   * the old network's blob and seed the new one with schema defaults, plus the
   * FinalMask mkcp-legacy UDP mask when moving to mKCP (removed otherwise).
   */
  const onNetworkChange = (next: string) => {
    invalidXDriveTemplate.current = false;
    clearDraftIssue('xdrive-template');
    const ALL = [
      'tcpSettings',
      'kcpSettings',
      'wsSettings',
      'grpcSettings',
      'httpupgradeSettings',
      'xhttpSettings',
      'xdriveSettings',
    ];
    const current = (getV('streamSettings') as Record<string, unknown>) ?? {};
    const cleaned: Record<string, unknown> = { ...current, network: next };
    for (const k of ALL) {
      if (k !== `${next}Settings`) delete cleaned[k];
    }
    if (next === 'xdrive') {
      /* The core would read the inbound's TLS as the storage API's client TLS. */
      cleaned.security = 'none';
      delete cleaned.tlsSettings;
      delete cleaned.realitySettings;
    } else {
      delete cleaned.address;
      delete cleaned.port;
    }
    cleaned[`${next}Settings`] = newStreamSlice(next);
    if (next === 'kcp') {
      const fm = (cleaned.finalmask as Record<string, unknown> | undefined) ?? {};
      const udp = Array.isArray(fm.udp) ? (fm.udp as unknown[]) : [];
      const hasMkcp = udp.some((m) => {
        const entry = m as { type?: string };
        return entry?.type === 'mkcp-legacy';
      });
      if (!hasMkcp) {
        cleaned.finalmask = {
          ...fm,
          udp: [...udp, { type: 'mkcp-legacy', settings: { header: '', value: '' } }],
        };
      }
    } else {
      const fm = cleaned.finalmask as Record<string, unknown> | undefined;
      if (fm && Array.isArray(fm.udp)) {
        const udp = (fm.udp as unknown[]).filter(
          (m) => (m as { type?: string })?.type !== 'mkcp-legacy',
        );
        cleaned.finalmask = { ...fm, udp };
      }
    }
    /* WebSocket needs HTTP/1.1 for its handshake; the TLS default
     * ALPN ['h2','http/1.1'] makes the server negotiate h2 (see #6782). */
    if (next === 'ws' && cleaned.security === 'tls') {
      const tls = (cleaned.tlsSettings as Record<string, unknown> | undefined) ?? {};
      cleaned.tlsSettings = { ...tls, alpn: ['http/1.1'] };
    }
    setV('streamSettings', cleaned);
  };

  const transportOptions = [
    { value: 'tcp', label: 'RAW' },
    { value: 'kcp', label: 'mKCP' },
    { value: 'ws', label: 'WebSocket' },
    { value: 'grpc', label: 'gRPC' },
    { value: 'httpupgrade', label: 'HTTPUpgrade' },
    { value: 'xhttp', label: 'XHTTP' },
    ...(protocol === Protocols.VLESS ? [{ value: 'xdrive', label: 'XDRIVE' }] : []),
  ];
  const streamGroupTitle = (key: string) => t(`pages.inbounds.form.mobileStream.${key}`);
  const transportName = transportOptions.find(({ value }) => value === network)?.label ||
    (network === 'raw' ? 'RAW' : network);
  const streamGroups: StreamGroup[] = useSettingsDirectory && streamEnabled
    ? mobileStreamGroups(t, {
        network, protocol, rawHttp, onInvalidTemplate: (invalid) => {
          invalidXDriveTemplate.current = invalid;
          if (!invalid) clearDraftIssue('xdrive-template');
        },
      })
    : [];
  const masks = useSettingsDirectory && streamEnabled && protocol !== Protocols.TUNNEL
    ? finalMaskSections(network, protocol, 'server')
    : [];
  if (useSettingsDirectory && streamEnabled) {
    if (hasSelectableTransport) {
      streamGroups.unshift({
        key: 'network',
        title: streamGroupTitle('network'),
        description: transportName,
        icon: <ApartmentOutlined />,
        content: <InboundSettingChoices
          options={transportOptions}
          value={network === 'raw' ? 'tcp' : network}
          label={streamGroupTitle('network')}
          readOnly={false}
          searchable={false}
          onChoose={(choice) => {
            if (choice !== (network === 'raw' ? 'tcp' : network)) onNetworkChange(choice);
            onDetailChange?.('');
          }}
        />,
      });
    }
    streamGroups.push({
      key: 'sockopt',
      title: 'Sockopt',
      description: t(sockoptValue && Object.keys(sockoptValue).length ? 'enabled' : 'disabled'),
      icon: <PartitionOutlined />,
      content: <MobileSockopt network={network} toggleSockopt={toggleSockopt} />,
    });
    for (const section of masks) {
      streamGroups.push({
        key: `mask-${section}`,
        title: streamGroupTitle(section),
        description: streamGroupTitle(`${section}Hint`),
        icon: <ControlOutlined />,
      });
    }
  }
  const activeStreamGroup = activeTab === 'stream'
    ? streamGroups.find(({ key }) => key === editDetail)
    : undefined;
  const activeMask = masks.find((value) => activeStreamGroup?.key === `mask-${value}`);
  const streamDetail = activeStreamGroup && {
    key: activeStreamGroup.key,
    label: activeStreamGroup.title,
    back: () => onDetailChange?.(''),
    complete: activeStreamGroup.key !== 'network' ? async () => {
      if (activeMask === 'quic' && !validateQuicBandwidth()) return;
      onDetailChange?.('');
    } : undefined,
  };
  const mobileStream = (
    <>
      {!activeStreamGroup && (
        <div className="vela-protocol-directory">
          {streamGroups.map(({ key, title, description, icon, inline, content, inlineFields }) => (
            <Fragment key={key}>
              {inline && <div className="vela-inline-settings" data-stream-inline={key}>{content}</div>}
              {inlineFields && <div className="vela-inline-settings" data-stream-address>{inlineFields}</div>}
              {!inline && (
                <button type="button" data-stream-link={key} disabled={saving} onClick={() => onDetailChange?.(key)}>
                  <span className="vela-basic-setting-icon" aria-hidden>{icon}</span>
                  <span className="vela-basic-setting-label">
                    <span>{title}</span>
                    <span className="vela-basic-setting-value">{description}</span>
                  </span>
                  <RightOutlined aria-hidden />
                </button>
              )}
            </Fragment>
          ))}
        </div>
      )}
      {streamGroups.filter(({ key, content, inline }) => content && (!inline || key === activeStreamGroup?.key)).map(({ key, content }) => (
        <div key={key} data-stream-detail={key} hidden={key !== activeStreamGroup?.key}>{content}</div>
      ))}
      {protocol !== Protocols.TUNNEL && (
        <div className="vela-basic-fields vela-mobile-mask-settings" data-stream-detail={activeMask ? `mask-${activeMask}` : undefined} hidden={!activeMask}>
          <Controller control={control} name="streamSettings.finalmask" render={({ field }) => (
            <FinalMaskField
              key={`${protocol}:${network}`}
              value={field.value}
              onChange={field.onChange}
              network={network}
              protocol={protocol}
              section={activeMask ?? 'none'}
              side="server"
            />
          )} />
        </div>
      )}
    </>
  );

  const streamTab = (
    <>
      {hasSelectableTransport && (
        <Form.Item htmlFor={`${uid}-network`} label={t('transmission')}>
          <NativeSelect
            id={`${uid}-network`}
            style={useSettingsDirectory ? undefined : { width: '75%' }}
            value={network}
            onChange={onNetworkChange}
            options={transportOptions}
          />
        </Form.Item>
      )}

      {/* Inbound Hysteria stream sub-form. The transport for hysteria
          isn't user-selectable (always 'hysteria'), so the network
          dropdown is hidden above. */}
      {protocol === Protocols.HYSTERIA && <HysteriaFields />}

      {protocol === Protocols.MASQUE && <MasqueStreamFields />}

      {hasSelectableTransport && (
        <>
          {network === 'tcp' && <RawForm />}

          {network === 'ws' && <WsForm />}

          {network === 'grpc' && <GrpcForm />}

          {network === 'xhttp' && <XhttpForm />}

          {network === 'httpupgrade' && <HttpUpgradeForm />}

          {network === 'kcp' && <KcpForm />}

          {network === 'xdrive' && <XDriveForm />}
        </>
      )}

      {/* The legacy externalProxy section is replaced by the Hosts page; the
          field is still parsed/rendered for backward compatibility but is no
          longer editable here. */}

      <SockoptForm toggleSockopt={toggleSockopt} network={network} />

      {/* Transport masks don't apply to tunnel (a transparent forwarder), so
          its stream tab is just sockopt + TProxy. */}
      {protocol !== Protocols.TUNNEL && (
        <Controller
          control={control}
          name="streamSettings.finalmask"
          render={({ field }) => (
            <FinalMaskField
              key={`${protocol}:${network}`}
              value={field.value}
              onChange={field.onChange}
              network={network}
              protocol={protocol}
              side="server"
            />
          )}
        />
      )}
    </>
  );

  const tlsOk = canEnableTls({ protocol, streamSettings: { network, security } });
  const realityOk = canEnableReality({ protocol, streamSettings: { network, security } });
  const tlsOnly = protocol === Protocols.HYSTERIA || protocol === Protocols.MASQUE;
  const securityLabel = t('pages.inbounds.securityTab');
  const activeSecurityLabel = activeTab === 'security' ? securityPageLabel(security, editDetail) : undefined;
  const securityDetail = activeSecurityLabel && editDetail ? {
    key: editDetail,
    label: t(activeSecurityLabel),
    back: () => onDetailChange?.(''),
    complete: async () => onDetailChange?.(''),
  } : undefined;
  const securityNavigation = useSettingsDirectory
    ? { active: securityDetail?.key, onOpen: (key: string) => onDetailChange?.(key) }
    : undefined;

  const securityTab = (
    <>
      {useSettingsDirectory ? !securityDetail && (
        <div className="vela-basic-fields vela-security-modes" role="group" aria-label={securityLabel}>
          {[
            ...(!tlsOnly ? [{ value: 'none', label: t('none') }] : []),
            { value: 'tls', label: 'TLS' },
            ...(realityOk ? [{ value: 'reality', label: 'REALITY' }] : []),
          ].map(({ value, label }) => (
            <button type="button" className="vela-protocol-action" key={value} data-security-mode={value}
              aria-pressed={value === security} disabled={saving || !tlsOk}
              onClick={() => { if (value !== security) void onSecurityChange(value); }}>
              {label}
            </button>
          ))}
        </div>
      ) : (
        <Form.Item label={<span id={`${uid}-security-label`}>{securityLabel}</span>}>
          <Radio.Group
            aria-labelledby={`${uid}-security-label`}
            value={security}
            buttonStyle="solid"
            disabled={!tlsOk}
            onChange={(e) => onSecurityChange(e.target.value)}
          >
            {!tlsOnly && <Radio.Button value="none">{t('none')}</Radio.Button>}
            <Radio.Button value="tls">TLS</Radio.Button>
            {realityOk && <Radio.Button value="reality">Reality</Radio.Button>}
          </Radio.Group>
        </Form.Item>
      )}

      {security === 'tls' && (
        <TlsForm
          navigation={securityNavigation}
          saving={saving}
          clearCertFiles={clearCertFiles}
          pinFromCert={pinFromCert}
          pinFromRemote={pinFromRemote}
          getNewEchCert={getNewEchCert}
          clearEchCert={clearEchCert}
        />
      )}

      {security === 'reality' && (
        <RealityForm
          navigation={securityNavigation}
          saving={saving}
          scanning={scanning}
          scanResult={scanResult}
          scanRealityTarget={scanRealityTarget}
          scanRealityCandidates={scanRealityCandidates}
          applyRealityScanResult={applyRealityScanResult}
          randomizeShortIds={randomizeShortIds}
          randomizeSpiderX={randomizeSpiderX}
          genRealityKeypair={genRealityKeypair}
          clearRealityKeypair={clearRealityKeypair}
          genMldsa65={genMldsa65}
          clearMldsa65={clearMldsa65}
          inboundId={mode === 'edit' && dbInbound ? dbInbound.id : null}
          onNode={typeof dbInbound?.nodeId === 'number'}
          messageApi={messageApi}
          onWatchDraftChange={(entry) => {
            realityWatchDraft.current = entry;
          }}
          onWatchSwitched={(target, serverNames) => {
            methods.setValue('streamSettings.realitySettings.target', target);
            methods.setValue('streamSettings.realitySettings.serverNames', serverNames);
            setScanResult(null);
          }}
        />
      )}
    </>
  );

  const advancedMobileHeight = 'var(--vela-inbound-advanced-editor-height, 32dvh)';
  const advancedEditorProps = (key: string, label: string) => useSettingsDirectory ? {
    label: `${t('jsonEditor')} · ${label}`,
    minHeight: advancedMobileHeight,
    validationMessage: invalidAdvancedDrafts.has(key) ? t('pages.inbounds.advanced.jsonObjectRequired') : '',
  } : {};
  const advancedSlices = [
    { key: 'settings', path: 'settings', enabled: true, minHeight: '320px', maxHeight: '540px' },
    { key: 'stream', path: 'streamSettings', enabled: streamEnabled, minHeight: '320px', maxHeight: '540px' },
    { key: 'sniffing', path: 'sniffing', enabled: sniffingSupported, minHeight: '240px', maxHeight: '420px' },
  ];
  const advancedAllLabel = t('pages.inbounds.advanced.all');
  const advancedItems = [
    {
      key: 'all',
      label: advancedAllLabel,
      children: (
        <>
          {!useSettingsDirectory && <div className="advanced-editor-meta">{t('pages.inbounds.advanced.allHelp')}</div>}
          <AdvancedAllEditor
            streamEnabled={streamEnabled}
            sniffingEnabled={sniffingSupported}
            onInvalidChange={trackAdvancedDraft('all')}
            {...advancedEditorProps('all', advancedAllLabel)}
          />
        </>
      ),
    },
    ...advancedSlices.filter(({ enabled }) => enabled).map(({ key, path, minHeight, maxHeight }) => {
      const label = t(useSettingsDirectory && key !== 'settings'
        ? `pages.inbounds.${key}Tab`
        : `pages.inbounds.advanced.${key}`);
      return {
        key,
        label,
        children: (
          <>
            <div className="advanced-editor-meta">
              {useSettingsDirectory ? t('pages.inbounds.advanced.wrapperHint', { key: path }) : (
                <>{t(`pages.inbounds.advanced.${key}Help`)} <code>{`{ ${path}: { ... } }`}</code>.</>
              )}
            </div>
            <AdvancedSliceEditor
              path={path}
              onInvalidChange={trackAdvancedDraft(key)}
              wrapKey={path}
              minHeight={minHeight}
              maxHeight={maxHeight}
              {...advancedEditorProps(key, label)}
            />
          </>
        ),
      };
    }),
  ];
  const selectedAdvancedSlice = advancedItems.some(({ key }) => key === advancedSlice)
    ? advancedSlice
    : 'all';
  const advancedTab = useSettingsDirectory ? (
    <div className="vela-protocol-list">
      <div className="vela-basic-fields">
        <div className="vela-basic-field" data-kind="select">
          <label htmlFor={`${uid}-advanced-slice`}>{t('pages.inbounds.advanced.editScope')}</label>
          <div className="vela-basic-select">
            <NativeSelect
              id={`${uid}-advanced-slice`}
              value={selectedAdvancedSlice}
              onChange={setAdvancedSlice}
              options={advancedItems.map(({ key, label }) => ({ value: key, label }))}
            />
            <DownOutlined aria-hidden />
          </div>
        </div>
      </div>
      {advancedItems.map(({ key, children }) => (
        <div key={key} className="vela-basic-fields vela-inbound-advanced-editor"
          data-advanced-slice={key} hidden={key !== selectedAdvancedSlice}>
          {children}
        </div>
      ))}
    </div>
  ) : (
    <div className="advanced-shell">
      <div className="advanced-panel">
        <div className="advanced-panel__header">
          <div>
            <div className="advanced-panel__title">{t('pages.inbounds.advanced.title')}</div>
            <div className="advanced-panel__subtitle">{t('pages.inbounds.advanced.subtitle')}</div>
          </div>
        </div>
        <Tabs className="advanced-inner-tabs" items={advancedItems} />
      </div>
    </div>
  );

  const sniffingTab = <SniffingTab mobile={useSettingsDirectory} />;

  const sections = [
    {
      key: 'basic',
      label: t('pages.xray.basicTemplate'),
      children: basicTab,
      forceRender: true,
    },
    ...((
      [
        Protocols.VLESS,
        Protocols.SHADOWSOCKS,
        Protocols.HTTP,
        Protocols.MIXED,
        Protocols.TUNNEL,
        Protocols.TUN,
        Protocols.WIREGUARD,
        Protocols.MTPROTO,
        Protocols.AMNEZIAWG,
        Protocols.TUIC,
        Protocols.MASQUE,
      ] as string[]
    ).includes(protocol) ||
    isFallbackHost ||
    fallbacks.length > 0
      ? [
          {
            key: 'protocol',
            label: t(useSettingsDirectory ? 'pages.inbounds.protocolMobile.title' : 'pages.inbounds.protocol'),
            children: useSettingsDirectory ? mobileProtocol : protocolTab,
            forceRender: true,
          },
        ]
      : []),
    ...(streamEnabled
      ? [
          {
            key: 'stream',
            label: t('pages.inbounds.streamTab'),
            children: useSettingsDirectory ? mobileStream : streamTab,
            forceRender: true,
          },
          ...(protocol !== Protocols.WIREGUARD && protocol !== Protocols.TUNNEL
            ? [
                {
                  key: 'security',
                  label: t('pages.inbounds.securityTab'),
                  children: securityTab,
                  forceRender: true,
                },
              ]
            : []),
        ]
      : []),
    ...(sniffingSupported
      ? [
          {
            key: 'sniffing',
            label: t('pages.inbounds.sniffingTab'),
            children: sniffingTab,
            forceRender: true,
          },
        ]
      : []),
    {
      key: 'advanced',
      label: t('pages.xray.advancedTemplate'),
      children: advancedTab,
      forceRender: true,
    },
  ];

  const mobileSections = sections.map(({ children, ...section }) => ({
    ...section,
    children: ['basic', 'protocol', 'stream', 'sniffing', 'advanced'].includes(section.key)
      ? children
      : <Form className={section.key === 'security' ? 'vela-security-content' : undefined} colon={false} layout="vertical">
          {children}
        </Form>,
  }));

  return (
    <ConfigProvider virtual={false} getPopupContainer={inboundPopupContainer}>
      {messageContextHolder}
      {modalContextHolder}
      {securityConfirmation}
      {useSettingsDirectory ? (
        open && (
          <FormProvider {...methods}>
            <MobileChoiceContext value>
              <InboundMobileSettings
                title={title}
                onClose={onClose}
                activeKey={activeTab}
                detail={mobileDetail ?? protocolDetail ?? streamDetail ?? securityDetail}
                onSectionChange={setActiveTab}
                sections={mobileSections}
                saveLabel={mode === 'add' ? t('create') : t('save')}
                saving={saving}
                onSave={submit}
                issues={activeIssues}
                onOpenIssue={(issue) => setActiveTab(issue.section, issue.detail)}
                failure={failure}
                onDismissFailure={() => setFailure(null)}
              />
            </MobileChoiceContext>
          </FormProvider>
        )
      ) : (
        <Modal
          open={open}
          title={title}
          okText={okText}
          cancelText={t('close')}
          confirmLoading={saving}
          mask={{ closable: false }}
          width={780}
          onOk={submit}
          onCancel={onClose}
          destroyOnHidden
          modalRender={(content) => (
            <div role="presentation" onKeyDown={loopInboundFocus}>
              {content}
            </div>
          )}
        >
          <FormProvider {...methods}>
            <Form
              colon={false}
              labelCol={{ sm: { span: 8 } }}
              wrapperCol={{ sm: { span: 14 } }}
              labelWrap
            >
              <Tabs activeKey={activeTab} onChange={setActiveTab} items={sections} />
            </Form>
          </FormProvider>
        </Modal>
      )}
    </ConfigProvider>
  );
}
