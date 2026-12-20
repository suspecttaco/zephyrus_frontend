export interface StatementSource {
    statementCutOffDate: string | null;
    statementDueDate: string | null;
    daysUntilStatementDue: number | null;
    statementBalanceInCents: number | null;
    statementPaidInCents: number | null;
    payableInCents: number | null;
    unbilledInCents: number | null;
}

export interface Statement {
    cutOffDate: string | null;
    dueDate: string | null;
    days: number | null;
    balanceInCents: number;
    paidInCents: number;
    payableInCents: number;
    unbilledInCents: number;
}

// El backend anula los siete campos juntos (sin corte, no CREDIT o franja desbordada); un backend previo los omite.
export function statementOf(source: Partial<StatementSource> | null | undefined): Statement | null {
    if (source?.payableInCents == null) {
        return null;
    }
    return {
        cutOffDate: source.statementCutOffDate ?? null,
        dueDate: source.statementDueDate ?? null,
        days: source.daysUntilStatementDue ?? null,
        balanceInCents: source.statementBalanceInCents ?? 0,
        paidInCents: source.statementPaidInCents ?? 0,
        payableInCents: source.payableInCents,
        unbilledInCents: source.unbilledInCents ?? 0,
    };
}

// null = sin dato del estado: quien llama usa su regla anterior.
export function owesStatement(source: Partial<StatementSource> | null | undefined): boolean | null {
    const statement = statementOf(source);
    return statement === null ? null : statement.payableInCents > 0;
}
