import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { signal } from "@angular/core";
import { ReleaseNotesNotice } from "@app/core/release-notes/release-notes-notice.service";
import { ToastService } from "@app/shared";
import { Subject } from "rxjs";
import { NoticeWatcher } from "./notice-watcher.service";
import { manyNotifications, notification, notificationPage } from "./notifications-fixtures";
import { UnreadCountService, type UnreadRefreshed } from "./unread-count.service";

const URL = "/api/v1/notificaciones";

function setup() {
    const refreshed$ = new Subject<UnreadRefreshed>();
    const noticeOpen = signal(false);
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: UnreadCountService, useValue: { refreshed$ } },
            { provide: ReleaseNotesNotice, useValue: { open: noticeOpen } },
        ],
    });
    const watcher = TestBed.inject(NoticeWatcher);
    watcher.start();
    const http = TestBed.inject(HttpTestingController);
    const toast = TestBed.inject(ToastService);
    const emit = (count: number, previous: number | null) => {
        refreshed$.next({ count, previous, reason: "poll" });
    };
    const shown = () => toast.toasts().map(({ variant, message }) => ({ variant, message }));
    return { watcher, http, emit, shown, noticeOpen };
}

const listRequests = (http: HttpTestingController) => http.match((r) => r.url === URL);

describe("NoticeWatcher", () => {
    it("la primera lectura siembra los ids sin avisar y pide la lista de no leídas", () => {
        const { http, emit, shown } = setup();
        emit(2, null);
        const [request] = listRequests(http);
        expect(request.request.params.get("leida")).toBe("false");
        expect(request.request.params.get("limit")).toBe("10");
        expect(request.request.params.get("page")).toBe("1");
        request.flush(notificationPage(manyNotifications(2)));
        expect(shown()).toEqual([]);
    });

    it("con la primera lectura en cero no pide la lista y el primer aviso posterior sí avisa", () => {
        const { http, emit, shown, watcher } = setup();
        emit(0, null);
        expect(listRequests(http)).toHaveLength(0);
        emit(1, 0);
        const [request] = listRequests(http);
        request.flush(notificationPage([notification("SETTLEMENT_NOTIFIED")]));
        expect(shown()).toEqual([
            { variant: "info", message: "Tienes una liquidación por $300.00 pendiente de pago." },
        ]);
        expect(watcher.newSince()).toBe(1);
    });

    it("solo avisa de lo que no estaba sembrado y no repite un id ya visto", () => {
        const { http, emit, shown } = setup();
        const old = manyNotifications(2);
        emit(2, null);
        listRequests(http)[0]?.flush(notificationPage(old));
        const fresh = notification("HOUSEHOLD_DEBT_CREATED", {
            id: "nuevo-1",
            message: "Luis registró una deuda a tu cargo por $40.00.",
        });
        emit(3, 2);
        listRequests(http)[0]?.flush(notificationPage([fresh, ...old]));
        expect(shown().map((toast) => toast.message)).toEqual(["Luis registró una deuda a tu cargo por $40.00."]);
        emit(4, 3);
        listRequests(http)[0]?.flush(notificationPage([fresh, ...old]));
        expect(shown()).toHaveLength(1);
    });

    it("una cuenta que baja o se queda igual no pide la lista", () => {
        const { http, emit } = setup();
        emit(3, null);
        listRequests(http)[0]?.flush(notificationPage(manyNotifications(3)));
        emit(2, 3);
        emit(2, 2);
        expect(listRequests(http)).toHaveLength(0);
    });

    it("avisa con advertencia en rechazos, anulaciones y disputas y con información en el resto", () => {
        const { http, emit, shown } = setup();
        emit(0, null);
        emit(3, 0);
        listRequests(http)[0]?.flush(
            notificationPage([
                notification("SETTLEMENT_PAYMENT_REJECTED", { id: "a", message: "Pago rechazado uno." }),
                notification("HOUSEHOLD_DEBT_DISPUTED", { id: "b", message: "Disputa dos." }),
                notification("SETTLEMENT_VERIFIED", { id: "c", message: "Verificada tres." }),
            ]),
        );
        expect(shown()).toEqual([
            { variant: "info", message: "Verificada tres." },
            { variant: "warning", message: "Disputa dos." },
            { variant: "warning", message: "Pago rechazado uno." },
        ]);
    });

    it("con más de tres nuevos muestra un solo aviso resumen", () => {
        const { http, emit, shown, watcher } = setup();
        emit(0, null);
        emit(4, 0);
        listRequests(http)[0]?.flush(notificationPage(manyNotifications(4)));
        expect(shown()).toEqual([{ variant: "info", message: "Tienes 4 avisos nuevos." }]);
        expect(watcher.newSince()).toBe(4);
    });

    it("recorta el texto del aviso a 140 caracteres", () => {
        const { http, emit, shown } = setup();
        emit(0, null);
        emit(1, 0);
        listRequests(http)[0]?.flush(
            notificationPage([notification("SETTLEMENT_CREATED", { message: "x".repeat(300) })]),
        );
        expect(shown()[0]?.message).toHaveLength(140);
        expect(shown()[0]?.message.endsWith("…")).toBe(true);
    });

    it("acknowledge pone en cero los avisos nuevos desde la última carga de la bandeja", () => {
        const { http, emit, watcher } = setup();
        emit(0, null);
        emit(2, 0);
        listRequests(http)[0]?.flush(notificationPage(manyNotifications(2)));
        expect(watcher.newSince()).toBe(2);
        watcher.acknowledge();
        expect(watcher.newSince()).toBe(0);
    });

    it("un fallo al pedir la lista es silencioso", () => {
        const { http, emit, shown, watcher } = setup();
        emit(0, null);
        emit(2, 0);
        listRequests(http)[0]?.flush({}, { status: 500, statusText: "x" });
        expect(shown()).toEqual([]);
        expect(watcher.newSince()).toBe(0);
    });

    it("stop deja de escuchar y olvida lo visto", () => {
        const { http, emit, watcher } = setup();
        emit(0, null);
        watcher.stop();
        emit(2, 0);
        expect(listRequests(http)).toHaveLength(0);
    });

    describe("novedades frente al aviso en pantalla (R24)", () => {
        const release = () => notification("RELEASE_NOTE");

        it("la primera respuesta no avisa de la novedad", () => {
            const { http, emit, shown } = setup();
            emit(1, null);
            listRequests(http)[0]?.flush(notificationPage([release()]));
            expect(shown()).toEqual([]);
        });

        it("con el aviso abierto no hay toast de la novedad, pero sí cuenta entre los nuevos", () => {
            const { http, emit, shown, watcher, noticeOpen } = setup();
            emit(0, null);
            noticeOpen.set(true);
            emit(1, 0);
            listRequests(http)[0]?.flush(notificationPage([release()]));
            expect(shown()).toEqual([]);
            expect(watcher.newSince()).toBe(1);
        });

        it("con el aviso cerrado se comporta como cualquier aviso", () => {
            const { http, emit, shown } = setup();
            emit(0, null);
            emit(1, 0);
            listRequests(http)[0]?.flush(notificationPage([release()]));
            expect(shown()).toEqual([{ variant: "info", message: "Hay novedades en la app. Toca para verlas." }]);
        });

        it("los demás tipos no cambian y la novedad no cuenta para el resumen", () => {
            const { http, emit, shown, watcher, noticeOpen } = setup();
            emit(0, null);
            noticeOpen.set(true);
            emit(4, 0);
            listRequests(http)[0]?.flush(notificationPage([release(), ...manyNotifications(3)]));
            expect(shown().map((toast) => toast.message)).toEqual([
                "Aviso de deuda número 3.",
                "Aviso de deuda número 2.",
                "Aviso de deuda número 1.",
            ]);
            expect(watcher.newSince()).toBe(4);
        });
    });
});
