import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { disabled, form, FormField, submit, validate } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { isUuid } from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    leavePane,
    ModalFrameComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { PeopleApi } from "./people-api.service";
import {
    buildContactBody,
    buildContactPatch,
    contactToForm,
    validateContactForm,
    type Contact,
    type ContactFormValue,
} from "./people-model";
import { PeopleMutations, type ContactOutcome } from "./people-mutations.service";
import { PEOPLE_MESSAGES, PEOPLE_TEXTS } from "./people-texts";
import { PersonActionsComponent } from "./person-actions.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

type DialogState = "missing" | "load-error" | "loading" | "archived" | "form";

@Component({
    selector: "zx-contact-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        PersonActionsComponent,
        SkeletonComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame
            [compactLabels]="true"
            [session]="session"
            [title]="title()"
            [subtitle]="editing ? undefined : texts.addSubtitle"
        >
            @switch (state()) {
                @case ("missing") {
                    <zx-error-state
                        icon="search_off"
                        [title]="detailTexts.notFoundTitle"
                        [message]="detailTexts.notFoundMessage"
                        [retryable]="false"
                    >
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </zx-error-state>
                }
                @case ("load-error") {
                    <zx-error-state [error]="loadError()" (retry)="load()" />
                }
                @case ("loading") {
                    <zx-skeleton kind="card" [rows]="3" />
                }
                @case ("archived") {
                    <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="archived-block">
                        <zx-alert variant="warning" icon="inventory_2">{{ texts.archivedNoEdit }}</zx-alert>
                        @if (contact(); as archived) {
                            <div class="flex">
                                <zx-person-actions [contact]="archived" [restoreOnly]="true" (acted)="load()" />
                            </div>
                        }
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ texts.cancel }}
                        </button>
                    </div>
                }
                @default {
                    <form
                        [id]="formId"
                        class="zx-content-in flex flex-col gap-gutter-md"
                        novalidate
                        (submit)="onSubmit($event)"
                    >
                        <div class="grid empty:hidden" data-testid="form-error-panel" aria-live="polite">
                            @if (formError(); as message) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-alert variant="error">{{ message }}</zx-alert>
                                    </div>
                                </div>
                            }
                        </div>
                        <div class="grid empty:hidden" data-testid="unknown-panel" aria-live="polite">
                            @if (unknownResult()) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-alert variant="warning" icon="help">{{ texts.unknownResult }}</zx-alert>
                                    </div>
                                </div>
                            }
                        </div>
                        <zx-text-field
                            [label]="texts.nameLabel"
                            [placeholder]="texts.namePlaceholder"
                            autocomplete="off"
                            data-autofocus
                            [formField]="personForm.name"
                        />
                        <zx-text-field
                            type="email"
                            [label]="texts.emailLabel"
                            [placeholder]="texts.emailPlaceholder"
                            [hint]="emailLocked() ? texts.emailLocked : texts.emailNote"
                            autocomplete="off"
                            [formField]="personForm.email"
                        />
                        <div class="grid empty:hidden" aria-live="polite">
                            @if (editing && !changed()) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <p
                                            class="m-0 font-label text-label-md text-on-surface-variant"
                                            data-testid="no-changes"
                                        >
                                            {{ texts.noChanges }}
                                        </p>
                                    </div>
                                </div>
                            }
                        </div>
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        data-testid="cancel"
                        [class]="secondaryClasses"
                        (click)="session.requestClose()"
                    >
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="personForm().submitting()"
                        [loadingLabel]="texts.saving"
                        [blocked]="(editing && !changed()) || limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ texts.save }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class ContactFormDialogComponent {
    private readonly api = inject(PeopleApi);
    private readonly mutations = inject(PeopleMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private finished = false;
    private sending = false;
    private initial: string | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly personId = this.session.params.get("id");
    protected readonly texts = PEOPLE_TEXTS.person;
    protected readonly detailTexts = PEOPLE_TEXTS.detail;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly formId = "zx-contact-form";
    protected readonly editing = this.personId !== null;
    // Abierto desde el diálogo de deuda: al guardar se vuelve a él con el contacto elegido.
    private readonly backToDebt = this.session.params.get("volver") === "deuda";
    protected readonly contact = signal<Contact | null>(null);
    protected readonly openDebts = signal<number | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly notFound = signal(this.personId !== null && !isUuid(this.personId));
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly title = computed(() => (this.editing ? this.texts.editTitle : this.texts.addTitle));
    protected readonly emailLocked = computed(() => (this.openDebts() ?? 0) > 0);
    protected readonly state = computed<DialogState>(() => {
        if (this.notFound()) {
            return "missing";
        }
        if (this.loadError() !== null) {
            return "load-error";
        }
        if (this.editing && this.contact() === null) {
            return "loading";
        }
        return this.contact()?.archived === true ? "archived" : "form";
    });

    private readonly model = signal<ContactFormValue>({ name: "", email: "" });
    protected readonly changed = computed(() => {
        const original = this.contact();
        return original === null || buildContactPatch(original, this.model()) !== null;
    });

    protected readonly personForm = form(this.model, (path) => {
        disabled(path.email, { when: () => this.emailLocked() });
        validate(path.name, ({ value }) => {
            const message = validateContactForm({ name: value(), email: "" }).name;
            return message === undefined ? undefined : { kind: "name", message };
        });
        validate(path.email, ({ value }) => {
            const message = validateContactForm({ name: "x", email: value() }).email;
            return message === undefined ? undefined : { kind: "email", message };
        });
    });

    protected readonly limit = limitUsage({
        resources: ["contacts_total", "contacts_active"],
        enabled: () => !this.editing,
        writes: true,
    });

    constructor() {
        if (this.editing && !this.notFound()) {
            this.load();
        } else if (!this.editing) {
            this.initial = JSON.stringify(this.model());
        }
        let focused = false;
        effect(() => {
            if (this.state() === "form" && this.editing && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        this.personForm.name().focusBoundControl();
                    },
                    { injector: this.injector },
                );
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && this.initial !== null && JSON.stringify(this.model()) !== this.initial;
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected load(): void {
        const id = this.personId;
        if (id === null) {
            return;
        }
        const attempt = ++this.attempt;
        this.loadError.set(null);
        void (async () => {
            try {
                const [loaded, open] = await Promise.all([
                    firstValueFrom(this.api.contact(id)),
                    firstValueFrom(this.api.debts({ estado: "ACTIVE", contactId: id, page: 1, limit: 1 })).then(
                        (page) => page.total,
                        () => null,
                    ),
                ]);
                if (attempt !== this.attempt) {
                    return;
                }
                this.contact.set(loaded);
                this.openDebts.set(open);
                this.model.set(contactToForm(loaded));
                this.initial = JSON.stringify(this.model());
            } catch (error) {
                if (attempt !== this.attempt) {
                    return;
                }
                if (error instanceof ApiError && error.status === 404) {
                    this.notFound.set(true);
                } else {
                    this.loadError.set(error);
                }
            }
        })();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.sending || this.finished) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.sending = true;
        try {
            const succeeded = await submit(this.personForm, {
                action: () => this.send(),
                onInvalid: () => {
                    this.personForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
                },
            });
            if (!succeeded) {
                this.personForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
            }
        } finally {
            this.sending = false;
        }
    }

    private async send() {
        const original = this.contact();
        if (this.editing && original !== null) {
            const patch = buildContactPatch(original, this.model());
            return patch === null ? undefined : this.handle(await this.mutations.updateContact(original.id, patch));
        }
        return this.handle(await this.mutations.createContact(buildContactBody(this.model())));
    }

    private async handle(outcome: ContactOutcome) {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.editing ? this.texts.saved : this.texts.created });
                this.finished = true;
                await this.session.complete({ type: "contact-saved", id: outcome.contact.id });
                if (this.backToDebt && !this.editing) {
                    await this.router.navigate(
                        [{ outlets: { modal: ["deuda-personal", "nueva", { persona: outcome.contact.id }] } }],
                        { queryParamsHandling: "preserve" },
                    );
                }
                return undefined;
            case "invalid": {
                const bound = bindServerErrors(outcome.error, this.personForm, PEOPLE_MESSAGES);
                if (bound.unbound.length > 0) {
                    this.formError.set(this.texts.reviewData);
                }
                return bound.errors;
            }
            case "forbidden":
                this.formError.set(PEOPLE_TEXTS.forbidden);
                return undefined;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                this.finished = true;
                await this.session.requestClose();
                return undefined;
            case "conflict":
                this.formError.set(this.editing ? this.texts.conflictEdit : this.texts.conflictCreate);
                if (this.editing) {
                    this.load();
                }
                return undefined;
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
        }
    }
}
