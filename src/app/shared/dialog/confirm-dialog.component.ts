import { DIALOG_DATA, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import { filter } from "rxjs";
import { ButtonComponent } from "../button/button.component";
import { waitForExit } from "../overlay/exit-animation";
import { SHARED_TEXTS } from "../texts";

export interface ConfirmDialogOptions {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    destructive?: boolean;
    icon?: string;
}

export interface ConfirmDialogData extends ConfirmDialogOptions {
    titleId: string;
    messageId: string;
}

@Component({
    selector: "zx-confirm-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    host: {
        class: "block w-[calc(100vw-2rem)] max-w-md bg-surface border border-outline-variant rounded p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <div class="flex items-start gap-gutter-md">
            @if (iconName(); as name) {
                <span
                    class="material-symbols-outlined text-title-lg shrink-0"
                    [class.text-error]="data.destructive"
                    [class.text-primary]="!data.destructive"
                    aria-hidden="true"
                    >{{ name }}</span
                >
            }
            <div class="flex min-w-0 flex-col gap-gutter-xs">
                <h2 [id]="data.titleId" class="font-title text-title-lg text-on-surface">{{ data.title }}</h2>
                <p [id]="data.messageId" class="text-body-md text-on-surface-variant">{{ data.message }}</p>
            </div>
        </div>
        <div class="mt-gutter-lg flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
            <button zxButton type="button" variant="secondary" data-autofocus (click)="finish(false)">
                {{ data.cancelLabel ?? shared.cancel }}
            </button>
            <button
                zxButton
                type="button"
                [variant]="data.destructive ? 'destructive' : 'primary'"
                (click)="finish(true)"
            >
                {{ data.confirmLabel }}
            </button>
        </div>
    `,
})
export class ConfirmDialogComponent {
    protected readonly shared = SHARED_TEXTS;
    private readonly ref = inject<DialogRef<boolean, ConfirmDialogComponent>>(DialogRef);
    protected readonly data = inject<ConfirmDialogData>(DIALOG_DATA);

    protected readonly closing = signal(false);
    protected readonly iconName = signal(this.data.icon ?? (this.data.destructive ? "delete_forever" : null));

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish(false);
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish(false);
        });
    }

    protected async finish(result: boolean): Promise<void> {
        if (this.closing()) {
            return;
        }
        this.closing.set(true);
        this.ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
        await waitForExit(this.ref.overlayRef.overlayElement.querySelector<HTMLElement>("zx-confirm-dialog"));
        this.ref.close(result);
    }
}
