import "@/lib/testing/install-dom";
// Before the editor, which builds the oRPC client with the `fetch` it finds.
import { rpcAnswer, setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// A new unit's photos in the product form: removing a photo this row uploaded
// deletes its file; removing any other photo, such as one already saved on
// another product's unit and copied into this form, only takes it off the
// form. The product's save decides what happens to it.

Object.assign(globalThis, { NodeFilter: window.NodeFilter });

const SAVED = "/files/store_a/products/saved-unit-photo.webp";
const UPLOADED = "/files/store_a/products/uploaded-unit-photo.png";

const deletes: string[] = [];
mock.module("@/hooks/use-image-upload", {
  namedExports: {
    useImageUpload: () => ({
      uploadImage: async (file: File) => ({
        key: "uploaded-unit-photo.png",
        url: UPLOADED,
        size: file.size,
        contentType: file.type,
      }),
      deleteImage: async (url: string) => {
        deletes.push(url);
      },
      isUploading: false,
    }),
  },
});

// The store's variant catalog: none.
setFetchHandler(async () => rpcAnswer({ items: [] }));

let unmount = () => {};
afterEach(() => {
  unmount();
  deletes.length = 0;
});

interface Unit {
  identifier: string;
  images?: string[];
}

const renderEditor = async (initial: Unit[]) => {
  const { UnitTrackingEditor } = await import("./unit-tracking-editor");
  const state = { units: initial };
  const Harness = () => {
    const [units, setUnits] = useState(initial);
    state.units = units;
    return (
      <UnitTrackingEditor
        trackUnits
        bookingAttributeAxes={[]}
        onBookingAttributeAxesChange={() => {}}
        units={units}
        onChange={setUnits}
        quantity="1"
        onQuantityChange={() => {}}
        currency="EUR"
      />
    );
  };
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <Harness />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();

  const words = messages.dashboard.products.form.unitTracking;
  const details = view.container.querySelector<HTMLElement>(`[aria-label="${words.unitDetails}"]`);
  assert.ok(details, "the unit's details toggle");
  act(() => details.click());
  await settle();
  return state;
};

const removeButton = (url: string) => {
  const image = document.querySelector(`img[src="${url}"]`);
  const button = image?.parentElement?.querySelector<HTMLButtonElement>(
    `button[aria-label="${messages.common.delete}"]`,
  );
  assert.ok(button, `the remove button of ${url}`);
  return button;
};

test("removing a photo the row did not upload takes it off the form and deletes no file", async () => {
  const state = await renderEditor([{ identifier: "K-1", images: [SAVED] }]);

  act(() => removeButton(SAVED).click());
  await settle();

  assert.deepEqual(state.units[0]?.images, []);
  assert.deepEqual(deletes, []);
});

test("removing a photo the row uploaded deletes its file", async () => {
  const state = await renderEditor([{ identifier: "K-1", images: [SAVED] }]);

  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  assert.ok(input, "the unit's photo input");
  const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "photo.png", {
    type: "image/png",
  });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event);
  });
  await settle();
  assert.deepEqual(state.units[0]?.images, [SAVED, UPLOADED]);

  act(() => removeButton(UPLOADED).click());
  await settle();

  assert.deepEqual(state.units[0]?.images, [SAVED]);
  assert.deepEqual(deletes, [UPLOADED]);
});
