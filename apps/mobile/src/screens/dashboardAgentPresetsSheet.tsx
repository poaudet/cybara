import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import {
  parsePresetText,
  presetText,
  type AgentPresetKind,
} from "cybara-shared/agent-presets-editor";
import type { CybaraMobileApi } from "../lib/api";
import { GlassButton } from "../components/Glass";
import { SettingSelector, SettingsTextField } from "./dashboardControls";
import { botStyles as styles } from "./dashboardBotsStyles";

export function AgentPresetsSheet({
  api,
  visible,
  onClose,
  onSaved,
}: {
  api: CybaraMobileApi;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<AgentPresetKind>("tool_profiles");
  const [original, setOriginal] = useState<Record<string, unknown> | null>(null);
  const [profiles, setProfiles] = useState("");
  const [roles, setRoles] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setOriginal(null);
    setError("");
    void api
      .config()
      .then((config) => {
        if (!active) return;
        setOriginal(config);
        setProfiles(presetText(config, "tool_profiles"));
        setRoles(presetText(config, "bot_roles"));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [api, visible]);

  const save = async (): Promise<void> => {
    if (!original) return;
    setBusy(true);
    setError("");
    try {
      const desired = {
        tool_profiles: parsePresetText(profiles),
        bot_roles: parsePresetText(roles),
      };
      const validation = await api.validateAgentPresets(desired);
      if (!validation.success) throw new Error("Preset validation failed.");
      const latest = await api.config();
      if (
        presetText(latest, "tool_profiles") !== presetText(original, "tool_profiles") ||
        presetText(latest, "bot_roles") !== presetText(original, "bot_roles")
      ) {
        throw new Error("Presets changed on the gateway. Reopen this editor before saving.");
      }
      const result = await api.updateConfig(desired);
      if (!result.success) throw new Error("The gateway did not save the presets.");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>Agent presets</Text>
        <Text style={styles.sheetDetail}>
          Saving replaces the custom profiles and roles on the gateway and can affect agent
          permissions.
        </Text>
        <ScrollView keyboardShouldPersistTaps="handled">
          <SettingSelector
            label="Preset type"
            variant="menu"
            selected={kind}
            onSelect={(value) => setKind(value === "bot_roles" ? "bot_roles" : "tool_profiles")}
            options={[
              { label: "Tool profiles", value: "tool_profiles" },
              { label: "Bot roles", value: "bot_roles" },
            ]}
          />
          <SettingsTextField
            label={kind === "tool_profiles" ? "Tool profiles JSON" : "Bot roles JSON"}
            multiline
            value={kind === "tool_profiles" ? profiles : roles}
            onChangeText={kind === "tool_profiles" ? setProfiles : setRoles}
          />
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </ScrollView>
        <View style={styles.sheetActions}>
          <GlassButton label="Cancel" onPress={onClose} disabled={busy} />
          <GlassButton
            label={busy ? "Saving..." : "Validate and save"}
            onPress={() => void save()}
            disabled={!original || busy}
          />
        </View>
      </View>
    </Modal>
  );
}
