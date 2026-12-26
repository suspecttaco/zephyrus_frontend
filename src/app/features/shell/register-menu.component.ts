import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { modalLink, PopoverComponent } from "@app/shared";
import { SHELL_TEXTS } from "./shell-texts";

// Las entradas con modal lo abren sobre la vista actual; las demás navegan a su página.
const ENTRIES = [
    { id: "movement", link: modalLink("movimiento", "nuevo"), label: SHELL_TEXTS.registerMovement, icon: "swap_vert" },
    {
        id: "installment",
        link: modalLink("compras", "nueva"),
        label: SHELL_TEXTS.registerInstallment,
        icon: "credit_card",
    },
    {
        id: "recurring",
        link: modalLink("pago-recurrente", "nuevo"),
        label: SHELL_TEXTS.registerRecurring,
        icon: "autorenew",
    },
    {
        id: "personal-debt",
        link: modalLink("deuda-personal", "nueva"),
        label: SHELL_TEXTS.registerPersonalDebt,
        icon: "receipt_long",
    },
    {
        id: "group-expense",
        link: modalLink("gasto-grupo", "nuevo"),
        label: SHELL_TEXTS.registerGroupExpense,
        icon: "payments",
    },
] as const;

@Component({
    selector: "zx-register-menu",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [PopoverComponent, RouterLink],
    host: { class: "inline-flex shrink-0" },
    template: `
        @if (canWrite()) {
            <button
                #trigger
                type="button"
                aria-haspopup="dialog"
                class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full bg-primary px-gutter-md font-label text-label-lg whitespace-nowrap text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98] motion-reduce:active:scale-100"
                data-testid="register-menu"
                (click)="open.set(!open())"
            >
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">add</span>
                {{ texts.register }}
            </button>
            <zx-popover
                [(open)]="open"
                [origin]="origin().nativeElement"
                [label]="texts.registerMenu"
                focusTarget="first"
            >
                <div class="flex w-56 flex-col gap-gutter-xs">
                    @for (entry of entries; track entry.id) {
                        <a
                            class="flex min-h-11 items-center gap-gutter-sm rounded-md px-gutter-sm font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [routerLink]="entry.link"
                            [relativeTo]="null"
                            [queryParamsHandling]="isModal(entry.link) ? 'preserve' : ''"
                            (click)="open.set(false)"
                        >
                            <span
                                class="material-symbols-outlined shrink-0 text-title-lg text-primary"
                                aria-hidden="true"
                                >{{ entry.icon }}</span
                            >
                            {{ entry.label }}
                        </a>
                    }
                </div>
            </zx-popover>
        }
    `,
})
export class RegisterMenuComponent {
    private readonly auth = inject(AuthService);

    protected readonly texts = SHELL_TEXTS;
    protected readonly entries = ENTRIES;
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });
    protected readonly open = signal(false);

    protected isModal(link: unknown): boolean {
        return typeof link !== "string";
    }
}
