import {endOfDay, endOfMonth, format, isValid, parse, parseISO, startOfDay, startOfMonth, subDays, subMonths} from 'date-fns';

/**
 * A week is stored as an ISO week (weeks start on Monday, week 1 holds the year's first Thursday) with its
 * ISO week-numbering year, e.g. 2025-12-29 is `2026-01`. The same week in the three notations that meet it:
 */
// Angular DatePipe: Y is the week-numbering year, w the ISO week
export const WEEK_DATE_PIPE = 'YYYY-ww';
// date-fns (parse, and the nzFormat of nz-week-picker): R is the ISO week-numbering year, I the ISO week
export const WEEK_DATE_FNS = 'RRRR-II';

/**
 * A date out of what the server or a user hands over: a Date, epoch millis, or a text in ISO form
 * (a space between date and time is fine). Any other text goes to the browser's own reading.
 * Null when there is nothing or it is no date.
 */
export function toDate(value: any): Date | null {
    if (value == null || value === '') return null;
    let date: Date;
    if (value instanceof Date) {
        date = value;
    } else if (typeof value === 'number') {
        date = new Date(value);
    } else {
        date = parseISO(String(value));
        if (!isValid(date)) date = new Date(value);
    }
    return isValid(date) ? date : null;
}

/**
 * A text read by the first of the date-fns patterns it matches whole, or null.
 */
export function parseDate(text: string, patterns: string | string[]): Date | null {
    for (const pattern of Array.isArray(patterns) ? patterns : [patterns]) {
        const date = parse(text, pattern, new Date(), {useAdditionalWeekYearTokens: true});
        if (isValid(date)) return date;
    }
    return null;
}

/**
 * The local date-time text the backend binds as it is: `yyyy-MM-ddTHH:mm:ss`, no zone.
 */
export function localDateTime(date: Date): string {
    return format(date, "yyyy-MM-dd'T'HH:mm:ss");
}

/**
 * The quick ranges of a range picker (today, yesterday, last 7 / 30 days, this / last month),
 * each a pair of local date-time texts from the first second of its first day to the last second of its last.
 */
export function quickDateRanges(fanyi: (key: string) => string): Record<string, [string, string]> {
    const now = new Date();
    const range = (from: Date, to: Date): [string, string] => [localDateTime(startOfDay(from)), localDateTime(endOfDay(to))];
    const lastMonth = subMonths(now, 1);
    return {
        [fanyi('global.today')]: range(now, now),
        [fanyi('global.yesterday')]: range(subDays(now, 1), subDays(now, 1)),
        [fanyi('global.date.last_7_day')]: range(subDays(now, 7), now),
        [fanyi('global.date.last_30_day')]: range(subDays(now, 30), now),
        [fanyi('global.date.this_month')]: range(startOfMonth(now), now),
        [fanyi('global.date.last_month')]: range(startOfMonth(lastMonth), endOfMonth(lastMonth)),
    };
}
