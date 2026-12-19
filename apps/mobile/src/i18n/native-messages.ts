/**
 * Strings only the native shell shows, in the dashboard's 13 languages.
 * Everything the dashboard already says comes from its own messages
 * (dashboard-messages.ts, extracted).
 */
import type { Locale } from "./locales";

export interface NativeMessages {
  errorTitle: string;
  offlineTitle: string;
  offlineBody: string;
  retry: string;
  purchaseTitle: string;
  purchaseBody: string;
  ok: string;
}

export const NATIVE_MESSAGES: Record<Locale, NativeMessages> = {
  fr: {
    errorTitle: "La page n'a pas pu se charger",
    offlineTitle: "Vous êtes hors ligne",
    offlineBody: "Vérifiez votre connexion, puis réessayez.",
    retry: "Réessayer",
    purchaseTitle: "Indisponible dans l'application",
    purchaseBody:
      "Cette action n'est pas disponible dans l'application. Vous pouvez la poursuivre depuis votre compte Louez dans un navigateur web.",
    ok: "OK",
  },
  en: {
    errorTitle: "This page couldn't load",
    offlineTitle: "You're offline",
    offlineBody: "Check your connection, then try again.",
    retry: "Try again",
    purchaseTitle: "Not available in the app",
    purchaseBody:
      "This action isn't available in the app. You can continue from your Louez account in a web browser.",
    ok: "OK",
  },
  de: {
    errorTitle: "Die Seite konnte nicht geladen werden",
    offlineTitle: "Sie sind offline",
    offlineBody: "Überprüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
    retry: "Erneut versuchen",
    purchaseTitle: "In der App nicht verfügbar",
    purchaseBody:
      "Diese Aktion ist in der App nicht verfügbar. Sie können sie in Ihrem Louez-Konto in einem Webbrowser fortsetzen.",
    ok: "OK",
  },
  es: {
    errorTitle: "No se pudo cargar esta página",
    offlineTitle: "Sin conexión",
    offlineBody: "Comprueba tu conexión e inténtalo de nuevo.",
    retry: "Reintentar",
    purchaseTitle: "No disponible en la aplicación",
    purchaseBody:
      "Esta acción no está disponible en la aplicación. Puedes continuar desde tu cuenta de Louez en un navegador web.",
    ok: "Aceptar",
  },
  it: {
    errorTitle: "Impossibile caricare la pagina",
    offlineTitle: "Sei offline",
    offlineBody: "Controlla la connessione e riprova.",
    retry: "Riprova",
    purchaseTitle: "Non disponibile nell'app",
    purchaseBody:
      "Questa azione non è disponibile nell'app. Puoi continuare dal tuo account Louez in un browser web.",
    ok: "OK",
  },
  nl: {
    errorTitle: "Deze pagina kon niet worden geladen",
    offlineTitle: "Je bent offline",
    offlineBody: "Controleer je verbinding en probeer het opnieuw.",
    retry: "Opnieuw proberen",
    purchaseTitle: "Niet beschikbaar in de app",
    purchaseBody:
      "Deze actie is niet beschikbaar in de app. Je kunt verdergaan vanuit je Louez-account in een webbrowser.",
    ok: "OK",
  },
  pl: {
    errorTitle: "Nie udało się wczytać strony",
    offlineTitle: "Jesteś offline",
    offlineBody: "Sprawdź połączenie i spróbuj ponownie.",
    retry: "Spróbuj ponownie",
    purchaseTitle: "Niedostępne w aplikacji",
    purchaseBody:
      "Ta czynność nie jest dostępna w aplikacji. Możesz ją dokończyć na swoim koncie Louez w przeglądarce internetowej.",
    ok: "OK",
  },
  pt: {
    errorTitle: "Não foi possível carregar a página",
    offlineTitle: "Está offline",
    offlineBody: "Verifique a sua ligação e tente novamente.",
    retry: "Tentar novamente",
    purchaseTitle: "Indisponível na aplicação",
    purchaseBody:
      "Esta ação não está disponível na aplicação. Pode continuar a partir da sua conta Louez num navegador web.",
    ok: "OK",
  },
  zh: {
    errorTitle: "页面无法加载",
    offlineTitle: "您已离线",
    offlineBody: "请检查网络连接后重试。",
    retry: "重试",
    purchaseTitle: "应用内不可用",
    purchaseBody: "此操作在应用内不可用。您可以在网页浏览器中通过您的 Louez 账户继续。",
    ok: "好",
  },
  ja: {
    errorTitle: "ページを読み込めませんでした",
    offlineTitle: "オフラインです",
    offlineBody: "接続を確認して、もう一度お試しください。",
    retry: "再試行",
    purchaseTitle: "アプリでは利用できません",
    purchaseBody:
      "この操作はアプリでは利用できません。ウェブブラウザで Louez アカウントから続行できます。",
    ok: "OK",
  },
  ru: {
    errorTitle: "Не удалось загрузить страницу",
    offlineTitle: "Нет подключения к интернету",
    offlineBody: "Проверьте подключение и повторите попытку.",
    retry: "Повторить",
    purchaseTitle: "Недоступно в приложении",
    purchaseBody:
      "Это действие недоступно в приложении. Вы можете продолжить в своей учётной записи Louez в веб-браузере.",
    ok: "ОК",
  },
  id: {
    errorTitle: "Halaman tidak dapat dimuat",
    offlineTitle: "Anda sedang offline",
    offlineBody: "Periksa koneksi Anda, lalu coba lagi.",
    retry: "Coba lagi",
    purchaseTitle: "Tidak tersedia di aplikasi",
    purchaseBody:
      "Tindakan ini tidak tersedia di aplikasi. Anda dapat melanjutkannya dari akun Louez Anda di browser web.",
    ok: "OK",
  },
  ko: {
    errorTitle: "페이지를 불러올 수 없습니다",
    offlineTitle: "오프라인 상태입니다",
    offlineBody: "연결을 확인한 후 다시 시도해 주세요.",
    retry: "다시 시도",
    purchaseTitle: "앱에서 사용할 수 없음",
    purchaseBody:
      "이 작업은 앱에서 사용할 수 없습니다. 웹 브라우저에서 Louez 계정으로 계속할 수 있습니다.",
    ok: "확인",
  },
};
