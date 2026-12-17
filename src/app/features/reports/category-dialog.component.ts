import { DIALOG_DATA, Dialog, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { filter, firstValueFrom } from "rxjs";
import type { ApiError } from "@app/core/api";
import { describeApiError, groupFieldErrors, translateValidationMessage } from "@app/core/api";
import { AlertComponent, ButtonComponent, TextFieldComponent } from "@app/shared";
import type { Category } from "./reports-model";
import type { ReportsOutcome } from "./reports-outcome";
import { REPORTS_MESSAGES, REPORTS_TEXTS } from "./reports-texts";

export interface CategoryDialogData {
    title: string;
    initial: string;
    submit: (name: string) => Promise<ReportsOutcome<Category>>;
}

const EXIT_MS = 200;

@Component({
    selector: "zx-category-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, TextFieldComponent],
    host: {
        class: "block w-[calc(100vw-2rem)] max-w-md bg-surface border border-outline-variant rounded p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface">{{ data.title }}</h2>
            <zx-text-field
                data-autofocus
                [label]="texts.nameLabel"
                autocomplete="off"
                [value]="name()"
                [invalid]="issue() !== null"
                [touched]="attempted() || issue() !== null"
                [errors]="errors()"
                (valueChange)="name.set($event)"
            />
            <div class="grid empty:hidden" aria-live="polite">
                @if (formError(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="category-error">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    data-testid="category-cancel"
                    (click)="finish(false)"
                >
                    {{ reports.cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="category-save"
                    [loading]="sending()"
                    [loadingLabel]="reports.working"
                >
                    {{ texts.save }}
                </button>
            </div>
        </form>
    `,
})
export class CategoryDialogComponent {
    private readonly ref = inject<DialogRef<boolean, CategoryDialogComponent>>(DialogRef);
    protected readonly data = inject<CategoryDialogData>(DIALOG_DATA);

    protected readonly reports = REPORTS_TEXTS;
    protected readonly texts = REPORTS_TEXTS.categories;
    protected readonly titleId = "zx-category-dialog-title";
    protected readonly name = signal(this.data.initial);
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly closing = signal(false);
    protected readonly formError = signal<string | null>(null);
    private readonly serverName = signal<string | null>(null);

    protected readonly issue = (): string | null => {
        const trimmed = this.name().trim();
        if (this.attempted() && trimmed === "") {
            return this.texts.nameRequired;
        }
        if (trimmed.length > 200) {
            return this.texts.nameTooLong;
        }
        return this.serverName();
    };
    protected readonly errors = () => {
        const message = this.issue();
        return message === null ? [] : [{ kind: "name", message }];
    };

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish(false);
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish(false);
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending()) {
            return;
        }
        this.attempted.set(true);
        this.formError.set(null);
        this.serverName.set(null);
        if (this.issue() !== null) {
            return;
        }
        this.sending.set(true);
        try {
            const outcome = await this.data.submit(this.name().trim());
            if (outcome.kind === "ok") {
                await this.finish(true);
                return;
            }
            this.show(outcome);
        } finally {
            this.sending.set(false);
        }
    }

    private show(outcome: Exclude<ReportsOutcome<Category>, { kind: "ok" }>): void {
        switch (outcome.kind) {
            case "conflict":
                this.formError.set(this.texts.duplicate);
                return;
            case "missing":
                this.formError.set(this.texts.gone);
                return;
            case "forbidden":
                this.formError.set(this.texts.noPermission);
                return;
            case "validation":
                this.bind(outcome.error);
                return;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return;
            default:
                this.formError.set(REPORTS_TEXTS.errors.generic);
        }
    }

    private bind(error: ApiError): void {
        for (const [field, messages] of groupFieldErrors(error)) {
            if (field === "name") {
                this.serverName.set(translateValidationMessage("name", messages[0] ?? "", REPORTS_MESSAGES));
                return;
            }
        }
        this.formError.set(describeApiError(error));
    }

    protected async finish(saved: boolean): Promise<void> {
        if (this.closing()) {
            return;
        }
        this.closing.set(true);
        this.ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
        await new Promise((resolve) => setTimeout(resolve, EXIT_MS));
        this.ref.close(saved);
    }
}

@Injectable({ providedIn: "root" })
export class CategoryDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    // Devuelve si se guardó; el diálogo se queda abierto mientras el servidor rechace el nombre.
    async open(data: CategoryDialogData): Promise<boolean> {
        const config = Object.assign(
            new DialogConfig<CategoryDialogData, DialogRef<boolean, CategoryDialogComponent>>(),
            {
                data,
                role: "dialog",
                ariaModal: true,
                ariaLabelledBy: "zx-category-dialog-title",
                autoFocus: "[data-autofocus] input",
                restoreFocus: true,
                hasBackdrop: true,
                backdropClass: "zx-scrim",
                disableClose: true,
                closeOnNavigation: true,
                closeOnDestroy: true,
            },
        );
        const ref = this.dialog.open<boolean, CategoryDialogData, CategoryDialogComponent>(
            CategoryDialogComponent,
            config,
        );
        const sub = this.router.events.subscribe((event) => {
            if (event instanceof NavigationEnd) {
                ref.close(false);
            }
        });
        const result = await firstValueFrom(ref.closed, { defaultValue: false });
        sub.unsubscribe();
        return result === true;
    }
}
