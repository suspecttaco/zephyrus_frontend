import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, Injector, signal } from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError, ERROR_MESSAGES } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { canManage, GroupsApi, isUuid, roleOf, type Group } from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    ModalFrameComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextareaFieldComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupMutations, type GroupOutcome } from "./groups-mutations.service";
import {
    buildCreateBody,
    buildUpdateBody,
    EMPTY_FORM,
    isPristine,
    toFormValue,
    type GroupFormValue,
} from "./groups-model";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-group-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        SkeletonComponent,
        TextareaFieldComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title()" [subtitle]="subtitle()">
            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (forbidden()) {
                <zx-error-state
                    icon="lock"
                    [title]="texts.noAccessTitle"
                    [message]="texts.onlyAdminEdit"
                    [retryable]="false"
                >
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (!ready()) {
                <zx-skeleton kind="card" [rows]="3" />
            } @else {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-md"
                    novalidate
                    (submit)="onSubmit($event)"
                >
                    <div class="grid empty:hidden" data-testid="form-error-panel">
                        @if (formError(); as message) {
                            <zx-alert variant="error">{{ message }}</zx-alert>
                        }
                    </div>
                    <zx-text-field
                        [label]="texts.name"
                        [hint]="texts.nameHint"
                        [placeholder]="texts.namePlaceholder"
                        [maxlength]="200"
                        autocomplete="off"
                        data-autofocus
                        [formField]="groupForm.name"
                    />
                    <zx-textarea-field
                        [label]="texts.description"
                        [hint]="texts.descriptionHint"
                        [placeholder]="texts.descriptionPlaceholder"
                        [rows]="3"
                        [maxlength]="1000"
                        [formField]="groupForm.description"
                    />
                    <zx-limit-notice [usage]="limit" />
                </form>
            }
            @if (ready() && !forbidden() && !missing()) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        [attr.form]="formId"
                        [loading]="groupForm().submitting()"
                        [loadingLabel]="isEdit ? texts.saving : texts.creating"
                        [blocked]="limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ isEdit ? texts.save : texts.create }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class GroupFormDialogComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly mutations = inject(GroupMutations);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly groupId = this.session.params.get("id");
    private readonly original = signal<Group | null>(null);
    private attempt = 0;
    private finished = false;

    protected readonly texts = GROUP_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly formId = "zx-group-form";
    protected readonly isEdit = this.groupId !== null;
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(this.isEdit && !isUuid(this.groupId));
    protected readonly forbidden = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly ready = computed(() => !this.isEdit || this.original() !== null);
    protected readonly title = computed(() => (this.isEdit ? GROUP_TEXTS.formEditTitle : GROUP_TEXTS.formCreateTitle));
    protected readonly subtitle = computed(() => {
        if (!this.isEdit) {
            return GROUP_TEXTS.formCreateSubtitle;
        }
        const original = this.original();
        return original === null ? undefined : GROUP_TEXTS.formEditSubtitle(original.name);
    });

    private readonly model = signal<GroupFormValue>({ ...EMPTY_FORM });
    protected readonly groupForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? { kind: "required", message: GROUP_TEXTS.nameRequired } : undefined,
        );
    });
    protected readonly dirty = computed(() => {
        const original = this.original();
        if (this.forbidden()) {
            return false;
        }
        return original ? buildUpdateBody(original, this.model()) !== null : !isPristine(this.model());
    });

    protected readonly limit = limitUsage({
        resources: ["households"],
        enabled: () => !this.isEdit,
        writes: true,
    });

    constructor() {
        if (this.isEdit && !this.missing()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected load(): void {
        void this.loadGroup(this.groupId ?? "");
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.finished) {
            return;
        }
        this.formError.set(null);
        const original = this.original();
        if (original && buildUpdateBody(original, this.model()) === null && this.model().name.trim() !== "") {
            this.formError.set(GROUP_TEXTS.noChanges);
            return;
        }
        const succeeded = await submit(this.groupForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.groupForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.groupForm);
        }
    }

    private async loadGroup(id: string): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        try {
            const [group, members] = await Promise.all([
                firstValueFrom(this.api.get(id)),
                firstValueFrom(this.api.members(id)),
            ]);
            if (current !== this.attempt) {
                return;
            }
            if (!canManage(this.auth.role(), roleOf(members.data, this.auth.user()?.id ?? null))) {
                this.forbidden.set(true);
                this.original.set(group);
                return;
            }
            this.model.set(toFormValue(group));
            this.original.set(group);
            afterNextRender(
                () => {
                    this.groupForm.name().focusBoundControl();
                },
                { injector: this.injector },
            );
        } catch (error) {
            if (current !== this.attempt) {
                return;
            }
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.missing.set(true);
            } else {
                this.loadError.set(error);
            }
        }
    }

    private async send() {
        const original = this.original();
        if (original) {
            const body = buildUpdateBody(original, this.model());
            if (body === null) {
                return undefined;
            }
            const outcome = await this.mutations.update(original.id, body);
            if (outcome.kind === "ok") {
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.updated });
                this.finished = true;
                await this.session.complete({ type: "group-saved", id: original.id });
                return undefined;
            }
            return this.fail(outcome);
        }
        const outcome = await this.mutations.create(buildCreateBody(this.model()));
        if (outcome.kind === "ok") {
            this.toasts.show({ variant: "success", message: GROUP_TEXTS.created });
            this.finished = true;
            await this.session.complete({ type: "group-saved", id: outcome.value.id });
            return undefined;
        }
        return this.fail(outcome);
    }

    private fail(outcome: GroupOutcome<Group>) {
        switch (outcome.kind) {
            case "invalid": {
                const bound = bindServerErrors(outcome.error, this.groupForm, GROUP_MESSAGES);
                if (bound.unbound.length > 0) {
                    this.formError.set(describeApiError(outcome.error));
                }
                return bound.errors;
            }
            case "not_found":
                this.missing.set(true);
                return undefined;
            case "limited":
            case "error":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.formError.set(ERROR_MESSAGES.forbidden);
                return undefined;
        }
    }
}
