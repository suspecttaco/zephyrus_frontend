import type { APIRequestContext, Page, Route } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { seedBalancesScenario, type Scenario } from "./balances";
import { mexicoToday } from "./expenses";
import { loginViaApi, type TestUser } from "./users";

export interface BudgetSeed {
    groupId: string;
    categoryId: string;
    limitAmountInCents: number;
    periodStart: string;
    periodEnd: string;
}

export interface BudgetsApiSession {
    create(seed: BudgetSeed): Promise<RawResponse & { id: string }>;
}

export async function budgetsApi(request: APIRequestContext, user: TestUser): Promise<BudgetsApiSession> {
    const headers = { Authorization: `Bearer ${await loginViaApi(request, user)}` };
    return {
        async create(seed) {
            const response = await request.post("/api/v1/presupuestos", { headers, data: seed });
            const body = (await response.json().catch(() => ({}))) as RawResponse["body"] & { id?: string };
            return { status: response.status(), body, id: body.id ?? "" };
        },
    };
}

// El mes civil de Ciudad de México en curso, con su fin exclusivo (el inicio del mes siguiente).
export function currentMonthRange(): { month: string; periodStart: string; periodEnd: string } {
    const month = mexicoToday().slice(0, 7);
    const [year = 0, number = 1] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
    return { month, periodStart: `${month}-01T00:00:00-06:00`, periodEnd: `${next}-01T00:00:00-06:00` };
}

export interface BudgetScenario extends Scenario {
    budgets: BudgetsApiSession;
    month: string;
}

// Renta $120.00 de $240.00 (50 %), Entretenimiento $30.00 de $34.00 (88.2 %) y Alimentos $56.00 de $50.00 (112 %).
export async function seedBudgetScenario(request: APIRequestContext, page: Page): Promise<BudgetScenario> {
    const s = await seedBalancesScenario(request, page);
    await s.expenses.ana.create({
        groupId: s.group.id,
        categoryId: s.categories["Alimentos"] ?? "",
        description: "Despensa",
        amountInCents: 5600,
        participants: [s.ana.id, s.luis.id],
    });
    const budgets = await budgetsApi(request, s.ana);
    const { month, periodStart, periodEnd } = currentMonthRange();
    for (const [name, limit] of [
        ["Renta", 24_000],
        ["Entretenimiento", 3400],
        ["Alimentos", 5000],
    ] as const) {
        const created = await budgets.create({
            groupId: s.group.id,
            categoryId: s.categories[name] ?? "",
            limitAmountInCents: limit,
            periodStart,
            periodEnd,
        });
        if (created.status !== 201) {
            throw new Error(`No se pudo preparar el presupuesto: HTTP ${String(created.status)}`);
        }
    }
    return { ...s, budgets, month };
}

// La base de pruebas no tiene administrador global: se le da el rol a la sesión y las escrituras del catálogo se simulan.
export async function actAsGlobalAdmin(page: Page): Promise<void> {
    const patch = async (route: Route): Promise<void> => {
        const response = await route.fetch();
        const body = (await response.json()) as { role?: string; user?: { role?: string } };
        if (body.user) {
            body.user.role = "HOUSEHOLD_ADMIN";
        } else {
            body.role = "HOUSEHOLD_ADMIN";
        }
        await route.fulfill({ response, json: body });
    };
    await page.route("**/api/v1/auth/login", patch);
    await page.route("**/api/v1/auth/me", patch);
}
