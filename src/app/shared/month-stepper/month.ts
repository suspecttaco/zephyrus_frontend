const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

const formatter = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });

export function isMonth(value: string | null | undefined): value is string {
    return typeof value === "string" && MONTH.test(value);
}

function parts(month: string): [number, number] {
    const match = MONTH.exec(month);
    if (!match) {
        throw new RangeError(`Mes no válido: ${JSON.stringify(month)}`);
    }
    return [Number(match[1]), Number(match[2])];
}

// Aritmética sobre año y mes civiles: nunca se pasa por un Date local, así el cambio de horario no mueve el mes.
export function shiftMonth(month: string, delta: number): string {
    const [year, number] = parts(month);
    const index = year * 12 + (number - 1) + delta;
    const nextYear = Math.floor(index / 12);
    return `${String(nextYear).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
    const [year, number] = parts(month);
    return formatter.format(new Date(Date.UTC(year, number - 1, 1)));
}
