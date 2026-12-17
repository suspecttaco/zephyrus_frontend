import type { APIRequestContext, Page } from "@playwright/test";
import { accountsApi, type AccountsApiSession, type RawResponse, type SeededAccount } from "./accounts";
import { seedBalancesScenario, type Scenario } from "./balances";
import { loginViaApi, newUser, registerViaApi, type TestUser } from "./users";
import { idOf } from "./groups";

export interface SeededLoan {
    id: string;
    status: "ACTIVE" | "PAID";
    amountInCents: number;
    remainingInCents: number;
    lenderId: string;
    borrowerId: string;
    description: string;
}

export interface SeededInvestment {
    id: string;
    name: string;
    expectedReturn: number | null;
    investedInCents: number;
    totalReturnInCents: number;
}

export interface LoanSeed {
    groupId: string;
    lenderId: string;
    borrowerId: string;
    amountInCents: number;
    description: string;
}

export interface LoansScenario extends Scenario {
    request: APIRequestContext;
    accounts: Record<"ana" | "luis" | "mariana", AccountsApiSession>;
    debit: Record<"ana" | "luis" | "mariana", SeededAccount>;
    cash: SeededAccount;
    card: SeededAccount;
    outsider: TestUser & { id: string };
}

async function raw(response: { status(): number; json(): Promise<unknown> }): Promise<RawResponse> {
    return { status: response.status(), body: (await response.json().catch(() => ({}))) as RawResponse["body"] };
}

async function headersOf(request: APIRequestContext, by: TestUser) {
    return { Authorization: `Bearer ${await loginViaApi(request, by)}` };
}

export async function seedLoansScenario(request: APIRequestContext, page: Page): Promise<LoansScenario> {
    const base = await seedBalancesScenario(request, page, { withExpenses: false });
    const accounts = {
        ana: await accountsApi(request, base.ana),
        luis: await accountsApi(request, base.luis),
        mariana: await accountsApi(request, base.mariana),
    };
    const debit = {
        ana: await accounts.ana.create({ name: "Nómina Ana", type: "DEBIT" }),
        luis: await accounts.luis.create({ name: "Nómina Luis", type: "DEBIT" }),
        mariana: await accounts.mariana.create({ name: "Nómina Mariana", type: "DEBIT" }),
    };
    await accounts.ana.move(debit.ana.id, "INCOME", 500_000);
    await accounts.luis.move(debit.luis.id, "INCOME", 500_000);
    await accounts.mariana.move(debit.mariana.id, "INCOME", 500_000);
    const cash = await accounts.luis.create({ name: "Efectivo Luis", type: "CASH" });
    await accounts.luis.move(cash.id, "INCOME", 100_000);
    const card = await accounts.luis.create({
        name: "Tarjeta Luis",
        type: "CREDIT",
        creditLimitInCents: 400_000,
        cutOffDay: 10,
        paymentDueDays: 20,
    });
    const outsiderUser = await registerViaApi(request, newUser("Persona Ajena"));
    const outsider = { ...outsiderUser, id: await idOf(request, outsiderUser) };
    return { ...base, request, accounts, debit, cash, card, outsider };
}

export async function createLoanViaApi(
    request: APIRequestContext,
    by: TestUser,
    data: LoanSeed,
): Promise<RawResponse & { id: string }> {
    const response = await request.post("/api/v1/prestamos", { headers: await headersOf(request, by), data });
    const result = await raw(response);
    return { ...result, id: (result.body as { id?: string }).id ?? "" };
}

export async function payViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    amountInCents: number,
): Promise<RawResponse> {
    const response = await request.post(`/api/v1/prestamos/${id}/abonos`, {
        headers: await headersOf(request, by),
        data: { amountInCents },
    });
    return raw(response);
}

export async function liquidateViaApi(request: APIRequestContext, by: TestUser, id: string): Promise<RawResponse> {
    const response = await request.post(`/api/v1/prestamos/${id}/liquidar`, {
        headers: await headersOf(request, by),
        data: {},
    });
    return raw(response);
}

export async function getLoanViaApi(request: APIRequestContext, by: TestUser, id: string): Promise<SeededLoan> {
    const response = await request.get(`/api/v1/prestamos/${id}`, { headers: await headersOf(request, by) });
    return (await response.json()) as SeededLoan;
}

export async function getLoanRawViaApi(request: APIRequestContext, by: TestUser, id: string): Promise<RawResponse> {
    return raw(await request.get(`/api/v1/prestamos/${id}`, { headers: await headersOf(request, by) }));
}

export async function listLoansViaApi(
    request: APIRequestContext,
    by: TestUser,
    groupId: string,
    query = "",
): Promise<{ data: SeededLoan[]; total: number; totalPages: number }> {
    const response = await request.get(`/api/v1/prestamos?grupo=${groupId}&limit=100${query}`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as { data: SeededLoan[]; total: number; totalPages: number };
}

export async function listLoansRawViaApi(
    request: APIRequestContext,
    by: TestUser,
    groupId: string,
): Promise<RawResponse> {
    return raw(await request.get(`/api/v1/prestamos?grupo=${groupId}`, { headers: await headersOf(request, by) }));
}

export async function listPaymentsViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
): Promise<{ data: { amountInCents: number; remainingAfterInCents: number }[]; total: number }> {
    const response = await request.get(`/api/v1/prestamos/${id}/abonos?limit=100`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as {
        data: { amountInCents: number; remainingAfterInCents: number }[];
        total: number;
    };
}

export async function createInvestmentViaApi(
    request: APIRequestContext,
    by: TestUser,
    data: { groupId: string; name: string; expectedReturn?: number },
): Promise<RawResponse & { id: string }> {
    const response = await request.post("/api/v1/inversiones", { headers: await headersOf(request, by), data });
    const result = await raw(response);
    return { ...result, id: (result.body as { id?: string }).id ?? "" };
}

export async function contributeViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    accountId: string,
    amountInCents: number,
): Promise<RawResponse> {
    const response = await request.post(`/api/v1/inversiones/${id}/aportes`, {
        headers: await headersOf(request, by),
        data: { accountId, amountInCents },
    });
    return raw(response);
}

export async function returnViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    amountInCents: number,
    description?: string,
): Promise<RawResponse> {
    const response = await request.post(`/api/v1/inversiones/${id}/rendimientos`, {
        headers: await headersOf(request, by),
        data: description === undefined ? { amountInCents } : { amountInCents, description },
    });
    return raw(response);
}

export async function getInvestmentViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
): Promise<SeededInvestment> {
    const response = await request.get(`/api/v1/inversiones/${id}`, { headers: await headersOf(request, by) });
    return (await response.json()) as SeededInvestment;
}

export async function getInvestmentRawViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
): Promise<RawResponse> {
    return raw(await request.get(`/api/v1/inversiones/${id}`, { headers: await headersOf(request, by) }));
}

export async function listInvestmentsViaApi(
    request: APIRequestContext,
    by: TestUser,
    groupId: string,
): Promise<{ data: SeededInvestment[]; total: number }> {
    const response = await request.get(`/api/v1/inversiones?grupo=${groupId}&limit=100`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as { data: SeededInvestment[]; total: number };
}

export async function listContributionsViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
): Promise<{ data: { userId: string; amountInCents: number }[]; total: number }> {
    const response = await request.get(`/api/v1/inversiones/${id}/aportes?limit=100`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as { data: { userId: string; amountInCents: number }[]; total: number };
}

export async function listReturnsViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
): Promise<{ data: { amountInCents: number }[]; total: number }> {
    const response = await request.get(`/api/v1/inversiones/${id}/rendimientos?limit=100`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as { data: { amountInCents: number }[]; total: number };
}

export async function rawPost(
    request: APIRequestContext,
    by: TestUser,
    path: string,
    data: object,
): Promise<RawResponse> {
    return raw(await request.post(`/api/v1${path}`, { headers: await headersOf(request, by), data }));
}

export async function balanceOf(request: APIRequestContext, by: TestUser, accountId: string): Promise<number> {
    const response = await request.get(`/api/v1/accounts/${accountId}`, { headers: await headersOf(request, by) });
    return ((await response.json()) as { balanceInCents: number }).balanceInCents;
}

export async function seed25Loans(
    request: APIRequestContext,
    by: TestUser,
    base: Omit<LoanSeed, "description" | "amountInCents">,
): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 1; index <= 25; index++) {
        const created = await createLoanViaApi(request, by, {
            ...base,
            description: `Préstamo ${String(index)}`,
            amountInCents: 100,
        });
        ids.push(created.id);
    }
    return ids;
}

export async function cutResponseOnce(page: Page, urlGlob: string): Promise<{ cuts: () => number }> {
    let count = 0;
    await page.route(urlGlob, async (route) => {
        if (route.request().method() === "POST" && count === 0) {
            count += 1;
            await route.fetch();
            await route.abort("failed");
            return;
        }
        await route.continue();
    });
    return { cuts: () => count };
}

export function trackWrites(page: Page): { headers: Record<string, string>[]; urls: string[] } {
    const tracked = { headers: [] as Record<string, string>[], urls: [] as string[] };
    page.on("request", (request) => {
        if (request.method() === "POST" && request.url().includes("/api/v1/") && !request.url().includes("/auth/")) {
            tracked.headers.push(request.headers());
            tracked.urls.push(new URL(request.url()).pathname);
        }
    });
    return tracked;
}
