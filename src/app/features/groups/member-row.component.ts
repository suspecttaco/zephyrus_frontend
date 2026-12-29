import { NgTemplateOutlet } from "@angular/common";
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
import { GROUP_ROLE_LABELS, roleOptionsFor, type GroupRole, type Member } from "@app/core/groups";
import { AvatarComponent, ConfirmDialogService, DatePipe, ToastService, SelectShellComponent } from "@app/shared";
import { injectIsPhone } from "../../shared/layout/phone-query";
import { GroupChipComponent } from "./group-chip.component";
import { GroupMutations, type GroupOutcome } from "./groups-mutations.service";
import { memberRowModel } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const SELECT = `min-h-11 w-full min-w-0 appearance-none pr-10 rounded border border-outline-variant bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface disabled:opacity-60 focus:border-primary ${FOCUS}`;
const REMOVE_DESKTOP = `min-h-11 px-gutter-sm font-label text-label-lg text-error hover:underline disabled:opacity-60 ${FOCUS}`;
const REMOVE_PHONE = `min-h-11 shrink-0 rounded-full border border-outline-variant px-gutter-md font-label text-label-lg text-error disabled:opacity-60 ${FOCUS}`;

@Component({
    selector: "zx-member-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SelectShellComponent, AvatarComponent, DatePipe, GroupChipComponent, NgTemplateOutlet],
    host: { class: "block min-w-0" },
    template: `
        <ng-template #identity>
            <zx-avatar size="lg" [name]="name()" />
        </ng-template>
        <ng-template #email>
            @if (member().email; as address) {
                <span class="zx-content-in font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                    address
                }}</span>
            }
        </ng-template>
        <ng-template #roleSelect let-extra="extra">
            <zx-select-shell [class]="extra"
                ><select
                    [class]="selectClasses"
                    [attr.aria-label]="texts.changeRoleFor(name())"
                    [disabled]="saving()"
                    (change)="changeRole($event)"
                >
                    @for (option of options(); track option.value) {
                        <option [value]="option.value" [selected]="option.value === shown()">{{ option.label }}</option>
                    }
                </select></zx-select-shell
            >
        </ng-template>
        <ng-template #roleChip>
            <zx-group-chip [tone]="model().role.tone" [icon]="model().role.icon">{{
                model().role.label
            }}</zx-group-chip>
        </ng-template>
        <ng-template #removeButton let-classes="classes">
            @if (model().canRemove) {
                <button
                    type="button"
                    [class]="classes"
                    [attr.aria-label]="texts.removeMemberFor(name())"
                    [disabled]="saving()"
                    (click)="confirmRemove()"
                >
                    {{ texts.removeMember }}
                </button>
            }
        </ng-template>

        @if (phone()) {
            <article
                class="flex min-w-0 flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md"
                [attr.aria-label]="name()"
            >
                <div class="flex min-w-0 items-center gap-gutter-md">
                    <ng-container *ngTemplateOutlet="identity" />
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <div class="flex flex-wrap items-center gap-gutter-xs">
                            <span class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                name()
                            }}</span>
                            @if (model().showYou) {
                                <zx-group-chip tone="success">{{ texts.you }}</zx-group-chip>
                            }
                        </div>
                        <ng-container *ngTemplateOutlet="email" />
                        <span class="font-body text-body-md text-on-surface-variant tabular-nums">{{
                            texts.joinedOn(member().joinedAt | zxDate: "medium")
                        }}</span>
                    </div>
                </div>
                @if (canManage() && member().deleted) {
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <ng-container *ngTemplateOutlet="roleChip" />
                        <ng-container *ngTemplateOutlet="removeButton; context: { classes: removePhone }" />
                    </div>
                } @else if (canManage()) {
                    @if (model().soleAdmin) {
                        <div class="flex flex-col gap-gutter-xs">
                            <ng-container *ngTemplateOutlet="roleSelect; context: { extra: 'w-full' }" />
                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                texts.roleLastAdmin
                            }}</span>
                        </div>
                    } @else {
                        <div class="flex items-center gap-gutter-sm">
                            <ng-container *ngTemplateOutlet="roleSelect; context: { extra: 'flex-1' }" />
                            <ng-container *ngTemplateOutlet="removeButton; context: { classes: removePhone }" />
                        </div>
                    }
                } @else {
                    <div>
                        <ng-container *ngTemplateOutlet="roleChip" />
                    </div>
                }
            </article>
        } @else {
            <article
                class="flex min-w-0 flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md sm:flex-row sm:items-center sm:justify-between sm:p-gutter-lg"
                [attr.aria-label]="name()"
            >
                <div class="flex min-w-0 items-center gap-gutter-md">
                    <ng-container *ngTemplateOutlet="identity" />
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <div class="flex flex-wrap items-center gap-gutter-xs">
                            <span
                                class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                                [title]="name()"
                                >{{ name() }}</span
                            >
                            @if (model().showYou) {
                                <zx-group-chip tone="success">{{ texts.you }}</zx-group-chip>
                            }
                        </div>
                        <ng-container *ngTemplateOutlet="email" />
                        <span class="font-body text-body-md text-on-surface-variant tabular-nums">{{
                            texts.joinedOn(member().joinedAt | zxDate: "medium")
                        }}</span>
                    </div>
                </div>
                @if (canManage() && member().deleted) {
                    <div class="flex items-center gap-gutter-md">
                        <ng-container *ngTemplateOutlet="roleChip" />
                        <ng-container *ngTemplateOutlet="removeButton; context: { classes: removeDesktop }" />
                    </div>
                } @else if (canManage()) {
                    @if (model().soleAdmin) {
                        <div class="flex flex-col gap-gutter-xs sm:items-end">
                            <ng-container *ngTemplateOutlet="roleSelect; context: { extra: 'min-w-52' }" />
                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                texts.roleLastAdmin
                            }}</span>
                        </div>
                    } @else {
                        <div class="flex items-center gap-gutter-md">
                            <ng-container *ngTemplateOutlet="roleSelect; context: { extra: 'min-w-44' }" />
                            <ng-container *ngTemplateOutlet="removeButton; context: { classes: removeDesktop }" />
                        </div>
                    }
                } @else {
                    <div>
                        <ng-container *ngTemplateOutlet="roleChip" />
                    </div>
                }
            </article>
        }
    `,
})
export class MemberRowComponent {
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

    protected readonly phone = injectIsPhone();
    protected readonly texts = GROUP_TEXTS;
    protected readonly selectClasses = SELECT;
    protected readonly removeDesktop = REMOVE_DESKTOP;
    protected readonly removePhone = REMOVE_PHONE;
    protected readonly saving = signal(false);
    protected readonly shown = linkedSignal<GroupRole>(() => this.member().role);
    protected readonly name = computed(() => this.member().name);
    protected readonly model = computed(() =>
        memberRowModel({
            member: this.member(),
            members: this.members(),
            isSelf: this.isSelf(),
            canManage: this.canManage(),
        }),
    );
    protected readonly options = computed(() =>
        roleOptionsFor(this.members(), this.member()).map((role) => ({ value: role, label: GROUP_ROLE_LABELS[role] })),
    );

    protected async changeRole(event: Event): Promise<void> {
        const role = (event.target as HTMLSelectElement).value as GroupRole;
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
            case "limited":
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
