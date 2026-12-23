---
type: improved
---

## Price your deliveries per mile or per kilometer

In Settings > Delivery, "Distance unit" chooses between kilometers and miles. Your price, your maximum distance and the price simulator are then in that unit, and so are the distances your customers read on your storefront and at checkout, and those on your reservations. The distance shown is the one the fee is computed from: 10.3 mi at $2 per mile is $20.60. When you switch, the price and the maximum distance are converted on screen for you to adjust, and nothing changes until you save. A maximum distance can now be shorter than 1.

A new store in the United States or the United Kingdom starts in miles, any other store in kilometers. Existing stores stay in kilometers, and changing your country never changes the unit. A reservation keeps the unit its delivery was priced in.

For an integration, `GET /settings` (MCP: `settings_get`) and `PATCH /settings/delivery` (MCP: `settings_update_delivery`) take and give `distanceUnit` (`km` or `mi`), `pricePerDistanceUnit` and `maximumDistance`, both in the store's unit. `GET /reservations/{id}` (MCP: `reservations_get`) gives `distanceUnit`, `deliveryDistance` and `returnDistance`. The fields named after the kilometer (`pricePerKm`, `maximumDistanceKm`, `deliveryDistanceKm`, `returnDistanceKm`) work as before for a store in kilometers. In miles they are `null`, and sending `pricePerKm` or `maximumDistanceKm` is refused with `DISTANCE_UNIT_MISMATCH`. `PATCH /settings/delivery` now refuses a field it does not know instead of ignoring it.

Self-hosting: migration `0141` adds `reservations.delivery_distance_unit`, `km` for every existing reservation, and keeps delivery distances to the meter. The image applies it at start-up.
