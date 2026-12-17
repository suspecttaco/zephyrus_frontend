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
import { contextFor, roleStateOf } from "./reports-context";
import { REPORTS_TEXTS } from "./reports-texts";

export type FrameTab = "budgets" | "reports" | "categories";
// «required»: sin hogar no hay nada que ver; «optional»: hay contenido sin hogar (el reporte mensual); «none»: catálogo global.
export type HouseholdGate = "required" | "optional" | "none";

const TAB_PREFIX = "rp-tab";
const PATHS: Record<FrameTab, string> = { budgets: "/presupuestos", reports: "/reportes", categories: "/categorias" };

@Component({
    selector: "zx-reports-frame",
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
            @if (ready() && tab() === "budgets" && ctx().canWrite) {
                <a zxPageActions [class]="primaryClasses" routerLink="/presupuestos/nuevo" data-testid="register">{{
                    frame.registerBudget
                }}</a>
            }
            @if (ready() && tab() === "categories" && isSystemAdmin()) {
                <button
                    zxPageActions
                    type="button"
                    [class]="primaryClasses"
                    data-testid="new-category"
                    (click)="newCategory.emit()"
                >
                    {{ frame.newCategory }}
                </button>
            }
        </zx-page-header>

        @if (gate() !== "none" && active.status() === "error" && gate() === "required") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (gate() !== "none" && (active.status() === "idle" || active.status() === "loading")) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (gate() === "required" && active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="frame.noHouseTitle" [message]="frame.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{ frame.goToGroup }}</a>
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
            @if (gate() !== "none" && roleState() === "failed") {
                <zx-error-state
                    [compact]="true"
                    [title]="frame.rosterError"
                    [message]="texts.review"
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
            <div role="tabpanel" id="rp-panel" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-' + tab()">
                <ng-container [ngTemplateOutlet]="content()" />
            </div>
        }
    `,
})
export class ReportsFrameComponent {
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly tab = input.required<FrameTab>();
    readonly gate = input<HouseholdGate>("required");
    readonly busy = input(false);
    readonly refresh = output();
    readonly newCategory = output();
    protected readonly content = contentChild.required(TemplateRef);

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = REPORTS_TEXTS;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "budgets", label: REPORTS_TEXTS.frame.tabBudgets, controls: "rp-panel" },
        { value: "reports", label: REPORTS_TEXTS.frame.tabReports, controls: "rp-panel" },
        { value: "categories", label: REPORTS_TEXTS.frame.tabCategories, controls: "rp-panel" },
    ];

    protected readonly ready = computed(() => {
        if (this.gate() === "none") {
            return true;
        }
        const status = this.active.status();
        if (status === "idle" || status === "loading") {
            return false;
        }
        return this.gate() === "optional" || (status === "ready" && this.active.activeId() !== null);
    });
    protected readonly isSystemAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () =>
            this.tab() === "budgets" &&
            this.ready() &&
            (this.auth.role() === "READER" || (this.roleState() === "ready" && !this.ctx().canWrite)),
    );
    protected readonly title = computed(() => {
        const frame = this.frame;
        return { budgets: frame.budgetsTitle, reports: frame.reportsTitle, categories: frame.categoriesTitle }[
            this.tab()
        ];
    });
    protected readonly help = computed(() => {
        const frame = this.frame;
        return { budgets: frame.budgetsHelp, reports: frame.reportsHelp, categories: frame.categoriesHelp }[this.tab()];
    });
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return this.gate() === "none" || name === undefined ? undefined : this.texts.household(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (this.gate() !== "none" && this.ready() && id !== null) {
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
        const next: FrameTab = value === "reports" || value === "categories" ? value : "budgets";
        if (next === this.tab()) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role='tablist']") != null;
        void this.router.navigate([PATHS[next]]).then(() => {
            // El shell mueve el foco al contenido en cada navegación; quien cambia de pestaña con el teclado debe conservarlo.
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${next}`)?.focus({ preventScroll: true }), 80);
            }
        });
    }
}
