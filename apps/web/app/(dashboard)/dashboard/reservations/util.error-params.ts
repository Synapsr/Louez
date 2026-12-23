import { z } from "zod";

const errorParamsSchema = z.record(z.string(), z.union([z.string(), z.number()]));

/** The values a refusal's message is written with, such as the store's maximum distance. */
export const readErrorParams = (value: unknown) => errorParamsSchema.safeParse(value).data;
