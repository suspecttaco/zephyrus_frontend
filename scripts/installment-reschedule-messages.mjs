import { resolve } from "node:path";

export const RESCHEDULE_SOURCES = [
    "../../backend/src/application/installment-reschedule.ts",
    "../../backend/src/application/installment-edit.ts",
    "../../backend/src/domain/entities/installment-purchase.ts",
].map((file) => resolve(import.meta.dirname, file));

export function readRescheduleReasons(sources) {
    const reasons = new Set();
    for (const source of sources) {
        const constants = new Map(
            [...source.matchAll(/const (\w+) = "([^"]*)";/g)].map((match) => [match[1], match[2]]),
        );
        for (const match of source.matchAll(/new InstallmentRescheduleError\(\s*(?:"([^"]*)"|(\w+))\s*\)/g)) {
            const reason = match[1] ?? constants.get(match[2]);
            if (reason === undefined) {
                throw new Error(`No se pudo leer el motivo InstallmentRescheduleError(${match[2]})`);
            }
            reasons.add(reason);
        }
    }
    if (reasons.size === 0) {
        throw new Error("No se encontraron motivos de InstallmentRescheduleError en el backend");
    }
    return [...reasons].sort();
}

export function compareRescheduleReasons(backend, known) {
    return [
        ...backend.filter((r) => !known.includes(r)).map((r) => `Nuevo en el backend (asiento): ${r}`),
        ...known.filter((r) => !backend.includes(r)).map((r) => `Ausente en el backend (asiento): ${r}`),
    ];
}
