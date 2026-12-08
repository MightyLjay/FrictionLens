// Cron helpers for schedules (section 10).
import { CronExpressionParser } from 'cron-parser';

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** The next time a 5-field cron expression fires in `timezone`, or null if it is invalid. */
export function nextCronRun(expression: string, timezone: string, from: Date = new Date()): Date | null {
  try {
    return CronExpressionParser.parse(expression, { tz: timezone, currentDate: from }).next().toDate();
  } catch {
    return null;
  }
}

export function isValidCron(expression: string, timezone = 'UTC'): boolean {
  return expression.trim().split(/\s+/).length === 5 && nextCronRun(expression, timezone) !== null;
}
