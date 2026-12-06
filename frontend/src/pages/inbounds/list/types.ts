import type { NodeRecord } from '@/api/queries/useNodesQuery';
import type { HostRecord } from '@/schemas/api/host';

export interface StreamHints {
  network: string;
  isTls: boolean;
  isReality: boolean;
}

export type ProtocolFlags = {
  isVMess?: boolean;
  isVLess?: boolean;
  isTrojan?: boolean;
  isSS?: boolean;
  isHysteria?: boolean;
  isMixed?: boolean;
  isHTTP?: boolean;
  isWireguard?: boolean;
  isAmneziawg?: boolean;
  isTuic?: boolean;
  isTunnel?: boolean;
};

export interface DBInboundRecord extends ProtocolFlags {
  id: number;
  enable: boolean;
  remark: string;
  subSortIndex: number;
  port: number;
  protocol: string;
  up: number;
  down: number;
  total: number;
  expiryTime: number;
  _expiryTime: { valueOf(): number } | null;
  nodeId?: number | null;
  settings: unknown;
  streamSettings: unknown;
}

export interface ClientCountEntry {
  clients: number;
  active: string[];
  deactive: string[];
  depleted: string[];
  expiring: string[];
  online: string[];
}

export interface InboundSpeedEntry {
  up: number;
  down: number;
}

export type RowAction =
  | 'edit'
  | 'showInfo'
  | 'export'
  | 'subs'
  | 'clipboard'
  | 'delete'
  | 'resetTraffic'
  | 'delAllClients'
  | 'attachClients'
  | 'attachExisting'
  | 'detachClients'
  | 'addToGroup'
  | 'clone';

export type GeneralAction = 'import' | 'export' | 'subs' | 'resetInbounds';
export type InboundNodeFilter = number | 'all';

export interface InboundListProps {
  dbInbounds: DBInboundRecord[];
  clientCount: Record<number, ClientCountEntry>;
  onlineClients: string[];
  lastOnlineMap: Record<string, number>;
  inboundSpeed: Record<number, InboundSpeedEntry>;
  expireDiff: number;
  trafficDiff: number;
  pageSize: number;
  isMobile: boolean;
  selecting: boolean;
  scoped?: boolean;
  canAdd: boolean;
  onCloseBatch: () => void;
  subEnable: boolean;
  nodesById: Map<number, NodeRecord>;
  nodeFilter: InboundNodeFilter;
  nodeFilterOptions: { value: InboundNodeFilter; label: string }[];
  hasActiveNode: boolean;
  hosts: HostRecord[];
  onAddInbound: () => void;
  onGeneralAction: (key: GeneralAction) => void;
  onOpenActions: () => void;
  onOpenRowActions: (id: number) => void;
  onOpenNodeFilter: () => void;
  onChangeNodeFilter: (value: InboundNodeFilter) => void;
  onRowAction: (action: { key: RowAction; dbInbound: DBInboundRecord }) => void;
  onBulkDelete: (ids: number[]) => Promise<boolean>;
  onSwitchEnable: (record: DBInboundRecord, next: boolean) => Promise<void>;
}
