<div align="right">

**English** · [Français](README.fr.md)

</div>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.png">
  <img src=".github/assets/logo.png" alt="" width="72" height="72">
</picture>

# Louez

**The rental software that fits your trade.**

By the hour, the day or the weekend, you set your prices.<br>
Louez brings your online and walk-in bookings together in one calendar.

Open source: use it on [Louez Cloud](https://louez.io/en) or run it on your own server.

[![Latest release](https://img.shields.io/github/v/release/Synapsr/Louez?label=release&color=100E0B)](CHANGELOG.md)
[![Docker pulls](https://img.shields.io/docker/pulls/synapsr/louez?color=100E0B&logo=docker&logoColor=white)](https://hub.docker.com/r/synapsr/louez)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-100E0B)](LICENSE)

[Explore the demo](https://app.louez.io/demo?locale=en) · [Louez Cloud](https://louez.io/en) · [Self-host](#self-host-in-one-command) · [Changelog](CHANGELOG.md)

</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/home.dark.webp">
  <img src=".github/assets/screens/home.light.webp" alt="The Louez dashboard home: pending requests, today's pickups and returns, and the month's takings, bookings and new customers" width="100%">
</picture>

<p align="center"><sub>Your day at a glance: requests to answer, today's pickups and returns, the month's numbers</sub></p>

## What Louez is

Louez is equipment rental software for independent rental businesses: bikes, ski and outdoor, events, audiovisual, tools, boats and water sports, childcare equipment. It brings together the online store, bookings, stock, payments, deposits and contracts.

Louez was launched in 2024 by a team based in Brest, France, that runs its own rental business. The code is open source, and Louez Cloud hosts its data in France and the European Union.

https://github.com/user-attachments/assets/02a378f6-bf4a-476f-b5b7-5fa552a80eab

<p align="center"><sub>Louez in 28 seconds (with sound)</sub></p>

<details>
<summary>Watch the 55-second product walkthrough (online store to planning, no sound)</summary>

https://github.com/user-attachments/assets/63f9c135-230a-4fe5-9b5c-caf980742ca2

<p align="center"><sub>One booking, from the online store to the planning, in 55 seconds (no sound)</sub></p>

</details>

<table>
  <tr>
    <td width="50%" align="center"><a href=".github/assets/screens/storefront.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/storefront.dark.webp"><img src=".github/assets/screens/storefront.light.webp" alt="A rental business's online store: dates to pick, then the catalogue"></picture></a><br><sub>Your online store</sub></td>
    <td width="50%" align="center"><a href=".github/assets/screens/planning.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/planning.dark.webp"><img src=".github/assets/screens/planning.light.webp" alt="The planning: each unit's bookings across the week"></picture></a><br><sub>Planning by unit</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><a href=".github/assets/screens/reservations.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/reservations.dark.webp"><img src=".github/assets/screens/reservations.light.webp" alt="The reservations list with statuses, payments and signed contracts"></picture></a><br><sub>Reservations</sub></td>
    <td width="50%" align="center"><a href=".github/assets/screens/reservation.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/reservation.dark.webp"><img src=".github/assets/screens/reservation.light.webp" alt="A reservation with its items, payment, deposit, invoice and contract"></picture></a><br><sub>A reservation</sub></td>
  </tr>
</table>

<p align="center"><a href="https://app.louez.io/demo?locale=en">Explore the demo</a> in your browser, no account needed</p>

## Why Louez

- **One file per rental.** Payment, deposit and contract sit on the same reservation, from the booking to the return.
- **Live stock.** Each unit is tracked, so the same bike or pair of skis can't be booked twice.
- **Your prices, your way.** Long-term discounts, seasons, promo codes and a deposit per product.
- **Open code.** You can read what the software does with your customers, bookings and contracts, export your data, or move to your own server. The tool can't vanish overnight.
- **13 languages.** English, French, German, Spanish, Italian, Dutch, Polish, Portuguese, Chinese, Japanese, Russian, Indonesian and Korean.

## Cloud or self-hosted

The same software in all three, with every feature. What changes is who runs the infrastructure.

|                     | Louez Cloud                                | Self-hosted                                 | Managed self-host                                   |
| ------------------- | ------------------------------------------ | ------------------------------------------- | --------------------------------------------------- |
| Who runs it         | Our team                                   | You                                         | Our team, on your servers                           |
| Hosting             | France and the European Union              | Your server                                 | Your infrastructure                                 |
| Setup               | Live in 2 minutes, nothing to install      | `docker compose up -d`                      | Installed and configured by our team                |
| Updates and backups | Automatic                                  | By you                                      | By our team                                         |
| Email               | Included                                   | Your SMTP server                            | Configured for you                                  |
| Cost                | [See pricing](https://louez.io/en/pricing) | €0, plus a server (about €5–10 a month)     | Custom quote                                        |
|                     | **[Open my store](https://louez.io/en)**   | **[Install it](#self-host-in-one-command)** | **[Talk to the team](https://louez.io/en/contact)** |

Managed self-host is meant for public organizations, franchises and sovereignty requirements. On your own server, SMS, AI and telephony also run on providers you connect yourself.

<a name="-self-host-in-one-command"></a>

## Self-host in one command

```bash
git clone https://github.com/Synapsr/Louez.git
cd Louez
docker compose up -d
```

Open [http://localhost:3000](http://localhost:3000), create your account and set up your store. The online store is served at the root of the site and the dashboard at `/dashboard`.

The bundled [docker-compose.yml](docker-compose.yml) runs everything Louez needs:

- **MySQL 8.4.** The schema installs itself on first boot, and migrations run at every start.
- **Image storage.** A private MinIO bucket, served by the app under `/files`: no extra port, no CDN.
- **Background removal.** A private worker built on the MIT-licensed `rembg` cuts out product photos without an API key.
- **No secret to generate.** An auth secret is created on first start and kept in the `louez_data` volume.
- **No email server required.** Sign in with a password, and add an SMTP provider later to send email.
- **Single-store mode.** The instance hosts your store.

Plan for at least 2 GB of RAM for the whole stack, 4 GB for comfortable headroom in production. The image worker uses about 450 MB once loaded.

### Upgrading

```bash
docker compose pull
docker compose up -d
```

Migrations apply when the app starts. Images are tagged by version (`3.0.0`, `3.0`, `3`) and `latest`. To stay on a major version, set `LOUEZ_IMAGE_TAG=3` in a `.env` file next to the compose file. Each release lists what self-hosters need to know in the [changelog](CHANGELOG.md).

### Your own domain

Put a reverse proxy with TLS (Caddy, Nginx, Traefik) in front of port 3000 and set two variables in the `.env` file:

```bash
NEXT_PUBLIC_APP_URL="https://rentals.example.com"
AUTH_URL="https://rentals.example.com"
```

### Hosting panels and one-click deploy

The bundled Compose stack imports into **EasyPanel, Dokploy, Coolify, CapRover or Portainer** and deploys the app, MySQL, MinIO and the background-removal worker together. The published `synapsr/louez` image also runs on its own in single-store mode with a MySQL database; background removal then needs its companion `synapsr/louez-background-removal` service.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Synapsr/Louez)
[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy?template=https://github.com/Synapsr/Louez)

The Render blueprint deploys the app, MySQL and private MinIO storage. On Heroku, image uploads stay off until you set your own S3 bucket. Neither includes the background-removal worker.

### Several stores on one instance

Louez can also run several stores, the way [louez.io](https://louez.io/en) does: one subdomain for the dashboard and one per store. Set `LOUEZ_MODE=platform` and the domain variables documented in [.env.example](.env.example). Images default to single-store mode, so an existing multi-store instance needs `LOUEZ_MODE=platform` to keep its subdomains.

<details>
<summary><strong>Environment variables</strong></summary>

<br>

The bundled Compose file sets every required variable. For a custom deployment:

| Variable                                | Required | Description                                                              |
| --------------------------------------- | :------: | ------------------------------------------------------------------------ |
| `DATABASE_URL`                          |   Yes    | MySQL connection string                                                  |
| `NEXT_PUBLIC_APP_URL`                   |   Yes    | Public URL of your app                                                   |
| `NEXT_PUBLIC_APP_DOMAIN`                |   Yes    | Public domain of your app                                                |
| `AUTH_URL`                              |   Yes    | URL users sign in from (usually the app URL)                             |
| `AUTH_SECRET`                           |          | Random secret (generated by the Compose deployment)                      |
| `S3_*`                                  |          | S3-compatible storage for images (MinIO in the Compose deployment)       |
| `LOUEZ_MODE`                            |          | `standalone` (default) or `platform` (several stores, subdomain routing) |
| `LOUEZ_BILLING`                         |          | `off` (default): the instance bills no store                             |
| `LOUEZ_SEARCH_INDEXING`                 |          | `on` (default): stores are indexable. `off` hides a staging instance     |
| `LOUEZ_INSTANCE_NAME`                   |          | Your name in browser titles and the installed app (`Louez` by default)   |
| `LOUEZ_IMAGE_TAG`                       |          | Image tag used by the Compose file (`latest` by default)                 |
| `BACKGROUND_REMOVAL_API_TOKEN`          |          | Shared Bearer token when the image worker is publicly reachable          |
| `AI_IMAGE_OPENAI_API_KEY`               |          | Optional GPT Image enhancement; local background removal is bundled      |
| `SMTP_*`                                |          | Outgoing email. Optional: email features turn off without it             |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` |          | Google sign-in. Optional                                                 |
| `STRIPE_*`                              |          | Online payments. Optional: without it, the store takes booking requests  |

Open the dashboard on `NEXT_PUBLIC_APP_URL` (or `AUTH_URL`) or on an origin listed in `BETTER_AUTH_TRUSTED_ORIGINS` (comma-separated). The in-app assistant refuses requests from any other origin, and the server logs which origin it refused.

AI providers, telephony, SMS, analytics and calendar sync are documented in [.env.example](.env.example) and [apps/web/.env.example](apps/web/.env.example).

</details>

## Features

**Online store.** Your catalogue with live availability, a cart with dates and quantities, and checkout with online payment or a booking request. Your logo and colours, in light and dark. A booking widget for the website you already have. A customer account where customers follow, pay for and extend their rentals.

**Bookings and stock.** A home page that opens on today's pickups and returns and gathers the ones left over from earlier days. A calendar and a planning timeline. Variants, accessories and consumables. Delivery, and several pickup locations. Check-out and check-in inspections with photos, compared side by side.

**Payments and paperwork.** Online payment and deposit holds with Stripe, or payment in person by cash, card, transfer or cheque. Contracts generated as PDF and signed by the customer. Preparation sheets you can print.

**Customers and team.** Customer records with their history, and staff invited with role-based permissions. Notifications by email, SMS, Discord and push. Revenue and occupancy statistics.

**Louez AI.** An online advisor on your store recommends gear from your live catalogue and checks availability for the customer's dates. An AI phone agent answers your line in 8 languages, takes booking requests you review, and can hand over to a person. An assistant opens beside any dashboard page with ⌘J. On a self-hosted instance, you connect your own AI and telephony providers.

**For developers.** A [REST API](https://app.louez.io/api/v1/docs) (`/api/v1`), an MCP server (`/api/mcp`) for Claude, ChatGPT and other agents, and a command-line client in [packages/cli](packages/cli/README.md). Google Calendar and ICS sync, and Tulip insurance.

**On every screen.** A phone layout with a bottom bar, an installable app, passkey sign-in, and contrast and keyboard support that follow the WCAG.

## Development

You need Node.js 22 or later, pnpm 10 and a MySQL 8 database.

```bash
git clone https://github.com/Synapsr/Louez.git
cd Louez
pnpm install

cp .env.example .env.local
cp apps/web/.env.example apps/web/.env.local
cp packages/db/.env.example packages/db/.env   # DATABASE_URL for the schema tools

pnpm db:migrate:run   # create the schema
pnpm dev:web          # http://localhost:3000
```

<details>
<summary><strong>Project structure</strong></summary>

```
louez/
├── apps/
│   ├── web/                 # Next.js app: dashboard, online stores, API, MCP
│   ├── voice-relay/         # Streaming voice bridge for the AI phone agent
│   └── background-removal/  # Image worker (rembg)
├── packages/
│   ├── api/                 # oRPC routers and services
│   ├── auth/                # better-auth configuration
│   ├── db/                  # Drizzle schema and migrations (MySQL)
│   ├── cli/                 # Command-line client for the REST API
│   ├── mcp/                 # MCP server
│   ├── voice/               # Shared voice transport for the phone agent
│   ├── email/  pdf/  ui/    # Emails, contracts, shared components
│   └── ...                  # config, types, utils, validations
└── docker/                  # Production Dockerfiles and entrypoint
```

</details>

<details>
<summary><strong>Scripts</strong></summary>

```bash
pnpm dev:web        # Start the web app in development
pnpm build          # Build for production
pnpm check          # Lint, duplicate audit and type-check
pnpm format:check   # Check formatting
pnpm test           # Run every test suite
pnpm db:migrate:run # Apply pending migrations
pnpm db:generate    # Generate a migration from the schema
pnpm db:studio      # Open Drizzle Studio
```

</details>

**Stack:** Next.js 16, TypeScript, Tailwind CSS 4, Base UI, oRPC, Drizzle ORM with MySQL, better-auth, React Email, React PDF, next-intl, in a pnpm and Turborepo monorepo.

More reading: [architecture of the API and agents](docs/architecture/api-and-agents.md), [AI phone agent](docs/ai-phone-receptionist.md), [adding an integration](docs/integrations/adding-an-integration.md).

## Contributing

Bug reports, translations, documentation fixes and features are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. In short:

- Open an issue before anything larger than a bug fix.
- Sign off every commit (`git commit -s`), per the [DCO](DCO).
- Run `pnpm check`, `pnpm format:check` and `pnpm test` before you open a pull request.

To report a vulnerability, write to [security@louez.io](mailto:security@louez.io) rather than opening an issue. See [SECURITY.md](SECURITY.md).

## License

Louez is licensed under the **GNU AGPLv3** ([LICENSE](LICENSE)). You can use it, including commercially, modify it and host it. If you modify Louez and offer it to others over a network, you share your changes under the same license.

"Louez" and the Louez logo are trademarks of Synapsr. The license covers the code, not the brand.

**Third-party assets.** The dashboard uses icons from [Nucleo](https://nucleoapp.com) © Nucleo. They are not covered by this repository's license and require a valid [Nucleo license](https://nucleoapp.com/license). The icons are not vendored here: they come from the official [`nucleo-glass`](https://www.npmjs.com/package/nucleo-glass) and [`nucleo-ui-outline-18`](https://www.npmjs.com/package/nucleo-ui-outline-18) npm packages at install time. Don't extract or reuse them outside the app. Contributors keep the total under 100, with usage centralized in `packages/ui/src/icons/`, and self-hosters remain responsible for licensing their use. The background-removal image includes the MIT-licensed [`rembg`](https://github.com/danielgatis/rembg) and the Apache-2.0 [`isnet-general-use` model from DIS/IS-Net](https://github.com/xuebinqin/DIS). Attributions are in [NOTICE](NOTICE).

<br>

<div align="center">

Made in Brest by [Synapsr](https://github.com/Synapsr) · [louez.io](https://louez.io/en) · [Report a bug](https://github.com/Synapsr/Louez/issues) · [Suggest a feature](https://github.com/Synapsr/Louez/discussions)

</div>
