import { signal } from "@angular/core";
import { Subject } from "rxjs";
import type { RealtimeMessage, RealtimeStatus } from "./realtime-model";

// Doble del canal para las pruebas de pantallas: se sustituye con TestBed.overrideProvider(RealtimeClient, ...).
export function fakeRealtime(status: RealtimeStatus = "live") {
    const messages$ = new Subject<RealtimeMessage>();
    const resynced$ = new Subject<void>();
    const current = signal<RealtimeStatus>(status);
    return {
        client: { status: current.asReadonly(), messages$, resynced$ },
        status: current,
        emit: (message: RealtimeMessage) => {
            messages$.next(message);
        },
        resync: () => {
            resynced$.next();
        },
    };
}
