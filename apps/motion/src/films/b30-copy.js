// Every word of B30 « Open source », English and French. UI strings are the app's own
// (apps/web/messages/{en,fr}.json); claims come from the claims register (E-messaging).

/** The name the owner gave the agent's API key, shown on the approval page. Neutral by
 * default; « Claude Code » would need the team's approval (third-party product name). */
export const AGENT_NAME = { en: "My agent", fr: "Mon agent" };

export const COPY = {
  roles: {
    en: ["Database · MySQL 8.4", "Image storage · MinIO", "Background removal", "App"],
    fr: ["Base de données · MySQL 8.4", "Stockage d’images · MinIO", "Détourage", "App"],
  },
  noSecrets: { en: "No secrets to generate", fr: "Aucun secret à générer" },
  doors: {
    dashboard: { en: "Dashboard", fr: "Tableau de bord" },
    rest: { en: "REST API · beta", fr: "API REST · bêta" },
    mcp: { en: "MCP · /api/mcp", fr: "MCP · /api/mcp" },
    node: { en: "One procedure", fr: "Une procédure" },
  },
  accept: { en: "Accept", fr: "Accepter" },
  request: {
    en: "Accept Léa's request, even if it overbooks.",
    fr: "Accepte la demande de Léa, même en surréservation.",
  },
  approval: {
    title: {
      en: "Confirm the booking beyond your stock?",
      fr: "Confirmer la réservation au-delà de votre stock ?",
    },
    provenance: {
      en: (agent) => `Cimes & Glisse · asked by “${agent}”`,
      fr: (agent) => `Cimes & Glisse · demandé par « ${agent} »`,
    },
    facts: {
      en: [
        "Booking #R2612-5203 · Léa Perrin",
        "From Dec 27 at 08:00 to Dec 29 at 19:00 · €211.60",
        "Pack Sensation: 2 requested, only 1 in stock: 1 missing",
        "No message goes to the customer.",
      ],
      fr: [
        "Réservation #R2612-5203 · Léa Perrin",
        "Du 27 déc. à 08:00 au 29 déc. à 19:00 · 211,60 €",
        "Pack Sensation : 2 demandés, 1 seul en stock : 1 manquant",
        "Aucun message n’est envoyé au client.",
      ],
    },
    trust: { en: "Only Louez’s summary counts.", fr: "Seul le résumé de Louez fait foi." },
    alert: {
      en: "Allows a booking past your stock or your turnover buffer.",
      fr: "Autorise une réservation au-delà de votre stock ou sans respecter votre délai entre deux locations.",
    },
    details: { en: "Details", fr: "Détails" },
    note: { en: "Add a note for your assistant", fr: "Ajouter un mot pour votre assistant" },
    acknowledge: { en: "I’ve read what Louez will do", fr: "J’ai lu ce que Louez va faire" },
    refuse: { en: "Refuse", fr: "Refuser" },
    approve: { en: "Approve", fr: "Approuver" },
  },
  // dashboard.reservations.status.confirmed in the 13 locales, in each README's order.
  roll: {
    en: [
      ["en", "Confirmed"],
      ["fr", "Confirmée"],
      ["de", "Bestätigt"],
      ["es", "Confirmada"],
      ["it", "Confermata"],
      ["nl", "Bevestigd"],
      ["pl", "Potwierdzona"],
      ["pt", "Confirmada"],
      ["zh", "已确认"],
      ["ja", "確認済み"],
      ["ru", "Подтверждено"],
      ["id", "Dikonfirmasi"],
      ["ko", "확인됨"],
    ],
    fr: [
      ["fr", "Confirmée"],
      ["en", "Confirmed"],
      ["de", "Bestätigt"],
      ["es", "Confirmada"],
      ["it", "Confermata"],
      ["nl", "Bevestigd"],
      ["pl", "Potwierdzona"],
      ["pt", "Confirmada"],
      ["zh", "已确认"],
      ["ja", "確認済み"],
      ["ru", "Подтверждено"],
      ["id", "Dikonfirmasi"],
      ["ko", "확인됨"],
    ],
  },
  languages: { en: "13 languages built-in", fr: "13 langues intégrées" },
  promise: {
    en: ["The rental software", "you actually own."],
    fr: ["Le logiciel de location", "dont vous êtes propriétaire."],
  },
};

/** The demo data of the reservations list (the ski demo store, prices from its ladder). */
export const cardsData = (lang) => {
  const en = lang === "en";
  return [
    {
      number: "R2612-4817",
      state: "pending",
      customer: { name: "Hugo Martel", initials: "HM", ciel: "bleu" },
      items: "Pack Découverte",
      start: [en ? "Sun 20 Dec" : "dim. 20 déc.", "08:00"],
      end: [en ? "Tue 22 Dec" : "mar. 22 déc.", "18:00"],
      amount: en ? "€80.50" : "80,50 €",
      photos: ["ski/pack-decouverte"],
    },
    {
      number: "R2612-5203",
      state: "pending",
      customer: { name: "Léa Perrin", initials: "LP", ciel: "corail" },
      items: "2 × Pack Sensation",
      start: [en ? "Sun 27 Dec" : "dim. 27 déc.", "08:00"],
      end: [en ? "Tue 29 Dec" : "mar. 29 déc.", "19:00"],
      amount: en ? "€211.60" : "211,60 €",
      photos: ["ski/pack-sensation", "ski/pack-sensation"],
    },
    {
      number: "R2612-3390",
      state: "confirmed",
      customer: { name: "Noé Robin", initials: "NR", ciel: "jade" },
      items: "Pack Expert",
      start: [en ? "Fri 18 Dec" : "ven. 18 déc.", "09:00"],
      end: [en ? "Mon 21 Dec" : "lun. 21 déc.", "18:00"],
      amount: en ? "€136.62" : "136,62 €",
      photos: ["ski/pack-expert"],
    },
  ];
};
