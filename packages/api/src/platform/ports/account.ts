import type {
  AcknowledgeReeentIntroInput,
  SaveAcquisitionChannelInput,
  UpdateAccountInfoInput,
  UpdateKeyboardShortcutsInput,
  UpdateProfileInput,
} from "../../contracts/account";

type OfUser<T> = { userId: string } & T;

/**
 * What the signed-in user changes on their own account (apps/web
 * lib/api/account-port.ts): the photo's address, the sign-up's cookies and
 * analytics, the shortcuts and the announcements the app knows are the app's.
 */
export interface AccountPort {
  updateInfo: (input: OfUser<UpdateAccountInfoInput>) => Promise<void>;
  updateProfile: (input: OfUser<UpdateProfileInput>) => Promise<void>;
  /** Keeps an answer given before. */
  saveAcquisitionChannel: (input: OfUser<SaveAcquisitionChannelInput>) => Promise<void>;
  acknowledgeReeentIntro: (input: OfUser<AcknowledgeReeentIntroInput>) => Promise<void>;
  /** Throws `accountErrors.keyboardShortcutsInvalid`. */
  updateKeyboardShortcuts: (input: OfUser<UpdateKeyboardShortcutsInput>) => Promise<void>;
  /** Adds to what the user has read; an id the app does not know is dropped. */
  markWhatsNewSeen: (input: OfUser<{ announcementIds: string[] }>) => Promise<void>;
  dismissWhatsNewFeature: (input: OfUser<{ featureId: string }>) => Promise<void>;
  /**
   * Sets the active store cookie on the request's answer, once the request's
   * session is known to open that store; throws `platformErrors.noStore`.
   */
  switchStore: (storeId: string) => Promise<void>;
}
