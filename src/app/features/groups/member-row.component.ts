import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    output,
    signal,
} from "@angular/core";
import { describeApiError, ERROR_MESSAGES } from "@app/core/api";
import {
    GROUP_ROLE_LABELS,
    isLastAdmin,
    MemberDirectory,
    roleOptionsFor,
    type GroupRole,
    type Member,
} from "@app/core/groups";
import {
    AvatarComponent,
    BadgeComponent,
    ConfirmDialogService,
    DatePipe,
    SelectFieldComponent,
    ToastService,
    ValueFlashDirective,
    type SelectOption,
} from "@app/shared";
import { GroupMutations, type GroupOutcome } from "./groups-mutations.service";
import { roleBadge } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";

const REMOVE_CLASSES =
    "inline-flex min-h-11 items-center justify-center rounded px-gutter-md font-label text-label-lg text-error " +
    "transition-colors duration-state-change hover:bg-error-container focus-visible:outline-none " +
    "focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-member-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, DatePipe, SelectFieldComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <article
            class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-md sm:flex-row sm:items-center sm:justify-between"
            [attr.aria-label]="name()"
        >
            <div class="flex min-w-0 items-center gap-gutter-md">
                @if (known()) {
                    <zx-avatar size="lg" [name]="name()" />
                } @else {
                    <span
                        class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
                        aria-hidden="true"
                        data-testid="member-neutral-avatar"
                    >
                        <span class="material-symbols-outlined text-title-lg">person</span>
                    </span>
                }
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <p class="flex min-w-0 items-center gap-gutter-sm font-title text-title-md text-on-surface">
                        <span class="truncate" [title]="name()">{{ name() }}</span>
                        @if (isSelf()) {
                            <zx-badge tone="success">{{ texts.you }}</zx-badge>
                        }
                    </p>
                    <p class="font-label text-label-md text-on-surface-variant">
                        {{ texts.joinedOn(member().joinedAt | zxDate: "medium") }}
                    </p>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-sm sm:justify-end">
                @if (canManage()) {
                    <div class="flex flex-col gap-gutter-xs">
                        <zx-select-field
                            class="min-w-44 [&>label]:sr-only"
                            [label]="texts.changeRoleFor(name())"
                            [options]="options()"
                            [value]="shown()"
                            [disabled]="saving()"
                            (valueChange)="changeRole($event)"
                        />
                        @if (soleAdmin()) {
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.roleLastAdmin
                            }}</span>
                        }
                    </div>
                    @if (saving()) {
                        <span
                            class="material-symbols-outlined animate-spin text-title-md text-on-surface-variant motion-reduce:animate-none"
                            aria-hidden="true"
                            >progress_activity</span
                        >
                    }
                } @else {
                    <span class="inline-flex" [zxValueFlash]="member().role">
                        <zx-badge [tone]="badge().tone" [icon]="badge().icon">{{ badge().label }}</zx-badge>
                    </span>
                }
                @if (canRemove()) {
                    <button
                        type="button"
                        [class]="removeClasses"
                        [attr.aria-label]="texts.removeMemberFor(name())"
                        [disabled]="saving()"
                        (click)="confirmRemove()"
                    >
                        {{ texts.removeMember }}
                    </button>
                }
            </div>
        </article>
    `,
})
export class MemberRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(GroupMutations);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);

    readonly groupId = input.required<string>();
    readonly member = input.required<Member>();
    readonly members = input.required<readonly Member[]>();
    readonly canManage = input(false);
    readonly isSelf = input(false);

    readonly updated = output<Member>();
    readonly removed = output<string>();
    readonly refresh = output();

    protected readonly texts = GROUP_TEXTS;
    protected readonly removeClasses = REMOVE_CLASSES;
    protected readonly saving = signal(false);
    protected readonly shown = linkedSignal<GroupRole>(() => this.member().role);
    protected readonly name = computed(() => this.directory.nameOf(this.member().userId));
    protected readonly known = computed(() => this.directory.knownName(this.member().userId) !== null);
    protected readonly badge = computed(() => roleBadge(this.member().role));
    protected readonly soleAdmin = computed(() => isLastAdmin(this.members(), this.member().userId));
    protected readonly canRemove = computed(() => this.canManage() && !this.isSelf() && !this.soleAdmin());
    protected readonly options = computed<SelectOption[]>(() =>
        roleOptionsFor(this.members(), this.member()).map((role) => ({ value: role, label: GROUP_ROLE_LABELS[role] })),
    );

    protected async changeRole(value: string): Promise<void> {
        const role = value as GroupRole;
        const previous = this.member().role;
        if (role === previous || this.saving()) {
            return;
        }
        this.shown.set(role);
        this.saving.set(true);
        const outcome = await this.mutations.setRole(this.groupId(), this.member().userId, role);
        this.saving.set(false);
        if (outcome.kind === "ok") {
            this.updated.emit(outcome.value);
            this.toasts.show({
                variant: "success",
                message: GROUP_TEXTS.roleChanged(this.name(), GROUP_ROLE_LABELS[role]),
            });
            return;
        }
        this.shown.set(previous);
        this.report(outcome, GROUP_TEXTS.onlyAdminRole, GROUP_TEXTS.roleConflict);
    }

    protected async confirmRemove(): Promise<void> {
        if (this.saving()) {
            return;
        }
        this.saving.set(true);
        const name = this.name();
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.removeTitle(name),
            message: GROUP_TEXTS.removeMessage,
            confirmLabel: GROUP_TEXTS.removeConfirm,
            destructive: true,
            icon: "person_remove",
        });
        if (!accepted) {
            this.saving.set(false);
            return;
        }
        const outcome = await this.mutations.removeMember(this.groupId(), this.member().userId);
        this.saving.set(false);
        if (outcome.kind === "ok") {
            this.removed.emit(this.member().userId);
            this.toasts.show({ variant: "success", message: GROUP_TEXTS.removed(name) });
            return;
        }
        this.report(outcome, ERROR_MESSAGES.forbidden, GROUP_TEXTS.removeBlocked(name));
    }

    private report(outcome: GroupOutcome<unknown>, forbidden: string, conflict: string): void {
        switch (outcome.kind) {
            case "forbidden":
                this.toasts.show({ variant: "error", message: forbidden });
                return;
            case "conflict":
                this.toasts.show({ variant: "error", message: conflict });
                break;
            case "gone":
                this.toasts.show({ variant: "warning", message: GROUP_TEXTS.notMemberAnymore });
                break;
            case "error":
                this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                return;
            default:
                this.toasts.show({ variant: "error", message: ERROR_MESSAGES.not_found });
                return;
        }
        this.refresh.emit();
    }
}
