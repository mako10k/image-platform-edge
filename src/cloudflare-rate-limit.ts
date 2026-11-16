// R: Adapt Cloudflare's configured rate binding to the provider-independent admission port.
import type { RateAdmission } from "./rate-policy.js";
export { CLOUDFLARE_RATE_POLICY } from "./cloudflare-rate-settings.generated.js";

export interface CloudflareRateBinding {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export function cloudflareRateAdmission(binding: CloudflareRateBinding): RateAdmission {
  return {
    async admit(key) {
      return (await binding.limit({ key })).success;
    },
  };
}
