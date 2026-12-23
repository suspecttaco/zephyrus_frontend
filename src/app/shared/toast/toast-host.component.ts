import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { ToastService, type ToastVariant } from "./toast.service";
import { SHARED_TEXTS } from "../texts";

const ICONS: Record<ToastVariant, string> = {
    success: "check_circle",
    error: "error",
    warning: "warning",
    info: "info",
};

const STYLES: Record<ToastVariant, string> = {
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
    warning: "bg-warning-container text-on-warning-container border border-outline-variant",
    info: "bg-surface-container-low text-on-surface border border-outline-variant",
};

@Component({
    selector: "zx-toast-host",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    template: `
        <section
            [attr.aria-label]="shared.toastRegion"
            class="pointer-events-none fixed z-[1100] flex flex-col gap-gutter-sm left-1/2 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 lg:left-auto lg:right-gutter-lg lg:bottom-gutter-lg lg:translate-x-0"
            style="bottom: calc(0.75rem + var(--zx-bottom-bar, 0px) + env(safe-area-inset-bottom))"
        >
            @for (toast of toasts.toasts(); track toast.id) {
                <div
                    class="pointer-events-auto flex items-center gap-gutter-sm rounded p-gutter-sm pl-gutter-md shadow-lg"
                    [class]="styles[toast.variant]"
                    [class.zx-toast-in]="!toast.closing"
                    [class.zx-toast-out]="toast.closing"
                    [attr.role]="toast.variant === 'error' ? 'alert' : 'status'"
                    (mouseenter)="toasts.pause(toast.id)"
                    (mouseleave)="toasts.resume(toast.id)"
                    (focusin)="toasts.pause(toast.id)"
                    (focusout)="toasts.resume(toast.id)"
                >
                    <span
                        class="material-symbols-outlined text-title-lg shrink-0"
                        [class.text-primary]="toast.variant === 'info'"
                        aria-hidden="true"
                        >{{ icons[toast.variant] }}</span
                    >
                    <p class="font-label text-label-lg min-w-0 flex-1">{{ toast.message }}</p>
                    @if (toast.action; as action) {
                        <a
                            class="inline-flex min-h-11 shrink-0 items-center rounded px-gutter-sm font-label text-label-lg underline hover:bg-surface-container-low/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [routerLink]="action.link"
                            data-testid="toast-action"
                            (click)="toasts.dismiss(toast.id)"
                            >{{ action.label }}</a
                        >
                    }
                    <button
                        type="button"
                        class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-surface-container-low/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change"
                        [attr.aria-label]="shared.toastClose"
                        (click)="toasts.dismiss(toast.id)"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
                    </button>
                </div>
            }
        </section>
    `,
})
export class ToastHostComponent {
    protected readonly shared = SHARED_TEXTS;
    protected readonly toasts = inject(ToastService);
    protected readonly icons = ICONS;
    protected readonly styles = STYLES;
}
