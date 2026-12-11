import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { mount, settle } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { ProductFormEditToc } from "./product-form-edit-toc";

// The table of contents of a product's page lists the sections the form
// shows: "Pickup and delivery" only where the store lets products set their
// own, which renders its section.

class NoObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, { IntersectionObserver: NoObserver });

const copy = messages.dashboard.products.form;

let unmount = () => {};
afterEach(() => unmount());

const entriesWith = async (sectionIds: string[]) => {
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      {sectionIds.map((id) => (
        <div key={id} id={id} />
      ))}
      <ProductFormEditToc />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  await settle();
  return [...view.container.querySelectorAll("nav a")].map((link) => link.textContent);
};

test("the delivery entry follows its section", async () => {
  const sections = ["section-product", "section-pricing", "section-stock", "section-accessories"];
  assert.deepEqual(await entriesWith(sections), [
    copy.productSection,
    copy.pricing,
    copy.stock,
    copy.accessories,
  ]);
  unmount();

  assert.deepEqual(
    await entriesWith([...sections.slice(0, 3), "section-delivery", "section-accessories"]),
    [copy.productSection, copy.pricing, copy.stock, copy.deliveryMode.title, copy.accessories],
  );
});
