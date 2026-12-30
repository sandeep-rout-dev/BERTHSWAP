/** Quiet hours in minutes after midnight. They may pass midnight; equal ends mean none. */
export const isQuiet = (q: { from: number; to: number } | null, now: number) => q !== null && q.from !== q.to && (q.from < q.to ? now >= q.from && now < q.to : now >= q.from || now < q.to);
export const minuteNow = () => new Date().getHours() * 60 + new Date().getMinutes();
