import { resetFormat } from "./app/shared/format/format-settings";
import { silenceCategories } from "./app/testing/categories-stub";
import { silenceLimits } from "./app/testing/limits-stub";
import { assertTimersRestored, captureRealTimers } from "./app/testing/timer-guard";

captureRealTimers();

afterEach(resetFormat);
afterEach(assertTimersRestored);
beforeEach(silenceLimits);
beforeEach(silenceCategories);
