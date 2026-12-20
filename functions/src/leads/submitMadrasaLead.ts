import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db, messaging } from "../config/admin";

const ALLOWED_ORIGINS = new Set([
  "https://suffah.nooreharam.com",
  "https://www.suffah.nooreharam.com",
  "https://madrasa-app-50d6c.web.app",
  "https://madrasa-app-50d6c.firebaseapp.com",
]);

function applyCors(req: any, res: any): void {
  const origin = String(req.headers?.origin || "").trim();
  if (ALLOWED_ORIGINS.has(origin) || origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:")) {
    res.set("Access-Control-Allow-Origin", origin);
  } else {
    res.set("Access-Control-Allow-Origin", "https://suffah.nooreharam.com");
  }
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
}

function sanitizeText(val: unknown, maxLen: number): string {
  return Array.from(String(val ?? ""), (ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? " " : ch;
  })
    .join("")
    .trim()
    .slice(0, maxLen);
}

export const submitMadrasaLead = onRequest(
  {
    region: "us-central1",
    invoker: "public",
    maxInstances: 10,
  },
  async (req, res) => {
    applyCors(req, res);

    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }
    if (req.method !== "POST") {
      res.status(405).json({ ok: false, error: "Method not allowed" });
      return;
    }

    try {
      const body = typeof req.body === "object" && req.body ? req.body : {};
      const madrasaName = sanitizeText(body.madrasaName, 140);
      const mudirName = sanitizeText(body.mudirName, 120);
      const whatsapp = sanitizeText(body.whatsapp, 40);
      const city = sanitizeText(body.city, 120);
      const approxStudents = sanitizeText(body.approxStudents || "Not specified", 40);
      const notes = sanitizeText(body.notes || "", 500);
      const sourcePage = sanitizeText(body.sourcePage || "/", 120);
      const utmSource = sanitizeText(body.utm_source || "", 80);
      const utmMedium = sanitizeText(body.utm_medium || "", 80);
      const utmCampaign = sanitizeText(body.utm_campaign || "", 80);

      const digits = whatsapp.replace(/\D/g, "");
      if (madrasaName.length < 2 || mudirName.length < 2 || digits.length < 7 || city.length < 2) {
        res.status(400).json({ ok: false, error: "Please provide madrasaName, mudirName, valid whatsapp, and city." });
        return;
      }

      const forwardedFor = String(req.headers["x-forwarded-for"] || req.ip || "unknown").split(",")[0].trim();
      const rateKey = forwardedFor.replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 64) || "unknown";
      const rateRef = db.collection("lead_rate_limits").doc(rateKey);

      const allowed = await db.runTransaction(async (tx) => {
        const snap = await tx.get(rateRef);
        const now = Date.now();
        if (snap.exists) {
          const data = snap.data() || {};
          const windowStart = Number(data.windowStartMs || 0);
          const count = Number(data.count || 0);
          if (now - windowStart < 15 * 60 * 1000) {
            if (count >= 5) return false;
            tx.update(rateRef, { count: count + 1, updatedAtMs: now });
            return true;
          }
        }
        tx.set(rateRef, { windowStartMs: now, updatedAtMs: now, count: 1 });
        return true;
      });

      if (!allowed) {
        res.status(429).json({ ok: false, error: "Too many submissions. Please try again shortly." });
        return;
      }

      const leadRef = await db.collection("madrasa_leads").add({
        madrasa_name: madrasaName,
        contact_name: mudirName,
        whatsapp_number: whatsapp,
        whatsapp_digits: digits,
        city_country: city,
        approx_students: approxStudents,
        notes,
        source_page: sourcePage,
        ...(utmSource ? { utm_source: utmSource } : {}),
        ...(utmMedium ? { utm_medium: utmMedium } : {}),
        ...(utmCampaign ? { utm_campaign: utmCampaign } : {}),
        status: "new",
        created_at: FieldValue.serverTimestamp(),
        created_at_ms: Date.now(),
      });

      // Notify super_admin devices with sanitized non-PII push alert
      void (async () => {
        try {
          const superSnap = await db.collection("users").where("role", "==", "super_admin").limit(20).get();
          const tokenSet = new Set<string>();
          for (const d of superSnap.docs) {
            const st = String(d.data()?.status || "approved");
            if (st !== "approved" && st !== "active") continue;
            const tokDoc = await db.collection("user_tokens").doc(d.id).get();
            if (tokDoc.exists) {
              const td = tokDoc.data() || {};
              const cand = String(td.fcmToken || td.token || "").trim();
              if (cand && !cand.startsWith("ExponentPushToken[") && !cand.startsWith("ExpoPushToken[")) {
                tokenSet.add(cand);
              }
            }
          }
          if (tokenSet.size > 0) {
            await messaging.sendEachForMulticast({
              tokens: Array.from(tokenSet),
              notification: {
                title: "New Madrasa Inquiry (Suffah Portal)",
                body: "A new madrasa submitted an onboarding request. Review in Owner Console / WhatsApp.",
              },
              data: {
                type: "madrasa_lead",
                lead_id: leadRef.id,
              },
              android: { priority: "high" },
            });
          }
        } catch (err) {
          logger.warn("[submitMadrasaLead] Super admin push skipped:", err);
        }
      })();

      res.status(200).json({ ok: true, leadId: leadRef.id });
    } catch (err: any) {
      logger.error("[submitMadrasaLead] Unexpected error:", err?.message || err);
      res.status(500).json({ ok: false, error: "Failed to record inquiry." });
    }
  }
);
