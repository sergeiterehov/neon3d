/** Durations shown in the status bar: milliseconds below one second, then seconds. */
export function formatDuration(ms: number, labels: { sec: string; min: string }): string {
  if (!Number.isFinite(ms) || ms <= 0) return `0 ${labels.sec}`;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} ${labels.sec}`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms - minutes * 60_000) / 1000);
  return `${minutes} ${labels.min} ${seconds} ${labels.sec}`;
}
