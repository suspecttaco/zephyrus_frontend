import { computed, signal, type DestroyRef } from "@angular/core";
import type { SupportRequest } from "@app/core/account-support/support-model";
import { toApiError, type ApiError } from "@app/core/api";
import type { WriteFailure } from "@app/core/api/write-outcome";
import { Countdown, waitLabel } from "@app/shared/countdown/countdown";
import { ADMIN_TEXTS } from "../admin-texts";

export type SupportDialogResult =
    | { kind: "sent"; request: SupportRequest }
    | { kind: "forbidden" }
    | { kind: "missing" }
    | { kind: "open" }
    | undefined;

const COUNTDOWN_LIMIT = 24 * 60 * 60;

// La cuenta atrás llega hasta 24 h; un plazo mayor se anuncia fijo y el diálogo se queda sin enviar.
export class SupportThrottle {
    private readonly countdown: Countdown;
    private readonly long = signal<number | null>(null);
    private readonly unknown = signal(false);

    readonly blocked = computed(() => this.long() !== null || this.countdown.active());
    readonly message = computed(() => {
        const texts = ADMIN_TEXTS.supportDialog;
        const long = this.long();
        if (long !== null) {
            return texts.limited(waitLabel(long));
        }
        if (this.countdown.active()) {
            return texts.limited(waitLabel(this.countdown.remaining()));
        }
        return this.unknown() ? texts.limitedUnknown : null;
    });

    constructor(destroyRef: DestroyRef) {
        this.countdown = new Countdown(destroyRef);
    }

    apply(error: ApiError): void {
        const seconds = error.retryAfterSeconds;
        if (seconds === null) {
            this.unknown.set(true);
        } else if (seconds > COUNTDOWN_LIMIT) {
            this.long.set(seconds);
        } else {
            this.countdown.start(seconds);
        }
    }

    clearNotice(): void {
        this.unknown.set(false);
    }
}

// Una red caída o un 5xx puede haber llegado a crear la solicitud.
export function isLostResult(failure: WriteFailure): boolean {
    if (failure.kind === "timeout" || failure.kind === "unavailable") {
        return true;
    }
    if (failure.kind !== "unknown") {
        return false;
    }
    const { status } = toApiError(failure.error);
    return status === 0 || status >= 500;
}
