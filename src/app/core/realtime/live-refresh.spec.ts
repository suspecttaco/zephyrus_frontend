import { TestBed } from "@angular/core/testing";
import { Subject } from "rxjs";
import { GROUP_ID, OTHER_GROUP_ID } from "../groups/group-fixtures";
import { LIVE_ANY, LIVE_COALESCE_MS, liveRefresh, type LiveRefreshOptions } from "./live-refresh";
import { REAL_MESSAGES } from "./realtime-fixtures";
import { RealtimeClient } from "./realtime-client.service";
import type { RealtimeMessage } from "./realtime-model";

function setVisibility(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
}

function setup(options: Partial<LiveRefreshOptions> = {}) {
    const messages$ = new Subject<RealtimeMessage>();
    const resynced$ = new Subject<void>();
    const reload = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: RealtimeClient, useValue: { messages$, resynced$ } }] });
    TestBed.runInInjectionContext(() => {
        liveRefresh({ kinds: ["balance"], scope: () => GROUP_ID, reload, ...options });
    });
    return { messages$, resynced$, reload };
}

describe("liveRefresh", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "visibilityState");
        vi.useRealTimers();
    });

    it("coalesce varios mensajes del hogar activo en una sola recarga a los 500 ms", () => {
        const { messages$, reload } = setup();
        messages$.next(REAL_MESSAGES.expenseCreated);
        messages$.next(REAL_MESSAGES.balanceChanged);
        messages$.next({ ...REAL_MESSAGES.balanceChanged, id: "otro" });
        vi.advanceTimersByTime(LIVE_COALESCE_MS - 1);
        expect(reload).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(reload).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(5000);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("un mensaje de otro hogar no recarga", () => {
        const { messages$, reload } = setup();
        messages$.next({ ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
        vi.advanceTimersByTime(2000);
        expect(reload).not.toHaveBeenCalled();
    });

    it("con LIVE_ANY recarga con cualquier hogar", () => {
        const { messages$, reload } = setup({ scope: () => LIVE_ANY });
        messages$.next({ ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
        vi.advanceTimersByTime(500);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("sin hogar activo no recarga", () => {
        const { messages$, resynced$, reload } = setup({ scope: () => null });
        messages$.next(REAL_MESSAGES.balanceChanged);
        resynced$.next();
        vi.advanceTimersByTime(2000);
        expect(reload).not.toHaveBeenCalled();
    });

    it("cada familia de mensajes recarga solo lo que pidió", () => {
        const balance = setup({ kinds: ["balance"] });
        balance.messages$.next(REAL_MESSAGES.installmentPaid);
        balance.messages$.next(REAL_MESSAGES.budgetExceeded);
        vi.advanceTimersByTime(1000);
        expect(balance.reload).not.toHaveBeenCalled();
        TestBed.resetTestingModule();

        const installment = setup({ kinds: ["installment"], scope: () => LIVE_ANY });
        installment.messages$.next(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(1000);
        expect(installment.reload).not.toHaveBeenCalled();
        for (const type of [
            "installmentCreated",
            "installmentPaid",
            "installmentAdvanced",
            "installmentCancelled",
            "installmentCharged",
            "installmentRescheduled",
            "installmentUpdated",
        ] as const) {
            installment.messages$.next(REAL_MESSAGES[type]);
            vi.advanceTimersByTime(500);
        }
        expect(installment.reload).toHaveBeenCalledTimes(7);
    });

    it("con la pestaña oculta marca pendiente y recarga una vez al volver", () => {
        const { messages$, reload } = setup();
        setVisibility("hidden");
        messages$.next(REAL_MESSAGES.balanceChanged);
        messages$.next({ ...REAL_MESSAGES.balanceChanged, id: "dos" });
        vi.advanceTimersByTime(5000);
        expect(reload).not.toHaveBeenCalled();
        setVisibility("visible");
        vi.advanceTimersByTime(500);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("al volver sin nada pendiente no recarga", () => {
        const { reload } = setup();
        setVisibility("hidden");
        setVisibility("visible");
        vi.advanceTimersByTime(2000);
        expect(reload).not.toHaveBeenCalled();
    });

    it("la resincronización del canal recarga una vez", () => {
        const { resynced$, reload } = setup();
        resynced$.next();
        resynced$.next();
        vi.advanceTimersByTime(500);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("al destruirse cancela la recarga pendiente y deja de escuchar", () => {
        const { messages$, reload } = setup();
        messages$.next(REAL_MESSAGES.balanceChanged);
        TestBed.resetTestingModule();
        vi.advanceTimersByTime(2000);
        messages$.next(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(2000);
        expect(reload).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});
