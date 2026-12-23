/** "14:32": the minutes and seconds a link has left, never below zero. */
export const remainingOf = (expiresAt: Date, now: number) => {
  const seconds = Math.max(0, Math.ceil((expiresAt.getTime() - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
