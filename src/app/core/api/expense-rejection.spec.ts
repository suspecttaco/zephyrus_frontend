import type { AccountDeletionBlockReason, AccountRejectionReason } from "./account-rejection";
import { ApiError, type ApiErrorDetail, type LimitRejectionReason } from "./api-error";
import {
    categoryRejectionOf,
    EXPENSE_REJECTION_REASONS,
    expenseRejectionOf,
    isExpenseRejectionReason,
    type ExpenseRejectionReason,
} from "./expense-rejection";
import type { CategoryConflictReason } from "./category-conflict";
import type { CollectionConflictReason } from "./collection-rejection";
import type { components } from "./generated/schema";
import type { InstallmentEditReason } from "./installment-edit-rejection";
import type { ReleaseNoteConflictReason } from "./release-note-conflict";

type SchemaReason = NonNullable<NonNullable<components["schemas"]["Error"]["error"]["details"]>[number]["reason"]>;
type Missing = Exclude<
    SchemaReason,
    | ExpenseRejectionReason
    | AccountRejectionReason
    | AccountDeletionBlockReason
    | LimitRejectionReason
    | CategoryConflictReason
    | InstallmentEditReason
    | ReleaseNoteConflictReason
    | CollectionConflictReason
>;
const everyGeneratedReasonIsListed: [Missing] extends [never] ? true : never = true;

function error(status: number, details: readonly ApiErrorDetail[]): ApiError {
    return new ApiError(status, status === 422 ? "unprocessable_entity" : "invalid_request", "m", details);
}

describe("EXPENSE_REJECTION_REASONS", () => {
    it("cubre exactamente las ocho causas del esquema generado", () => {
        expect(everyGeneratedReasonIsListed).toBe(true);
        expect([...EXPENSE_REJECTION_REASONS].sort()).toEqual([
            "category_archived",
            "group_deleted",
            "not_a_member",
            "share_below_minimum",
            "split_mismatch",
            "split_required",
            "unknown_category",
            "unknown_shopping_list",
        ]);
    });
});

describe("isExpenseRejectionReason", () => {
    it.each(EXPENSE_REJECTION_REASONS)("acepta %s", (reason) => {
        expect(isExpenseRejectionReason(reason)).toBe(true);
    });

    it.each([["otra"], [1], [null], [undefined], ["SPLIT_MISMATCH"], ["constructor"]])("rechaza %j", (value) => {
        expect(isExpenseRejectionReason(value)).toBe(false);
    });
});

describe("expenseRejectionOf", () => {
    it.each(EXPENSE_REJECTION_REASONS)("devuelve reason y field de un 422 con %s", (reason) => {
        expect(expenseRejectionOf(error(422, [{ field: "categoryId", message: "m", reason }]))).toEqual({
            reason,
            field: "categoryId",
        });
    });

    it("toma el primer detalle que trae una reason conocida", () => {
        const details: ApiErrorDetail[] = [
            { field: "amountInCents", message: "m" },
            { field: "paidBy", message: "m", reason: "not_a_member" },
            { field: "categoryId", message: "m", reason: "unknown_category" },
        ];
        expect(expenseRejectionOf(error(422, details))).toEqual({ reason: "not_a_member", field: "paidBy" });
    });

    it("devuelve null en un 422 sin detalles o sin reason", () => {
        expect(expenseRejectionOf(error(422, []))).toBeNull();
        expect(expenseRejectionOf(error(422, [{ field: "split", message: "m" }]))).toBeNull();
    });

    it("devuelve null si el estado no es 422, aunque traiga reason", () => {
        expect(expenseRejectionOf(error(400, [{ field: "split", message: "m", reason: "split_mismatch" }]))).toBeNull();
    });
});

describe("categoryRejectionOf (F69 R16)", () => {
    it.each([
        ["category", "unknown_category"],
        ["categoryId", "category_archived"],
        ["source.categoryId", "unknown_category"],
    ] as const)("un 422 en %s con %s devuelve el motivo", (field, reason) => {
        expect(categoryRejectionOf(error(422, [{ field, message: "m", reason }]))).toBe(reason);
    });

    it("no se confunde con otro campo, otra causa ni otro estado", () => {
        expect(
            categoryRejectionOf(error(422, [{ field: "split", message: "m", reason: "unknown_category" }])),
        ).toBeNull();
        expect(
            categoryRejectionOf(error(422, [{ field: "categoryId", message: "m", reason: "group_deleted" }])),
        ).toBeNull();
        expect(
            categoryRejectionOf(error(400, [{ field: "categoryId", message: "m", reason: "unknown_category" }])),
        ).toBeNull();
    });
});
