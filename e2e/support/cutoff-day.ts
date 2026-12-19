import type { APIRequestContext } from "@playwright/test";
import { civilToday, dayOfMonth } from "./accounts";

const MEXICO = "America/Mexico_City";
const NEAR_MIDNIGHT_SECONDS = 180;

// Día del mes que hoy es día de corte en la zona por defecto de los usuarios nuevos.
export const cutOffToday = (): number => dayOfMonth(civilToday());

export function secondsToMidnight(timeZone = MEXICO, now = new Date()): number {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hourCycle: "h23",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return 86_400 - (value("hour") * 3600 + value("minute") * 60 + value("second"));
}

// Los casos con el reloj real del servidor se omiten cuando el cambio de día cae dentro de la propia prueba.
export const nearMidnight = (timeZone = MEXICO): boolean => secondsToMidnight(timeZone) < NEAR_MIDNIGHT_SECONDS;

export const CYCLE_MESSAGE = "the installment of the current cycle is already charged";
export const CLOSING_MESSAGE = "an installment of this purchase was already charged for the cycle that closes today";

export const CLOSING_NOTICE = "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy.";
export const CYCLE_NOTICE = "La mensualidad de este ciclo ya está cargada.";

export interface PayResult {
    status: number;
    body: {
        purchase?: { paidInstallments: number; advancedInstallments: number; nextChargeDate: string | null };
        error?: { code: string; details?: { field: string; message: string }[] };
    };
}

export interface CycleView {
    cycle: { cutOffDate: string; status: "CLOSED" | "CURRENT" | "FUTURE" };
    previous: { cutOffDate: string } | null;
    next: { cutOffDate: string } | null;
    totals: {
        chargesInCents: number;
        cycleTotalInCents: number;
        owedFromChargesInCents: number;
        projectedCount: number;
    };
    projected: { installmentNumber: number | null; date: string }[];
}

export interface SummaryView {
    totalDebtInCents: number;
    owedToMeInCents: number;
    ownShareInCents: number | null;
}

export interface PurchaseView {
    id: string;
    paidInstallments: number;
    advancedInstallments: number;
    nextChargeDate: string | null;
    [key: string]: unknown;
}

export function cutOffDayApi(request: APIRequestContext, token: string) {
    const headers = { Authorization: `Bearer ${token}` };
    return {
        async pay(id: string): Promise<PayResult> {
            const response = await request.post(`/api/v1/compras-plazos/${id}/pagar`, { headers, data: {} });
            return { status: response.status(), body: (await response.json()) as PayResult["body"] };
        },
        async purchase(id: string): Promise<PurchaseView> {
            const response = await request.get(`/api/v1/compras-plazos/${id}`, { headers });
            return (await response.json()) as PurchaseView;
        },
        async list(accountId: string): Promise<{ data: PurchaseView[] }> {
            const response = await request.get(`/api/v1/compras-plazos?cuenta=${accountId}&limit=50`, { headers });
            return (await response.json()) as { data: PurchaseView[] };
        },
        async cycle(accountId: string, cutOffDate?: string): Promise<CycleView> {
            const query = new URLSearchParams({ limit: "1" });
            if (cutOffDate !== undefined) {
                query.set("cutOffDate", cutOffDate);
            }
            const response = await request.get(`/api/v1/cuentas/${accountId}/ciclos?${query.toString()}`, { headers });
            return (await response.json()) as CycleView;
        },
        async summary(accountId: string): Promise<SummaryView> {
            const response = await request.get(`/api/v1/cuentas/${accountId}/resumen`, { headers });
            return (await response.json()) as SummaryView;
        },
    };
}
