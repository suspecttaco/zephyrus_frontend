import { formatLocale } from "./format-settings";
import { decimalSeparator, groupSeparator } from "./money-hints";

interface Grammar {
    decimal: string;
    group: string;
    grouped: RegExp;
    plain: RegExp;
}

const SYMBOL = /^[\p{Sc}A-Za-z]{1,4}\s*/u;
const grammars = new Map<string, Grammar>();

function escape(separator: string): string {
    return separator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function grammarOf(locale: string): Grammar {
    let found = grammars.get(locale);
    if (!found) {
        const decimal = decimalSeparator(locale);
        const group = groupSeparator(locale);
        found = {
            decimal,
            group,
            grouped: new RegExp(`^\\d{1,3}(${escape(group)}\\d{3})+(${escape(decimal)}\\d*)?$`),
            plain: new RegExp(`^\\d+(${escape(decimal)}\\d{1,2})?$`),
        };
        grammars.set(locale, found);
    }
    return found;
}

export function parseMoney(text: string, locale: string = formatLocale()): number | null {
    const { decimal, group, grouped, plain } = grammarOf(locale);
    let value = text.trim().replace(SYMBOL, "");
    if (value.includes(group)) {
        if (!grouped.test(value)) {
            return null;
        }
        value = value.replaceAll(group, "");
    }
    if (!plain.test(value)) {
        return null;
    }
    const [whole = "", fraction = ""] = value.split(decimal);
    const cents = Number(`${whole}${fraction.padEnd(2, "0")}`);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function centsToInput(cents: number, locale: string = formatLocale()): string {
    const digits = String(Math.abs(cents)).padStart(3, "0");
    return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)}${decimalSeparator(locale)}${digits.slice(-2)}`;
}
