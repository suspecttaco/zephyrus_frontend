import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { ExpenseCategories } from "@app/core/expense-categories";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { ToastService } from "@app/shared";
import { Subject } from "rxjs";
import { ANA_ID, group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID } from "../groups/group-fixtures";
import { UnreadCountService } from "../notifications/unread-count.service";
import { LiveNotices, NOTICE_PUSH_DELAY_MS } from "./live-notices.service";
import { CATEGORY_ID, REAL_MESSAGES, withId } from "./realtime-fixtures";
import { RealtimeClient } from "./realtime-client.service";
import type { RealtimeMessage } from "./realtime-model";

function setVisibility(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

interface SetupOptions {
    households?: number;
    categories?: boolean;
    known?: boolean;
    ensureName?: () => Promise<string>;
}

function setup(options: SetupOptions = {}) {
    const messages$ = new Subject<RealtimeMessage>();
    const unread = { refresh: vi.fn(() => Promise.resolve()) };
    const groups = [group({ id: GROUP_ID, name: "Familia Gómez" })];
    if ((options.households ?? 1) > 1) {
        groups.push(group({ id: OTHER_GROUP_ID, name: "Casa Roma 24" }));
    }
    const directory = {
        knownName: (id: string) => (options.known !== false && id === LUIS_ID ? "Luis Pérez" : null),
        ensureName: vi.fn(options.ensureName ?? (() => Promise.resolve("Miembro ·c3d4"))),
    };
    TestBed.configureTestingModule({
        providers: [
            { provide: RealtimeClient, useValue: { messages$ } },
            { provide: UnreadCountService, useValue: unread },
            { provide: AuthService, useValue: { user: signal({ id: ANA_ID }) } },
            { provide: ActiveGroup, useValue: { groups: signal(groups) } },
            { provide: MemberDirectory, useValue: directory },
            {
                provide: ExpenseCategories,
                useValue: {
                    byId: (id: string) =>
                        options.categories && id === CATEGORY_ID ? { id, name: "Alimentos" } : undefined,
                },
            },
        ],
    });
    const notices = TestBed.inject(LiveNotices);
    notices.start();
    const toast = TestBed.inject(ToastService);
    const shown = () => toast.toasts().map(({ variant, message }) => ({ variant, message }));
    return { notices, messages$, unread, shown, directory };
}

describe("LiveNotices", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "visibilityState");
        vi.useRealTimers();
    });

    it("el gasto de otra persona avisa con su nombre y el monto, sin hogar con un solo hogar", async () => {
        const { messages$, shown } = setup();
        messages$.next(REAL_MESSAGES.expenseCreated);
        await vi.advanceTimersByTimeAsync(0);
        expect(shown()).toEqual([{ variant: "info", message: "Luis Pérez registró un gasto de $100.00." }]);
    });

    it("con dos o más hogares añade el nombre del hogar", async () => {
        const { messages$, shown } = setup({ households: 2 });
        messages$.next(REAL_MESSAGES.expenseCreated);
        await vi.advanceTimersByTimeAsync(0);
        expect(shown()[0]?.message).toBe("Luis Pérez registró un gasto de $100.00 en Familia Gómez.");
    });

    it("con el pagador desconocido pide sus miembros una vez antes de avisar", async () => {
        const { messages$, shown, directory } = setup({ known: false, ensureName: () => Promise.resolve("Luis") });
        messages$.next(REAL_MESSAGES.expenseCreated);
        expect(shown()).toEqual([]);
        await vi.advanceTimersByTimeAsync(0);
        expect(directory.ensureName).toHaveBeenCalledExactlyOnceWith(GROUP_ID, LUIS_ID);
        expect(shown()[0]?.message).toBe("Luis registró un gasto de $100.00.");
    });

    it("si no se consigue el nombre, avisa con el respaldo", async () => {
        const { messages$, shown } = setup({ known: false });
        messages$.next(REAL_MESSAGES.expenseCreated);
        await vi.advanceTimersByTimeAsync(0);
        expect(shown()[0]?.message).toBe("Miembro ·c3d4 registró un gasto de $100.00.");
    });

    it("no avisa si se detuvo mientras esperaba el nombre", async () => {
        const { notices, messages$, shown } = setup({ known: false });
        messages$.next(REAL_MESSAGES.expenseCreated);
        notices.stop();
        await vi.advanceTimersByTimeAsync(0);
        expect(shown()).toEqual([]);
    });

    it("el gasto cuyo pagador es la propia sesión no avisa", () => {
        const { messages$, shown } = setup();
        messages$.next({
            ...REAL_MESSAGES.expenseCreated,
            data: { ...REAL_MESSAGES.expenseCreated.data, paidBy: ANA_ID },
        });
        expect(shown()).toEqual([]);
    });

    it("un gasto de un hogar que la persona no ve no avisa", () => {
        const { messages$, shown } = setup();
        messages$.next({ ...REAL_MESSAGES.expenseCreated, groupId: OTHER_GROUP_ID });
        expect(shown()).toEqual([]);
    });

    it("presupuesto superado avisa con advertencia, con y sin la categoría cargada", () => {
        const withName = setup({ categories: true });
        withName.messages$.next(REAL_MESSAGES.budgetExceeded);
        expect(withName.shown()).toEqual([
            { variant: "warning", message: "Se superó un presupuesto: llevas $610.00 de $500.00 en Alimentos." },
        ]);
        TestBed.resetTestingModule();
        const withoutName = setup({ categories: false });
        withoutName.messages$.next(REAL_MESSAGES.budgetExceeded);
        expect(withoutName.shown()).toEqual([
            { variant: "warning", message: "Se superó un presupuesto: llevas $610.00 de $500.00." },
        ]);
    });

    it("la mensualidad cargada avisa con sus cifras o sin ellas si vienen nulas", () => {
        const { messages$, shown } = setup();
        messages$.next(REAL_MESSAGES.installmentCharged);
        messages$.next(
            withId(
                {
                    ...REAL_MESSAGES.installmentCharged,
                    data: { ...REAL_MESSAGES.installmentCharged.data, paidInstallments: null, totalInstallments: null },
                },
                "sin-cifras",
            ),
        );
        expect(shown()).toEqual([
            { variant: "info", message: "Se cargó una mensualidad (4 de 6)." },
            { variant: "info", message: "Se cargó una mensualidad." },
        ]);
    });

    it("balance.changed y las otras cuatro mensualidades no avisan", () => {
        const { messages$, shown } = setup();
        messages$.next(REAL_MESSAGES.balanceChanged);
        for (const type of [
            "installmentCreated",
            "installmentPaid",
            "installmentAdvanced",
            "installmentCancelled",
        ] as const) {
            messages$.next(REAL_MESSAGES[type]);
        }
        expect(shown()).toEqual([]);
    });

    it("con la pestaña oculta no avisa ni adelanta el sondeo", () => {
        const { messages$, shown, unread } = setup();
        setVisibility("hidden");
        messages$.next(REAL_MESSAGES.expenseCreated);
        messages$.next(REAL_MESSAGES.budgetExceeded);
        vi.advanceTimersByTime(5000);
        expect(shown()).toEqual([]);
        expect(unread.refresh).not.toHaveBeenCalled();
    });

    it("no repite el mismo texto y respeta el máximo de tres visibles", () => {
        const { messages$, shown } = setup();
        messages$.next(REAL_MESSAGES.expenseCreated);
        messages$.next(withId(REAL_MESSAGES.expenseCreated, "repetido"));
        expect(shown()).toHaveLength(1);
        for (const amount of [1100, 1200, 1300]) {
            messages$.next(
                withId(
                    {
                        ...REAL_MESSAGES.expenseCreated,
                        data: { ...REAL_MESSAGES.expenseCreated.data, amountInCents: amount },
                    },
                    `m-${String(amount)}`,
                ),
            );
        }
        expect(shown()).toHaveLength(3);
    });

    it("balance, gasto y mensualidades adelantan el contador una sola vez, 1 s después", () => {
        const { messages$, unread } = setup();
        messages$.next(REAL_MESSAGES.expenseCreated);
        messages$.next(REAL_MESSAGES.balanceChanged);
        messages$.next(REAL_MESSAGES.installmentPaid);
        vi.advanceTimersByTime(NOTICE_PUSH_DELAY_MS - 1);
        expect(unread.refresh).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(unread.refresh).toHaveBeenCalledTimes(1);
        expect(unread.refresh).toHaveBeenCalledWith({ quiet: true, reason: "push" });
    });

    it("el presupuesto superado no adelanta el contador", () => {
        const { messages$, unread } = setup();
        messages$.next(REAL_MESSAGES.budgetExceeded);
        vi.advanceTimersByTime(5000);
        expect(unread.refresh).not.toHaveBeenCalled();
    });

    it("stop deja de escuchar y cancela el empujón pendiente", () => {
        const { notices, messages$, shown, unread } = setup();
        messages$.next(REAL_MESSAGES.balanceChanged);
        notices.stop();
        vi.advanceTimersByTime(5000);
        messages$.next(REAL_MESSAGES.expenseCreated);
        expect(unread.refresh).not.toHaveBeenCalled();
        expect(shown()).toEqual([]);
        expect(vi.getTimerCount()).toBe(0);
    });
});
