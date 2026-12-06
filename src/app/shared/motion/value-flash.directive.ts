import { Directive, ElementRef, Injectable, effect, inject, input, untracked } from "@angular/core";

@Injectable({ providedIn: "root" })
export class SeenValues {
    private readonly values = new Map<string, unknown>();

    has(key: string): boolean {
        return this.values.has(key);
    }

    get(key: string): unknown {
        return this.values.get(key);
    }

    remember(key: string, value: unknown): void {
        this.values.set(key, value);
    }
}

@Directive({
    selector: "[zxValueFlash]",
    host: { "(animationend)": "stop()" },
})
export class ValueFlashDirective {
    private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly seen = inject(SeenValues);
    private known = false;
    private previous: unknown;

    readonly zxValueFlash = input<unknown>();
    // Con clave, la comparación sobrevive a la pantalla: así se resalta lo que cambió desde la última vez que se vio la cifra.
    readonly zxValueFlashKey = input<string>();

    constructor() {
        effect(() => {
            const value = this.zxValueFlash();
            const key = this.zxValueFlashKey();
            untracked(() => {
                if (!this.known && key !== undefined && this.seen.has(key)) {
                    this.previous = this.seen.get(key);
                    this.known = true;
                }
                if (this.known && !Object.is(value, this.previous)) {
                    this.flash();
                }
                this.previous = value;
                this.known = true;
                if (key !== undefined) {
                    this.seen.remember(key, value);
                }
            });
        });
    }

    protected stop(): void {
        this.element.classList.remove("zx-value-flash");
    }

    private flash(): void {
        this.element.classList.remove("zx-value-flash");
        this.element.getBoundingClientRect();
        this.element.classList.add("zx-value-flash");
    }
}
