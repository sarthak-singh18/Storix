export function bytes(value: number) {
  if (!value) return '0 B';
  const i = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4);
  return `${(value / 1024 ** i).toLocaleString(undefined, { maximumFractionDigits: i ? 1 : 0 })} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][i]}`;
}
export function ago(value: string | null) {
  if (!value) return 'Awaiting heartbeat';
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 1000));
  return seconds < 60
    ? `${seconds}s ago`
    : seconds < 3600
      ? `${Math.floor(seconds / 60)}m ago`
      : new Date(value).toLocaleString();
}
export function healthy(state: string) {
  return ['HEALTHY', 'VERIFIED', 'RECOVERING'].includes(state);
}
export function short(id: string) {
  return id.slice(0, 8);
}
