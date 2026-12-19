export const CARD_DATE_TEXTS = {
    closedPair: (cutOff: string, due: string) => `Estado cerrado el ${cutOff} · pago ${due}`,
    openPair: (cutOff: string, due: string) => `Corte ${cutOff} · pago ${due}`,
    closedState: (cutOff: string) => `estado cerrado el ${cutOff}`,
    openState: (cutOff: string) => `ciclo que cierra el ${cutOff}`,
    closedStateLabel: (cutOff: string) => `Estado cerrado el ${cutOff}`,
    openStateLabel: (cutOff: string) => `Ciclo que cierra el ${cutOff}`,
    closedShort: "Pago de estado cerrado",
    openShort: "Pago del ciclo abierto",
    noDeadline: "Sin fecha límite",
    noCutOff: "Sin corte configurado",
} as const;
