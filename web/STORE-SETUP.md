# LVOF store: switching on checkout

Checkout uses **LVOF's own Stripe account**. Money goes straight to LVOF; Stripe charges 2.9% + 30¢ per card order. There is no monthly fee for Stripe Checkout.

Orders are saved in Netlify Blobs (`lvof-orders`), and customer photos in `lvof-order-photos`. Both come with Netlify, no extra service.

## 1. Stripe (LVOF's account)

1. Whoever owns LVOF's Stripe account adds Jeff as a team member (Settings > Team). If LVOF has no Stripe account yet, LVOF opens one in its own name.
2. Turn on receipts: Settings > Customer emails > "Successful payments". Stripe then emails every customer a receipt.
3. Developers > API keys: create a **restricted key** (or use the secret key) and copy it.
4. Developers > Webhooks > Add endpoint:
   - URL: `https://<your site>/api/stripe-webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`
   - Copy the signing secret (starts with `whsec_`).

Do steps 3 and 4 in **test mode** first, then again in live mode.

## 2. Netlify environment variables (Site configuration > Environment variables, scope: Functions)

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | key from step 1.3 |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` from step 1.4 |
| `SITE_URL` | optional, e.g. `https://lvof.org` (defaults to the address the request came in on) |
| `STRIPE_AUTOMATIC_TAX` | optional, `true` to have Stripe Tax add sales tax (Stripe charges 0.5% per order) |
| `ORDER_WEBHOOK_URL` | optional, a Zapier "Catch Hook" URL; each paid order is posted there as flat fields for a Google Sheet row |

Redeploy after adding them. Until `STRIPE_SECRET_KEY` is set, the Checkout button just says checkout isn't switched on yet.

## 3. Before going live

- **Shipping price** is a placeholder: $9.95 flat in `src/lib/shipping.ts`.
- **Product prices** in `src/lib/products.ts` don't all match the current lvof.org store. Check them.
- Test with Stripe test card `4242 4242 4242 4242`, any future date, any CVC, on a deploy preview.

## Order log in Zapier

Two ways:
- **Free Zapier plan:** Stripe trigger on new payments, then Google Sheets "Create row". Each payment carries `order_number` and `items` in its metadata, and photo links are in the order saved on the site.
- **Paid Zapier plan:** set `ORDER_WEBHOOK_URL` to a Catch Hook. Every paid order arrives with ship-to address, items, personalization and photo links ready for a sheet row and for vendor and customer emails.
