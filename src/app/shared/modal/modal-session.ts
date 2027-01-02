import { signal } from "@angular/core";
import type { ParamMap } from "@angular/router";
import type { ModalEvent } from "./modal-outcome.service";

export type ModalSize = "md" | "lg" | "xl" | "2xl" | "3xl";

export interface ModalHost {
    requestClose(): Promise<void>;
    complete(event?: ModalEvent): Promise<void>;
}

export interface ModalData {
    session: ModalSession;
}

// Lo que el formulario del modal sabe de su entorno: parámetros de la ruta auxiliar, estado de cierre y salidas.
export class ModalSession {
    readonly closing = signal(false);
    readonly mobile = signal(false);
    // La pregunta de descarte en curso o ya contestada: `true` si la persona decidió salir.
    leaveDecision: Promise<boolean> | null = null;

    constructor(
        readonly params: ParamMap,
        readonly size: ModalSize,
        readonly titleId: string,
        readonly descriptionId: string,
        private readonly host: ModalHost,
    ) {}

    requestClose(): Promise<void> {
        return this.host.requestClose();
    }

    complete(event?: ModalEvent): Promise<void> {
        return this.host.complete(event);
    }
}
