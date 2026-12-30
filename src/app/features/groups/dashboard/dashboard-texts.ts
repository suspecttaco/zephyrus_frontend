function plural(count: number, one: string, many: string): string {
    return count === 1 ? `1 ${one}` : `${String(count)} ${many}`;
}

export const DASHBOARD_PANEL_TEXTS = {
    documentTitle: (household: string) => `${household} · Zaldeo`,
    periodLabel: "Periodo del grupo",
    kicker: "Hogar · Grupo familiar",
    membersLabel: "Miembros del grupo",
    moreMembers: (count: number) => `+${String(count)}`,
    headerMeta: (count: number) => `${plural(count, "miembro", "miembros")} · División equitativa por defecto`,
    membersAndSettings: "Miembros y ajustes",
    settleBalance: "Liquidar saldo",
    registerExpense: "Registrar gasto",
    refresh: "Actualizar saldos",
    refreshing: "Actualizando…",
    loading: "Cargando",
    retry: "Reintentar",

    figuresLabel: "Resumen financiero del grupo",
    totalExpense: "Gasto total del hogar",
    expenseCount: (count: number, month: string) => `${plural(count, "gasto", "gastos")} en ${month}`,
    netBalance: "Tu balance neto",
    netCredit: "A tu favor por cobrar",
    netDebit: "Te toca pagar",
    netEven: "Estás al corriente",
    netNone: "No participas en este hogar",
    netUnavailable: "—",
    budget: "Presupuesto familiar",
    noBudget: "Sin presupuesto",
    budgetUsed: (percent: string) => `${percent} del presupuesto familiar usado`,
    commitments: "Compromisos activos",
    activeCount: (count: number) => plural(count, "activo", "activos"),
    commitmentsLink: (debts: number, loans: number) =>
        `${plural(debts, "deuda hogar", "deudas hogar")} · ${plural(loans, "préstamo", "préstamos")}`,

    expensesTitle: "Últimos gastos compartidos",
    expensesSubtitle: (household: string) => `Movimientos recientes divididos entre ${household}`,
    viewAll: "Ver todos",
    paidBy: (name: string) => `Pagó ${name}`,
    owedToYou: (amount: string) => `A tu favor +${amount}`,
    yourShare: (amount: string) => `Tu parte -${amount}`,
    notParticipating: "No participas",
    noExpenses: (month: string) => `Sin gastos en ${month}`,

    planTitle: "Plan de liquidación",
    viewBalances: "Ver balances",
    pair: (debtor: string, creditor: string) => `${debtor} → ${creditor}`,
    settle: "Liquidar",
    detail: "Detalle",
    nothingToSettle: "Nada por liquidar",

    budgetsTitle: "Presupuestos del mes",
    adjust: "Ajustar",
    budgetAmounts: (consumed: string, limit: string) => `${consumed} / ${limit}`,
    budgetState: (percent: string, state: string) => `${percent} usado. ${state}`,
    noBudgets: (month: string) => `Sin presupuestos en ${month}`,
} as const;
