import type { APIRequestContext, Page } from "@playwright/test";
import { mockUnreadCount } from "./access";
import type { RawResponse } from "./accounts";
import { categoryIds, expensesApi, type ExpensesApiSession } from "./expenses";
import { groupsApi, idOf, type GroupRole, type GroupsApiSession, type SeededGroup } from "./groups";
import { loginViaApi, newUser, registerViaApi, type TestUser } from "./users";

export type Person = TestUser & { id: string };

export async function register(request: APIRequestContext, name: string): Promise<Person> {
    const user = await registerViaApi(request, newUser(name));
    return { ...user, id: await idOf(request, user) };
}

export const suffix = (id: string) => id.slice(-4).toLowerCase();
export const anonymous = (id: string) => `Miembro ·${suffix(id)}`;

export function money(cents: number): string {
    const sign = cents < 0 ? "-" : "";
    return `${sign}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export interface Scenario {
    ana: Person;
    luis: Person;
    mariana: Person;
    rea: Person;
    group: SeededGroup;
    groups: GroupsApiSession;
    categories: Record<string, string>;
    expenses: Record<"ana" | "luis" | "mariana", ExpensesApiSession>;
}

export async function seedBalancesScenario(
    request: APIRequestContext,
    page: Page,
    options: { reaRole?: GroupRole; groupName?: string; withExpenses?: boolean } = {},
): Promise<Scenario> {
    const ana = await register(request, "Ana Gómez");
    const luis = await register(request, "Luis Pérez");
    const mariana = await register(request, "Mariana Ruiz");
    const rea = await register(request, "Rea Díaz");
    const groups = await groupsApi(request, ana);
    const group = await groups.create(options.groupName ?? "Familia Gómez");
    await groups.addMember(group.id, luis.id, "MEMBER");
    await groups.addMember(group.id, mariana.id, "MEMBER");
    await groups.addMember(group.id, rea.id, options.reaRole ?? "READER");
    const categories = await categoryIds(request, ana);
    const expenses = {
        ana: await expensesApi(request, ana),
        luis: await expensesApi(request, luis),
        mariana: await expensesApi(request, mariana),
    };
    const scenario: Scenario = { ana, luis, mariana, rea, group, groups, categories, expenses };
    if (options.withExpenses !== false) {
        await seedProbeExpenses(scenario);
    }
    await mockUnreadCount(page, 0);
    return scenario;
}

// Ana paga $120.00 entre tres y Luis $30.00 entre Luis y Mariana: Ana +8 000, Rea 0, Luis -2 500, Mariana -5 500.
export async function seedProbeExpenses(s: Scenario): Promise<void> {
    await s.expenses.ana.create({
        groupId: s.group.id,
        categoryId: s.categories["Renta"] ?? "",
        description: "Renta",
        amountInCents: 12_000,
        participants: [s.ana.id, s.luis.id, s.mariana.id],
    });
    await s.expenses.luis.create({
        groupId: s.group.id,
        categoryId: s.categories["Entretenimiento"] ?? "",
        description: "Cine",
        amountInCents: 3000,
        participants: [s.luis.id, s.mariana.id],
    });
}

// Mariana debe a Luis y Luis a Ana: el plan pide Mariana → Ana sin saldo directo entre ellas.
export async function seedTriangle(s: Scenario): Promise<void> {
    await s.expenses.luis.create({
        groupId: s.group.id,
        categoryId: s.categories["Alimentos"] ?? "",
        description: "Pizza",
        amountInCents: 1998,
        participants: [s.luis.id, s.mariana.id],
    });
    await s.expenses.ana.create({
        groupId: s.group.id,
        categoryId: s.categories["Alimentos"] ?? "",
        description: "Café",
        amountInCents: 1998,
        participants: [s.ana.id, s.luis.id],
    });
}

export async function settleViaApi(
    request: APIRequestContext,
    debtor: TestUser,
    data: { groupId: string; fromUserId: string; toUserId: string; amountInCents: number },
): Promise<RawResponse> {
    const token = await loginViaApi(request, debtor);
    const response = await request.post("/api/v1/liquidaciones/saldar", {
        headers: { Authorization: `Bearer ${token}` },
        data,
    });
    return { status: response.status(), body: (await response.json().catch(() => ({}))) as RawResponse["body"] };
}

export async function balancesViaApi(
    request: APIRequestContext,
    user: TestUser,
    groupId: string,
): Promise<{ userId: string; netInCents: number }[]> {
    const token = await loginViaApi(request, user);
    const response = await request.get(`/api/v1/grupos/${groupId}/balances`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    return ((await response.json()) as { data: { userId: string; netInCents: number }[] }).data;
}
