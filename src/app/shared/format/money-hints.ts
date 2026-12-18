import { formatLocale } from "./format-settings";

interface Separators {
    decimal: string;
    group: string;
}

const separators = new Map<string, Separators>();
const symbols = new Map<string, string>();
const examples = new Map<string, Intl.NumberFormat>();

function separatorsOf(locale: string): Separators {
    let found = separators.get(locale);
    if (!found) {
        const parts = new Intl.NumberFormat(locale).formatToParts(1234567.1);
        found = {
            decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
            group: parts.find((part) => part.type === "group")?.value ?? ",",
        };
        separators.set(locale, found);
    }
    return found;
}

export function decimalSeparator(locale: string = formatLocale()): string {
    return separatorsOf(locale).decimal;
}

export function groupSeparator(locale: string = formatLocale()): string {
    return separatorsOf(locale).group;
}

export function currencySymbol(currency: string, locale: string = formatLocale()): string {
    const key = `${locale}|${currency}`;
    let found = symbols.get(key);
    if (found === undefined) {
        const parts = new Intl.NumberFormat(locale, {
            style: "currency",
            currency,
            currencyDisplay: "narrowSymbol",
        }).formatToParts(0);
        found = parts.find((part) => part.type === "currency")?.value ?? currency;
        symbols.set(key, found);
    }
    return found;
}

export function moneyPlaceholder(locale: string = formatLocale()): string {
    return `0${decimalSeparator(locale)}00`;
}

// Ejemplo de entrada válida para los mensajes de error: con miles agrupados (1250,50) o sin ellos (599,00).
export function amountExample(cents: number, locale: string = formatLocale()): string {
    let format = examples.get(locale);
    if (!format) {
        // "always" evita el agrupamiento mínimo de es-ES (1250,50) para que el ejemplo muestre el separador de miles.
        format = new Intl.NumberFormat(locale, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
            useGrouping: "always",
        } as unknown as Intl.NumberFormatOptions);
        examples.set(locale, format);
    }
    return format.format(cents / 100);
}
