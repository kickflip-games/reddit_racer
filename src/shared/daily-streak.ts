/** Account streaks use the admitted daily race date, including its rollover grace. */
export type DailyStreakView = {
  current: number;
  longest: number;
  lastCompletionDay: string | null;
  serverNowMs: number;
};
