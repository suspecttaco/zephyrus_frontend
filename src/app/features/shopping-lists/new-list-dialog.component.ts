import { DIALOG_DATA, Dialog, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { filter, firstValueFrom } from "rxjs";
import { describeApiError, translateValidationMessage } from "@app/core/api";
import { ActiveGroup } from "@app/core/groups";
import { AlertComponent, ButtonComponent, TextFieldComponent, ToastService } from "@app/shared";
import { validateListName } from "./shopping-model";
import { ShoppingMutations } from "./shopping-mutations.service";
import { SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

export interface NewListDialogData {
    groupId: string;
}

export type NewListResult = "created" | "review" | "closed";

const EXIT_MS = 200;
const TITLE_ID = "zx-new-list-dialog-title";

@Component({
    selector: "zx-new-list-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, TextFieldComponent, LimitNoticeComponent],
    host: {
        class: "block w-[calc(100vw-2rem)] max-w-md bg-surface border border-outline-variant rounded p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface">{{ texts.title }}</h2>
            <zx-text-field
                data-autofocus
                [label]="texts.name"
                autocomplete="off"
                [value]="name()"
                [invalid]="issue() !== null"
                [touched]="attempted() || issue() !== null"
                [errors]="errors()"
                (valueChange)="name.set($event)"
            />
            <p class="m-0 text-body-md text-on-surface-variant" data-testid="immutable-note">{{ texts.immutable }}</p>
            <div class="grid empty:hidden" aria-live="polite">
                @if (formError(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="new-list-error">{{ message }}</zx-alert>
                            @if (unconfirmed()) {
                                <button
                                    type="button"
                                    class="mt-gutter-sm min-h-11 font-label text-label-lg text-primary underline"
                                    data-testid="view-lists"
                                    (click)="finish('review')"
                                >
                                    {{ errors2.viewLists }}
                                </button>
                            }
                        </div>
                    </div>
                }
            </div>
            <zx-limit-notice [usage]="limit" />
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    data-testid="new-list-cancel"
                    (click)="finish('closed')"
                >
                    {{ shopping.cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="new-list-submit"
                    [loading]="sending()"
                    [loadingLabel]="shopping.working"
                    [blocked]="limit.full()"
                    [attr.aria-describedby]="limit.blockedBy()"
                >
                    {{ texts.submit }}
                </button>
            </div>
        </form>
    `,
})
export class NewListDialogComponent {
    private readonly ref = inject<DialogRef<NewListResult, NewListDialogComponent>>(DialogRef);
    private readonly data = inject<NewListDialogData>(DIALOG_DATA);
    private readonly mutations = inject(ShoppingMutations);
    private readonly router = inject(Router);
    private readonly toast = inject(ToastService);
    private readonly active = inject(ActiveGroup);

    protected readonly shopping = SHOPPING_TEXTS;
    protected readonly texts = SHOPPING_TEXTS.newList;
    protected readonly errors2 = SHOPPING_TEXTS.errors;
    protected readonly titleId = TITLE_ID;
    protected readonly name = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly closing = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly unconfirmed = signal(false);
    private readonly serverName = signal<string | null>(null);

    protected readonly issue = (): string | null => {
        const local = this.attempted() || this.name().trim().length > 120 ? validateListName(this.name()) : null;
        return local ?? this.serverName();
    };
    protected readonly errors = () => {
        const message = this.issue();
        return message === null ? [] : [{ kind: "name", message }];
    };

    protected readonly limit = limitUsage({
        resources: ["shopping_lists"],
        groupId: () => this.data.groupId,
        writes: true,
    });

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish("closed");
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish("closed");
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.sending()) {
            return;
        }
        this.sending.set(true);
        this.attempted.set(true);
        this.formError.set(null);
        this.unconfirmed.set(false);
        this.serverName.set(null);
        if (this.issue() !== null) {
            this.sending.set(false);
            return;
        }
        try {
            const outcome = await this.mutations.createList(this.data.groupId, this.name().trim());
            switch (outcome.kind) {
                case "ok":
                    this.mutations.markCreated(outcome.value.id);
                    this.toast.show({ variant: "success", message: this.texts.created });
                    await this.finish("created");
                    void this.router.navigate(["/listas", outcome.value.id]);
                    return;
                case "invalid": {
                    const messages = outcome.fields.get("name");
                    if (messages === undefined) {
                        this.formError.set(describeApiError(outcome.error));
                    } else {
                        this.serverName.set(translateValidationMessage("name", messages[0] ?? "", SHOPPING_MESSAGES));
                    }
                    return;
                }
                case "limited":
                    this.formError.set(describeApiError(outcome.error));
                    return;
                case "forbidden":
                    this.formError.set(this.errors2.createListForbidden);
                    if (this.active.activeId() === this.data.groupId) {
                        this.active.drop(this.data.groupId);
                    }
                    return;
                default:
                    this.formError.set(this.errors2.createListUnconfirmed);
                    this.unconfirmed.set(true);
            }
        } finally {
            this.sending.set(false);
        }
    }

    protected async finish(result: NewListResult): Promise<void> {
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
export class NewListDialogService {
    private readonly dialog = inject(Dialog);

    // El hogar queda fijado al abrir: un cambio de hogar a mitad de vuelo no lo toca.
    async open(groupId: string): Promise<NewListResult> {
        const config = Object.assign(
            new DialogConfig<NewListDialogData, DialogRef<NewListResult, NewListDialogComponent>>(),
            {
                data: { groupId },
                role: "dialog",
                ariaModal: true,
                ariaLabelledBy: TITLE_ID,
                autoFocus: "[data-autofocus] input",
                restoreFocus: true,
                hasBackdrop: true,
                backdropClass: "zx-scrim",
                disableClose: true,
                closeOnNavigation: true,
                closeOnDestroy: true,
            },
        );
        const ref = this.dialog.open<NewListResult, NewListDialogData, NewListDialogComponent>(
            NewListDialogComponent,
            config,
        );
        return firstValueFrom(ref.closed, { defaultValue: "closed" as const }).then((result) => result ?? "closed");
    }
}
