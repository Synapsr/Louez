// Compiles the patched react-native-webview navigation policy (plain Java)
// with its race tests, then runs them. Needs a JDK (JAVA_HOME or java on PATH),
// no Android SDK.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bin = (name) => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", name) : name);
const out = mkdtempSync(join(tmpdir(), "louez-native-tests-"));
const webviewJavaDir = join(
  root,
  "node_modules/react-native-webview/android/src/main/java/com/reactnativecommunity/webview",
);

execFileSync(
  bin("javac"),
  [
    "-d",
    out,
    join(webviewJavaDir, "NavigationDecisions.java"),
    join(root, "native-tests/NavigationDecisionsTest.java"),
  ],
  { stdio: "inherit" },
);
execFileSync(
  bin("java"),
  ["-ea", "-cp", out, "com.reactnativecommunity.webview.NavigationDecisionsTest"],
  { stdio: "inherit" },
);
