import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import type { SupportRequest } from "@app/core/account-support/support-model";
import { ApiError } from "@app/core/api";
import {
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SkeletonComponent,
    ToastService,
    buttonClasses,
    leaveItem,
} from "@app/shared";
import { AdminAccess } from "../admin-access.service";
import { ADMIN_TEXTS } from "../admin-texts";
import { FOCUS_RING } from "../admin-ui";
import { clampPage } from "../users/users-params";
import { EmailChangeDialogService } from "./email-change-dialog.component";
import { PasswordLinkDialogService } from "./password-link-dialog.component";
import { SupportListComponent } from "./support-list.component";
import { SupportMutations } from "./support-mutations.service";
import { parseSupportParams } from "./support-params";
import { SupportRequestCardComponent } from "./support-request-card.component";
import { SupportState } from "./support-state.service";
import type { SupportDialogResult } from "./support-dialog";

@Component({
    selector: "zx-support-account-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        SkeletonComponent,
        SupportListComponent,
        SupportRequestCardComponent,
    ],
    host: { class: "zx-content-in flex flex-col gap-gutter-md" },
    template: `
        <a [class]="backClasses" routerLink="/administracion/usuarios">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
            {{ texts.back }}
        </a>
        @if (missing()) {
            <zx-empty-state icon="person_off" [title]="texts.missingTitle" [message]="texts.missingMessage">
                <a [class]="linkClasses" routerLink="/administracion/usuarios">{{ texts.goToUsers }}</a>
            </zx-empty-state>
        } @else if (state.account.state().status === "error") {
            <zx-error-state [error]="state.account.state().error" (retry)="retryAccount()" />
        } @else if (account(); as current) {
            @if (state.account.reloadFailed()) {
                <zx-alert
                    class="zx-content-in"
                    variant="warning"
                    icon="sync_problem"
                    data-testid="account-reload-failed"
                    (animate.leave)="leave($event)"
                >
                    <span class="flex flex-wrap items-center gap-gutter-sm">
                        {{ list.reloadFailed }}
                        <button type="button" [class]="linkClasses" (click)="state.reload()">{{ admin.retry }}</button>
                    </span>
                </zx-alert>
            }
            <section
                class="zx-content-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md"
                aria-labelledby="support-account-heading"
                data-testid="support-account"
            >
                <h2
                    #heading
                    id="support-account-heading"
                    tabindex="-1"
                    class="m-0 font-label text-title-md text-on-surface [overflow-wrap:anywhere] focus:outline-none"
                >
                    {{ current.name }}
                </h2>
                <dl class="m-0 grid grid-cols-1 gap-gutter-sm sm:grid-cols-3">
                    <div class="flex min-w-0 flex-col items-start gap-gutter-xs">
                        <dt class="font-label text-label-sm text-on-surface-variant">{{ texts.email }}</dt>
                        <dd class="m-0 max-w-full text-body-md text-on-surface [overflow-wrap:anywhere]">
                            {{ current.email }}
                        </dd>
                        <dd class="m-0">
                            <zx-badge [tone]="current.emailVerified ? 'success' : 'warning'">{{
                                current.emailVerified ? texts.verified : texts.unverified
                            }}</zx-badge>
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-sm text-on-surface-variant">{{ texts.password }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">
                            {{ current.hasPassword ? texts.hasPassword : texts.noPassword }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-sm text-on-surface-variant">{{ texts.google }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">
                            {{ current.googleLinked ? texts.googleLinked : texts.googleUnlinked }}
                        </dd>
                    </div>
                </dl>
                <div class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap">
                    <button
                        zxButton
                        type="button"
                        data-testid="send-link"
                        [blocked]="linkReason() !== null"
                        [attr.aria-describedby]="linkReason() === null ? null : 'support-blocked'"
                        (click)="openLink()"
                    >
                        {{ texts.sendLink }}
                    </button>
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        data-testid="change-email"
                        [blocked]="emailReason() !== null"
                        [attr.aria-describedby]="emailDescription()"
                        (click)="openEmail()"
                    >
                        {{ texts.changeEmail }}
                    </button>
                </div>
                @if (linkReason(); as reason) {
                    <p
                        id="support-blocked"
                        class="zx-content-in m-0 text-body-md text-on-surface-variant"
                        data-testid="blocked-reason"
                        (animate.leave)="leave($event)"
                    >
                        {{ reason }}
                    </p>
                } @else if (emailReason(); as reason) {
                    <p
                        id="support-email-blocked"
                        class="zx-content-in m-0 text-body-md text-on-surface-variant"
                        data-testid="email-blocked-reason"
                        (animate.leave)="leave($event)"
                    >
                        {{ reason }}
                    </p>
                }
            </section>
            @if (current.openRequest; as open) {
                <section
                    class="zx-content-in flex flex-col gap-gutter-sm"
                    aria-labelledby="support-open-heading"
                    data-testid="open-request"
                    (animate.leave)="leave($event)"
                >
                    <h2 id="support-open-heading" class="m-0 font-label text-title-md text-on-surface">
                        {{ texts.openHeading }}
                    </h2>
                    <zx-support-request-card
                        [request]="open"
                        [busy]="mutations.busyId() === open.id"
                        (cancelled)="cancel($event)"
                    />
                </section>
            }
            <section class="flex flex-col gap-gutter-sm" aria-labelledby="support-history-heading">
                <h2 id="support-history-heading" class="m-0 font-label text-title-md text-on-surface">
                    {{ texts.historyHeading }}
                </h2>
                <zx-support-list
                    [state]="state"
                    [showCancel]="false"
                    (retry)="state.reload()"
                    (pageChange)="goToPage($event)"
                >
                    <zx-empty-state icon="support_agent" [title]="list.emptyTitle" [message]="list.emptyMessage" />
                </zx-support-list>
            </section>
        } @else {
            <zx-skeleton kind="list" [rows]="3" [label]="texts.skeleton" />
        }
    `,
})
export class SupportAccountPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly access = inject(AdminAccess);
    private readonly linkDialog = inject(PasswordLinkDialogService);
    private readonly emailDialog = inject(EmailChangeDialogService);
    private readonly params = toSignal(this.route.paramMap, { requireSync: true });
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");

    protected readonly state = inject(SupportState);
    protected readonly mutations = inject(SupportMutations);
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.supportAccount;
    protected readonly list = ADMIN_TEXTS.support;
    protected readonly leave = leaveItem;
    protected readonly linkClasses = buttonClasses("secondary");
    protected readonly backClasses = `inline-flex min-h-11 items-center gap-gutter-xs self-start rounded font-label text-label-lg text-primary ${FOCUS_RING}`;

    private readonly userId = computed(() => this.params().get("userId") ?? "");
    private readonly page = computed(() => parseSupportParams(this.queryParams()).page);
    protected readonly account = computed(() => this.state.account.state().data);
    protected readonly missing = computed(() => {
        const { status, error } = this.state.account.state();
        // Un identificador mal formado llega como 400.
        return status === "error" && error instanceof ApiError && (error.status === 404 || error.status === 400);
    });
    protected readonly linkReason = computed(() => {
        const account = this.account();
        if (account?.blockedReason === "self") {
            return this.texts.blockedSelf;
        }
        if (account?.blockedReason === "system_admin") {
            return this.texts.blockedAdmin;
        }
        return account?.mailEnabled === false ? this.texts.mailDisabled : null;
    });
    protected readonly emailReason = computed(
        () => this.linkReason() ?? (this.account()?.openRequest ? this.texts.changeInProgress : null),
    );
    protected readonly emailDescription = computed(() => {
        if (this.linkReason() !== null) {
            return "support-blocked";
        }
        return this.emailReason() === null ? null : "support-email-blocked";
    });

    constructor() {
        effect(() => {
            const id = this.userId();
            untracked(() => {
                this.state.loadAccount(id);
            });
        });
        effect(() => {
            const usuarioId = this.userId();
            const page = this.page();
            untracked(() => {
                this.state.loadList({ usuarioId, page });
            });
        });
        effect(() => {
            const current = this.state.list.state();
            const page = this.page();
            if (current.status === "ready" && current.data !== null) {
                const target = clampPage(page, current.data.totalPages);
                if (target !== page) {
                    untracked(() => void this.goToPage(target, true));
                }
            }
        });
    }

    protected retryAccount(): void {
        this.state.loadAccount(this.userId());
    }

    protected goToPage(page: number, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { pagina: page > 1 ? String(page) : null },
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    protected async openLink(): Promise<void> {
        const account = this.account();
        if (!account || this.linkReason() !== null) {
            return;
        }
        const result = await this.linkDialog.open({
            account,
            submit: (body) => this.mutations.sendPasswordLink(account.id, body),
            reload: () => {
                this.state.reload();
            },
            reloading: () => this.state.account.reloading(),
        });
        await this.settle(result, () => this.texts.linkSent(account.email));
    }

    protected async openEmail(): Promise<void> {
        const account = this.account();
        if (!account || this.emailReason() !== null) {
            return;
        }
        const result = await this.emailDialog.open({
            account,
            submit: (body) => this.mutations.requestEmailChange(account.id, body),
            reload: () => {
                this.state.reload();
            },
            reloading: () => this.state.account.reloading(),
            reread: () => this.state.readAccount(account.id),
        });
        await this.settle(result, (request) => this.texts.changeCreated(request.newEmail ?? ""));
    }

    protected async cancel(request: SupportRequest): Promise<void> {
        if (await this.mutations.cancel(request)) {
            this.state.reload();
            this.heading()?.nativeElement.focus({ preventScroll: true });
        }
    }

    private async settle(result: SupportDialogResult, sent: (request: SupportRequest) => string): Promise<void> {
        switch (result?.kind) {
            case "sent":
                this.toasts.show({ variant: "success", message: sent(result.request) });
                break;
            case "missing":
                this.toasts.show({ variant: "warning", message: this.texts.missingTitle });
                break;
            case "open":
                this.toasts.show({ variant: "warning", message: this.texts.changeInProgress });
                break;
            case "forbidden":
                if ((await this.access.handleForbidden()) !== "still-admin") {
                    return;
                }
                break;
            default:
                return;
        }
        this.state.reload();
    }
}
