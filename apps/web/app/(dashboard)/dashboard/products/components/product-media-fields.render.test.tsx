import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, type ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";

import { WhatsNewContext } from "@/components/shared/whats-new-provider";
import { useAppForm } from "@/hooks/form/form";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { ProductImageGallery } from "../[id]/components/product-image-gallery";
import type { ProductImageEnhanceControls } from "../hooks/use-product-image-enhance";
import { ProductMediaFields } from "./product-media-fields";

// A saved photo whose file left the storage: the form names it and stops
// counting it, and the product page shows what customers see.

Object.assign(globalThis, { self: window });
// The test browser loads no image, yet calls each one complete: here they are
// still loading until a test fails them.
Object.defineProperty(window.HTMLImageElement.prototype, "complete", { get: () => false });

const copy = messages.dashboard.products.form;
const noPhotos = messages.dashboard.products.detail.info.noImages;
const KEPT = "https://images.test/kept.jpg";
const GONE = "https://images.test/gone.jpg";
const noop = () => {};

const imageEnhance: ProductImageEnhanceControls = {
  enabled: false,
  backgroundRemovalEnabled: false,
  statusByImage: {},
  operationByImage: {},
  isRunning: false,
  isCancelling: false,
  batchProgress: null,
  credits: {
    enabled: false,
    enhanceCredits: 0,
    bgRemovalCredits: 0,
    totalCredits: null,
    isLoading: false,
    isExhausted: false,
    showExhaustedAlert: false,
    dismissExhaustedAlert: noop,
    batchTargetCount: 0,
  },
  canAffordOperation: () => true,
  showCreditsDialog: noop,
  enhanceImage: noop,
  removeBackground: noop,
  enhanceAllImages: noop,
  cancelRun: noop,
};

let unmount = () => {};
afterEach(() => unmount());

const render = (node: ReactNode) => {
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <WhatsNewContext.Provider
        value={{
          dismissFeature: noop,
          isFeatureDismissed: () => true,
          markSeen: noop,
          unseenIds: [],
        }}
      >
        {node}
      </WhatsNewContext.Provider>
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view.container;
};

/** The browser's answer for a file the storage no longer has. */
const failImage = (container: HTMLElement, src: string) => {
  const image = [...container.querySelectorAll("img")].find((node) =>
    decodeURIComponent(node.src).includes(src),
  );
  assert.ok(image, `${src} is shown first`);
  act(() => {
    image.dispatchEvent(new window.Event("error") as unknown as Event);
  });
};

const MediaFields = ({ removed }: { removed: number[] }) => {
  const form = useAppForm({ defaultValues: { images: [KEPT, GONE], videoUrl: "" } });
  return (
    <ProductMediaFields
      form={form as never}
      imagesPreviews={[KEPT, GONE]}
      isDragging={false}
      isUploadingImages={false}
      handleImageUpload={noop}
      handleDragOver={noop}
      handleDragEnter={noop}
      handleDragLeave={noop}
      handleDrop={noop}
      removeImage={(index) => removed.push(index)}
      reorderImages={noop}
      recropImage={noop}
      canRecrop
      imageEnhance={imageEnhance}
      imageHistory={[]}
      selectImageVersion={noop}
      deleteImageVersion={noop}
    />
  );
};

test("the form names a photo that no longer loads, leaves it out of the count, and removes it", () => {
  const removed: number[] = [];
  const container = render(<MediaFields removed={removed} />);
  assert.ok(container.textContent?.includes("2/5"));
  assert.ok(!container.textContent?.includes(copy.imageMissing));

  failImage(container, GONE);

  assert.ok(container.textContent?.includes("1/5"));
  assert.ok(container.textContent?.includes(copy.imageMissing));
  assert.ok(container.textContent?.includes(copy.imageMissingDescription));
  assert.equal(container.querySelectorAll(`[aria-label="${copy.openImageViewer}"]`).length, 1);

  const removeButtons = container.querySelectorAll<HTMLElement>(
    `[aria-label="${copy.removeImage}"]`,
  );
  act(() => removeButtons[1]?.click());
  assert.deepEqual(removed, [1]);
});

test("the product page leaves the photo out, and says there is none once all are gone", () => {
  const container = render(<ProductImageGallery images={[KEPT, GONE]} />);

  failImage(container, GONE);
  assert.equal(container.querySelectorAll("button").length, 1);
  assert.ok(!container.textContent?.includes(noPhotos));

  failImage(container, KEPT);
  assert.equal(container.querySelectorAll("button").length, 0);
  assert.ok(container.textContent?.includes(noPhotos));
});
