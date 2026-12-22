import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { ORPCError, os } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { z } from "zod";

import {
  onStaleBuild,
  reportIfStaleBuild,
  reportStaleBuild,
  staleBuildSignal,
} from "./stale-build";
import { unknownProcedureResponse } from "./unknown-procedure";

const named = (name: string, message = "") => Object.assign(new Error(message), { name });

describe("staleBuildSignal", () => {
  test("a server action the server no longer knows", () => {
    const error = named(
      "UnrecognizedActionError",
      'Server Action "4087ed96c5d36730e222dcde6fe28f55f07a0b63a0" was not found on the server.',
    );
    assert.equal(staleBuildSignal(error), "refused");
  });

  test("a chunk that did not load, which the network may also cause", () => {
    assert.equal(staleBuildSignal(named("ChunkLoadError")), "unverified");
    assert.equal(staleBuildSignal(new Error("Loading chunk 4512 failed.")), "unverified");
    assert.equal(
      staleBuildSignal(new TypeError("Failed to fetch dynamically imported module: /_next/x.js")),
      "unverified",
    );
    assert.equal(
      staleBuildSignal(new TypeError("Importing a module script failed.")),
      "unverified",
    );
    assert.equal(staleBuildSignal("Loading chunk app-layout failed"), "unverified");
  });

  test("a procedure the server no longer has, or whose input changed since", async () => {
    const router = {
      save: os.input(z.object({ name: z.string() })).handler(() => "saved"),
      missing: os.handler(() => {
        throw new ORPCError("NOT_FOUND", { message: "errors.customerNotFound" });
      }),
    };
    const handler = new RPCHandler(router);
    const client = createORPCClient<Record<string, (input?: unknown) => Promise<unknown>>>(
      new RPCLink({
        url: "http://louez.test/api/rpc",
        fetch: async (request) =>
          (await handler.handle(request, { prefix: "/api/rpc" })).response ??
          unknownProcedureResponse(),
      }),
    );
    const signalOf = (call: Promise<unknown>) => call.then(() => "ran", staleBuildSignal);
    assert.equal(await signalOf(client.renamed({ name: "a" })), "refused");
    assert.equal(await signalOf(client.save({ title: "a" })), "unverified");
    assert.equal(await signalOf(client.save({ name: "a", more: 1 })), "ran");
    assert.equal(await signalOf(client.missing()), null, "a record not found is the page's own");
  });

  test("any other failure is the page's own to show", () => {
    assert.equal(staleBuildSignal(new Error("errors.createCustomerError")), null);
    assert.equal(staleBuildSignal(new TypeError("Failed to fetch")), null);
    assert.equal(staleBuildSignal(undefined), null);
    assert.equal(staleBuildSignal({ name: "UnrecognizedActionError" }), null);
  });
});

describe("onStaleBuild", () => {
  test("a listener hears the strongest signal already reported, then the next ones", () => {
    reportStaleBuild("unverified");
    reportStaleBuild("refused");
    reportStaleBuild("unverified");
    const heard: string[] = [];
    const unsubscribe = onStaleBuild((signal) => heard.push(signal));
    assert.deepEqual(heard, ["refused"]);
    assert.equal(reportIfStaleBuild(new Error("errors.generic")), false);
    assert.equal(reportIfStaleBuild(new Error("Loading chunk 12 failed")), true);
    assert.deepEqual(heard, ["refused", "unverified"]);
    unsubscribe();
    reportStaleBuild("refused");
    assert.deepEqual(heard, ["refused", "unverified"]);
  });
});
