import { Router, type IRouter } from "express";
import { storage } from "../storage.js";
import { stripeService } from "../stripeService.js";

const router: IRouter = Router();

router.get("/stripe/products", async (_req, res) => {
  try {
    const rows = await storage.listProductsWithPrices();
    const productsMap = new Map<string, any>();
    for (const row of rows as any[]) {
      if (!productsMap.has(row.product_id)) {
        productsMap.set(row.product_id, {
          id: row.product_id,
          name: row.product_name,
          description: row.product_description,
          prices: [],
        });
      }
      if (row.price_id) {
        productsMap.get(row.product_id).prices.push({
          id: row.price_id,
          unit_amount: row.unit_amount,
          currency: row.currency,
          recurring: row.recurring,
        });
      }
    }
    res.json({ data: Array.from(productsMap.values()) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/stripe/checkout", async (req, res) => {
  try {
    const { priceId, userId, email } = req.body as { priceId: string; userId: string; email?: string };
    if (!priceId || !userId) {
      return res.status(400).json({ error: "priceId and userId are required" });
    }

    let user = await storage.getUser(userId);
    if (!user) {
      user = await storage.upsertUser(userId, email);
    }

    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripeService.createCustomer(email ?? userId, userId);
      await storage.updateUserStripeInfo(userId, { stripeCustomerId: customer.id });
      customerId = customer.id;
    }

    const host = req.headers.origin ?? `${req.protocol}://${req.get("host")}`;
    const session = await stripeService.createCheckoutSession(
      customerId,
      priceId,
      `${host}/?checkout=success`,
      `${host}/?checkout=cancel`
    );

    res.json({ url: session.url });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/stripe/portal", async (req, res) => {
  try {
    const { userId } = req.body as { userId: string };
    if (!userId) return res.status(400).json({ error: "userId is required" });

    const user = await storage.getUser(userId);
    if (!user?.stripeCustomerId) {
      return res.status(404).json({ error: "No Stripe customer found" });
    }

    const host = req.headers.origin ?? `${req.protocol}://${req.get("host")}`;
    const portal = await stripeService.createPortalSession(user.stripeCustomerId, host);
    res.json({ url: portal.url });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
