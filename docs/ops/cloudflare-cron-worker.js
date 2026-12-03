// docs/ops/cloudflare-cron-worker.js
// Cloudflare Worker scheduled trigger for FOODXO background outbox dispatch & unpaid order expiry.
// Configure CRON_SECRET & APP_BASE_URL in Cloudflare Worker Secrets/Variables.
//
// wrangler.toml triggers:
// [triggers]
// crons = ["*/2 * * * *", "*/5 * * * *", "*/15 * * * *"]

async function invokeCronEndpoint(baseUrl, path, secret) {
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
  });

  const payload = await response.text();
  if (!response.ok) {
    throw new Error(`Cron ${path} failed with status ${response.status}: ${payload.slice(0, 200)}`);
  }

  return payload;
}

const cloudflareCronWorker = {
  async scheduled(controller, env, ctx) {
    const baseUrl = env.APP_BASE_URL || "https://foodxo.in";
    const secret = env.CRON_SECRET;

    if (!secret) {
      throw new Error("Missing CRON_SECRET in Cloudflare Worker environment.");
    }

    const work = async () => {
      if (controller.cron === "*/5 * * * *") {
        await invokeCronEndpoint(baseUrl, "/api/cron/expire-orders", secret);
      } else if (controller.cron === "*/15 * * * *") {
        await invokeCronEndpoint(baseUrl, "/api/cron/reconcile-payments", secret);
      } else {
        await invokeCronEndpoint(baseUrl, "/api/cron/dispatch-notifications", secret);
      }
    };

    ctx.waitUntil(work());
  },
};

export default cloudflareCronWorker;
