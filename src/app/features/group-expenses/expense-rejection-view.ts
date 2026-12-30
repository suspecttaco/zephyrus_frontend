import { splitFieldPath, type ExpenseRejection } from "@app/core/api";
import { CATEGORY_FIELD_TEXTS } from "@app/core/categories";
import { EXPENSE_TEXTS, REJECTION_TEXTS } from "./expenses-texts";

export type RejectionTarget =
    | { kind: "split" }
    | { kind: "row"; userId: string }
    | { kind: "category" }
    | { kind: "payer" }
    | { kind: "household" }
    | { kind: "general" };

export interface RejectionView {
    text: string;
    target: RejectionTarget;
    refresh: "members" | "categories" | null;
}

export interface RejectionContext {
    sentUserIds: readonly string[];
    totalText: string;
    nameOf: (userId: string) => string;
}

const SPLIT_FIELDS = new Set(["participants", "split"]);

function rowIndex(segments: readonly string[]): number | null {
    const [root, index, leaf] = segments;
    if (!SPLIT_FIELDS.has(root) || leaf !== "userId" || !/^\d+$/.test(index)) {
        return null;
    }
    return Number(index);
}

export function viewOfRejection(rejection: ExpenseRejection, ctx: RejectionContext): RejectionView {
    const segments = splitFieldPath(rejection.field) ?? [];
    const onSplit = segments.length === 1 && SPLIT_FIELDS.has(segments[0]);
    switch (rejection.reason) {
        case "split_mismatch":
            return {
                text: REJECTION_TEXTS.split_mismatch(ctx.totalText),
                target: onSplit ? { kind: "split" } : { kind: "general" },
                refresh: null,
            };
        case "split_required":
            return {
                text: REJECTION_TEXTS.split_required,
                target: onSplit ? { kind: "split" } : { kind: "general" },
                refresh: null,
            };
        case "share_below_minimum":
            return {
                text: REJECTION_TEXTS.share_below_minimum,
                target: onSplit ? { kind: "split" } : { kind: "general" },
                refresh: null,
            };
        case "unknown_category":
        case "category_archived":
            return {
                text: CATEGORY_FIELD_TEXTS[rejection.reason],
                target: rejection.field === "categoryId" ? { kind: "category" } : { kind: "general" },
                refresh: "categories",
            };
        case "group_deleted":
            return { text: REJECTION_TEXTS.group_deleted, target: { kind: "household" }, refresh: null };
        case "unknown_shopping_list":
            return { text: REJECTION_TEXTS.unknown_shopping_list, target: { kind: "general" }, refresh: null };
        case "not_a_member": {
            if (rejection.field === "paidBy") {
                return { text: REJECTION_TEXTS.not_a_member_payer, target: { kind: "payer" }, refresh: "members" };
            }
            const index = rowIndex(segments);
            const userId = index === null ? undefined : ctx.sentUserIds[index];
            if (userId === undefined) {
                return { text: EXPENSE_TEXTS.participantsRejected, target: { kind: "split" }, refresh: "members" };
            }
            return {
                text: REJECTION_TEXTS.not_a_member(ctx.nameOf(userId)),
                target: { kind: "row", userId },
                refresh: "members",
            };
        }
    }
}
