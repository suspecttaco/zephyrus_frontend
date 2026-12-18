export interface OwedSplit {
    ownInCents: number;
    owedInCents: number;
}

export interface SplitFill {
    ownPercent: number;
    owedPercent: number;
}

export interface CardSplitSource {
    totalDebtInCents: number;
    ownShareInCents?: number | null;
    owedToMeInCents?: number | null;
}

export interface CardsSplit extends OwedSplit {
    debtInCents: number;
}

// Un backend anterior a las cifras nuevas no las envía: sin valor no se muestra nada nuevo.
export function isKnown(value: number | null | undefined): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

export function owedOf(value: number | null | undefined): number {
    return value !== null && value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}

// El backend acota ownShare en 0: si lo que te deben supera la deuda, el tramo por cobrar nunca pasa de la deuda total.
export function splitDebt(
    totalDebtInCents: number,
    ownShareInCents: number | null | undefined,
    owedToMeInCents: number | null | undefined,
): OwedSplit | null {
    if (ownShareInCents === null || ownShareInCents === undefined || owedOf(owedToMeInCents) === 0) {
        return null;
    }
    const ownInCents = Math.min(Math.max(ownShareInCents, 0), Math.max(totalDebtInCents, 0));
    const owedInCents = Math.max(0, totalDebtInCents - ownShareInCents);
    return ownInCents + owedInCents === 0 ? null : { ownInCents, owedInCents };
}

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

export function splitFill(fillPercent: number, split: OwedSplit): SplitFill {
    const total = split.ownInCents + split.owedInCents;
    const fill = Number.isFinite(fillPercent) ? Math.min(100, Math.max(0, fillPercent)) : 0;
    if (total <= 0 || fill === 0) {
        return { ownPercent: 0, owedPercent: 0 };
    }
    const owedPercent = round2((fill * split.owedInCents) / total);
    return { ownPercent: round2(fill - owedPercent), owedPercent };
}

export function sumCards(cards: readonly CardSplitSource[]): CardsSplit {
    let ownInCents = 0;
    let owedInCents = 0;
    let debtInCents = 0;
    for (const card of cards) {
        if (card.ownShareInCents === null || card.ownShareInCents === undefined) {
            continue;
        }
        ownInCents += card.ownShareInCents;
        owedInCents += Math.max(0, card.totalDebtInCents - card.ownShareInCents);
        debtInCents += card.totalDebtInCents;
    }
    return { ownInCents, owedInCents, debtInCents };
}
