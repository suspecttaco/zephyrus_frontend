import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    Injector,
    signal,
    viewChild,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError, ERROR_MESSAGES, limitRejection } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    canManage,
    GROUP_ROLE_LABELS,
    GroupsApi,
    isUuid,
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
import { Countdown, COUNTDOWN_DONE } from "@app/shared/countdown/countdown";
import { firstValueFrom } from "rxjs";
import { GroupMutations } from "./groups-mutations.service";
import { GROUP_MESSAGES, GROUP_TEXTS } from "./groups-texts";
import { UserPickerComponent } from "./user-picker.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const ROLE_ORDER: readonly GroupRole[] = ["MEMBER", "GROUP_ADMIN", "READER"];
const ROLE_OPTIONS: SelectOption[] = ROLE_ORDER.map((role) => ({ value: role, label: GROUP_ROLE_LABELS[role] }));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_RETRY_SECONDS = 60;

interface MemberFormValue {
    email: string;
    personId: string;
    role: string;
}

const EMPTY: MemberFormValue = { email: "", personId: "", role: "MEMBER" };

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

function notAddableText(error: ApiError): string {
    const reason = error.details[0]?.reason;
    return reason === "user_not_found" || reason === "email_not_verified"
        ? GROUP_TEXTS.notAddable[reason]
        : ERROR_MESSAGES.member_not_addable;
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
        LimitNoticeComponent,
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
                        @if (wait.active()) {
                            <zx-alert variant="error" icon="lock_clock" class="zx-content-in">
                                {{ texts.tooManyAdds }}
                                <span class="tabular-nums" aria-live="off" data-testid="retry-clock">{{
                                    wait.clock()
                                }}</span>.
                            </zx-alert>
                        }
                        @if (formError(); as message) {
                            <zx-alert variant="error">{{ message }}</zx-alert>
                        } @else if (waitOver()) {
                            <zx-alert variant="info" class="zx-content-in">{{ waitOverText }}</zx-alert>
                        }
                    </div>
                    @if (systemAdmin()) {
                        <zx-user-picker
                            [memberIds]="memberIds()"
                            [value]="memberForm.personId().value()"
                            [error]="personError()"
                            (picked)="onPicked($event)"
                        />
                    }
                    <zx-text-field
                        type="email"
                        [label]="texts.email"
                        [hint]="texts.emailHint"
                        [placeholder]="texts.emailPlaceholder"
                        autocomplete="off"
                        data-autofocus
                        [formField]="memberForm.email"
                        (input)="onEmailTyped()"
                    />
                    <zx-select-field [label]="texts.role" [options]="roleOptions" [formField]="memberForm.role" />
                    <zx-limit-notice [usage]="limit" />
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
                        [blocked]="blocked() || limit.full()"
                        [loading]="memberForm().submitting()"
                        [loadingLabel]="texts.adding"
                        [attr.aria-describedby]="limit.blockedBy()"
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
    private readonly mutations = inject(GroupMutations);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly picker = viewChild(UserPickerComponent);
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
    protected readonly personError = signal<string | null>(null);
    protected readonly wait = new Countdown(inject(DestroyRef));
    protected readonly waitOver = computed(() => this.wait.announcement() === COUNTDOWN_DONE);
    protected readonly waitOverText = COUNTDOWN_DONE;
    protected readonly systemAdmin = computed(() => this.auth.role() === "SYSTEM_ADMIN");
    protected readonly memberIds = computed(() => new Set(this.members().map((member) => member.userId)));
    protected readonly subtitle = computed(() => {
        const group = this.group();
        return group === null ? undefined : GROUP_TEXTS.memberFormSubtitle(group.name);
    });

    private readonly model = signal<MemberFormValue>({ ...EMPTY });
    protected readonly memberForm = form(this.model, (path) => {
        validate(path.email, ({ value, valueOf }) =>
            valueOf(path.personId) !== "" || EMAIL.test(value().trim())
                ? undefined
                : { kind: "email", message: GROUP_TEXTS.emailInvalid },
        );
    });
    protected readonly blocked = computed(() => this.wait.active() && this.model().personId === "");

    protected readonly limit = limitUsage({
        resources: ["household_members"],
        groupId: () => this.groupId,
        writes: true,
    });

    constructor() {
        if (!this.missing()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        const { email, personId, role } = this.model();
        return !this.forbidden() && (email.trim() !== "" || personId !== "" || role !== EMPTY.role);
    }

    protected load(): void {
        void this.loadGroup();
    }

    // El alta lleva correo o persona, nunca los dos: elegir uno vacía el otro.
    protected onPicked(personId: string): void {
        this.personError.set(null);
        this.model.update((value) => ({ ...value, personId, email: personId === "" ? value.email : "" }));
    }

    protected onEmailTyped(): void {
        this.personError.set(null);
        this.model.update((value) => ({ ...value, personId: "" }));
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.finished || this.blocked()) {
            return;
        }
        this.formError.set(null);
        this.personError.set(null);
        const succeeded = await submit(this.memberForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.memberForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.memberForm);
        } else if (this.personError() !== null) {
            afterNextRender(
                () => {
                    this.picker()?.focus();
                },
                { injector: this.injector },
            );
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
            // El modal ya repartió el foco cuando solo había esqueleto.
            afterNextRender(
                () => {
                    this.memberForm.email().focusBoundControl();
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
        const { email, personId, role } = this.model();
        const byList = personId !== "";
        const target = byList ? { userId: personId } : { email: email.trim() };
        const outcome = await this.mutations.addMember(this.groupId, target, role as GroupRole);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.memberAdded(outcome.value.name) });
                this.finished = true;
                await this.session.complete({ type: "member-saved", id: this.groupId });
                return undefined;
            case "invalid": {
                const bound = bindServerErrors(
                    outcome.error,
                    { email: this.memberForm.email, role: this.memberForm.role } as unknown as FieldTree<unknown>,
                    GROUP_MESSAGES,
                );
                if (bound.unbound.length > 0) {
                    this.formError.set(describeApiError(outcome.error));
                }
                return bound.errors;
            }
            case "unprocessable":
                if (outcome.error.code === "member_not_addable") {
                    return this.targetError(byList, notAddableText(outcome.error));
                }
                if (byList) {
                    return this.targetError(true, GROUP_TEXTS.personGone);
                }
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            case "conflict":
                return this.targetError(byList, GROUP_TEXTS.alreadyMember);
            case "limited":
                this.formError.set(limitRejection(outcome.error, { otherPerson: true }));
                return undefined;
            case "forbidden":
                this.forbidden.set(true);
                return undefined;
            case "not_found":
                this.missing.set(true);
                return undefined;
            case "error":
                if (!byList && outcome.error instanceof ApiError && outcome.error.status === 429) {
                    this.wait.start(outcome.error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS);
                    return undefined;
                }
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.formError.set(ERROR_MESSAGES.not_found);
                return undefined;
        }
    }

    private targetError(byList: boolean, message: string) {
        if (byList) {
            this.personError.set(message);
            return undefined;
        }
        return [{ kind: "server", fieldTree: this.memberForm.email, message }];
    }
}
