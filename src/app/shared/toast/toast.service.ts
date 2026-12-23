import { Injectable, signal } from "@angular/core";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastAction {
    label: string;
    link: string | readonly unknown[];
}

export interface ToastOptions {
    variant: ToastVariant;
    message: string;
    durationMs?: number;
    action?: ToastAction;
}

export interface Toast {
    readonly id: number;
    readonly variant: ToastVariant;
    readonly message: string;
    readonly durationMs: number;
    readonly closing: boolean;
    readonly action: ToastAction | null;
}

export const MAX_VISIBLE_TOASTS = 3;
export const TOAST_EXIT_MS = 150;

const DEFAULT_DURATION: Record<ToastVariant, number> = {
    success: 5000,
    info: 5000,
    warning: 8000,
    error: 8000,
};

interface Countdown {
    handle: ReturnType<typeof setTimeout> | null;
    remaining: number;
    startedAt: number;
}

@Injectable({ providedIn: "root" })
export class ToastService {
    private readonly visible = signal<Toast[]>([]);
    private queue: Toast[] = [];
    private readonly countdowns = new Map<number, Countdown>();
    private nextId = 1;

    readonly toasts = this.visible.asReadonly();

    show(options: ToastOptions): number {
        const existing = [...this.visible(), ...this.queue].find(
            (toast) => toast.variant === options.variant && toast.message === options.message,
        );
        if (existing) {
            return existing.id;
        }
        const toast: Toast = {
            id: this.nextId++,
            variant: options.variant,
            message: options.message,
            durationMs: options.durationMs ?? DEFAULT_DURATION[options.variant],
            closing: false,
            action: options.action ?? null,
        };
        if (this.visible().length < MAX_VISIBLE_TOASTS) {
            this.display(toast);
        } else {
            this.queue.push(toast);
        }
        return toast.id;
    }

    dismiss(id: number): void {
        const queued = this.queue.findIndex((toast) => toast.id === id);
        if (queued >= 0) {
            this.queue.splice(queued, 1);
            return;
        }
        const current = this.visible().find((toast) => toast.id === id);
        if (!current || current.closing) {
            return;
        }
        this.stop(id);
        this.visible.update((list) => list.map((toast) => (toast.id === id ? { ...toast, closing: true } : toast)));
        setTimeout(() => {
            this.visible.update((list) => list.filter((toast) => toast.id !== id));
            this.promote();
        }, TOAST_EXIT_MS);
    }

    clear(): void {
        for (const id of [...this.countdowns.keys()]) {
            this.stop(id);
        }
        this.queue = [];
        this.visible.set([]);
    }

    pause(id: number): void {
        const countdown = this.countdowns.get(id);
        if (countdown?.handle != null) {
            clearTimeout(countdown.handle);
            countdown.handle = null;
            countdown.remaining = Math.max(0, countdown.remaining - (Date.now() - countdown.startedAt));
        }
    }

    resume(id: number): void {
        const countdown = this.countdowns.get(id);
        if (countdown?.handle === null) {
            this.arm(id, countdown);
        }
    }

    private display(toast: Toast): void {
        this.visible.update((list) => [...list, toast]);
        const countdown: Countdown = { handle: null, remaining: toast.durationMs, startedAt: 0 };
        this.countdowns.set(toast.id, countdown);
        this.arm(toast.id, countdown);
    }

    private arm(id: number, countdown: Countdown): void {
        countdown.startedAt = Date.now();
        countdown.handle = setTimeout(() => {
            this.dismiss(id);
        }, countdown.remaining);
    }

    private stop(id: number): void {
        const countdown = this.countdowns.get(id);
        if (countdown?.handle != null) {
            clearTimeout(countdown.handle);
        }
        this.countdowns.delete(id);
    }

    private promote(): void {
        while (this.visible().length < MAX_VISIBLE_TOASTS && this.queue.length > 0) {
            const next = this.queue.shift();
            if (next) {
                this.display(next);
            }
        }
    }
}
