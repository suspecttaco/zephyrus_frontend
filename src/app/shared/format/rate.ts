import { formatLocale } from "./format-settings";

const formats = new Map<string, Intl.NumberFormat>();

export function formatRate(value: number, locale: string = formatLocale()): string {
    let format = formats.get(locale);
    if (!format) {
        format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
        formats.set(locale, format);
    }
    return format.format(value);
}
