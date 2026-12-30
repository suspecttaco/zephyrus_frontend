import { ApiError } from "@app/core/api";
import { ID } from "../account-fixtures";
import { movement, OTHER_ID } from "./movement-fixtures";
import {
    buildCreateBody,
    buildUpdateBody,
    describeMovement,
    fundsMessage,
    hiddenFields,
    movementConflictMessage,
    movementDeletePolicy,
    movementEditPolicy,
    toFormValue,
    typeFromUrl,
    typeToUrl,
    type MovementFormValue,
} from "./movement-model";

const MEXICO = "America/Mexico_City";
const OWN = "d0000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-06T18:00:00Z");
const NAMES = new Map([
    [ID, "Nómina"],
    [OTHER_ID, "Ahorro"],
]);

const nameOf = (id: string) => (id === "RENT" ? "Renta" : id === OWN ? "Mascotas" : null);

describe("describeMovement", () => {
    it("ingreso: signo +, tono de éxito, icono south_west y título de la descripción", () => {
        expect(describeMovement(movement({ type: "INCOME", description: "Quincena" }), ID, null, nameOf)).toEqual({
            kind: "income",
            sign: "+",
            tone: "success",
            icon: "south_west",
            title: "Quincena",
            subtitle: null,
        });
    });

    it("egreso: signo −, tono de error e icono north_east", () => {
        const view = describeMovement(movement({ type: "EXPENSE" }), ID, null, nameOf);
        expect([view.kind, view.sign, view.tone, view.icon]).toEqual(["expense", "−", "error", "north_east"]);
    });

    it("transferencia enviada: «Transferencia a {destino}», −, neutra, swap_horiz", () => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "", accountId: ID, destinationAccountId: OTHER_ID }),
            ID,
            NAMES,
            nameOf,
        );
        expect([view.kind, view.sign, view.tone, view.icon]).toEqual(["transfer-out", "−", "neutral", "swap_horiz"]);
        expect(view.title).toBe("Transferencia a Ahorro");
        expect(view.subtitle).toBeNull();
    });

    it("transferencia recibida: «Transferencia de {origen}» y +", () => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "", accountId: OTHER_ID, destinationAccountId: ID }),
            ID,
            NAMES,
            nameOf,
        );
        expect([view.kind, view.sign, view.title]).toEqual(["transfer-in", "+", "Transferencia de Ahorro"]);
    });

    it("con descripción, la contraparte pasa al subtítulo", () => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "Fondeo", accountId: ID, destinationAccountId: OTHER_ID }),
            ID,
            NAMES,
            nameOf,
        );
        expect([view.title, view.subtitle]).toEqual(["Fondeo", "Transferencia a Ahorro"]);
    });

    it.each([
        ["sin mapa de nombres", null],
        ["con la cuenta ausente", new Map<string, string>()],
    ])("la contraparte es «otra cuenta» %s", (_name, names) => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "", accountId: ID, destinationAccountId: OTHER_ID }),
            ID,
            names,
            nameOf,
        );
        expect(view.title).toBe("Transferencia a otra cuenta");
    });

    it.each([
        [{ description: "", category: "RENT" as const }, "Renta"],
        [{ description: "  ", category: null }, "Egreso"],
        [{ description: "", category: null, type: "INCOME" as const }, "Ingreso"],
        [{ description: "", category: OWN }, "Mascotas"],
        [{ description: "", category: "d0000000-0000-4000-8000-000000000009" }, "Egreso"],
    ])("sin descripción el título cae a la categoría o al tipo (%j)", (patch, title) => {
        expect(describeMovement(movement(patch), ID, null, nameOf).title).toBe(title);
    });
});

describe("buildCreateBody", () => {
    const base: MovementFormValue = {
        type: "EXPENSE",
        amount: "1,234.50",
        description: " Súper ",
        originId: ID,
        destinationId: "",
        category: "GROCERIES",
        date: "2026-12-06",
        postedDate: "",
    };

    it("egreso con categoría: centavos enteros, sin date si es hoy", () => {
        expect(buildCreateBody(base, NOW, MEXICO)).toEqual({
            type: "EXPENSE",
            amountInCents: 123450,
            description: "Súper",
            category: "GROCERIES",
        });
    });

    it("ingreso sin categoría no lleva la clave category y la descripción vacía viaja como cadena vacía", () => {
        const body = buildCreateBody({ ...base, type: "INCOME", category: "", description: "" }, NOW, MEXICO);
        expect(body).toEqual({ type: "INCOME", amountInCents: 123450, description: "" });
        expect("category" in body).toBe(false);
    });

    it("transferencia lleva destino y nunca categoría", () => {
        const body = buildCreateBody({ ...base, type: "TRANSFER", destinationId: OTHER_ID }, NOW, MEXICO);
        expect(body).toEqual({
            type: "TRANSFER",
            amountInCents: 123450,
            description: "Súper",
            destinationAccountId: OTHER_ID,
        });
        expect("category" in body).toBe(false);
    });

    it("el destino no viaja en ingreso ni egreso aunque haya quedado en el modelo", () => {
        const body = buildCreateBody({ ...base, destinationId: OTHER_ID }, NOW, MEXICO);
        expect("destinationAccountId" in body).toBe(false);
    });

    it("una fecha pasada viaja como mediodía con el desfase de la zona", () => {
        expect(buildCreateBody({ ...base, date: "2026-11-01" }, NOW, MEXICO).date).toBe("2026-11-01T12:00:00-06:00");
    });

    it("hoy se calcula en la zona: a las 03:00Z del 7 el día civil de México sigue siendo el 6", () => {
        const late = new Date("2026-12-07T03:00:00Z");
        expect("date" in buildCreateBody(base, late, MEXICO)).toBe(false);
        expect(buildCreateBody({ ...base, date: "2026-12-07" }, late, MEXICO).date).toBe("2026-12-07T12:00:00-06:00");
    });

    it("el asiento solo viaja con el campo a la vista y con valor", () => {
        const posted = { ...base, postedDate: "2026-12-08" };
        expect(buildCreateBody(posted, NOW, MEXICO, true).postedDate).toBe("2026-12-08");
        expect("postedDate" in buildCreateBody(posted, NOW, MEXICO)).toBe(false);
        expect("postedDate" in buildCreateBody(base, NOW, MEXICO, true)).toBe(false);
    });

    it("un monto no válido es un error de programación, no un envío", () => {
        expect(() => buildCreateBody({ ...base, amount: "abc" }, NOW, MEXICO)).toThrow(RangeError);
    });
});

describe("fundsMessage", () => {
    const failure = (code: ConstructorParameters<typeof ApiError>[1], available?: number) =>
        new ApiError(
            409,
            code,
            "English",
            available === undefined ? [] : [{ field: "amountInCents", message: "m", availableInCents: available }],
        );

    it.each([
        [
            "insufficient_funds",
            150_000,
            "Nómina",
            "Saldo insuficiente en «Nómina». Disponible: $1,500.00.",
            "El monto es mayor que el saldo disponible.",
        ],
        [
            "credit_limit_exceeded",
            80_000,
            "Oro",
            "Excede el límite de crédito de «Oro». Crédito disponible: $800.00.",
            "El monto es mayor que el crédito disponible.",
        ],
        [
            "insufficient_funds",
            0,
            "Cartera",
            "Saldo insuficiente en «Cartera». Disponible: $0.00.",
            "El monto es mayor que el saldo disponible.",
        ],
        [
            "credit_limit_exceeded",
            0,
            "Oro",
            "Excede el límite de crédito de «Oro». Crédito disponible: $0.00.",
            "El monto es mayor que el crédito disponible.",
        ],
    ] as const)("%s con %i -> aviso con el importe de la respuesta", (code, available, name, notice, field) => {
        expect(fundsMessage(failure(code, available), name)).toEqual({ notice, field });
    });

    it("sin details el aviso no lleva importe y el campo conserva su texto", () => {
        expect(fundsMessage(failure("insufficient_funds"), "Nómina")).toEqual({
            notice: "Saldo insuficiente en «Nómina».",
            field: "El monto es mayor que el saldo disponible.",
        });
        expect(fundsMessage(failure("credit_limit_exceeded"), "Oro")).toEqual({
            notice: "Excede el límite de crédito de «Oro».",
            field: "El monto es mayor que el crédito disponible.",
        });
    });

    it("sin nombre de cuenta usa el texto genérico del código y conserva el campo", () => {
        expect(fundsMessage(failure("insufficient_funds", 500), null)).toEqual({
            notice: "El saldo de la cuenta no alcanza para esta operación.",
            field: "El monto es mayor que el saldo disponible.",
        });
        expect(fundsMessage(failure("credit_limit_exceeded", 500), null)).toEqual({
            notice: "La operación supera el crédito disponible de la tarjeta.",
            field: "El monto es mayor que el crédito disponible.",
        });
    });

    it("el código manda: el nombre de una tarjeta con insufficient_funds da el texto de saldo", () => {
        expect(fundsMessage(failure("insufficient_funds", 100), "Oro")?.notice).toBe(
            "Saldo insuficiente en «Oro». Disponible: $1.00.",
        );
    });

    it.each(["conflict", "invalid_request", "not_found", "network_error"] as const)(
        "%s no es un error de fondos",
        (code) => {
            expect(fundsMessage(failure(code, 100), "Nómina")).toBeNull();
        },
    );
});

describe("hiddenFields", () => {
    it.each([
        ["TRANSFER", ["category", "postedDate"]],
        ["EXPENSE", ["destinationAccountId", "postedDate"]],
        ["INCOME", ["destinationAccountId", "postedDate"]],
    ] as const)("%s oculta %j", (type, hidden) => {
        expect(hiddenFields(type)).toEqual(hidden);
    });

    it("con el asiento a la vista no lo oculta", () => {
        expect(hiddenFields("EXPENSE", true)).toEqual(["destinationAccountId"]);
    });
});

describe("conversión de valores de URL", () => {
    it("tipo ida y vuelta y rechazo de desconocidos", () => {
        expect(typeFromUrl("TRANSFERENCIA")).toBe("TRANSFER");
        expect(typeToUrl("INCOME")).toBe("INGRESO");
        expect(typeFromUrl("INCOME")).toBeNull();
        expect(typeFromUrl("toString")).toBeNull();
        expect(typeFromUrl(null)).toBeNull();
    });
});

describe("categoría por id (F69 R13)", () => {
    const value: MovementFormValue = {
        type: "EXPENSE",
        amount: "10",
        description: "",
        originId: ID,
        destinationId: "",
        category: OWN,
        date: "2026-12-06",
        postedDate: "",
    };

    it("el alta y la edición mandan el id tal cual", () => {
        expect(buildCreateBody(value, NOW, MEXICO).category).toBe(OWN);
        expect(buildUpdateBody(value, movement({ category: "RENT" }), MEXICO).category).toBe(OWN);
    });

    it("sin categoría el alta la omite y la edición manda null", () => {
        const empty = { ...value, category: "" };
        expect(buildCreateBody(empty, NOW, MEXICO)).not.toHaveProperty("category");
        expect(buildUpdateBody(empty, movement({ category: "RENT" }), MEXICO).category).toBeNull();
    });
});

describe("toFormValue y buildUpdateBody", () => {
    const original = movement({
        amountInCents: 125_050,
        description: " Súper ",
        category: "GROCERIES",
        date: "2026-12-06T21:30:00.000Z",
        postedDate: "2026-12-07",
    });
    const base = toFormValue(original, MEXICO);

    it("precarga monto decimal, fecha civil, categoría y cuenta del movimiento", () => {
        expect(base).toEqual({
            type: "EXPENSE",
            amount: "1250.50",
            description: " Súper ",
            originId: original.accountId,
            destinationId: "",
            category: "GROCERIES",
            date: "2026-12-06",
            postedDate: "2026-12-07",
        });
    });

    it("sin cambios conserva la hora original y la fecha de cargo, y manda la cuenta elegida", () => {
        const body = buildUpdateBody({ ...base, originId: OTHER_ID, description: "Súper " }, original, MEXICO);
        expect(body).toEqual({
            type: "EXPENSE",
            amountInCents: 125_050,
            accountId: OTHER_ID,
            description: "Súper",
            date: "2026-12-06T21:30:00.000Z",
            category: "GROCERIES",
            destinationAccountId: null,
            postedDate: null,
        });
    });

    it("oculto conserva el asiento solo con la misma cuenta, sin transferencia y dentro del rango", () => {
        const posted = (patch: Partial<MovementFormValue>) =>
            buildUpdateBody({ ...base, ...patch }, original, MEXICO).postedDate;
        expect(posted({})).toBe("2026-12-07");
        expect(posted({ originId: OTHER_ID })).toBeNull();
        expect(posted({ type: "TRANSFER", destinationId: OTHER_ID })).toBeNull();
        expect(posted({ date: "2026-12-07" })).toBe("2026-12-07");
        expect(posted({ date: "2026-12-08" })).toBeNull();
        expect(posted({ date: "2026-11-07" })).toBe("2026-12-07");
        expect(posted({ date: "2026-11-06" })).toBeNull();
    });

    it("a la vista manda el valor del campo y null cuando está vacío", () => {
        const posted = (postedDate: string) =>
            buildUpdateBody({ ...base, postedDate }, original, MEXICO, true).postedDate;
        expect(posted(base.postedDate)).toBe("2026-12-07");
        expect(posted("2026-12-10")).toBe("2026-12-10");
        expect(posted("")).toBeNull();
    });

    it("un día distinto se manda a mediodía civil y una categoría vacía se borra con null", () => {
        const body = buildUpdateBody({ ...base, date: "2026-12-01", category: "" }, original, MEXICO);
        expect(body.date).toBe("2026-12-01T12:00:00-06:00");
        expect(body.category).toBeNull();
    });

    it("una transferencia manda destino, sin categoría ni fecha de cargo", () => {
        const body = buildUpdateBody({ ...base, type: "TRANSFER", destinationId: OTHER_ID }, original, MEXICO);
        expect(body).toMatchObject({
            type: "TRANSFER",
            destinationAccountId: OTHER_ID,
            category: null,
            postedDate: null,
        });
    });

    it("un monto inválido lanza RangeError", () => {
        expect(() => buildUpdateBody({ ...base, amount: "" }, original, MEXICO)).toThrow(RangeError);
    });
});

describe("movementEditPolicy y movementDeletePolicy", () => {
    it("un movimiento común se edita y se elimina", () => {
        expect(movementEditPolicy(movement())).toEqual({
            canEdit: true,
            descriptionOnly: false,
            lockAccount: false,
            lockTypeToExpense: false,
            warnReceivable: false,
        });
        expect(movementDeletePolicy(movement())).toEqual({ canDelete: true, reason: null });
    });

    it("una transferencia se edita pero no se elimina", () => {
        const transfer = movement({ type: "TRANSFER", destinationAccountId: OTHER_ID });
        expect(movementEditPolicy(transfer).canEdit).toBe(true);
        expect(movementDeletePolicy(transfer)).toEqual({ canDelete: false, reason: "transfer" });
    });

    it("un préstamo en efectivo solo permite editar la descripción y con la cuenta fija", () => {
        const loan = movement({ cashLoan: { debtId: OTHER_ID } });
        expect(movementEditPolicy(loan)).toMatchObject({ canEdit: true, descriptionOnly: true, lockAccount: true });
        expect(movementDeletePolicy(loan).reason).toBe("cash_loan");
    });

    it("un cobro de deuda no se edita ni se elimina", () => {
        const collection = movement({
            type: "INCOME",
            reimbursement: { debtId: OTHER_ID, collectionId: ID, kind: "EXPENSE" },
        });
        expect(movementEditPolicy(collection).canEdit).toBe(false);
        expect(movementDeletePolicy(collection).reason).toBe("reimbursement");
    });

    it("con deudas por cobrar fija cuenta y tipo, advierte y bloquea el borrado", () => {
        const debt = movement({
            receivable: [
                { debtId: OTHER_ID, contactName: "Rea", amountInCents: 1, remainingInCents: 1, status: "ACTIVE" },
            ],
        });
        expect(movementEditPolicy(debt)).toMatchObject({
            lockAccount: true,
            lockTypeToExpense: true,
            warnReceivable: true,
        });
        expect(movementDeletePolicy(debt).reason).toBe("receivable");
    });

    it("un pago recurrente fija el tipo en egreso pero deja cambiar de cuenta", () => {
        expect(movementEditPolicy(movement({ recurringPaymentId: OTHER_ID }))).toMatchObject({
            lockTypeToExpense: true,
            lockAccount: false,
        });
    });
});

describe("movementConflictMessage", () => {
    const conflict = new ApiError(409, "conflict", "x");

    it("traduce un 409 de regla de negocio según la acción", () => {
        expect(movementConflictMessage(conflict, "edit")).toContain("no se puede modificar");
        expect(movementConflictMessage(conflict, "delete")).toContain("no se puede eliminar");
    });

    it("deja fuera los 409 de fondos y los demás errores", () => {
        expect(movementConflictMessage(new ApiError(409, "insufficient_funds", "x"), "edit")).toBeNull();
        expect(movementConflictMessage(new ApiError(500, "internal_server_error", "x"), "edit")).toBeNull();
        expect(movementConflictMessage(new Error("x"), "delete")).toBeNull();
    });
});
