import { ApiError } from "@app/core/api";
import { classify as write } from "@app/core/api/write-outcome";
import { classify as investment } from "./accounts/loans-investments/li-outcome";
import { classifyFailure as people } from "./accounts/people/people-mutations.service";
import { classify as admin } from "./admin/admin-outcome";
import { classify as shopping } from "./shopping-lists/shopping-outcome";

const rejections = [
    new ApiError(409, "limit_reached", "x", [{ field: "limit", message: "x", resource: "loans", limit: 1 }]),
    new ApiError(429, "write_quota_exceeded", "x", [], null, 30),
];

describe("un tope o el cupo no se confunden con conflicto, espera ni resultado desconocido", () => {
    it.each([
        ["escritura", write],
        ["préstamos e inversiones", investment],
        ["personas", people],
        ["administración", admin],
        ["listas", shopping],
    ])("clasificador de %s", (_, classify) => {
        for (const error of rejections) {
            expect(classify(error)).toEqual({ kind: "limited", error });
        }
        expect(classify(new ApiError(409, "conflict", "x")).kind).toBe("conflict");
    });
});
