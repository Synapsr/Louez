import { describeSharedImageDeletes } from "./shared-image-deletes.test-fixtures";

// Storage served from a public bucket: stored URLs are the bucket's.
describeSharedImageDeletes(
  "https://assets.example.test/louez",
  (key) => `https://assets.example.test/louez/${key}`,
);
