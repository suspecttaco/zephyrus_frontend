import { NgTemplateOutlet } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    contentChild,
    effect,
    inject,
    input,
    output,
    TemplateRef,
    untracked,
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    TabsComponent,
    type TabOption,
} from "@app/shared";
import { contextFor, roleStateOf } from "./group-context";
import { consumeHogar } from "./hogar-param";
import { LI_TEXTS } from "./loans-investments-texts";

export type FrameTab = "loans" | "investments";

const TAB_PREFIX = "li-tab";

@Component({
    selector: "zx-li-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        NgTemplateOutlet,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()">
            @if (ready()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="refresh"
                    [class]="secondaryClasses"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="refresh.emit()"
                >
                    <span
                        class="material-symbols-outlined text-title-md"
                        [class.animate-spin]="busy()"
                        [class.motion-reduce:animate-none]="busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    {{ texts.refresh }}
                </button>
            }
            @if (ready() && canRegister()) {
                <a zxPageActions [class]="primaryClasses" [routerLink]="registerLink()" data-testid="register">{{
                    registerLabel()
                }}</a>
            }
        </zx-page-header>

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (active.status() === "idle" || active.status() === "loading" || consuming()) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="frame.noHouseTitle" [message]="frame.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
            </zx-empty-state>
        } @else {
            <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">
                {{ help() }}
            </p>
            <div class="grid empty:hidden" aria-live="polite">
                @if (readOnly()) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                                frame.readOnlyNote
                            }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            @if (roleState() === "failed") {
                <zx-error-state
                    [compact]="true"
                    [title]="frame.rosterError"
                    [message]="texts.unknown.review"
                    (retry)="retryRoster()"
                    data-testid="roster-error"
                />
            }
            <zx-tabs
                [idPrefix]="tabPrefix"
                [label]="frame.tabsLabel"
                [options]="tabOptions"
                [value]="tab()"
                (valueChange)="goTo($event)"
            />
            <div role="tabpanel" id="li-panel" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
                <ng-container [ngTemplateOutlet]="content()" />
            </div>
        }
    `,
})
export class LiFrameComponent {
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly tab = input.required<FrameTab>();
    readonly busy = input(false);
    readonly refresh = output();
    // El contenido se instancia solo con el hogar listo: así ninguna lista pide datos de un hogar a punto de cambiar.
    protected readonly content = contentChild.required(TemplateRef);

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = LI_TEXTS;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "loans", label: LI_TEXTS.frame.tabLoans, controls: "li-panel" },
        { value: "investments", label: LI_TEXTS.frame.tabInvestments, controls: "li-panel" },
    ];
    protected readonly consuming = consumeHogar();
    protected readonly ready = computed(
        () => this.active.status() === "ready" && this.active.activeId() !== null && !this.consuming(),
    );
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () => this.ready() && (this.auth.role() === "READER" || (this.roleState() === "ready" && !this.ctx().canWrite)),
    );
    protected readonly canRegister = computed(() =>
        this.tab() === "loans" ? this.ctx().canWrite : this.ctx().manager,
    );
    protected readonly title = computed(() =>
        this.tab() === "loans" ? this.frame.loansTitle : this.frame.investmentsTitle,
    );
    protected readonly help = computed(() =>
        this.tab() === "loans" ? this.frame.loansHelp : this.frame.investmentsHelp,
    );
    protected readonly registerLabel = computed(() =>
        this.tab() === "loans" ? this.frame.registerLoan : this.frame.registerInvestment,
    );
    protected readonly registerLink = computed(() =>
        this.tab() === "loans" ? "/prestamos/nuevo" : "/inversiones/nueva",
    );
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : this.texts.household(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (this.ready() && id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
    }

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected goTo(value: string): void {
        const next: FrameTab = value === "investments" ? "investments" : "loans";
        if (next === this.tab()) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role='tablist']") != null;
        void this.router.navigate([next === "loans" ? "/prestamos" : "/inversiones"]).then(() => {
            // El shell mueve el foco al contenido en cada navegación; quien cambia de pestaña con el teclado debe conservarlo.
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${next}`)?.focus({ preventScroll: true }), 80);
            }
        });
    }
}
