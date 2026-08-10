import { randomUUID } from "node:crypto";

import type { PaymentOutcome } from "@repo/db";

export interface ChargeRequest {
  bookingId: string;
  amountCents: number;
  /** The mock provider takes the desired outcome instead of a real card. */
  outcome: PaymentOutcome;
}

export interface ChargeResult {
  ref: string;
  ok: boolean;
  failureReason?: string;
}

export interface PaymentGateway {
  charge(req: ChargeRequest): Promise<ChargeResult>;
  refund(ref: string): Promise<void>;
}

const simulateNetwork = () =>
  new Promise((resolve) => setTimeout(resolve, 15));

/**
 * Stand-in for Stripe/etc. Deterministic (the caller picks the outcome) so
 * tests and the demo are reproducible, with a small artificial latency so the
 * pay step behaves like a real out-of-process call — which is exactly why the
 * charge must happen OUTSIDE the seat-claim transaction.
 */
export const mockPaymentGateway: PaymentGateway = {
  async charge({ outcome }) {
    await simulateNetwork();
    const ref = `mock_ch_${randomUUID().slice(0, 8)}`;
    return outcome === "success"
      ? { ref, ok: true }
      : { ref, ok: false, failureReason: "card_declined" };
  },

  async refund() {
    await simulateNetwork();
  },
};
