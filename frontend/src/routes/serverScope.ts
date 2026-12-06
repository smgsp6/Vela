export function readServerId(value: string | null | undefined): number | undefined {
  if (!value || !/^(0|[1-9]\d*)$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}

export const serverPath = (id: number) => `/servers/${id}`;
