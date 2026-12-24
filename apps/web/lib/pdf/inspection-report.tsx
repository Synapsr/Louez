import type { Locale } from "@/i18n/config";
import frMessages from "@/messages/inspections/fr.json";
import enMessages from "@/messages/inspections/en.json";
import type { ComponentType, PropsWithChildren } from "react";
import {
  Document as BaseDocument,
  Page as BasePage,
  Text as BaseText,
  View as BaseView,
  Image as BaseImage,
} from "@react-pdf/renderer";
import { CONDITION_COLORS, createInspectionStyles } from "./inspection-styles";
import { PageNumber } from "./page-number";
import { formatStoreDate } from "@/lib/utils/store-date";

// Cast react-pdf components to React types for TS/React 19 compatibility.
type PdfComponent = ComponentType<PropsWithChildren<Record<string, unknown>>>;
const Document = BaseDocument as unknown as PdfComponent;
const Page = BasePage as unknown as PdfComponent;
const Text = BaseText as unknown as PdfComponent;
const View = BaseView as unknown as PdfComponent;
const Image = BaseImage as unknown as PdfComponent;

export type SupportedLocale = Locale;

export interface InspectionTranslations {
  documentType: {
    departure: string;
    return: string;
  };
  documentNumber: string;
  reservationNumber: string;
  sections: {
    inspectionDetails: string;
    equipment: string;
    signature: string;
    notes: string;
  };
  parties: {
    store: string;
    customer: string;
  };
  period: {
    date: string;
    time: string;
    performedBy: string;
  };
  condition: {
    excellent: string;
    good: string;
    fair: string;
    damaged: string;
    label: string;
  };
  table: {
    equipment: string;
    condition: string;
    photos: string;
    notes: string;
    photoUnavailable: string;
  };
  signature: {
    customerSignature: string;
    signedAt: string;
    signer: string;
    ipAddress: string;
    notSigned: string;
    signedVersionMissing: string;
  };
  footer: {
    poweredBy: string;
    generatedOn: string;
    page: string;
    of: string;
  };
  summary: {
    totalItems: string;
    withIssues: string;
    photos: string;
    damageDetected: string;
    noDamage: string;
  };
}

interface Store {
  name: string;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  primaryColor?: string;
}

/** The photos an item card shows; the generator reads only these. */
export const INSPECTION_REPORT_PHOTOS_PER_ITEM = 4;

interface InspectionPhoto {
  /** A JPEG or PNG the renderer embeds; null for a photo that could not be read. */
  src: string | null;
  caption?: string | null;
}

interface InspectionItem {
  productName: string;
  condition: "excellent" | "good" | "fair" | "damaged";
  notes?: string | null;
  /** The photos shown, at most INSPECTION_REPORT_PHOTOS_PER_ITEM. */
  photos: InspectionPhoto[];
  /** Every photo of the item, shown or not. */
  photoCount: number;
}

interface Inspection {
  id: string;
  type: "departure" | "return";
  status: "draft" | "completed" | "signed";
  reservationNumber: string;
  customerName: string;
  hasDamage: boolean;
  notes?: string | null;
  performedByName?: string | null;
  createdAt: Date;
  signedAt?: Date | null;
  signatureIp?: string | null;
  customerSignature?: string | null;
  /** The name the customer signed under, on a signing link. */
  signerName?: string | null;
  /** A signature recorded before Louez kept signed PDFs: this is not the copy signed. */
  signedVersionMissing?: boolean;
  items: InspectionItem[];
}

interface InspectionReportProps {
  inspection: Inspection;
  store: Store;
  document: {
    number: string;
    generatedAt: Date;
  };
  locale: SupportedLocale;
  translations: InspectionTranslations;
  timezone?: string;
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function InspectionReportDocument({
  inspection,
  store,
  document: doc,
  locale,
  translations: t,
  timezone,
}: InspectionReportProps) {
  const primaryColor = store.primaryColor || "#0066FF";
  const styles = createInspectionStyles(primaryColor, locale);

  // Date formatting helpers using store timezone
  const formatFullDate = (date: Date) => formatStoreDate(date, timezone, "FULL_DATE", locale);
  const formatTime = (date: Date) => formatStoreDate(date, timezone, "TIME_ONLY", locale);
  const formatDateTimePrecise = (date: Date) =>
    formatStoreDate(date, timezone, "PRECISE_DATETIME", locale);

  // Calculate summary stats
  const totalItems = inspection.items.length;
  const totalPhotos = inspection.items.reduce((sum, item) => sum + item.photoCount, 0);

  return (
    <Document>
      <Page size="A4" style={styles.page} wrap>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            {store.logoUrl ? (
              <Image src={store.logoUrl} style={styles.logo} />
            ) : (
              <Text style={styles.storeName}>{store.name}</Text>
            )}
          </View>
          <View style={styles.headerRight}>
            <View style={styles.documentTypeContainer}>
              <Text style={styles.documentType}>
                {inspection.type === "departure" ? t.documentType.departure : t.documentType.return}
              </Text>
            </View>
            <View style={styles.documentInfo}>
              <Text style={styles.documentNumber}>
                {t.documentNumber.replace("{number}", doc.number)}
              </Text>
              <Text style={styles.documentDate}>
                {t.reservationNumber.replace("{number}", inspection.reservationNumber)}
              </Text>
            </View>
          </View>
        </View>

        {/* Inspection Details */}
        <View style={styles.detailsSection} wrap={false}>
          <Text style={styles.sectionTitle}>{t.sections.inspectionDetails}</Text>
          <View style={styles.detailsGrid}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t.period.date}</Text>
              <Text style={styles.detailValue}>
                {capitalize(formatFullDate(inspection.createdAt))}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t.period.time}</Text>
              <Text style={styles.detailValue}>{formatTime(inspection.createdAt)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t.parties.customer}</Text>
              <Text style={styles.detailValue}>{inspection.customerName}</Text>
            </View>
            {inspection.performedByName && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>{t.period.performedBy}</Text>
                <Text style={styles.detailValue}>{inspection.performedByName}</Text>
              </View>
            )}
          </View>

          {/* Summary badges */}
          <View style={styles.summaryBadges}>
            <View style={styles.summaryBadge}>
              <Text style={styles.summaryValue}>{totalItems}</Text>
              <Text style={styles.summaryLabel}>{t.summary.totalItems}</Text>
            </View>
            <View style={styles.summaryBadge}>
              <Text style={styles.summaryValue}>{totalPhotos}</Text>
              <Text style={styles.summaryLabel}>{t.summary.photos}</Text>
            </View>
            <View
              style={
                inspection.hasDamage
                  ? [styles.summaryBadge, styles.summaryBadgeDanger]
                  : styles.summaryBadge
              }
            >
              <Text
                style={
                  inspection.hasDamage
                    ? [styles.summaryValue, styles.summaryValueDanger]
                    : styles.summaryValue
                }
              >
                {inspection.hasDamage ? "!" : "✓"}
              </Text>
              <Text
                style={
                  inspection.hasDamage
                    ? [styles.summaryLabel, styles.summaryLabelDanger]
                    : styles.summaryLabel
                }
              >
                {inspection.hasDamage ? t.summary.damageDetected : t.summary.noDamage}
              </Text>
            </View>
          </View>
        </View>

        {/* Equipment List */}
        <View style={styles.equipmentSection}>
          <Text style={styles.sectionTitle}>{t.sections.equipment}</Text>

          {inspection.items.map((item, index) => (
            <View key={index} style={styles.itemCard} wrap={false}>
              <View style={styles.itemHeader}>
                <Text style={styles.itemName}>{item.productName}</Text>
                <View style={styles.conditionBadge}>
                  <Text style={[styles.conditionText, { color: CONDITION_COLORS[item.condition] }]}>
                    {t.condition[item.condition]}
                  </Text>
                </View>
              </View>

              {item.notes && (
                <View style={styles.itemNotes}>
                  <Text style={styles.notesLabel}>{t.table.notes}:</Text>
                  <Text style={styles.notesText}>{item.notes}</Text>
                </View>
              )}

              {item.photoCount > 0 && (
                <View style={styles.photosGrid}>
                  {item.photos.map((photo, photoIndex) => (
                    <View key={photoIndex} style={styles.photoContainer}>
                      {photo.src ? (
                        <Image src={photo.src} style={styles.photo} />
                      ) : (
                        <View style={styles.photoUnavailable}>
                          <Text style={styles.photoUnavailableText}>
                            {t.table.photoUnavailable}
                          </Text>
                        </View>
                      )}
                      {photo.caption && <Text style={styles.photoCaption}>{photo.caption}</Text>}
                    </View>
                  ))}
                  {item.photoCount > item.photos.length && (
                    <View style={styles.morePhotos}>
                      <Text style={styles.morePhotosText}>
                        +{item.photoCount - item.photos.length}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          ))}
        </View>

        {/* Global Notes */}
        {inspection.notes && (
          <View style={styles.globalNotes} wrap={false}>
            <Text style={styles.sectionTitle}>{t.sections.notes}</Text>
            <Text style={styles.globalNotesText}>{inspection.notes}</Text>
          </View>
        )}

        {/* Signature */}
        <View style={styles.signatureSection} wrap={false}>
          <Text style={styles.sectionTitle}>{t.sections.signature}</Text>

          {inspection.customerSignature ? (
            <View style={styles.signatureContent}>
              <View style={styles.signatureBox}>
                <Text style={styles.signatureLabel}>{t.signature.customerSignature}</Text>
                <Image src={inspection.customerSignature} style={styles.signatureImage} />
              </View>
              <View style={styles.signatureDetails}>
                {inspection.signerName && (
                  <Text style={styles.signatureDetailText}>
                    {t.signature.signer}: {inspection.signerName}
                  </Text>
                )}
                {inspection.signedAt && (
                  <Text style={styles.signatureDetailText}>
                    {t.signature.signedAt}: {formatDateTimePrecise(inspection.signedAt)}
                  </Text>
                )}
                {inspection.signatureIp && (
                  <Text style={styles.signatureDetailText}>
                    {t.signature.ipAddress}: {inspection.signatureIp}
                  </Text>
                )}
                {inspection.signedVersionMissing && (
                  <Text style={styles.signatureDetailText}>{t.signature.signedVersionMissing}</Text>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.noSignature}>
              <Text style={styles.noSignatureText}>{t.signature.notSigned}</Text>
            </View>
          )}
        </View>

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text style={styles.footerLeft}>
            {t.footer.generatedOn} {formatDateTimePrecise(doc.generatedAt)}
          </Text>
          <PageNumber
            textStyle={styles.footerRight}
            format={({ pageNumber, totalPages }) =>
              `${t.footer.page} ${pageNumber} ${t.footer.of} ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

// Compatibility exports for existing callers.
export const defaultTranslationsFr: InspectionTranslations = frMessages;
export const defaultTranslationsEn: InspectionTranslations = enMessages;
