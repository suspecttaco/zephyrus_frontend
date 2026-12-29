import { PEOPLE_MESSAGES, PEOPLE_TEXTS } from "./people-texts";
import { translateValidationMessage } from "@app/core/api";

describe("PEOPLE_TEXTS: plurales", () => {
    it("deudas abiertas, deudas y bloqueo de archivar en singular y plural", () => {
        expect(PEOPLE_TEXTS.summary.openDebts(1)).toBe("1 deuda abierta");
        expect(PEOPLE_TEXTS.summary.openDebts(3)).toBe("3 deudas abiertas");
        expect(PEOPLE_TEXTS.list.debtsCount(1)).toBe("1 deuda");
        expect(PEOPLE_TEXTS.list.debtsCount(2)).toBe("2 deudas");
        expect(PEOPLE_TEXTS.actions.archiveBlocked(1)).toBe("Tiene 1 deuda abierta: cóbrala o anúlala primero.");
        expect(PEOPLE_TEXTS.actions.archiveBlocked(4)).toBe("Tiene 4 deudas abiertas: cóbralas o anúlalas primero.");
        expect(PEOPLE_TEXTS.form.alreadyLinked(1)).toBe("Ya tiene 1 deuda por cobrar");
        expect(PEOPLE_TEXTS.form.alreadyLinked(2)).toBe("Ya tiene 2 deudas por cobrar");
    });
});

describe("PEOPLE_TEXTS: frases con monto", () => {
    it("llevan el monto ya formateado", () => {
        expect(PEOPLE_TEXTS.summary.dueNow("$200.00")).toBe("Exigible ahora $200.00");
        expect(PEOPLE_TEXTS.debts.collectedOf("$110.00", "$500.00")).toBe("Cobrado $110.00 de $500.00");
        expect(PEOPLE_TEXTS.collect.done("$390.00")).toBe("Cobro registrado. Quedan $390.00.");
        expect(PEOPLE_TEXTS.collect.balance("$20.00")).toBe("El saldo pendiente cambió: ahora quedan $20.00.");
        expect(PEOPLE_TEXTS.collect.overRemaining("$390.00")).toBe("El cobro no puede superar lo pendiente: $390.00.");
        expect(PEOPLE_TEXTS.collect.ingress("$10.00", "Nómina")).toBe("Se registrará un ingreso de $10.00 en Nómina.");
        expect(PEOPLE_TEXTS.form.expenseNote("$485.00", "Visa")).toBe(
            "Se registrará un egreso de $485.00 en Visa. Mientras exista la deuda, ese movimiento no se podrá eliminar.",
        );
        expect(PEOPLE_TEXTS.form.loanNote("$100.00", "Efectivo")).toBe(
            "Se registrará un egreso de $100.00 en Efectivo. Un préstamo no se anula: se cobra.",
        );
    });

    it("los fondos y el crédito dicen el disponible o lo omiten", () => {
        expect(PEOPLE_TEXTS.form.insufficientFunds("Efectivo", "$5.00")).toBe(
            "No hay saldo suficiente en Efectivo: disponible $5.00.",
        );
        expect(PEOPLE_TEXTS.form.insufficientFunds("Efectivo", null)).toBe("No hay saldo suficiente en Efectivo.");
        expect(PEOPLE_TEXTS.form.creditExceeded("Visa", "$9.00")).toBe(
            "La compra supera el crédito disponible de Visa: $9.00.",
        );
    });
});

describe("PEOPLE_TEXTS: personas y conflictos", () => {
    it("incluye las frases fijas de cada 409 y 422", () => {
        expect(PEOPLE_TEXTS.person.conflictCreate).toContain("nombre o correo");
        expect(PEOPLE_TEXTS.person.conflictEdit).toBe("Este contacto cambió: recárgalo e inténtalo de nuevo.");
        expect(PEOPLE_TEXTS.actions.restoreConflict).toBe(
            "No se pudo restaurar: ya hay un contacto activo con ese nombre o correo.",
        );
        expect(PEOPLE_TEXTS.actions.deleteConflict).toBe(
            "Este contacto tiene deudas registradas y no se puede eliminar: archívalo.",
        );
        expect(PEOPLE_TEXTS.form.conflictNewOrLoan).toBe(
            "No se pudo registrar la deuda: los datos cambiaron. Actualiza e inténtalo de nuevo.",
        );
        expect(PEOPLE_TEXTS.form.unprocessableMovement).toContain("no sea un préstamo ni una compra a meses");
        expect(PEOPLE_TEXTS.collect.unprocessable).toBe("El cobro debe entrar a una cuenta de débito o de efectivo.");
        expect(PEOPLE_TEXTS.debt.cancelChanged("Cobrada")).toBe("Esta deuda ya cambió a Cobrada.");
    });

    it("la nota fija de usuarios y contactos y la ayuda están completas", () => {
        expect(PEOPLE_TEXTS.contactsNote).toBe(
            "Los contactos registrados no son usuarios de Zaldeo: no tienen acceso, no reciben avisos y no aparecen en tus grupos ni en tus balances.",
        );
        expect(PEOPLE_TEXTS.help).toBe(
            "Tu agenda de contactos a quienes les prestas o les haces compras por encargo, con lo que te deben.",
        );
        expect(PEOPLE_TEXTS.debtsHelp).toBe("Lo que te deben los contactos registrados, con sus cobros.");
    });

    it("el aviso de un resultado desconocido promete que no se duplicará", () => {
        expect(PEOPLE_TEXTS.form.unknownResult).toBe(
            "No pudimos confirmar si se registró. Puedes volver a intentarlo: si ya se había registrado, no se duplicará.",
        );
        expect(PEOPLE_TEXTS.person.unknownResult).toBe(
            "No pudimos confirmar si se guardó. Revisa tu lista antes de volver a intentarlo.",
        );
    });
});

describe("PEOPLE_MESSAGES", () => {
    it("traduce los mensajes del servidor por campo", () => {
        expect(translateValidationMessage("name", "Must be at most 100 characters.", PEOPLE_MESSAGES)).toBe(
            PEOPLE_TEXTS.person.nameTooLong,
        );
        expect(translateValidationMessage("email", "Must be a valid email address.", PEOPLE_MESSAGES)).toBe(
            PEOPLE_TEXTS.person.emailInvalid,
        );
        expect(translateValidationMessage("concept", "Required.", PEOPLE_MESSAGES)).toBe(
            PEOPLE_TEXTS.form.conceptRequired,
        );
        expect(translateValidationMessage("note", "Must be at most 500 characters.", PEOPLE_MESSAGES)).toBe(
            PEOPLE_TEXTS.collect.noteTooLong,
        );
    });
});
