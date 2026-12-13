import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { MAX_ACCOUNT_IDS, normalizeSelection } from "./all-movements-filters";
import { MOVEMENT_TEXTS } from "./movements-texts";

export interface AccountOption {
    id: string;
    name: string;
}

let nextGroupId = 0;

const OPTION =
    "flex min-h-11 min-w-0 cursor-pointer items-center gap-gutter-sm rounded border px-gutter-md font-label text-label-lg " +
    "transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const CHECKED = "border-primary bg-surface-container-low text-primary";
const IDLE = "border-outline-variant bg-surface text-on-surface hover:bg-surface-container-low";
const BLOCKED = "cursor-not-allowed border-outline-variant bg-surface-container text-on-surface-variant";

@Component({
    selector: "zx-account-multi-filter",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex min-w-0 flex-col gap-gutter-sm" },
    template: `
        <span class="font-label text-label-lg text-on-surface" [id]="labelId">{{ texts.accountsLabel }}</span>
        <div role="group" class="flex flex-wrap gap-gutter-sm" [attr.aria-labelledby]="labelId">
            @for (account of accounts(); track account.id) {
                <label [class]="optionClasses(account.id)">
                    <input
                        type="checkbox"
                        class="h-5 w-5 shrink-0 accent-primary"
                        [checked]="isChecked(account.id)"
                        [disabled]="isBlocked(account.id)"
                        (change)="toggle(account.id)"
                    />
                    <span class="min-w-0 truncate">{{ account.name }}</span>
                </label>
            }
        </div>
        @if (limitReached()) {
            <p class="zx-content-in font-label text-label-md text-on-surface-variant" role="status">
                {{ texts.accountsLimit }}
            </p>
        } @else if (overLimit()) {
            <p class="font-label text-label-md text-on-surface-variant">{{ texts.accountsAllHint }}</p>
        }
    `,
})
export class AccountMultiFilterComponent {
    readonly accounts = input.required<readonly AccountOption[]>();
    readonly selected = input<readonly string[]>([]);
    readonly selectedChange = output<readonly string[]>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly labelId = `account-multi-${String(nextGroupId++)}`;
    // Con más de 20 cuentas «todas» no cabe en `accountIds`: se parte de ninguna marcada.
    protected readonly overLimit = computed(() => this.accounts().length > MAX_ACCOUNT_IDS);
    protected readonly limitReached = computed(() => this.selected().length >= MAX_ACCOUNT_IDS);

    protected isChecked(id: string): boolean {
        return this.selected().length === 0 ? !this.overLimit() : this.selected().includes(id);
    }

    protected isBlocked(id: string): boolean {
        return this.limitReached() && !this.selected().includes(id);
    }

    protected optionClasses(id: string): string {
        if (this.isBlocked(id)) {
            return `${OPTION} ${BLOCKED}`;
        }
        return `${OPTION} ${this.isChecked(id) ? CHECKED : IDLE}`;
    }

    protected toggle(id: string): void {
        const current =
            this.selected().length === 0 && !this.overLimit() ? this.accounts().map((a) => a.id) : this.selected();
        const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
        this.selectedChange.emit(normalizeSelection(next, this.accounts().length));
    }
}
