import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type AvatarSize = "sm" | "md" | "lg";
export type AvatarTone = "primary" | "neutral";

export function initials(name: string | null | undefined): string {
    const words = (name ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (words.length === 0) {
        return "?";
    }
    return words.map((word) => (Array.from(word)[0] ?? "").toLocaleUpperCase("es-MX")).join("");
}

const SIZES: Record<AvatarSize, string> = {
    sm: "w-7 h-7 text-label-sm",
    md: "w-8 h-8 text-label-md",
    lg: "w-11 h-11 text-label-lg",
};

const TONES: Record<AvatarTone, string> = {
    primary: "bg-primary text-on-primary",
    neutral: "bg-surface-container text-on-surface",
};

@Component({
    selector: "zx-avatar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "[class]": "classes()",
        "[attr.aria-hidden]": "'true'",
    },
    template: `{{ text() }}`,
})
export class AvatarComponent {
    readonly name = input<string | null>();
    readonly size = input<AvatarSize>("md");
    readonly tone = input<AvatarTone>("primary");

    protected readonly text = computed(() => initials(this.name()));
    protected readonly classes = computed(
        () =>
            `inline-flex shrink-0 select-none items-center justify-center rounded-full font-label ${SIZES[this.size()]} ${TONES[this.tone()]}`,
    );
}
