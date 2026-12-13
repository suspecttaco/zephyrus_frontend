import { ApiError } from "@app/core/api";
import { ID } from "../account-fixtures";
import { movement, OTHER_ID } from "./movement-fixtures";
import {
    buildCreateBody,
    categoryFromValue,
    describeMovement,
    fundsMessage,
    hiddenFields,
    typeFromUrl,
    typeToUrl,
    type MovementFormValue,
} from "./movement-model";

const MEXICO = "America/Mexico_City";
const NOW = new Date("2026-12-06T18:00:00Z");
const NAMES = new Map([
    [ID, "Nómina"],
    [OTHER_ID, "Ahorro"],
]);

describe("describeMovement", () => {
    it("ingreso: signo +, tono de éxito, icono south_west y título de la descripción", () => {
        expect(describeMovement(movement({ type: "INCOME", description: "Quincena" }), ID, null)).toEqual({
            kind: "income",
            sign: "+",
            tone: "success",
            icon: "south_west",
            title: "Quincena",
            subtitle: null,
        });
    });

    it("egreso: signo −, tono de error e icono north_east", () => {
        const view = describeMovement(movement({ type: "EXPENSE" }), ID, null);
        expect([view.kind, view.sign, view.tone, view.icon]).toEqual(["expense", "−", "error", "north_east"]);
    });

    it("transferencia enviada: «Transferencia a {destino}», −, neutra, swap_horiz", () => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "", accountId: ID, destinationAccountId: OTHER_ID }),
            ID,
            NAMES,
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
        );
        expect([view.kind, view.sign, view.title]).toEqual(["transfer-in", "+", "Transferencia de Ahorro"]);
    });

    it("con descripción, la contraparte pasa al subtítulo", () => {
        const view = describeMovement(
            movement({ type: "TRANSFER", description: "Fondeo", accountId: ID, destinationAccountId: OTHER_ID }),
            ID,
            NAMES,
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
        );
        expect(view.title).toBe("Transferencia a otra cuenta");
    });

    it.each([
        [{ description: "", category: "RENT" as const }, "Renta"],
        [{ description: "  ", category: null }, "Egreso"],
        [{ description: "", category: null, type: "INCOME" as const }, "Ingreso"],
    ])("sin descripción el título cae a la categoría o al tipo (%j)", (patch, title) => {
        expect(describeMovement(movement(patch), ID, null).title).toBe(title);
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
        ["TRANSFER", ["category"]],
        ["EXPENSE", ["destinationAccountId"]],
        ["INCOME", ["destinationAccountId"]],
    ] as const)("%s oculta %j", (type, hidden) => {
        expect(hiddenFields(type)).toEqual(hidden);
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

    it("categoría solo acepta el catálogo", () => {
        expect(categoryFromValue("RENT")).toBe("RENT");
        expect(categoryFromValue("rent")).toBeNull();
        expect(categoryFromValue(null)).toBeNull();
    });
});
