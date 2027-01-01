// La antigüedad va dentro de una frase en español, así que no sigue el formato regional de la cuenta.
const format = new Intl.RelativeTimeFormat("es-MX", { style: "short" });

export function formatRelative(value: number, unit: "minute" | "hour" | "day"): string {
    return format.format(value, unit);
}
