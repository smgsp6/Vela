import { useQuery } from '@tanstack/react-query';
import { HttpUtil } from '@/utils';

export interface NoticePreferences {
  inbox: string[];
  telegram: string[];
  cpu: number;
  memory: number;
  reportAt: string;
}

export interface Notice {
  id: number;
  kind: string;
  subject: string;
  detail: string;
  createdAt: string;
  read: boolean;
}

export interface NoticePage {
  unread: number;
  items: Notice[];
  hasMore: boolean;
}

export const noticeKey = ['vela-notifications'];
export const noticePath = '/panel/api/vela-notifications';

export async function getNoticeData<T>(path: string): Promise<T> {
  const response = await HttpUtil.get<T>(noticePath + path, undefined, { silent: true });
  if (!response?.success || response.obj == null) throw new Error('Notification request failed');
  return response.obj;
}

export async function saveNoticeData<T>(path: string, data?: unknown): Promise<T | undefined> {
  const response = await HttpUtil.post<T>(noticePath + path, data, {
    headers: { 'Content-Type': 'application/json' }, silent: true,
  });
  if (!response?.success) throw new Error('Notification update failed');
  return response.obj ?? undefined;
}

export function useNoticeCount(enabled: boolean) {
  return useQuery({
    queryKey: [...noticeKey, 'count'],
    queryFn: () => getNoticeData<{ unread: number }>('/inbox?count=1'),
    enabled,
    staleTime: 15_000,
    refetchInterval: 20_000,
    retry: false,
  });
}

// Only a numeric notification ID can affect the route after normal authentication.
export function noticeLaunchPath(initData: string) {
  const value = new URLSearchParams(initData).get('start_param') ?? '';
  const match = /^vela_notice_([1-9][0-9]{0,15})$/.exec(value);
  return match ? `notifications/${match[1]}` : '';
}
