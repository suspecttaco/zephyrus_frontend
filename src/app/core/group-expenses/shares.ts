interface Shared {
    participations: readonly { userId: string; amountInCents: number }[];
}

export function myShareOf(expense: Shared, userId: string | null): number | null {
    if (userId === null) {
        return null;
    }
    return expense.participations.find((part) => part.userId === userId)?.amountInCents ?? null;
}

export function othersShareOf(expense: Shared, userId: string): number {
    return expense.participations
        .filter((part) => part.userId !== userId)
        .reduce((total, part) => total + part.amountInCents, 0);
}
