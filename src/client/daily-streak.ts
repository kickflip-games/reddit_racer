import { api } from './api';
import { withRequestDeadline } from './request-deadline';

/** A quiet account badge. Missing/authless/outage responses leave it hidden. */
export function createStreakBadge() {
  const badge = document.getElementById('daily-streak');
  const value = document.getElementById('daily-streak-value');
  let lastDay: string | null | undefined;
  let revision = 0;
  let disposed = false;
  let hideCelebration: ReturnType<typeof setTimeout> | undefined;
  async function refresh(completedDay?: string) {
    const request = ++revision;
    try {
      const streak = await withRequestDeadline((signal) =>
        api.dailyStreak.query(undefined, { signal })
      );
      if (disposed || request !== revision || !badge || !value) return;
      badge.hidden = !streak;
      if (!streak) return;
      value.textContent = String(streak.current);
      badge.setAttribute(
        'aria-label',
        `${streak.current} day streak. Longest ${streak.longest} days.`
      );
      badge.title = `Daily streak · longest ${streak.longest}`;
      if (
        completedDay &&
        streak.lastCompletionDay === completedDay &&
        lastDay !== completedDay
      ) {
        badge.dataset.extended = 'true';
        clearTimeout(hideCelebration);
        hideCelebration = setTimeout(() => {
          delete badge.dataset.extended;
        }, 1600);
      }
      lastDay = streak.lastCompletionDay;
    } catch {
      /* A badge must never block a race or show invented account state. */
    }
  }
  void refresh();
  const onVisible = () => {
    if (!document.hidden) void refresh();
  };
  document.addEventListener('visibilitychange', onVisible);
  // Refresh across UTC reset even when the home screen stays open.
  const clock = setInterval(() => void refresh(), 60_000);
  return {
    verified: (day: string) => {
      void refresh(day);
    },
    dispose: () => {
      disposed = true;
      clearInterval(clock);
      clearTimeout(hideCelebration);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
