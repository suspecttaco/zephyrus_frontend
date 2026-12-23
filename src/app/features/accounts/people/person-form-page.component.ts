import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { disabled, form, FormField, submit, validate } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { isUuid } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    bindServerErrors,
    CardDirective,
    ErrorStateComponent,
    leavePane,
    PageHeaderComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type HasUnsavedChanges,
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

@Component({
    selector: "zx-person-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        FormField,
        PageHeaderComponent,
        PersonActionsComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="editing ? undefined : texts.addSubtitle" />

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="detailTexts.notFoundTitle"
                [message]="detailTexts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/contactos">{{ detailTexts.goToPeople }}</a>
            </zx-error-state>
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (editing && contact() === null) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (contact()?.archived) {
            <section zxCard class="zx-content-in flex flex-col gap-gutter-md" data-testid="archived-block">
                <zx-alert variant="warning" icon="inventory_2">{{ texts.archivedNoEdit }}</zx-alert>
                @if (contact(); as archived) {
                    <zx-person-actions [contact]="archived" [restoreOnly]="true" (acted)="load()" />
                }
                <a [class]="secondaryClasses" routerLink="/contactos">{{ texts.cancel }}</a>
            </section>
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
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
                <zx-text-field [label]="texts.nameLabel" autocomplete="off" [formField]="personForm.name" />
                <zx-text-field
                    type="email"
                    [label]="texts.emailLabel"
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
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelLink()" data-testid="cancel">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="personForm().submitting()"
                        [loadingLabel]="texts.saving"
                        [blocked]="editing && !changed()"
                    >
                        {{ texts.save }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class PersonFormPageComponent implements HasUnsavedChanges {
    private readonly api = inject(PeopleApi);
    private readonly mutations = inject(PeopleMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly route = inject(ActivatedRoute);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly personId = this.route.snapshot.paramMap.get("id");
    private attempt = 0;
    private leaving = false;
    private sending = false;
    private initial: string | null = null;

    protected readonly texts = PEOPLE_TEXTS.person;
    protected readonly detailTexts = PEOPLE_TEXTS.detail;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly editing = this.personId !== null;
    protected readonly contact = signal<Contact | null>(null);
    protected readonly openDebts = signal<number | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly notFound = signal(this.personId !== null && !isUuid(this.personId));
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly missing = computed(() => this.notFound());
    protected readonly title = computed(() => (this.editing ? this.texts.editTitle : this.texts.addTitle));
    protected readonly emailLocked = computed(() => (this.openDebts() ?? 0) > 0);
    protected readonly backToDebt = this.query().get("volver") === "deuda";
    protected readonly cancelLink = computed(() =>
        this.backToDebt
            ? "/contactos/deudas/nueva"
            : this.personId !== null
              ? `/contactos/${this.personId}`
              : "/contactos",
    );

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

    constructor() {
        if (this.editing && !this.notFound()) {
            this.load();
        } else if (!this.editing) {
            this.initial = JSON.stringify(this.model());
        }
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && JSON.stringify(this.model()) !== this.initial;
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
        if (this.sending) {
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
            // Tras el éxito se mantiene cerrado hasta que la navegación termine de salir de la página.
            if (!this.leaving) {
                this.sending = false;
            }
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

    private handle(outcome: ContactOutcome) {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.editing ? this.texts.saved : this.texts.created });
                this.leaving = true;
                void this.navigateAfter(outcome.contact.id);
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
                this.leaving = true;
                void this.router.navigate(["/contactos"], { replaceUrl: true });
                return undefined;
            case "conflict":
                this.formError.set(this.editing ? this.texts.conflictEdit : this.texts.conflictCreate);
                if (this.editing) {
                    this.load();
                }
                return undefined;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
        }
    }

    private navigateAfter(id: string): Promise<boolean> {
        return this.backToDebt && !this.editing
            ? this.router.navigate(["/contactos/deudas/nueva"], { queryParams: { persona: id }, replaceUrl: true })
            : this.router.navigate(["/contactos", id], { replaceUrl: true });
    }
}
