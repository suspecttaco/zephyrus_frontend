// Un backend anterior a las cifras nuevas no las envía: sin valor no se muestra nada nuevo.
export function isKnown(value: number | null | undefined): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

export function owedOf(value: number | null | undefined): number {
    return value !== null && value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}
