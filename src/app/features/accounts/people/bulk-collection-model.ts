import type { ContactReceivable, ReceivableDebt, SummaryContact } from "./people-model";

export interface Scope {
    remainingInCents: number;
    dueNowInCents: number;
    snapshot: string;
    debts: ReceivableDebt[];
    creditorAccountId?: string;
}

export interface Allocation {
    debtId: string;
    amountInCents: number;
}

export function scopeOf(view: ContactReceivable, accountId: string | null): Scope {
    const account = view.byAccount.find((item) => item.accountId === accountId);
    if (account === undefined) {
        const { remainingInCents, dueNowInCents, snapshot, debts } = view;
        return { remainingInCents, dueNowInCents, snapshot, debts };
    }
    return {
        remainingInCents: account.remainingInCents,
        dueNowInCents: account.dueNowInCents,
        snapshot: account.snapshot,
        debts: view.debts.filter((debt) => debt.accountId === account.accountId),
        creditorAccountId: account.accountId,
    };
}

// La regla del servidor: primero lo exigible de todas y después el resto, siempre en el orden recibido.
function* portions(debts: readonly ReceivableDebt[]): Generator<Allocation> {
    for (const debt of debts) {
        if (debt.dueNowInCents > 0) {
            yield { debtId: debt.debtId, amountInCents: debt.dueNowInCents };
        }
    }
    for (const debt of debts) {
        const rest = debt.remainingInCents - debt.dueNowInCents;
        if (rest > 0) {
            yield { debtId: debt.debtId, amountInCents: rest };
        }
    }
}

export function allocate(debts: readonly ReceivableDebt[], amountInCents: number): Allocation[] {
    const taken = new Map<string, number>();
    let pending = amountInCents;
    for (const portion of portions(debts)) {
        const part = Math.min(pending, portion.amountInCents);
        if (part <= 0) {
            break;
        }
        taken.set(portion.debtId, (taken.get(portion.debtId) ?? 0) + part);
        pending -= part;
    }
    return debts.flatMap((debt) => {
        const amount = taken.get(debt.debtId);
        return amount === undefined ? [] : [{ debtId: debt.debtId, amountInCents: amount }];
    });
}

export function maxAmountWithin(debts: readonly ReceivableDebt[], maxDebts: number): number {
    const touched = new Set<string>();
    let total = 0;
    for (const portion of portions(debts)) {
        if (!touched.has(portion.debtId) && touched.size === maxDebts) {
            break;
        }
        touched.add(portion.debtId);
        total += portion.amountInCents;
    }
    return total;
}

export function sameAllocation(left: readonly Allocation[], right: readonly Allocation[]): boolean {
    if (left.length !== right.length) {
        return false;
    }
    const amounts = new Map(right.map((item) => [item.debtId, item.amountInCents]));
    return left.every((item) => amounts.get(item.debtId) === item.amountInCents);
}

export function suggestedAmount(scope: Pick<Scope, "dueNowInCents" | "remainingInCents">): number {
    return scope.dueNowInCents > 0 ? scope.dueNowInCents : scope.remainingInCents;
}

export function receivableEntry(view: ContactReceivable | null): SummaryContact | null {
    if (view === null || view.count === 0) {
        return null;
    }
    return {
        contactId: view.contactId,
        contactName: view.contactName,
        remainingInCents: view.remainingInCents,
        dueNowInCents: view.dueNowInCents,
        count: view.count,
        byAccount: view.byAccount.map(({ accountId, accountName, remainingInCents }) => ({
            accountId,
            accountName,
            remainingInCents,
        })),
        concepts: view.debts.map(({ debtId, concept, remainingInCents }) => ({ debtId, concept, remainingInCents })),
    };
}
