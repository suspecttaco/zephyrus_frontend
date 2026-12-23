import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError, ERROR_MESSAGES } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    canManage,
    GROUP_ROLE_LABELS,
    GroupsApi,
    isUuid,
    MemberDirectory,
    roleOf,
    type Group,
    type GroupRole,
    type Member,
} from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    ModalFrameComponent,
    SelectFieldComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupMutations } from "./groups-mutations.service";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";
import { UserPickerComponent, type PickedUser } from "./user-picker.component";

const ROLE_ORDER: readonly GroupRole[] = ["MEMBER", "GROUP_ADMIN", "READER"];
const ROLE_OPTIONS: SelectOption[] = ROLE_ORDER.map((role) => ({ value: role, label: GROUP_ROLE_LABELS[role] }));

interface MemberFormValue {
    person: string;
    role: string;
}

const EMPTY: MemberFormValue = { person: "", role: "MEMBER" };

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-member-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
        UserPickerComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.memberFormTitle" [subtitle]="subtitle()">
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
                    [title]="texts.noAccessAddTitle"
                    [message]="texts.onlyAdminAdd"
                    [retryable]="false"
                >
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (group() === null) {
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
                    @if (systemAdmin()) {
                        <zx-user-picker
                            [memberIds]="memberIds()"
                            [value]="memberForm.person().value()"
                            (picked)="onPicked($event)"
                        />
                    }
                    <zx-text-field
                        [label]="texts.person"
                        [hint]="systemAdmin() ? texts.personFallback : texts.personHint"
                        [placeholder]="texts.personPlaceholder"
                        [mono]="true"
                        autocomplete="off"
                        data-autofocus
                        [formField]="memberForm.person"
                    />
                    <zx-select-field [label]="texts.role" [options]="roleOptions" [formField]="memberForm.role" />
                </form>
            }
            @if (group() !== null && !forbidden() && !missing()) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        [attr.form]="formId"
                        [loading]="memberForm().submitting()"
                        [loadingLabel]="texts.adding"
                    >
                        {{ texts.add }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class MemberFormDialogComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(GroupMutations);
    private readonly toasts = inject(ToastService);
    private readonly picked = signal<PickedUser | null>(null);
    private attempt = 0;
    private finished = false;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly groupId = this.session.params.get("id") ?? "";
    protected readonly texts = GROUP_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly roleOptions = ROLE_OPTIONS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly formId = "zx-member-form";
    protected readonly group = signal<Group | null>(null);
    protected readonly members = signal<Member[]>([]);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(!isUuid(this.groupId));
    protected readonly forbidden = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly systemAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly memberIds = computed(() => new Set(this.members().map((member) => member.userId)));
    protected readonly subtitle = computed(() => {
        const group = this.group();
        return group === null ? undefined : GROUP_TEXTS.memberFormSubtitle(group.name);
    });

    private readonly model = signal<MemberFormValue>({ ...EMPTY });
    protected readonly memberForm = form(this.model, (path) => {
        validate(path.person, ({ value }) =>
            isUuid(value().trim()) ? undefined : { kind: "userId", message: GROUP_TEXTS.userIdInvalid },
        );
    });

    constructor() {
        if (!this.missing()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        const { person, role } = this.model();
        return !this.forbidden() && (person.trim() !== "" || role !== EMPTY.role);
    }

    protected load(): void {
        void this.loadGroup();
    }

    protected onPicked(user: PickedUser | null): void {
        this.picked.set(user);
        if (user !== null) {
            this.model.update((value) => ({ ...value, person: user.id }));
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.finished) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.memberForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.memberForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.memberForm);
        }
    }

    private async loadGroup(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        try {
            const [group, members] = await Promise.all([
                firstValueFrom(this.api.get(this.groupId)),
                firstValueFrom(this.api.members(this.groupId)),
            ]);
            if (current !== this.attempt) {
                return;
            }
            if (!canManage(this.auth.role(), roleOf(members.data, this.auth.user()?.id ?? null))) {
                this.forbidden.set(true);
            }
            this.members.set(members.data);
            this.group.set(group);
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
        const userId = this.model().person.trim();
        const outcome = await this.mutations.addMember(this.groupId, userId, this.model().role as GroupRole);
        switch (outcome.kind) {
            case "ok": {
                const picked = this.picked();
                if (picked?.id === userId) {
                    this.directory.remember(userId, picked.name);
                }
                const name = this.directory.knownName(userId) ?? GROUP_TEXTS.someone;
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.memberAdded(name) });
                this.finished = true;
                await this.session.complete({ type: "member-saved", id: this.groupId });
                return undefined;
            }
            case "invalid": {
                const bound = bindServerErrors(
                    outcome.error,
                    { userId: this.memberForm.person, role: this.memberForm.role } as unknown as FieldTree<unknown>,
                    GROUP_MESSAGES,
                );
                if (bound.unbound.length > 0) {
                    this.formError.set(describeApiError(outcome.error));
                }
                return bound.errors;
            }
            case "unprocessable":
                return [{ kind: "server", fieldTree: this.memberForm.person, message: GROUP_TEXTS.userUnknown }];
            case "conflict":
                return [{ kind: "server", fieldTree: this.memberForm.person, message: GROUP_TEXTS.alreadyMember }];
            case "forbidden":
                this.forbidden.set(true);
                return undefined;
            case "not_found":
                this.missing.set(true);
                return undefined;
            case "error":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.formError.set(ERROR_MESSAGES.not_found);
                return undefined;
        }
    }
}
