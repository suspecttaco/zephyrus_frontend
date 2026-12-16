const LOCALE = "es-MX";

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string | undefined): Intl.DateTimeFormat {
    const key = timeZone ?? "";
    let found = formatters.get(key);
    if (!found) {
        // 24 horas: evita el «a. m./p. m.» que cambia de forma entre versiones de ICU.
        found = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
        formatters.set(key, found);
    }
    return found;
}

export function formatTime(value: string | Date, options: { timeZone?: string } = {}): string {
    const instant = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(instant.getTime())) {
        throw new RangeError(`formatTime: hora no válida: ${JSON.stringify(value)}`);
    }
    return formatterFor(options.timeZone).format(instant);
}
