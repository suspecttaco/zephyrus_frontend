import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError, ERROR_MESSAGES } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { canManage, GroupsApi, isUuid, roleOf, type Group } from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupMutations } from "./groups-mutations.service";
import {
    buildCreateBody,
    buildUpdateBody,
    EMPTY_FORM,
    isPristine,
    toFormValue,
    type GroupFormValue,
} from "./groups-model";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-group-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        FormField,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-2xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="isEdit ? undefined : texts.formCreateSubtitle" />

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.backToList }}</a>
            </zx-error-state>
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                @if (formError(); as message) {
                    <zx-alert variant="error">{{ message }}</zx-alert>
                }
                <zx-text-field
                    [label]="texts.name"
                    [hint]="texts.nameHint"
                    autocomplete="off"
                    [formField]="groupForm.name"
                />
                <zx-text-field
                    [label]="texts.description"
                    [hint]="texts.descriptionHint"
                    autocomplete="off"
                    [formField]="groupForm.description"
                />
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelUrl()">{{ texts.cancel }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="groupForm().submitting()"
                        [loadingLabel]="isEdit ? texts.saving : texts.creating"
                    >
                        {{ isEdit ? texts.save : texts.create }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class GroupFormPageComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly mutations = inject(GroupMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly snapshot = inject(ActivatedRoute).snapshot;
    private readonly groupId = this.snapshot.paramMap.get("id");
    private readonly original = signal<Group | null>(null);
    private attempt = 0;
    private leaving = false;

    protected readonly texts = GROUP_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly isEdit = this.snapshot.data["mode"] === "edit";
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(this.isEdit && !isUuid(this.groupId));
    protected readonly formError = signal<string | null>(null);
    protected readonly ready = computed(() => !this.isEdit || this.original() !== null);
    protected readonly title = computed(() => (this.isEdit ? GROUP_TEXTS.formEditTitle : GROUP_TEXTS.formCreateTitle));
    protected readonly cancelUrl = computed(() => (this.isEdit ? ["/grupo", this.groupId] : ["/grupo"]));

    private readonly model = signal<GroupFormValue>({ ...EMPTY_FORM });
    protected readonly groupForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? { kind: "required", message: GROUP_TEXTS.nameRequired } : undefined,
        );
    });
    protected readonly dirty = computed(() => {
        const original = this.original();
        return original ? buildUpdateBody(original, this.model()) !== null : !isPristine(this.model());
    });

    constructor() {
        if (this.isEdit && !this.missing()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.dirty();
    }

    protected load(): void {
        void this.loadGroup(this.groupId ?? "");
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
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
                this.toasts.show({ variant: "warning", message: GROUP_TEXTS.onlyAdminEdit });
                this.leaving = true;
                void this.router.navigate(["/grupo", id], { replaceUrl: true });
                return;
            }
            this.model.set(toFormValue(group));
            this.original.set(group);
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
                this.leave(["/grupo", original.id]);
                return undefined;
            }
            return this.fail(outcome);
        }
        const outcome = await this.mutations.create(buildCreateBody(this.model()));
        if (outcome.kind === "ok") {
            this.toasts.show({ variant: "success", message: GROUP_TEXTS.created });
            this.leave(["/grupo", outcome.value.id]);
            return undefined;
        }
        return this.fail(outcome);
    }

    private fail(outcome: Awaited<ReturnType<GroupMutations["create"]>>) {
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
            case "error":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.formError.set(ERROR_MESSAGES.forbidden);
                return undefined;
        }
    }

    private leave(commands: string[]): void {
        this.leaving = true;
        void this.router.navigate(commands, { replaceUrl: true });
    }
}
