import { describeSharedImageDeletes } from "./shared-image-deletes.test-fixtures";

// Storage served by the app itself under /files (the bundled, private bucket):
// stored URLs are same-origin paths.
describeSharedImageDeletes("/files", (key) => `/files/${key}`);
