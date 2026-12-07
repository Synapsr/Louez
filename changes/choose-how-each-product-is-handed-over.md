---
type: new
---

## Choose how each product is handed over

Turn on "Customize per product" in Settings > Delivery (shown once delivery is on, off by default), and each product gets its own pickup and delivery, in the "Pickup and delivery" section of the product form: your store's setting (the default), pickup only, delivery required, or your customer's choice. Until then, and while delivery is off, every product follows your delivery settings and the product form shows no such section. Turned off later, the modes you chose are kept, and apply again once you turn it back on. A product that sets its own shows "Pickup only" or "Delivery required" on its page, on its card and in the cart. A pickup-only product is picked up even when your store delivers every booking; a delivery-required product is delivered and collected, never picked up.

A reservation cannot hold a pickup-only product and a delivery-required one: the cart and the checkout name them and ask your customer to make two reservations. The same rule applies to the reservations you create or edit in the dashboard and to those an assistant or the API creates. A delivery-required product cannot be booked while your store's address is not on the map: the product form, the cart and your launch checklist say so.

The minimum order for delivery now applies only to a delivery your customer chooses: an order that must be delivered, by your store's setting or by its products, is never refused for its amount. In a store that delivers every booking, a reservation you create by hand now asks for the collection address too, as the checkout always has.

Self-hosting: migration 0121 adds the `delivery_mode` column to products, set to the store's setting for every existing product. The image applies it at start-up.
