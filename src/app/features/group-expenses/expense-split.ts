import { parseMoney } from "@app/shared";

export type SplitMode = "equal" | "custom";

export const MAX_PARTICIPANTS = 200;

export interface SplitState {
    mode: SplitMode;
    marked: ReadonlySet<string>;
    amounts: ReadonlyMap<string, string>;
}

export type SplitIssue =
    | { kind: "none_marked" }
    | { kind: "too_many" }
    | { kind: "zero_share" }
    | { kind: "missing_amount"; userId: string }
    | { kind: "mismatch"; difference: number };

interface Identified {
    userId: string;
}

// Misma regla que el reparto del servidor: floor(total / n) y los centavos sobrantes uno a uno desde el primero.
export function equalSplit(totalInCents: number, count: number): number[] {
    if (count <= 0) {
        return [];
    }
    const base = Math.floor(totalInCents / count);
    const remainder = totalInCents % count;
    return Array.from({ length: count }, (_, index) => (index < remainder ? base + 1 : base));
}

export function sumOf(parts: readonly (number | null)[]): number {
    return parts.reduce<number>((sum, part) => sum + (part ?? 0), 0);
}

export function splitDifference(total: number, parts: readonly (number | null)[]): number {
    return sumOf(parts) - total;
}

export function markedMembers<T extends Identified>(members: readonly T[], marked: ReadonlySet<string>): T[] {
    return members.filter((member) => marked.has(member.userId));
}

export function equalShares(
    members: readonly Identified[],
    marked: ReadonlySet<string>,
    total: number | null,
): ReadonlyMap<string, number> {
    const chosen = markedMembers(members, marked);
    if (total === null || chosen.length === 0) {
        return new Map();
    }
    const parts = equalSplit(total, chosen.length);
    return new Map(chosen.map((member, index) => [member.userId, parts[index] ?? 0]));
}

export function customAmounts(members: readonly Identified[], state: SplitState): ReadonlyMap<string, number | null> {
    return new Map(
        markedMembers(members, state.marked).map((m) => [m.userId, parseMoney(state.amounts.get(m.userId) ?? "")]),
    );
}

export function buildEqualParticipants(members: readonly Identified[], marked: ReadonlySet<string>) {
    return markedMembers(members, marked).map(({ userId }) => ({ userId }));
}

export function buildExactParticipants(
    members: readonly Identified[],
    marked: ReadonlySet<string>,
    amounts: ReadonlyMap<string, string>,
) {
    return markedMembers(members, marked).map(({ userId }) => ({
        userId,
        amountInCents: parseMoney(amounts.get(userId) ?? "") ?? 0,
    }));
}

export function validateSplit(members: readonly Identified[], state: SplitState, total: number | null): SplitIssue[] {
    const chosen = markedMembers(members, state.marked);
    if (chosen.length === 0) {
        return [{ kind: "none_marked" }];
    }
    if (chosen.length > MAX_PARTICIPANTS) {
        return [{ kind: "too_many" }];
    }
    if (state.mode === "equal") {
        return total !== null && equalSplit(total, chosen.length).includes(0) ? [{ kind: "zero_share" }] : [];
    }
    const issues: SplitIssue[] = [];
    const parsed = customAmounts(members, state);
    for (const { userId } of chosen) {
        if (parsed.get(userId) === null) {
            issues.push({ kind: "missing_amount", userId });
        }
    }
    if (total !== null) {
        const difference = splitDifference(total, [...parsed.values()]);
        if (difference !== 0) {
            issues.push({ kind: "mismatch", difference });
        }
    }
    return issues;
}
