// Every word of A30 « Le loueur », French and English. Interface strings are the app's own
// (apps/web/messages/{fr,en}.json, formatted as the app does); the shop's words (name,
// tagline, products) stay French in both versions, as a storefront shows its owner's text.
// The story: Sunday 10 Jan 2027, 22:14, Inès Moreau books Pack Sensation
// from Sat 16 to Fri 22 Jan at « Cimes & Glisse »; Camille Durand accepts it on Monday.

const SHOP = {
  name: "Cimes & Glisse",
  address: "cimes-glisse.louez.io",
  tagline: "Location de skis, snowboards et raquettes au pied des pistes des Arolles.",
  category: "Packs ski",
  products: [
    {
      name: "Pack Découverte — skis, chaussures et bâtons",
      photo: "ski/pack-decouverte",
      fr: "26,00 €",
      en: "€26.00",
    },
    {
      name: "Pack Sensation — skis confirmés",
      photo: "ski/pack-sensation",
      fr: "34,00 €",
      en: "€34.00",
    },
    {
      name: "Pack Expert — skis haut de gamme",
      photo: "ski/pack-expert",
      fr: "44,00 €",
      en: "€44.00",
    },
    { name: "Pack Junior (6 à 12 ans)", photo: "ski/pack-junior", fr: "15,00 €", en: "€15.00" },
  ],
};

const NUMBER = "#R2701-0427";

export function a30Copy(lang) {
  const fr = lang === "fr";
  const eur = (frValue, enValue) => (fr ? frValue : enValue);
  return {
    hook: fr ? "Dimanche, 22 h 14." : "Sunday, 10:14 pm.",
    store: {
      ...SHOP,
      closed: fr ? "Fermé · ouvre demain à 8:00" : "Closed · opens tomorrow at 8:00",
      perDay: fr ? " / jour" : " / day",
      products: SHOP.products.map((p) => ({ ...p, price: fr ? p.fr : p.en })),
      dates: "Dates",
      total: "Total",
      deposit: fr ? "Caution" : "Deposit",
      book: fr ? "Réserver" : "Book",
      product: {
        name: SHOP.products[1].name,
        photo: "ski/pack-sensation",
        price: eur("34,00 €", "€34.00"),
        period: fr ? "16–22 janv. · 6 jours" : "16–22 Jan · 6 days",
        available: fr ? "30 disponibles pour vos dates" : "30 available for your dates",
        subtotalLabel: fr ? "Sous-total · 6 jours" : "Subtotal · 6 days",
        subtotalBefore: eur("204,00 €", "€204.00"),
        subtotal: eur("153,00 €", "€153.00"),
        discountLabel: fr ? "Réduction 25 % appliquée" : "25% discount applied",
        discount: eur("−51,00 €", "−€51.00"),
        total: eur("153,00 €", "€153.00"),
        deposit: eur("350,00 €", "€350.00"),
      },
    },
    toast: {
      title: fr ? `Nouvelle réservation ${NUMBER}` : `New reservation ${NUMBER}`,
      description: fr
        ? "Une nouvelle demande de réservation vient d'arriver"
        : "A new reservation request just arrived",
    },
    counter: {
      titles: fr
        ? [
            "Demande à traiter",
            "Retrait dans 5 ",
            "Retour dans 6 jours",
            "Retour dans 6 minutes",
            "Rendue · Camille D.",
          ]
        : [
            "Request to answer",
            "Pickup in 5 ",
            "Back in 6 days",
            "Back in 6 minutes",
            "Returned · Camille D.",
          ],
      titleWord: fr ? ["jours", "minutes"] : ["days", "minutes"],
      subtitle: fr
        ? "Reçue il y a 9h · commence dans 5 jours (sam. 16 janv.)"
        : "Received 9h ago · starts in 5 days (Sat 16 Jan)",
      closed: fr ? "Clôturée" : "Closed",
      primary: fr
        ? ["Accepter", "Remettre maintenant", "Remettre", "Confirmer le retour"]
        : ["Accept", "Hand over now", "Hand over", "Confirm return"],
      inStock: fr ? "En stock à ces dates" : "In stock on these dates",
      settled: fr ? "Tout est réglé" : "All settled",
      money: {
        total: [fr ? "Total de la location" : "Rental total", eur("153,00 €", "€153.00")],
        paid: [fr ? "Payé" : "Paid", eur("0,00 €", "€0.00"), eur("153,00 €", "€153.00")],
        due: [fr ? "Reste dû" : "Due", eur("153,00 €", "€153.00"), eur("0,00 €", "€0.00")],
        deposit: [fr ? "Caution" : "Deposit", eur("350,00 €", "€350.00")],
        depositDetails: fr
          ? ["Prise au retrait", "Non garantie", "Empreinte bancaire", "Empreinte libérée"]
          : ["Taken at pickup", "Not secured", "Card hold", "Hold released"],
        invoice: [fr ? "Facture" : "Invoice", fr ? "Pas encore" : "None yet"],
      },
      points: {
        heading: fr ? "3 points avant le jour J" : "3 points before the day",
        rows: fr
          ? [
              [
                "file-signature",
                "Contrat non signé",
                "Conseillé avant le retrait",
                "Envoyer pour signature",
              ],
              ["wallet", "153,00 € dus", "À demander avant le jour J", "Demander un paiement"],
              [
                "shield-check",
                "Caution de 350,00 € non garantie",
                "À demander avant le jour J",
                "Demander la caution",
              ],
            ]
          : [
              [
                "file-signature",
                "Contract not signed",
                "Recommended before the pickup",
                "Send for signature",
              ],
              ["wallet", "€153.00 due", "Ask for it before the day", "Request payment"],
              [
                "shield-check",
                "Deposit €350.00 not secured",
                "Ask for it before the day",
                "Request deposit",
              ],
            ],
      },
      last: fr
        ? [
            "Dernier · Réservation créée · hier",
            "Dernier · Empreinte de caution créée · hier",
            "Dernier · État des lieux de retour terminé par Camille D. · aujourd'hui",
          ]
        : [
            "Last · Reservation created · yesterday",
            "Last · Card hold created · yesterday",
            "Last · Return inspection done by Camille D. · today",
          ],
    },
    inspection: {
      title: fr ? "État des lieux - Retour" : "Inspection - Return",
      number: NUMBER,
      customer: "Inès Moreau",
      items: fr ? "Équipements" : "Items",
      hint: fr
        ? "Chaque équipement est OK par défaut. Signalez seulement l'usure ou les dommages, avec une photo et une remarque si besoin."
        : "Every item is OK by default. Flag only wear or damage, with a photo and a note if needed.",
      product: SHOP.products[1].name,
      quantity: fr ? "Quantité : 1" : "Quantity: 1",
      ok: "OK",
      wear: fr ? "Usure" : "Wear",
      damage: fr ? "Dommage" : "Damage",
      notes: fr
        ? "Ajoutez des remarques sur l'état de l'équipement..."
        : "Add notes about the equipment condition...",
      photos: [
        { size: "400% 400%", pos: "51% 8%" },
        { size: "400% 400%", pos: "52% 52%" },
        { size: "400% 400%", pos: "65% 95%" },
      ],
    },
    promise: fr
      ? ["Vos clients réservent seuls.", "Vous gardez le contrôle."]
      : ["Customers book on their own.", "You stay in control."],
    umbrella: fr
      ? ["Le logiciel de location", "de matériel, simple et ouvert."]
      : ["Equipment rental software,", "simple and open."],
    url: "louez.io",
  };
}
