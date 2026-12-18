import { DEFAULT_CURRENCY, formatCurrency, formatLocale } from "./format-settings";

export { DEFAULT_CURRENCY };

export interface MoneyOptions {
    currency?: string;
    locale?: string;
    // Fuerza dos decimales con una moneda explícita (vista previa de una moneda aún no guardada).
    fixedDecimals?: boolean;
    sign?: "auto" | "always";
}

let knownCurrencies: Set<string> | null = null;
const formatters = new Map<string, Intl.NumberFormat>();

function assertCurrency(code: string): void {
    knownCurrencies ??= new Set(Intl.supportedValuesOf("currency"));
    if (!/^[A-Z]{3}$/.test(code) || !knownCurrencies.has(code)) {
        throw new RangeError(`formatMoney: código de moneda no válido: ${JSON.stringify(code)}`);
    }
}

function formatter(locale: string, currency: string, fixedDecimals: boolean): Intl.NumberFormat {
    const key = `${locale}|${currency}|${fixedDecimals ? "2" : "d"}`;
    let found = formatters.get(key);
    if (!found) {
        // Los centavos del servidor siempre son dos decimales; ICU usa 0 para COP y perdería los centavos.
        found = new Intl.NumberFormat(locale, {
            style: "currency",
            currency,
            ...(fixedDecimals ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}),
        });
        formatters.set(key, found);
    }
    return found;
}

export function formatMoney(cents: number, options: MoneyOptions = {}): string {
    if (!Number.isSafeInteger(cents)) {
        throw new RangeError("formatMoney: los centavos deben ser un entero seguro");
    }
    const currency = options.currency ?? formatCurrency();
    const locale = options.locale ?? formatLocale();
    assertCurrency(currency);
    const format = formatter(locale, currency, options.fixedDecimals ?? options.currency === undefined);
    const digits = String(Math.abs(cents)).padStart(3, "0");
    const decimal = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
    // Intl (NumberFormat v3) acepta la cadena decimal exacta, pero los tipos de TS solo declaran number.
    const unsigned = format.format(decimal as unknown as number);
    // Un importe que se redondea a cero (p. ej. 1 centavo en JPY) no lleva signo.
    if (!/[1-9]/.test(unsigned)) {
        return unsigned;
    }
    if (cents < 0) {
        return format.format(`-${decimal}` as unknown as number);
    }
    return options.sign === "always" ? `+${unsigned}` : unsigned;
}
