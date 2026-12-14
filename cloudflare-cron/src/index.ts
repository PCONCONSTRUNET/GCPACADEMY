export interface Env {
  APP_URL: string;
  CRON_SECRET?: string;
}

const worker = {
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    const baseUrl = (env.APP_URL || "").replace(/\/+$/, "");
    if (!baseUrl || baseUrl.includes("localhost")) {
      console.log("APP_URL ainda não está configurada para produção.");
      return;
    }

    const headers: Record<string, string> = {};
    if (env.CRON_SECRET) {
      headers.Authorization = `Bearer ${env.CRON_SECRET}`;
    }

    const res = await fetch(`${baseUrl}/api/cron/billing-reminders`, {
      method: "GET",
      headers,
    });
    console.log("billing-reminders status:", res.status);
  },

  async fetch(): Promise<Response> {
    return new Response("mentoria-gcp-cron ok", { status: 200 });
  },
};

export default worker;
