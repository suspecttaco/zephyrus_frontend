import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    ActiveGroup,
    canLeave,
    canManage,
    GroupsApi,
    isUuid,
    MemberDirectory,
    roleOf,
    type Group,
    type Member,
} from "@app/core/groups";
import {
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    buttonClasses,
    ConfirmDialogService,
    DatePipe,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    ToastService,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupMutations } from "./groups-mutations.service";
import { memberCountLabel, roleBadge } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";
import { MemberListComponent } from "./member-list.component";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Component({
    selector: "zx-group-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        ButtonComponent,
        DatePipe,
        ErrorStateComponent,
        MemberListComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/grupo">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.backToList }}</a>
            </zx-error-state>
        } @else if (groupError() !== null) {
            <zx-error-state [error]="groupError()" (retry)="load()" />
        } @else if (group(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-sm">
                <zx-page-header [title]="data.name" [subtitle]="data.description ?? undefined">
                    <ng-container ngProjectAs="[zxPageActions]">
                        @if (manage()) {
                            <a [class]="secondaryClasses" [routerLink]="['/grupo', data.id, 'editar']">
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                                {{ texts.edit }}
                            </a>
                            <a [class]="primaryClasses" [routerLink]="['/grupo', data.id, 'miembros', 'nuevo']">
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                    >person_add</span
                                >
                                {{ texts.addMember }}
                            </a>
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                [blocked]="busy()"
                                (click)="confirmRemove()"
                            >
                                <span class="material-symbols-outlined text-title-md text-error" aria-hidden="true"
                                    >delete</span
                                >
                                {{ texts.removeGroup }}
                            </button>
                        }
                        @if (leave().allowed) {
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                [blocked]="busy()"
                                (click)="confirmLeave()"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">logout</span>
                                {{ texts.leaveGroup }}
                            </button>
                        }
                    </ng-container>
                </zx-page-header>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface-variant" aria-live="polite">{{
                        count()
                    }}</span>
                    @if (isActive()) {
                        <zx-badge tone="success" icon="check_circle">{{ texts.active }}</zx-badge>
                    } @else {
                        <button zxButton type="button" variant="secondary" (click)="makeActive()">
                            {{ texts.makeActive }}
                        </button>
                    }
                    <a
                        [class]="secondaryClasses"
                        routerLink="/balances"
                        data-testid="view-balances"
                        (click)="selectForBalances()"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">balance</span>
                        {{ texts.viewBalances }}
                    </a>
                    <a
                        [class]="secondaryClasses"
                        routerLink="/prestamos"
                        [queryParams]="{ hogar: data.id }"
                        data-testid="view-loans"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">trending_up</span>
                        {{ texts.viewLoans }}
                    </a>
                    @if (myBadge(); as mine) {
                        <zx-badge [tone]="mine.tone" [icon]="mine.icon">{{ mine.label }}</zx-badge>
                    }
                    <span class="font-label text-label-md text-on-surface-variant">
                        {{ texts.createdOn(data.createdAt | zxDate: "medium") }}
                    </span>
                </div>
                @if (members() !== null && myRole() === null && systemAdmin()) {
                    <p class="font-label text-label-md text-primary" data-testid="system-admin-note">
                        {{ texts.systemAdminNote }}
                    </p>
                }
                @if (leave().reason === "last_admin") {
                    <p class="font-label text-label-md text-on-surface-variant" data-testid="last-admin-help">
                        {{ texts.onlyAdminHelp }}
                    </p>
                }
            </div>

            <section
                aria-labelledby="group-members"
                style="--zx-index: 1"
                class="zx-item-in flex flex-col gap-gutter-md"
            >
                <h2 id="group-members" class="font-headline text-title-lg text-on-surface">{{ texts.membersTitle }}</h2>
                @if (membersFailed()) {
                    <zx-alert variant="warning">
                        {{ texts.membersFailed }}
                        <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="loadMembers()">
                            {{ texts.retry }}
                        </button>
                    </zx-alert>
                } @else if (members(); as list) {
                    <zx-member-list
                        [groupId]="data.id"
                        [members]="list"
                        [canManage]="manage()"
                        [myId]="myId()"
                        (updated)="onUpdated($event)"
                        (removed)="onRemoved($event)"
                        (refresh)="loadMembers()"
                    />
                } @else {
                    <zx-skeleton kind="list" [rows]="3" />
                }
            </section>
        } @else {
            <zx-skeleton kind="card" [rows]="3" />
        }
    `,
})
export class GroupDetailPageComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(GroupMutations);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly router = inject(Router);
    private readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private groupAttempt = 0;
    private membersAttempt = 0;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = GROUP_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly group = signal<Group | null>(null);
    protected readonly members = signal<Member[] | null>(null);
    protected readonly groupError = signal<unknown>(null);
    protected readonly membersFailed = signal(false);
    protected readonly busy = signal(false);
    protected readonly gone = signal(!isUuid(this.groupId));

    protected readonly missing = computed(() => this.gone() || isMissing(this.groupError()));
    protected readonly myId = computed(() => this.auth.user()?.id ?? null);
    protected readonly systemAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly myRole = computed(() => roleOf(this.members() ?? [], this.myId()));
    protected readonly manage = computed(() => canManage(this.auth.role(), this.myRole()));
    protected readonly leave = computed(() => canLeave(this.members() ?? [], this.myId()));
    protected readonly myBadge = computed(() => {
        const role = this.myRole();
        return role === null ? null : roleBadge(role);
    });
    protected readonly count = computed(() => {
        const list = this.members();
        return list === null ? "" : memberCountLabel(list.length);
    });
    protected readonly isActive = computed(() => this.active.activeId() === this.groupId);

    constructor() {
        if (!this.gone()) {
            this.load();
        }
    }

    protected load(): void {
        this.groupError.set(null);
        this.group.set(null);
        void this.loadGroup();
        void this.loadMembers();
    }

    protected async loadMembers(): Promise<void> {
        const current = ++this.membersAttempt;
        this.membersFailed.set(false);
        try {
            const { data } = await firstValueFrom(this.api.members(this.groupId));
            if (current === this.membersAttempt) {
                this.members.set(data);
            }
        } catch {
            if (current === this.membersAttempt) {
                this.members.set(null);
                this.membersFailed.set(true);
            }
        }
    }

    protected makeActive(): void {
        this.active.select(this.groupId);
    }

    protected selectForBalances(): void {
        if (!this.isActive()) {
            this.makeActive();
        }
    }

    protected onUpdated(member: Member): void {
        this.members.update((list) => list?.map((item) => (item.userId === member.userId ? member : item)) ?? null);
    }

    protected onRemoved(userId: string): void {
        this.members.update((list) => list?.filter((item) => item.userId !== userId) ?? null);
    }

    protected async confirmRemove(): Promise<void> {
        const group = this.group();
        if (group === null || this.busy()) {
            return;
        }
        this.busy.set(true);
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.deleteTitle(group.name),
            message: GROUP_TEXTS.deleteMessage,
            confirmLabel: GROUP_TEXTS.deleteConfirm,
            destructive: true,
            icon: "delete",
        });
        if (!accepted) {
            this.busy.set(false);
            return;
        }
        const outcome = await this.mutations.remove(group.id);
        this.busy.set(false);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.deleted });
                void this.router.navigate(["/grupo"]);
                return;
            case "conflict":
                this.toasts.show({ variant: "error", message: GROUP_TEXTS.deleteBlocked });
                return;
            case "error":
                this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                return;
            default:
                this.dropMissing();
        }
    }

    protected async confirmLeave(): Promise<void> {
        const group = this.group();
        const myId = this.myId();
        if (group === null || myId === null || this.busy()) {
            return;
        }
        this.busy.set(true);
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.leaveTitle(group.name),
            message: GROUP_TEXTS.leaveMessage,
            confirmLabel: GROUP_TEXTS.leaveConfirm,
            destructive: true,
            icon: "logout",
        });
        if (!accepted) {
            this.busy.set(false);
            return;
        }
        const outcome = await this.mutations.leave(group.id, myId);
        this.busy.set(false);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.left });
                void this.router.navigate(["/grupo"]);
                return;
            case "conflict":
                this.toasts.show({ variant: "error", message: GROUP_TEXTS.leaveBlocked });
                void this.loadMembers();
                return;
            case "error":
                this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                return;
            default:
                this.dropMissing();
        }
    }

    private async loadGroup(): Promise<void> {
        const current = ++this.groupAttempt;
        try {
            const group = await firstValueFrom(this.api.get(this.groupId));
            if (current === this.groupAttempt) {
                this.group.set(group);
            }
        } catch (error) {
            if (current === this.groupAttempt) {
                this.groupError.set(error);
                if (isMissing(error)) {
                    this.active.drop(this.groupId);
                }
            }
        }
    }

    private dropMissing(): void {
        this.active.drop(this.groupId);
        this.directory.invalidateRoster(this.groupId);
        this.gone.set(true);
    }
}
