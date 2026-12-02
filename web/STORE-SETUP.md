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
| `ORDER_WEBHOOK_URL` | optional, a Zapier "Catch Hook" URL; each paid order is posted there as flat fields for a Google Sheet row (`event: "paid"`), and each shipped order too (`event: "shipped"`, with tracking) |
| `SHIPPO_API_KEY` | optional, Shippo API key; start with the test key (`shippo_test_...`), swap in the live key to go live. Leave unset and Shippo is skipped |
| `SHIPPO_WEBHOOK_TOKEN` | a long random string you make up (e.g. 40 letters and numbers); it goes on the end of the Shippo webhook address below |

Redeploy after adding them. Until `STRIPE_SECRET_KEY` is set, the Checkout button just says checkout isn't switched on yet.

## 3. Before going live

- **Shipping price** is a placeholder: $9.95 flat in `src/lib/shipping.ts`.
- **Product prices** in `src/lib/products.ts` don't all match the current lvof.org store. Check them.
- Test with Stripe test card `4242 4242 4242 4242`, any future date, any CVC, on a deploy preview.

## Shipping with Shippo

How it works: when an order is paid, it's sent to Shippo as an order (no label is bought). You open Shippo's **Orders** page, pick the box and service, and buy the label there, so nothing charges the Shippo card without you clicking. When the label is bought, Shippo tells the site, the tracking number is saved on the order, and a `shipped` event goes to Zapier for the shipped email.

Lines made by Signs365 (victim banners) ship straight from them and are left out of Shippo. If an order has only those, nothing goes to Shippo.

1. In Shippo: **Settings > Addresses**, set the default sender (ship-from) address. Orders use it.
2. **Settings > Packages**, add the boxes and mailers you use (e.g. a yard sign box, a sticker mailer) so they're one click when buying a label.
3. **Settings > API**, copy the test key into `SHIPPO_API_KEY` in Netlify.
4. **Settings > API > Webhooks** (or portal.goshippo.com/api-config/webhooks), add two webhooks, both to
   `https://<site>/api/shippo-webhook?token=<SHIPPO_WEBHOOK_TOKEN>`
   for the events `transaction_created` and `transaction_updated`. Use Test mode while on the test key.
5. Weigh a packed unit of each product and put the ounces in `unitWeightOz` in `src/lib/shipping.ts` (the numbers there now are placeholders).
6. Test: pay a test order with card 4242, find it in Shippo's Orders page as `LV-...`, buy a test label, and check that the order shows a tracking number (and the Zap gets the `shipped` event).
7. Go live: swap in the live key, re-add the webhooks in Live mode, and put a card on file in Shippo for labels.

If a label is bought outside the Orders page, type the order number (`LV-...`) in the label's reference field so the tracking finds its order. Failing that, it matches on the recipient's name and ZIP.

## Order log in Zapier

Two ways:
- **Free Zapier plan:** Stripe trigger on new payments, then Google Sheets "Create row". Each payment carries `order_number` and `items` in its metadata, and photo links are in the order saved on the site.
- **Paid Zapier plan:** set `ORDER_WEBHOOK_URL` to a Catch Hook. Every paid order arrives with ship-to address, items, personalization and photo links ready for a sheet row and for vendor and customer emails.
