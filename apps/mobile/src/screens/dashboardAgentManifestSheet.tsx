import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { ManifestPreview } from "cybara-shared/agent-manifest-api";
import type { CybaraMobileApi } from "../lib/api";
import { GlassButton } from "../components/Glass";
import { SettingsTextField } from "./dashboardControls";
import { botStyles as styles } from "./dashboardBotsStyles";

export function AgentManifestSheet({
  api,
  visible,
  onClose,
  onApplied,
}: {
  api: CybaraMobileApi;
  visible: boolean;
  onClose: () => void;
  onApplied: () => void;
}) {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<ManifestPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const run = async (action: "preview" | "apply" | "export"): Promise<void> => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "export") {
        const result = await api.exportAgentManifest();
        setSource(JSON.stringify(result.manifest, null, 2));
        setPreview(null);
      } else if (action === "preview") {
        setPreview(null);
        const result = await api.previewAgentManifest(source);
        if (!result.success) throw new Error("Preview failed.");
        setPreview(result);
      } else if (preview) {
        setPreview(null);
        const result = await api.applyAgentManifest(source, preview.revision);
        if (!result.success) throw new Error("Apply failed; some changes may have been applied.");
        setMessage(`Applied ${result.applied} changes.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (action === "apply") onApplied();
      setBusy(false);
    }
  };

  const confirmApply = (): void => {
    Alert.alert("Apply manifest?", "Earlier changes may remain if a later operation fails.", [
      { text: "Cancel", style: "cancel" },
      { text: "Apply", onPress: () => void run("apply") },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>Agent manifest</Text>
        <Text style={styles.sheetDetail}>
          Paste YAML or JSON with inline prompts. Prompt files are unavailable. Unlisted records are
          untouched; applying can partially succeed. Exported unmanaged records get new keys and
          applying them creates copies.
        </Text>
        <ScrollView keyboardShouldPersistTaps="handled">
          <SettingsTextField
            label="Manifest"
            multiline
            editable={!busy}
            value={source}
            onChangeText={(value) => {
              setSource(value);
              setPreview(null);
              setMessage("");
            }}
          />
          {preview
            ? Object.entries(preview.plan).map(([kind, operations]) => (
                <View key={kind}>
                  <Text style={styles.sheetTitle}>{kind}</Text>
                  {operations.length === 0 ? (
                    <Text style={styles.sheetDetail}>No changes</Text>
                  ) : (
                    operations.map((operation) => (
                      <Text key={operation.key} style={styles.sheetDetail}>
                        {operation.action}: {operation.name}
                        {operation.changes?.length ? ` (${operation.changes.join(", ")})` : ""}
                      </Text>
                    ))
                  )}
                </View>
              ))
            : null}
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {message ? <Text style={styles.sheetDetail}>{message}</Text> : null}
        </ScrollView>
        <View style={styles.sheetActions}>
          <GlassButton label="Export" onPress={() => void run("export")} disabled={busy} />
          <GlassButton
            label="Preview"
            onPress={() => void run("preview")}
            disabled={busy || !source.trim()}
          />
          <GlassButton label="Apply" onPress={confirmApply} disabled={busy || !preview} />
        </View>
      </View>
    </Modal>
  );
}
