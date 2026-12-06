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
const loginNoticeKey = 'vela-login-notice-id';

export function rememberLoginNotice(id: unknown) {
  try {
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
      sessionStorage.setItem(loginNoticeKey, String(id));
    } else {
      sessionStorage.removeItem(loginNoticeKey);
    }
  } catch {
    // A WebView can block session storage.
  }
}

export function takeLoginNotice() {
  try {
    const id = Number(sessionStorage.getItem(loginNoticeKey));
    sessionStorage.removeItem(loginNoticeKey);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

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
export function noticeLaunchPath(initData: string, search = '') {
  const signed = new URLSearchParams(initData).get('start_param') ?? '';
  const id = /^vela_notice_([1-9][0-9]{0,15})$/.exec(signed)?.[1] ?? new URLSearchParams(search).get('vela_notice');
  return id && /^[1-9][0-9]{0,15}$/.test(id) ? `notifications/${id}` : '';
}
