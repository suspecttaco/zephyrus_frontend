import { ServerWake } from "@app/core/connection";

export const AWAKE_SERVER = {
    provide: ServerWake,
    useValue: { isWarm: () => true, ensureAwake: () => Promise.resolve(true) },
};
