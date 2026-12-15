import {
  Body,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { getEmailTranslations, type EmailLocale } from "../i18n";
import { DEFAULT_PRIMARY_COLOR, shell } from "./components/theme";

/**
 * The logo on a light chip of its own: mail apps that invert colours (Gmail on
 * a phone, Outlook) turn the letter black but leave images alone, so a
 * transparent logo with dark ink would vanish. Set on the image itself, the
 * white stays with it; on the white letter it does not show.
 *
 * The chip has no side padding, so the logo stays flush with the title and the
 * footer: a side inset would push it off that edge, and the negative margin
 * that could pull it back is stripped by Gmail, Outlook and Yahoo. The radius
 * stays within the vertical padding, so the rounded corners never clip the
 * image itself.
 */
const logoStyle = {
  ...shell.logo,
  backgroundColor: "#ffffff",
  padding: "6px 0",
  borderRadius: "6px",
};

interface BaseLayoutProps {
  preview: string;
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeEmail?: string | null;
  storePhone?: string | null;
  storeAddress?: string | null;
  locale?: EmailLocale;
  children: React.ReactNode;
}

/**
 * The shared shell of every store-branded email, laid out like the
 * storefront's pages: the store logo (or its name as a wordmark) on the left
 * over a narrow white column, the message, and, under a hairline, the store's
 * name, address and contact plus the Louez mention, as the Louez emails end.
 * The store's primary color is reserved for the CTA, so the shell stays
 * neutral whatever the palette.
 */
export function BaseLayout({
  preview,
  storeName,
  logoUrl,
  primaryColor: _primaryColor = DEFAULT_PRIMARY_COLOR,
  storeEmail,
  storePhone,
  storeAddress,
  locale = "fr",
  children,
}: BaseLayoutProps) {
  const t = getEmailTranslations(locale);
  const baseLayout = t.baseLayout;

  const contactParts = [
    storeEmail && (
      <Link key="email" href={`mailto:${storeEmail}`} style={contactLink}>
        {storeEmail}
      </Link>
    ),
    storePhone && (
      <Link key="phone" href={`tel:${storePhone}`} style={contactLink}>
        {storePhone}
      </Link>
    ),
  ].filter(Boolean);

  return (
    <Html lang={locale}>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={shell.body}>
        <Section style={shell.page}>
          <Container style={shell.container}>
            <Section style={shell.header}>
              {logoUrl ? (
                <Img src={logoUrl} alt={storeName} height={32} style={logoStyle} />
              ) : (
                <Text style={shell.wordmark}>{storeName}</Text>
              )}
            </Section>
            <Section style={shell.content}>{children}</Section>

            <Section style={shell.footer}>
              <Text style={shell.footerName}>{storeName}</Text>
              {storeAddress && <Text style={shell.footerContact}>{storeAddress}</Text>}
              {contactParts.length > 0 && (
                <Text style={shell.footerContact}>
                  {contactParts.map((part, index) => (
                    <span key={index}>
                      {index > 0 && " · "}
                      {part}
                    </span>
                  ))}
                </Text>
              )}
              <Text style={shell.footerText}>
                {baseLayout.sentBy.replace("{storeName}", storeName)}. {baseLayout.ignoreIfNotYou}
              </Text>
              <Text style={shell.footerLegal}>
                {baseLayout.poweredBy}{" "}
                <Link href="https://louez.io" style={shell.footerLink}>
                  Louez.io
                </Link>
              </Text>
            </Section>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}

/** The store's own contacts read as text, in the line's grey. */
const contactLink = { color: shell.footerContact.color, textDecoration: "none" };
