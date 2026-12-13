import { describe, expect, test } from "bun:test";
import { createHash } from "crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { parse } from "yaml";

type WorkflowStep = {
  name?: string;
  run?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
};

type WorkflowJob = {
  if?: string;
  needs?: string | string[];
  steps: WorkflowStep[];
};

const root = join(import.meta.dirname, "../..");
const workflow = parse(readFileSync(join(root, ".github/workflows/release.yml"), "utf8")) as {
  jobs: Record<string, WorkflowJob>;
};

function step(job: WorkflowJob, name: string): WorkflowStep {
  const found = job.steps.find((item) => item.name === name);
  if (!found) throw new Error(`Missing workflow step: ${name}`);
  return found;
}

function runAndroidBuild(
  overrides: Record<string, string>,
  captureStderr = false
): {
  exitCode: number;
  artifact: boolean;
  keystore: boolean;
  stderr?: string;
} {
  const workspace = mkdtempSync(join(tmpdir(), "cybara-android-release-"));
  try {
    const android = join(workspace, "apps/mobile/android");
    const tools = join(workspace, "sdk/build-tools/36.0.0");
    const bin = join(workspace, "bin");
    const temp = join(workspace, "temp");
    for (const dir of [android, tools, bin, temp]) mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(workspace, "apps/mobile/app.json"),
      JSON.stringify({ expo: { version: "1.2.3", android: { versionCode: 1020003 } } })
    );
    writeFileSync(
      join(android, "gradlew"),
      "mkdir -p app/build/outputs/apk/release\nprintf apk > app/build/outputs/apk/release/app-release.apk\n",
      { mode: 0o755 }
    );
    writeFileSync(join(bin, "keytool"), "printf cert-data\n", { mode: 0o755 });
    writeFileSync(
      join(tools, "apksigner"),
      "printf 'Signer #1 certificate SHA-256 digest: %s\\n' \"$FAKE_DIGEST\"\n",
      { mode: 0o755 }
    );
    writeFileSync(
      join(tools, "aapt"),
      `printf "package: name='com.ck.cybara' versionCode='1020003' versionName='1.2.3'\\n"\n`,
      { mode: 0o755 }
    );
    const build = step(workflow.jobs["build-android"], "Build and verify signed APK").run ?? "";
    const result = Bun.spawnSync(["bash", "-c", build], {
      cwd: workspace,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        GITHUB_WORKSPACE: workspace,
        GITHUB_REF_NAME: "v1.2.3",
        RUNNER_TEMP: temp,
        ANDROID_HOME: join(workspace, "sdk"),
        ANDROID_KEYSTORE_BASE64: Buffer.from("keystore").toString("base64"),
        ANDROID_KEYSTORE_PASSWORD: "store-test",
        ANDROID_KEY_ALIAS: "alias-test",
        ANDROID_KEY_PASSWORD: "key-test",
        FAKE_DIGEST: createHash("sha256").update("cert-data").digest("hex"),
        ...overrides,
      },
    });
    return {
      exitCode: result.exitCode,
      artifact: existsSync(join(workspace, "cybara-v1.2.3-android.apk")),
      keystore: existsSync(join(temp, "cybara-release.keystore")),
      ...(captureStderr ? { stderr: result.stderr.toString() } : {}),
    };
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

describe("Android APK release", () => {
  test("publishes only with matching credentials, signer and release version", () => {
    expect(runAndroidBuild({})).toEqual({ exitCode: 0, artifact: true, keystore: false });
    expect(runAndroidBuild({ ANDROID_KEY_PASSWORD: "" })).toEqual({
      exitCode: 1,
      artifact: false,
      keystore: false,
    });
    expect(runAndroidBuild({ FAKE_DIGEST: "incorrect" })).toEqual({
      exitCode: 1,
      artifact: false,
      keystore: false,
    });
    expect(runAndroidBuild({ GITHUB_REF_NAME: "v2.0.0" })).toEqual({
      exitCode: 1,
      artifact: false,
      keystore: false,
    });
  });

  test("rejects malformed keystore base64 without publishing or retaining the keystore", () => {
    const result = runAndroidBuild({ ANDROID_KEYSTORE_BASE64: "a2V5c3RvcmU=!" }, true);
    expect(result).toMatchObject({ exitCode: 1, artifact: false, keystore: false });
    expect(result.stderr).toContain("Invalid ANDROID_KEYSTORE_BASE64");
    expect(result.stderr).not.toContain("a2V5c3RvcmU=!");
  });

  test("builds a tagged release with explicit stable signing and verifies the signer", () => {
    const job = workflow.jobs["build-android"];
    expect(job?.if).toContain("refs/tags/v");
    expect(job?.needs).toBe("quality");
    const build = step(job, "Build and verify signed APK");
    for (const name of [
      "ANDROID_KEYSTORE_BASE64",
      "ANDROID_KEYSTORE_PASSWORD",
      "ANDROID_KEY_ALIAS",
      "ANDROID_KEY_PASSWORD",
    ]) {
      expect(build.env?.[name]).toBe(`\${{ secrets.${name} }}`);
      expect(build.run).toContain(`test -n "$${name}"`);
    }
    expect(build.run).toContain("assembleRelease");
    expect(build.run).toContain("android-release-signing.gradle");
    expect(build.run).toContain("apksigner");
    expect(build.run).toContain('test "$expected" = "$actual"');
    expect(build.run).toContain("aapt");
    expect(build.run).toContain('test "$version" = "${GITHUB_REF_NAME#v}"');
    expect(step(job, "Verify Android gateway connectivity").run).toContain(
      'android:usesCleartextTraffic="true"'
    );
    expect(build.run).not.toContain("assembleDebug");
    expect(step(job, "Upload Android artifact").with?.["if-no-files-found"]).toBe("error");
  });

  test("requires the APK before publishing it with checksums in the existing draft", () => {
    const job = workflow.jobs["publish-cli"];
    expect(job?.needs).toEqual(["build-cli", "build-android"]);
    expect(step(job, "Download Android artifact").with?.name).toBe("cybara-android-apk");
    const prepare = step(job, "Prepare release assets and checksums").run ?? "";
    expect(prepare).toContain("artifacts/cybara-v${version}-android.apk");
    expect(prepare).toContain("sha256sum");
    expect(step(job, "Create draft GitHub Release").with?.draft).toBe(true);
    for (const item of job.steps.filter((entry) => entry.run)) {
      const result = Bun.spawnSync(["bash", "-n"], { stdin: Buffer.from(item.run ?? "") });
      expect(result.exitCode).toBe(0);
    }
    for (const item of workflow.jobs["build-android"].steps.filter((entry) => entry.run)) {
      const result = Bun.spawnSync(["bash", "-n"], { stdin: Buffer.from(item.run ?? "") });
      expect(result.exitCode).toBe(0);
    }
  });

  test("applies release signing from environment without embedding credentials", () => {
    const script = readFileSync(join(root, "scripts/android-release-signing.gradle"), "utf8");
    expect(script).toContain('System.getenv("ANDROID_KEYSTORE_PATH")');
    expect(script).toContain('System.getenv("ANDROID_KEYSTORE_PASSWORD")');
    expect(script).toContain('System.getenv("ANDROID_KEY_PASSWORD")');
    expect(script).toContain('getByName("release").signingConfig = signing');
  });
});
