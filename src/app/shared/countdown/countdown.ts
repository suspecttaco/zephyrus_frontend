import type { DestroyRef } from "@angular/core";
import { computed, signal } from "@angular/core";

export const COUNTDOWN_DONE = "Ya puedes intentarlo de nuevo.";

const TICK_MS = 250;
const MAX_SECONDS = 24 * 60 * 60;

export function formatCountdown(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

const HOUR_SECONDS = 3600;
const DAY_SECONDS = 24 * HOUR_SECONDS;

export function waitLabel(seconds: number): string {
    if (seconds < HOUR_SECONDS) {
        return formatCountdown(seconds);
    }
    return seconds < 2 * DAY_SECONDS
        ? `${String(Math.ceil(seconds / HOUR_SECONDS))} h`
        : `${String(Math.ceil(seconds / DAY_SECONDS))} días`;
}

export class Countdown {
    private readonly secondsLeft = signal(0);
    private readonly announcementState = signal("");
    private endsAt = 0;
    private interval: ReturnType<typeof setInterval> | null = null;

    readonly remaining = this.secondsLeft.asReadonly();
    readonly active = computed(() => this.secondsLeft() > 0);
    readonly clock = computed(() => formatCountdown(this.secondsLeft()));
    readonly announcement = this.announcementState.asReadonly();

    constructor(destroyRef: DestroyRef) {
        destroyRef.onDestroy(() => {
            this.stop();
        });
    }

    start(seconds: number): void {
        const total = Math.min(MAX_SECONDS, Math.max(1, Math.ceil(seconds)));
        this.stop();
        this.endsAt = Date.now() + total * 1000;
        this.secondsLeft.set(total);
        this.announcementState.set(`Vuelve a intentarlo en ${formatCountdown(total)}.`);
        this.interval = setInterval(() => {
            this.tick();
        }, TICK_MS);
    }

    cancel(): void {
        if (this.interval === null && this.secondsLeft() === 0) {
            return;
        }
        this.stop();
        this.secondsLeft.set(0);
        this.announcementState.set("");
    }

    private tick(): void {
        const left = Math.max(0, Math.ceil((this.endsAt - Date.now()) / 1000));
        this.secondsLeft.set(left);
        if (left === 0) {
            this.stop();
            this.announcementState.set(COUNTDOWN_DONE);
        }
    }

    private stop(): void {
        if (this.interval !== null) {
            clearInterval(this.interval);
            this.interval = null;
        }
    }
}
