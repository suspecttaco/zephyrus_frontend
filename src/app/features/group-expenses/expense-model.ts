import type { components } from "@app/core/api";
import { ROLE_ORDER, type GlobalRole } from "@app/core/auth";
import { canManage, type GroupRole } from "@app/core/groups";
import { civilNoonIso } from "@app/shared";
import { buildEqualParticipants, buildExactParticipants, type SplitState } from "./expense-split";

export type Expense = components["schemas"]["Expense"];
export type Participation = components["schemas"]["Participation"];
export type SplitExpenseBody = components["schemas"]["SplitExpenseRequest"];
export type Category = components["schemas"]["Category"];

const CATEGORY_ICONS: Readonly<Record<string, string>> = {
    Alimentos: "shopping_bag",
    Renta: "home",
    Servicios: "receipt_long",
    Transporte: "directions_car",
    Entretenimiento: "theaters",
    Salud: "health_and_safety",
    Otros: "sell",
};

const DEFAULT_ICON = "sell";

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

export function categoryIcon(name: string | undefined): string {
    return (name !== undefined && CATEGORY_ICONS[name]) || DEFAULT_ICON;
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
