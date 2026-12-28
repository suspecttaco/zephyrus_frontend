import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { nextSectionId } from "./section-id";

@Component({
    selector: "zx-profile-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-5 sm:p-gutter-lg"
            [class.max-sm:gap-gutter-sm]="tight()"
            [attr.aria-labelledby]="headingId"
        >
            <div class="flex flex-col gap-gutter-xs">
                <h2 [id]="headingId" class="font-headline text-title-lg text-on-surface sm:font-title sm:text-title-md">
                    {{ title() }}
                </h2>
                @if (description(); as text) {
                    <p class="text-body-md text-on-surface-variant text-pretty">{{ text }}</p>
                }
            </div>
            <ng-content />
        </section>
    `,
})
export class ProfileSectionComponent {
    readonly title = input.required<string>();
    readonly tight = input(false);
    readonly description = input<string>();
    protected readonly headingId = nextSectionId();
}
