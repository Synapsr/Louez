/** @jsxRuntime automatic */
// The app's emails to store teams render this shell too, and the app's tests
// load this file through tsx, which applies the app's tsconfig to the app's
// files only: the pragma keeps the JSX on the automatic runtime from there.
import { supplementalMessages } from "../messages";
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
import { env } from "../env";
import type { EmailLocale } from "../types";
import { emailTheme, shell } from "./theme";

const translations: Record<string, { sentBy: string; ignoreIfNotYou: string }> = {
  fr: {
    sentBy: "Cet email a été envoyé par Louez.",
    ignoreIfNotYou: "Si vous n'êtes pas à l'origine de cette action, vous pouvez l'ignorer.",
  },
  en: {
    sentBy: "This email was sent by Louez.",
    ignoreIfNotYou: "If you didn't initiate this action, you can ignore it.",
  },
  de: {
    sentBy: "Diese E-Mail wurde von Louez gesendet.",
    ignoreIfNotYou: "Wenn Sie diese Aktion nicht initiiert haben, können Sie sie ignorieren.",
  },
  es: {
    sentBy: "Este correo fue enviado por Louez.",
    ignoreIfNotYou: "Si no inició esta acción, puede ignorarla.",
  },
  it: {
    sentBy: "Questa email è stata inviata da Louez.",
    ignoreIfNotYou: "Se non hai avviato questa azione, puoi ignorarla.",
  },
  nl: {
    sentBy: "Deze e-mail is verzonden door Louez.",
    ignoreIfNotYou: "Als u deze actie niet heeft gestart, kunt u deze negeren.",
  },
  pl: {
    sentBy: "Ten e-mail został wysłany przez Louez.",
    ignoreIfNotYou: "Jeśli nie zainicjowałeś tej akcji, możesz ją zignorować.",
  },
  pt: {
    sentBy: "Este email foi enviado por Louez.",
    ignoreIfNotYou: "Se você não iniciou esta ação, pode ignorá-la.",
  },

  zh: {
    sentBy: supplementalMessages.zh.base_layout_simple_translations_sentBy,
    ignoreIfNotYou: supplementalMessages.zh.base_layout_simple_translations_ignoreIfNotYou,
  },
  ja: {
    sentBy: supplementalMessages.ja.base_layout_simple_translations_sentBy,
    ignoreIfNotYou: supplementalMessages.ja.base_layout_simple_translations_ignoreIfNotYou,
  },
  ru: {
    sentBy: supplementalMessages.ru.base_layout_simple_translations_sentBy,
    ignoreIfNotYou: supplementalMessages.ru.base_layout_simple_translations_ignoreIfNotYou,
  },
  id: {
    sentBy: supplementalMessages.id.base_layout_simple_translations_sentBy,
    ignoreIfNotYou: supplementalMessages.id.base_layout_simple_translations_ignoreIfNotYou,
  },
  ko: {
    sentBy: supplementalMessages.ko.base_layout_simple_translations_sentBy,
    ignoreIfNotYou: supplementalMessages.ko.base_layout_simple_translations_ignoreIfNotYou,
  },
};

interface BaseLayoutSimpleProps {
  preview: string;
  locale?: EmailLocale;
  children: React.ReactNode;
}

/** Inter for the clients that load web fonts; Google serves it with the CORS fonts need. */
const INTER_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap";

/**
 * The Louez icon, served by the app (`apps/web/public/email/`, 96 px for 24):
 * in its ink, with a thin white edge that keeps it visible where a dark mode
 * darkens the page around an image it leaves alone (Gmail), and in white for
 * the clients that say they went dark (Outlook), which swap one for the other.
 */
const louezIconUrls = () =>
  env.NEXT_PUBLIC_APP_URL
    ? {
        light: new URL("/email/louez-icon.png", env.NEXT_PUBLIC_APP_URL).toString(),
        dark: new URL("/email/louez-icon-dark.png", env.NEXT_PUBLIC_APP_URL).toString(),
      }
    : null;

type LouezIconUrls = ReturnType<typeof louezIconUrls>;

/**
 * Outlook (web and apps) marks the elements it recolours with `data-ogsc`:
 * there the white icon replaces the ink one. Everywhere else the white one
 * stays hidden, Outlook on Windows included (`mso-hide`).
 */
const DARK_ICON_STYLE =
  "[data-ogsc] .louez-icon-light{display:none!important}[data-ogsc] .louez-icon-dark{display:block!important}";

/** The Louez icon beside its name, as text a forced dark mode recolours. */
function LouezMark({ icons, size }: { icons: LouezIconUrls; size: "header" | "footer" }) {
  const header = size === "header";
  const iconSize = header ? 24 : 18;
  const iconStyle = { display: "block", width: `${iconSize}px`, height: `${iconSize}px` };
  // React's style type omits `mso-hide`, which keeps Outlook on Windows from showing it.
  const darkIconStyle = { ...iconStyle, display: "none", msoHide: "all" };
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
      <tbody>
        <tr>
          {icons && (
            <td style={{ verticalAlign: "middle", padding: header ? "0 8px 0 0" : "0 6px 0 0" }}>
              <Img
                className="louez-icon-light"
                src={icons.light}
                alt=""
                width={iconSize}
                height={iconSize}
                style={iconStyle}
              />
              <Img
                className="louez-icon-dark"
                src={icons.dark}
                alt=""
                width={iconSize}
                height={iconSize}
                style={darkIconStyle}
              />
            </td>
          )}
          <td style={{ verticalAlign: "middle" }}>
            <Text style={header ? shell.louezName : shell.footerName}>Louez</Text>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * The shell of every email Louez sends in its own name, to a store's team
 * (a new request, a payment, a reminder) or to an account (sign-in): the
 * Louez mark on the left in Inter, a narrow column, and a quiet footer on the
 * same white page, under a hairline: the mark again in small, why the email
 * came, and the copyright with the site. The name is text, not part of the
 * image, so a forced dark mode recolours it with the rest of the message.
 */
export function BaseLayoutSimple({ preview, locale = "fr", children }: BaseLayoutSimpleProps) {
  const t = translations[locale] || translations.fr;
  const icons = louezIconUrls();

  return (
    <Html lang={locale}>
      <Head>
        <link rel="stylesheet" href={INTER_STYLESHEET} />
        {icons && <style>{DARK_ICON_STYLE}</style>}
      </Head>
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Section style={shell.page}>
          <Container style={shell.container}>
            <Section style={shell.header}>
              <LouezMark icons={icons} size="header" />
            </Section>
            <Section style={shell.content}>{children}</Section>

            <Section style={shell.footer}>
              <LouezMark icons={icons} size="footer" />
              <Text style={shell.footerText}>
                {t.sentBy} {t.ignoreIfNotYou}
              </Text>
              <Text style={shell.footerLegal}>
                © {new Date().getFullYear()} Louez ·{" "}
                <Link href="https://louez.io" style={shell.footerLink}>
                  louez.io
                </Link>
              </Text>
            </Section>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}

const body = { ...shell.body, fontFamily: emailTheme.louezFontFamily };
