export const REALTIME_TEXTS = {
    expenseByOther: (person: string, amount: string, household: string | null) =>
        `${person} registró un gasto de ${amount}${household === null ? "" : ` en ${household}`}.`,
    budgetExceeded: (spent: string, limit: string, category: string | null) =>
        `Se superó un presupuesto: llevas ${spent} de ${limit}${category === null ? "" : ` en ${category}`}.`,
    installmentCharged: (paid: number | null, total: number | null) =>
        paid === null || total === null
            ? "Se cargó una mensualidad."
            : `Se cargó una mensualidad (${String(paid)} de ${String(total)}).`,
    status: {
        idle: "Sin conexión en vivo",
        connecting: "Reconectando…",
        live: "En vivo",
        reconnecting: "Reconectando…",
        paused: "Sin conexión en vivo",
    },
} as const;
