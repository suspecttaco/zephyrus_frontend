import type { components, paths } from "@app/core/api";
import { ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import { canManage, type GroupRole } from "@app/core/groups";
import { centsToInput, civilNoonIso, todayCivil } from "@app/shared";
import {
    buildEqualParticipants,
    buildExactParticipants,
    equalShares,
    equalSplit,
    markedMembers,
    customAmounts,
    type SplitState,
} from "./expense-split";

export type Expense = components["schemas"]["Expense"];
export type Participation = components["schemas"]["Participation"];
export type SplitExpenseBody = components["schemas"]["SplitExpenseRequest"];
export type UpdateExpenseBody = NonNullable<
    paths["/gastos/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type { Category } from "@app/core/expense-categories";

// Literal que el servidor envía cuando no resuelve la categoría; nunca se muestra.
export const UNKNOWN_CATEGORY = "Unknown";

export function categoryLabel(expense: Pick<Expense, "categoryName">): string | null {
    const name = expense.categoryName.trim();
    return name === "" || name === UNKNOWN_CATEGORY ? null : name;
}

export function canRegisterExpense(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    if (globalRole === null) {
        return false;
    }
    return (
        globalRole === "HOUSEHOLD_ADMIN" ||
        (ROLE_ORDER[globalRole] >= ROLE_ORDER.MEMBER && (groupRole === "GROUP_ADMIN" || groupRole === "MEMBER"))
    );
}

export function canChoosePayer(globalRole: GlobalRole | null, groupRole: GroupRole | null): boolean {
    return canManage(globalRole, groupRole);
}

export function myShareOf(expense: Pick<Expense, "participations">, userId: string | null): number | null {
    if (userId === null) {
        return null;
    }
    return expense.participations.find((part) => part.userId === userId)?.amountInCents ?? null;
}

export function payerLine(expense: Pick<Expense, "paidBy">, myId: string | null, nameOf: (id: string) => string) {
    return expense.paidBy === myId ? "Pagaste tú" : `Pagó ${nameOf(expense.paidBy)}`;
}

export interface ExpenseFormValue {
    description: string;
    amount: string;
    categoryId: string;
    date: string;
    notes: string;
    paidBy: string;
}

export interface ExpenseBodyContext {
    groupId: string;
    myId: string | null;
    amountInCents: number;
    today: string;
    timeZone: string | undefined;
    members: readonly { userId: string }[];
    split: SplitState;
}

export function buildExpenseBody(form: ExpenseFormValue, ctx: ExpenseBodyContext): SplitExpenseBody {
    const notes = form.notes.trim();
    const common = {
        groupId: ctx.groupId,
        categoryId: form.categoryId,
        description: form.description.trim(),
        amountInCents: ctx.amountInCents,
        ...(notes === "" ? {} : { notes }),
        ...(form.date === "" || form.date === ctx.today ? {} : { date: civilNoonIso(form.date, ctx.timeZone) }),
        ...(form.paidBy === "" || form.paidBy === ctx.myId ? {} : { paidBy: form.paidBy }),
    };
    return ctx.split.mode === "equal"
        ? { ...common, splitType: "equal", participants: buildEqualParticipants(ctx.members, ctx.split.marked) }
        : {
              ...common,
              splitType: "exact",
              participants: buildExactParticipants(ctx.members, ctx.split.marked, ctx.split.amounts),
          };
}

export function canManageExpense(
    expense: Pick<Expense, "paidBy">,
    myId: string | null,
    globalRole: GlobalRole | null,
    groupRole: GroupRole | null,
): boolean {
    if (globalRole === null || globalRole === "READER") {
        return false;
    }
    return expense.paidBy === myId || canChoosePayer(globalRole, groupRole);
}

export function toExpenseFormValue(expense: Expense, timeZone: string | undefined): ExpenseFormValue {
    return {
        description: expense.description,
        amount: centsToInput(expense.amountInCents),
        categoryId: expense.categoryId,
        date: todayCivil(new Date(expense.date), timeZone),
        notes: expense.notes ?? "",
        paidBy: expense.paidBy,
    };
}

// Reparto igual solo si coincide con el que calcularía el servidor para ese orden de miembros; si no, se muestra exacto.
export function toSplitState(expense: Expense, members: readonly { userId: string }[]): SplitState {
    const shares = new Map(expense.participations.map((part) => [part.userId, part.amountInCents]));
    const marked = new Set(shares.keys());
    const ordered = markedMembers(members, marked);
    const expected = equalSplit(expense.amountInCents, ordered.length);
    const equal =
        ordered.length === shares.size &&
        ordered.every((member, index) => shares.get(member.userId) === expected[index]);
    return {
        mode: equal ? "equal" : "custom",
        marked,
        amounts: new Map([...shares].map(([userId, cents]) => [userId, centsToInput(cents)])),
    };
}

export interface UpdateBodyContext {
    amountInCents: number;
    originalDate: string;
    originalIso: string;
    timeZone: string | undefined;
    members: readonly { userId: string }[];
    split: SplitState;
}

export function buildUpdateExpenseBody(form: ExpenseFormValue, ctx: UpdateBodyContext): UpdateExpenseBody {
    const notes = form.notes.trim();
    const shares =
        ctx.split.mode === "equal"
            ? equalShares(ctx.members, ctx.split.marked, ctx.amountInCents)
            : customAmounts(ctx.members, ctx.split);
    return {
        description: form.description.trim(),
        categoryId: form.categoryId,
        amountInCents: ctx.amountInCents,
        notes: notes === "" ? null : notes,
        date: form.date === ctx.originalDate ? ctx.originalIso : civilNoonIso(form.date, ctx.timeZone),
        split: markedMembers(ctx.members, ctx.split.marked).map(({ userId }) => ({
            userId,
            amountInCents: shares.get(userId) ?? 0,
        })),
    };
}
