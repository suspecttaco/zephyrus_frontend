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
import { Router } from "@angular/router";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    ErrorStateComponent,
    PageHeaderComponent,
    SkeletonComponent,
    TabsComponent,
    type TabOption,
} from "@app/shared";
import { roleStateOf } from "./reports-context";
import { REPORTS_TEXTS } from "./reports-texts";

const TAB_PREFIX = "rp-tab";
const PATHS: Record<string, string> = { budgets: "/presupuestos", categories: "/categorias" };

@Component({
    selector: "zx-reports-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, NgTemplateOutlet, PageHeaderComponent, SkeletonComponent, TabsComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="frame.reportsTitle" [subtitle]="subtitle()">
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
        </zx-page-header>

        @if (!ready()) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else {
            <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">
                {{ frame.reportsHelp }}
            </p>
            @if (roleState() === "failed") {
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
                value="reports"
                (valueChange)="goTo($event)"
            />
            <div role="tabpanel" id="rp-panel" tabindex="-1" [attr.aria-labelledby]="tabPrefix + '-reports'">
                <ng-container [ngTemplateOutlet]="content()" />
            </div>
        }
    `,
})
export class ReportsFrameComponent {
    private readonly router = inject(Router);
    private readonly directory = inject(MemberDirectory);

    readonly busy = input(false);
    readonly refresh = output();
    protected readonly content = contentChild.required(TemplateRef);

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = REPORTS_TEXTS;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "budgets", label: REPORTS_TEXTS.frame.tabBudgets, controls: "rp-panel" },
        { value: "reports", label: REPORTS_TEXTS.frame.tabReports, controls: "rp-panel" },
        { value: "categories", label: REPORTS_TEXTS.frame.tabCategories, controls: "rp-panel" },
    ];

    protected readonly ready = computed(() => {
        const status = this.active.status();
        return status !== "idle" && status !== "loading";
    });
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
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
        if (!Object.hasOwn(PATHS, value)) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role='tablist']") != null;
        void this.router.navigate([PATHS[value]]).then(() => {
            // El shell mueve el foco al contenido en cada navegación; quien cambia de pestaña con el teclado debe conservarlo.
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${value}`)?.focus({ preventScroll: true }), 80);
            }
        });
    }
}
