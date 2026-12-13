import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import type { CybaraMobileApi } from "../lib/api";
import {
  listMobileBotRoles,
  updateMobileBot,
  type MobileBotRoleOption,
  type MobileBotSummary,
} from "../lib/apiBots";
import { GlassButton } from "../components/Glass";
import { colors } from "../theme/liquidGlass";
import { botStyles as styles } from "./dashboardBotsStyles";
import { SettingSelector, SettingToggle } from "./dashboardControls";
import { availableToolProfiles } from "cybara-shared/agent-tool-profiles";

export function MobileBotEditSheet({
  api,
  bot,
  onClose,
  onSaved,
}: {
  api: CybaraMobileApi;
  bot: MobileBotSummary | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState("");
  const [fallbackModel, setFallbackModel] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [role, setRole] = useState("");
  const [type, setType] = useState("main");
  const [toolProfile, setToolProfile] = useState("full");
  const [manifestKey, setManifestKey] = useState("");
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [roles, setRoles] = useState<MobileBotRoleOption[]>([]);
  const [profileOptions, setProfileOptions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bot) return;
    setName(bot.name);
    setTitle(bot.title);
    setDescription(bot.description);
    setModel(bot.model ?? "");
    setFallbackModel(bot.fallbackModel ?? "");
    setSystemPrompt(bot.systemPrompt ?? "");
    setRole(bot.role ?? "");
    setType(bot.type ?? "main");
    setToolProfile(bot.toolProfile ?? "full");
    setManifestKey(bot.manifestKey ?? "");
    setMemoryEnabled(bot.memoryEnabled);
    setError(null);
    let active = true;
    void Promise.all([api.config(), listMobileBotRoles(api)])
      .then(([config, loadedRoles]) => {
        if (!active) return;
        setProfileOptions(availableToolProfiles(config, bot.toolProfile));
        setRoles(loadedRoles);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [api, bot]);

  const save = async (): Promise<void> => {
    if (!bot || !name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateMobileBot(api, bot.id, {
        name: name.trim(),
        title,
        description,
        model: model.trim() && model !== (bot.model ?? "") ? model.trim() : undefined,
        fallbackModel:
          fallbackModel.trim() !== (bot.fallbackModel ?? "") ? fallbackModel.trim() : undefined,
        systemPrompt:
          bot.systemPrompt !== undefined && systemPrompt !== bot.systemPrompt
            ? systemPrompt
            : undefined,
        role: role !== (bot.role ?? "") ? role || null : undefined,
        type: type !== (bot.type ?? "main") ? type : undefined,
        memoryEnabled: memoryEnabled !== bot.memoryEnabled ? memoryEnabled : undefined,
        manifestKey: manifestKey !== (bot.manifestKey ?? "") ? manifestKey : undefined,
        config:
          toolProfile !== (bot.toolProfile ?? "full") ? { tool_profile: toolProfile } : undefined,
      });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={bot !== null} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.sheetBackdrop}
      >
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Edit bot</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            <Text style={styles.fieldLabel}>Name</Text>
            <TextInput value={name} onChangeText={setName} maxLength={80} style={styles.input} />
            <Text style={styles.fieldLabel}>Job title</Text>
            <TextInput value={title} onChangeText={setTitle} maxLength={80} style={styles.input} />
            <Text style={styles.fieldLabel}>Standing instructions</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              maxLength={2000}
              multiline
              style={[styles.input, styles.inputMultiline]}
            />
            <SettingSelector
              label="Role"
              variant="menu"
              selected={role}
              onSelect={setRole}
              options={[
                { label: "Custom", value: "" },
                ...roles.map((item) => ({ label: item.title, value: item.id })),
                ...(role && !roles.some((item) => item.id === role)
                  ? [{ label: role, value: role }]
                  : []),
              ]}
            />
            <SettingSelector
              label="Agent type"
              variant="menu"
              selected={type}
              onSelect={setType}
              options={["main", "research", "coder", "planner", "ops"].map((value) => ({
                label: value,
                value,
              }))}
            />
            <SettingSelector
              label="Tool profile"
              variant="menu"
              selected={toolProfile}
              onSelect={setToolProfile}
              options={profileOptions.map((value) => ({ label: value, value }))}
            />
            <SettingToggle
              label="Memory"
              detail="Allow this bot to use memory."
              value={memoryEnabled}
              onPress={() => setMemoryEnabled((value) => !value)}
            />
            <Text style={styles.fieldLabel}>Manifest key</Text>
            <TextInput
              value={manifestKey}
              onChangeText={setManifestKey}
              autoCapitalize="none"
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>Model</Text>
            <TextInput value={model} onChangeText={setModel} style={styles.input} />
            <Text style={styles.fieldLabel}>Fallback model on rate limit</Text>
            <TextInput
              value={fallbackModel}
              onChangeText={setFallbackModel}
              placeholder="Disabled"
              placeholderTextColor={colors.textDim}
              style={styles.input}
            />
            <Text style={styles.sheetDetail}>
              Retries on the same provider after a rate limit before tools run.
            </Text>
            {bot?.systemPrompt !== undefined ? (
              <>
                <Text style={styles.fieldLabel}>System prompt</Text>
                <TextInput
                  value={systemPrompt}
                  onChangeText={setSystemPrompt}
                  multiline
                  style={[styles.input, styles.inputMultiline]}
                />
              </>
            ) : null}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </ScrollView>
          <View style={styles.sheetActions}>
            <GlassButton label="Cancel" onPress={onClose} disabled={busy} />
            <GlassButton label="Save" onPress={() => void save()} disabled={busy || !name.trim()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
