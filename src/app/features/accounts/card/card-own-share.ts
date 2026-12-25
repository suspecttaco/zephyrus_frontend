export interface CycleOwed {
    currentOwedInCents: number;
    closedOwedInCents: number;
    closedPayableInCents: number | null;
    nextOwedInCents: number;
}

// Un abono paga primero lo propio: lo ajeno del estado cerrado solo baja cuando lo pendiente ya es menor que ello.
export function ownCycleShare(balanceInCents: number, owed: CycleOwed): number | null {
    const closed = Math.min(owed.closedOwedInCents, owed.closedPayableInCents ?? 0);
    const others = owed.currentOwedInCents + owed.nextOwedInCents + closed;
    return others === 0 ? null : Math.max(0, Math.max(balanceInCents, 0) - others);
}
