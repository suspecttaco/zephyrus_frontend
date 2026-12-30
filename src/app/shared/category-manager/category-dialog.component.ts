import { DIALOG_DATA, Dialog, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import type { ApiError } from "@app/core/api";
import { describeApiError, groupFieldErrors, translateValidationMessage } from "@app/core/api";
import type { Category } from "@app/core/categories";
import { filter, firstValueFrom } from "rxjs";
import { AlertComponent } from "../alert/alert.component";
import { ButtonComponent } from "../button/button.component";
import { TextFieldComponent } from "../form-field/text-field.component";
import type { CategoryOutcome } from "./category-mutations.service";
import { CATEGORY_MESSAGES, CATEGORY_NAME_LIMIT, CATEGORY_TEXTS } from "./category-texts";

export type CategoryDialogResult = "saved" | "restored" | null;

export interface CategoryDialogData {
    title: string;
    initial: string;
    submit: (name: string) => Promise<CategoryOutcome<Category>>;
    restore: (categoryId: string) => Promise<CategoryOutcome<Category>>;
    nameOf: (categoryId: string) => string | null;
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
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface [overflow-wrap:anywhere]">
                {{ data.title }}
            </h2>
            <zx-text-field
                data-autofocus
                [label]="texts.nameLabel"
                autocomplete="off"
                [value]="name()"
                [invalid]="issue() !== null"
                [touched]="attempted() || issue() !== null"
                [errors]="errors()"
                (valueChange)="onName($event)"
            />
            <div class="grid empty:hidden" aria-live="polite">
                @if (archived(); as found) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                class="w-full [overflow-wrap:anywhere]"
                                data-testid="category-restore"
                                [loading]="restoring()"
                                [loadingLabel]="texts.working"
                                (click)="restore(found.id)"
                            >
                                {{ texts.restoreNamed(found.name) }}
                            </button>
                        </div>
                    </div>
                }
            </div>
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
                <button zxButton type="button" variant="secondary" data-testid="category-cancel" (click)="finish(null)">
                    {{ texts.cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="category-save"
                    [loading]="sending()"
                    [loadingLabel]="texts.working"
                >
                    {{ texts.save }}
                </button>
            </div>
        </form>
    `,
})
export class CategoryDialogComponent {
    private readonly ref = inject<DialogRef<CategoryDialogResult, CategoryDialogComponent>>(DialogRef);
    protected readonly data = inject<CategoryDialogData>(DIALOG_DATA);

    protected readonly texts = CATEGORY_TEXTS;
    protected readonly titleId = "zx-category-dialog-title";
    protected readonly name = signal(this.data.initial);
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly restoring = signal(false);
    protected readonly closing = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly archived = signal<{ id: string; name: string } | null>(null);
    private readonly serverName = signal<string | null>(null);

    protected readonly issue = (): string | null => {
        const trimmed = this.name().trim();
        if (this.attempted() && trimmed === "") {
            return this.texts.nameRequired;
        }
        // Un nombre antiguo más largo no se marca hasta que se toca o se guarda.
        if (trimmed.length > CATEGORY_NAME_LIMIT && (this.attempted() || this.name() !== this.data.initial)) {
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
            void this.finish(null);
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish(null);
        });
    }

    protected onName(value: string): void {
        this.name.set(value);
        this.serverName.set(null);
        this.archived.set(null);
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending() || this.restoring()) {
            return;
        }
        this.attempted.set(true);
        this.formError.set(null);
        this.serverName.set(null);
        this.archived.set(null);
        if (this.issue() !== null) {
            return;
        }
        this.sending.set(true);
        try {
            const sent = this.name().trim();
            const outcome = await this.data.submit(sent);
            if (outcome.kind === "ok") {
                await this.finish("saved");
                return;
            }
            this.show(outcome, sent);
        } finally {
            this.sending.set(false);
        }
    }

    protected async restore(categoryId: string): Promise<void> {
        if (this.sending() || this.restoring()) {
            return;
        }
        this.formError.set(null);
        this.restoring.set(true);
        try {
            const outcome = await this.data.restore(categoryId);
            if (outcome.kind === "ok") {
                await this.finish("restored");
                return;
            }
            this.show(outcome, this.name().trim());
        } finally {
            this.restoring.set(false);
        }
    }

    private show(outcome: Exclude<CategoryOutcome<Category>, { kind: "ok" }>, sent: string): void {
        switch (outcome.kind) {
            case "name_taken":
                this.serverName.set(this.texts.nameTaken);
                return;
            case "name_archived":
                this.serverName.set(this.texts.nameArchived);
                this.archived.set({
                    id: outcome.categoryId,
                    name: this.data.nameOf(outcome.categoryId) ?? sent,
                });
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
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return;
            default:
                this.formError.set(this.texts.failed);
        }
    }

    private bind(error: ApiError): void {
        for (const [field, messages] of groupFieldErrors(error)) {
            if (field === "name") {
                this.serverName.set(translateValidationMessage("name", messages[0] ?? "", CATEGORY_MESSAGES));
                return;
            }
        }
        this.formError.set(describeApiError(error));
    }

    protected async finish(result: CategoryDialogResult): Promise<void> {
        if (this.closing()) {
            return;
        }
        this.closing.set(true);
        this.ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
        await new Promise((resolve) => setTimeout(resolve, EXIT_MS));
        this.ref.close(result);
    }
}

@Injectable({ providedIn: "root" })
export class CategoryDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    // El diálogo se queda abierto mientras el servidor rechace el nombre.
    async open(data: CategoryDialogData): Promise<CategoryDialogResult> {
        const config = Object.assign(
            new DialogConfig<CategoryDialogData, DialogRef<CategoryDialogResult, CategoryDialogComponent>>(),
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
        const ref = this.dialog.open<CategoryDialogResult, CategoryDialogData, CategoryDialogComponent>(
            CategoryDialogComponent,
            config,
        );
        const sub = this.router.events.subscribe((event) => {
            if (event instanceof NavigationEnd) {
                ref.close(null);
            }
        });
        const result = await firstValueFrom(ref.closed, { defaultValue: null });
        sub.unsubscribe();
        return result ?? null;
    }
}
