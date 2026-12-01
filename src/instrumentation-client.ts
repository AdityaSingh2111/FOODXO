// src/instrumentation-client.ts
// Next.js client-side startup hook executed synchronously before React hydration.
// Disables Zod v4 JIT compilation in the browser so CSP script-src blocks are not triggered.
import { z } from "zod";

// Zod v4's default JIT mode probes `new Function("")` during schema construction, which
// triggers a Chrome CSP `script-src` violation even though Zod catches and ignores the error.
z.config({ jitless: true });
