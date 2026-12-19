import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  collapsedFromExpanded,
  expandedFromCollapsed,
  orderBySection,
  parseCollapsedSections,
  sectionOf,
} from "./util.product-sections";

const bikes = { id: "bikes", name: "Bikes" };
const boats = { id: "boats", name: "Boats" };
const camping = { id: "camping", name: "Camping" };

const product = (
  id: string,
  category: typeof bikes | null,
  otherCategories: (typeof bikes)[] = [],
) => ({
  id,
  category,
  otherCategories,
});

describe("sectionOf", () => {
  it("is the main category", () => {
    assert.equal(sectionOf(product("a", bikes, [boats])), bikes);
  });

  it("is null without a category", () => {
    assert.equal(sectionOf(product("a", null)), null);
  });

  it("follows the category filter, so one category gives one section", () => {
    assert.equal(sectionOf(product("a", bikes, [boats]), ["boats"]), boats);
    assert.equal(sectionOf(product("a", bikes, [boats]), ["bikes", "boats"]), bikes);
  });
});

describe("orderBySection", () => {
  it("orders by the store category order, uncategorized last, catalogue order kept", () => {
    const list = [
      product("1", null),
      product("2", camping),
      product("3", bikes, [camping]),
      product("4", boats),
      product("5", bikes),
    ];
    const ordered = orderBySection(list, ["bikes", "boats", "camping"]);
    assert.deepEqual(
      ordered.map((item) => item.id),
      ["3", "5", "4", "2", "1"],
    );
  });

  it("puts a category the store order does not know before the uncategorized", () => {
    const ordered = orderBySection([product("1", null), product("2", camping)], ["bikes"]);
    assert.deepEqual(
      ordered.map((item) => item.id),
      ["2", "1"],
    );
  });
});

describe("folded sections", () => {
  it("opens every section nobody folded", () => {
    assert.deepEqual(expandedFromCollapsed(["bikes", "boats", ""], ["boats"]), {
      "section:bikes": true,
      "section:boats": false,
      "section:": true,
    });
  });

  it("folds what TanStack closes, and keeps the folds of hidden sections", () => {
    const expanded = { "section:bikes": false, "section:boats": true, "section:": false };
    assert.deepEqual(
      collapsedFromExpanded(["bikes", "boats", ""], expanded, ["camping", "boats"]),
      ["camping", "bikes", ""],
    );
  });

  it("opens the shown sections when TanStack opens them all", () => {
    assert.deepEqual(collapsedFromExpanded(["bikes", "boats"], true, ["camping", "bikes"]), [
      "camping",
    ]);
  });

  it("reads anything but a list of ids as none folded", () => {
    assert.deepEqual(parseCollapsedSections('["bikes",""]'), ["bikes", ""]);
    assert.deepEqual(parseCollapsedSections('{"bikes":true}'), []);
    assert.deepEqual(parseCollapsedSections("not json"), []);
    assert.deepEqual(parseCollapsedSections(null), []);
  });
});
