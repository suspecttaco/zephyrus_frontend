import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
    compareRescheduleReasons,
    readRescheduleReasons,
    RESCHEDULE_SOURCES,
} from "./installment-reschedule-messages.mjs";

const APPLICATION = `
const UNIDENTIFIED = "the charged installments cannot be identified";
if (!complete) throw new InstallmentRescheduleError(UNIDENTIFIED);
`;
const ENTITY = `throw new InstallmentRescheduleError("the purchase is cancelled");`;

describe("readRescheduleReasons", () => {
    test("lee los literales y las constantes de las dos fuentes", () => {
        assert.deepEqual(readRescheduleReasons([APPLICATION, ENTITY]), [
            "the charged installments cannot be identified",
            "the purchase is cancelled",
        ]);
    });

    test("falla con un mensaje claro si no puede leer el motivo o no hay ninguno", () => {
        assert.throws(() => readRescheduleReasons(["new InstallmentRescheduleError(OTHER)"]), {
            message: "No se pudo leer el motivo InstallmentRescheduleError(OTHER)",
        });
        assert.throws(() => readRescheduleReasons(["const a = 1;"]), {
            message: "No se encontraron motivos de InstallmentRescheduleError en el backend",
        });
    });
});

describe("compareRescheduleReasons", () => {
    test("reporta lo nuevo y lo ausente", () => {
        assert.deepEqual(compareRescheduleReasons(["a", "b"], ["b", "a"]), []);
        assert.deepEqual(compareRescheduleReasons(["a"], ["b"]), [
            "Nuevo en el backend (asiento): a",
            "Ausente en el backend (asiento): b",
        ]);
    });
});

describe("RESCHEDULE_SOURCES", () => {
    test("incluye la edición de compras, que lanza los mismos motivos", () => {
        assert.ok(RESCHEDULE_SOURCES.some((file) => file.endsWith("installment-edit.ts")));
    });
});
