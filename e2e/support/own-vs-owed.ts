import type { APIRequestContext } from "@playwright/test";
import { accountsApi, civilNoon, civilToday, dayOfMonth, type SeededAccount } from "./accounts";
import { peopleApi } from "./people";
import type { TestUser } from "./users";

export const money = (cents: number): string =>
    `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface OwedWorld {
    visa: SeededAccount;
    nomina: SeededAccount;
    efectivo: SeededAccount;
    sofia: { id: string; name: string };
    // Gasto de $2,000 con tarjeta del que Sofía debe $500, y otro de hace mes y medio de $1,000 con $400 por cobrar.
    currentConcept: string;
    closedConcept: string;
    loanConcept: string;
    previousCutOff: string;
}

export const OWED = {
    currentOwed: 50_000,
    closedOwed: 40_000,
    loan: 30_000,
    currentSpent: 200_000,
    closedSpent: 100_000,
};

// El corte cae mañana: hoy está dentro del ciclo en curso y hace 45 días dentro del anterior (cerrado).
export async function seedOwed(request: APIRequestContext, user: TestUser, withDebts = true): Promise<OwedWorld> {
    const api = await accountsApi(request, user);
    const people = await peopleApi(request, user);
    const visa = await api.create({
        name: "Visa Oro",
        type: "CREDIT",
        creditLimitInCents: 4_000_000,
        cutOffDay: dayOfMonth(civilToday(1)),
        paymentDueDays: 20,
    });
    const nomina = await api.create({ name: "Nómina", type: "DEBIT" });
    const efectivo = await api.create({ name: "Efectivo", type: "CASH" });
    await api.move(nomina.id, "INCOME", 500_000);
    await api.move(efectivo.id, "INCOME", 200_000);
    const sofia = await people.createPerson("Sofía Prueba");
    const world: OwedWorld = {
        visa,
        nomina,
        efectivo,
        sofia,
        currentConcept: "Cena de equipo",
        closedConcept: "Regalo de hace mes y medio",
        loanConcept: "Préstamo para la renta",
        previousCutOff: (await api.cycle(visa.id)).previous ?? "",
    };
    if (!withDebts) {
        await api.addMovement(visa.id, { type: "EXPENSE", amountInCents: OWED.currentSpent, description: "Súper" });
        return world;
    }
    await people.createDebt({
        contactId: sofia.id,
        concept: world.currentConcept,
        amountInCents: OWED.currentOwed,
        source: {
            type: "NEW_EXPENSE",
            accountId: visa.id,
            spentInCents: OWED.currentSpent,
            description: world.currentConcept,
        },
    });
    await api.addMovement(visa.id, {
        type: "EXPENSE",
        amountInCents: OWED.closedSpent,
        description: world.closedConcept,
        date: civilNoon(-45),
    });
    const old = (await api.movements(visa.id)).find((item) => item.description === world.closedConcept);
    if (old === undefined) {
        throw new Error("No se pudo preparar el gasto del ciclo anterior");
    }
    await people.createDebt({
        contactId: sofia.id,
        concept: world.closedConcept,
        amountInCents: OWED.closedOwed,
        source: { type: "MOVEMENT", movementId: old.id },
    });
    await people.createDebt({
        contactId: sofia.id,
        concept: world.loanConcept,
        amountInCents: OWED.loan,
        source: { type: "CASH_LOAN", accountId: efectivo.id },
    });
    return world;
}
