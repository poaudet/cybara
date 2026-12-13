import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";
import { Bot, Save, Trash2 } from "lucide-react-native";
import type {
  ActivitySummary,
  AgentSummary,
  CybaraMobileApi,
  FeatureSummary,
  RemoteItemSummary,
} from "../lib/api";
import { colors } from "../theme/liquidGlass";
import { agentProviderId, displayFieldLabel } from "./dashboardHelpers";
import {
  DetailActionButton,
  SettingSelector,
  SettingsTextField,
  StableDetailPanel,
} from "./dashboardControls";
import { LoadingState } from "./dashboardPrimitives";
import { styles } from "./dashboardStyles";
import { AgentPresetsSheet } from "./dashboardAgentPresetsSheet";
import {
  readSkillPolicy,
  skillListText,
  updateSkillPolicy,
} from "cybara-shared/agent-skill-policy";
import { updateAgentRuntimeLimits } from "cybara-shared/agent-runtime-limits";

const agentTypeOptions = ["main", "research", "coder", "planner", "ops", "worker"] as const;

function agentImageInputMode(agent: AgentSummary): string {
  const value = agent.image_input_mode ?? agent.config?.image_input;
  return value === "enabled" || value === "disabled" ? value : "auto";
}

function agentImageStatusLabel(agent: AgentSummary): string {
  const mode = agentImageInputMode(agent);
  if (mode === "enabled") return "Images enabled";
  if (mode === "disabled") return "Images disabled";
  return `Images auto ${agent.supports_images ? "on" : "off"}`;
}

function agentModelParams(agent: AgentSummary): Record<string, unknown> {
  const value = agent.config?.model_params;
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function AgentSettingsPanel({
  api,
  closeDetail,
  item,
  refreshSummary,
  summary,
}: {
  api: CybaraMobileApi;
  closeDetail: () => void;
  item: RemoteItemSummary | ActivitySummary;
  refreshSummary: () => void;
  summary: FeatureSummary | null;
}) {
  const summaryAgent = summary?.agents.find((agent) => agent.id === item.id);
  const itemType = "type" in item ? item.type : undefined;
  const itemStatus = "status" in item ? item.status : undefined;
  const fallbackAgent: AgentSummary = summaryAgent ?? {
    id: item.id,
    name: item.title,
    model: itemType,
    status: itemStatus,
  };
  const [agent, setAgent] = useState<AgentSummary>(fallbackAgent);
  const [loadingAgent, setLoadingAgent] = useState(true);
  const [name, setName] = useState(agent.name);
  const [type, setType] = useState(agent.type || "main");
  const [providerId, setProviderId] = useState(agentProviderId(agent));
  const [model, setModel] = useState(agent.model || "");
  const [fallbackModel, setFallbackModel] = useState(agent.fallback_model || "");
  const [systemPrompt, setSystemPrompt] = useState(agent.system_prompt || "");
  const [toolProfile, setToolProfile] = useState(
    typeof agent.config?.tool_profile === "string" ? agent.config.tool_profile : "full"
  );
  const [imageInput, setImageInput] = useState(agentImageInputMode(agent));
  const [skillsEnabled, setSkillsEnabled] = useState(
    readSkillPolicy(agent.config ?? {}).enabled !== false
  );
  const [skillAllowMode, setSkillAllowMode] = useState("all");
  const [allowedSkills, setAllowedSkills] = useState("");
  const [deniedSkills, setDeniedSkills] = useState("");
  const [maxContextTokens, setMaxContextTokens] = useState(
    typeof agent.config?.max_context_tokens === "number"
      ? String(agent.config.max_context_tokens)
      : ""
  );
  const [maxToolIterations, setMaxToolIterations] = useState("");
  const [maxRuntime, setMaxRuntime] = useState("");
  const [saving, setSaving] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const providerOptions = summary?.providers ?? [];

  useEffect(() => {
    let active = true;
    setAgent(fallbackAgent);
    setLoadingAgent(true);
    api
      .agent(item.id)
      .then((detail) => {
        if (active) setAgent(detail);
      })
      .catch((error) => {
        if (active) {
          Alert.alert(
            "Agent details unavailable",
            error instanceof Error ? error.message : String(error)
          );
        }
      })
      .finally(() => {
        if (active) setLoadingAgent(false);
      });
    return () => {
      active = false;
    };
  }, [api, item.id]);

  useEffect(() => {
    setName(agent.name);
    setType(agent.type || "main");
    setProviderId(agentProviderId(agent));
    setModel(agent.model || "");
    setFallbackModel(agent.fallback_model || "");
    setSystemPrompt(agent.system_prompt || "");
    setToolProfile(
      typeof agent.config?.tool_profile === "string" ? agent.config.tool_profile : "full"
    );
    setImageInput(agentImageInputMode(agent));
    const skillPolicy = readSkillPolicy(agent.config ?? {});
    setSkillsEnabled(skillPolicy.enabled !== false);
    setSkillAllowMode(Array.isArray(skillPolicy.allow) ? "list" : "all");
    setAllowedSkills(skillListText(skillPolicy.allow));
    setDeniedSkills(skillListText(skillPolicy.deny));
    setMaxContextTokens(
      typeof agent.config?.max_context_tokens === "number"
        ? String(agent.config.max_context_tokens)
        : ""
    );
    setMaxToolIterations(String(agentModelParams(agent).max_tool_iterations ?? ""));
    setMaxRuntime(String(agent.config?.max_agentic_runtime_seconds ?? ""));
  }, [
    agent.id,
    agent.model,
    agent.fallback_model,
    agent.name,
    agent.provider,
    agent.provider_id,
    agent.system_prompt,
    agent.type,
    agent.config,
  ]);

  const saveAgent = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("Name required", "Give the agent a display name before saving.");
      return;
    }
    setSaving(true);
    try {
      const nextConfig = updateAgentRuntimeLimits(
        agent.config ?? {},
        maxToolIterations,
        maxRuntime
      );
      const contextTokens = Number.parseInt(maxContextTokens.trim(), 10);
      if (Number.isFinite(contextTokens) && contextTokens > 0) {
        nextConfig.max_context_tokens = Math.max(1, Math.floor(contextTokens));
      } else {
        delete nextConfig.max_context_tokens;
      }
      if (imageInput === "enabled" || imageInput === "disabled") {
        nextConfig.image_input = imageInput;
      } else {
        delete nextConfig.image_input;
      }
      nextConfig.skill_policy = updateSkillPolicy(
        readSkillPolicy(nextConfig),
        skillsEnabled,
        skillAllowMode,
        allowedSkills,
        deniedSkills
      );
      delete nextConfig.skillPolicy;
      const updated = await api.updateAgent(agent.id, {
        name: trimmedName,
        type,
        provider_id: providerId || undefined,
        model: model.trim() || undefined,
        fallback_model: fallbackModel.trim(),
        system_prompt: systemPrompt,
        config: { ...nextConfig, tool_profile: toolProfile },
      });
      setAgent(updated);
      await refreshSummary();
      Alert.alert("Agent saved", `${trimmedName} was updated.`);
    } catch (error) {
      Alert.alert("Agent save failed", error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const deleteAgent = async () => {
    setDeleting(true);
    try {
      const result = await api.deleteAgent(agent.id);
      if (result.success === false) throw new Error("The gateway did not delete this agent.");
      await refreshSummary();
      closeDetail();
    } catch (error) {
      Alert.alert("Delete failed", error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert("Delete agent?", `${agent.name} will be removed from this gateway.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deleteAgent();
        },
      },
    ]);
  };

  return (
    <StableDetailPanel>
      <View style={styles.itemHero}>
        <View style={[styles.summaryIcon, { backgroundColor: `${colors.cyan}18` }]}>
          <Bot color={colors.cyan} size={21} strokeWidth={2.2} />
        </View>
        <View style={styles.itemHeroText}>
          <Text numberOfLines={1} style={styles.itemTitle}>
            {agent.name}
          </Text>
          <Text numberOfLines={1} style={styles.itemDetail}>
            {[agent.model || "Model not set", agentImageStatusLabel(agent)].join(" · ")}
          </Text>
        </View>
      </View>

      {loadingAgent ? (
        <LoadingState
          label="Loading agent settings"
          detail="Fetching the complete agent configuration."
        />
      ) : (
        <View style={styles.settingsForm}>
          <SettingsTextField
            autoCapitalize="words"
            label="Display name"
            onChangeText={setName}
            placeholder="Agent name"
            value={name}
          />
          <SettingSelector
            label="Type"
            variant="menu"
            options={agentTypeOptions.map((value) => ({ label: displayFieldLabel(value), value }))}
            selected={type}
            onSelect={setType}
          />
          <SettingSelector
            label="Provider"
            variant="menu"
            options={providerOptions.map((provider) => ({
              label: provider.name,
              value: provider.id,
            }))}
            selected={providerId}
            onSelect={setProviderId}
          />
          <SettingsTextField
            label="Model"
            onChangeText={setModel}
            placeholder="Model name"
            value={model}
          />
          <SettingsTextField
            help="Retry on the same provider when the primary model is rate limited before tools run. Leave empty to disable."
            label="Fallback model on rate limit"
            onChangeText={setFallbackModel}
            placeholder="Disabled"
            value={fallbackModel}
          />
          <SettingSelector
            label="Tool profile"
            variant="menu"
            options={[
              { label: "Full", value: "full" },
              { label: "Coding", value: "coding" },
              { label: "Research", value: "research" },
              { label: "Read only", value: "safe" },
              { label: "MCP Operator", value: "mcp_operator" },
              { label: "Planning", value: "planning" },
              { label: "Operations", value: "ops" },
              { label: "Conversation", value: "conversation" },
              ...Object.keys(
                summary?.config?.tool_profiles &&
                  typeof summary.config.tool_profiles === "object" &&
                  !Array.isArray(summary.config.tool_profiles)
                  ? summary.config.tool_profiles
                  : {}
              )
                .filter(
                  (value) =>
                    ![
                      "full",
                      "coding",
                      "research",
                      "safe",
                      "mcp_operator",
                      "planning",
                      "ops",
                      "conversation",
                    ].includes(value)
                )
                .map((value) => ({ label: value, value })),
              ...(![
                "full",
                "coding",
                "research",
                "safe",
                "mcp_operator",
                "planning",
                "ops",
                "conversation",
              ].includes(toolProfile) &&
              !(
                summary?.config?.tool_profiles &&
                typeof summary.config.tool_profiles === "object" &&
                toolProfile in summary.config.tool_profiles
              )
                ? [{ label: toolProfile, value: toolProfile }]
                : []),
            ]}
            selected={toolProfile}
            onSelect={setToolProfile}
          />
          <SettingSelector
            label="Skills"
            variant="menu"
            options={[
              { label: "Enabled", value: "enabled" },
              { label: "Disabled", value: "disabled" },
            ]}
            selected={skillsEnabled ? "enabled" : "disabled"}
            onSelect={(value) => setSkillsEnabled(value === "enabled")}
          />
          <SettingSelector
            label="Skill allowlist"
            variant="menu"
            options={[
              { label: "All eligible skills", value: "all" },
              { label: "Only listed skills", value: "list" },
            ]}
            selected={skillAllowMode}
            onSelect={setSkillAllowMode}
          />
          {skillAllowMode === "list" ? (
            <SettingsTextField
              help="Comma-separated skill names. An empty list allows no skills."
              label="Allowed skills"
              onChangeText={setAllowedSkills}
              placeholder="e.g. cybara-configuration, web-research"
              value={allowedSkills}
            />
          ) : null}
          <SettingsTextField
            help="Comma-separated skill names excluded for this agent."
            label="Denied skills"
            onChangeText={setDeniedSkills}
            placeholder="e.g. deployment, home-assistant"
            value={deniedSkills}
          />
          <SettingSelector
            label="Image input"
            variant="menu"
            options={[
              { label: "Auto (model metadata)", value: "auto" },
              { label: "Enabled", value: "enabled" },
              { label: "Disabled", value: "disabled" },
            ]}
            selected={imageInput}
            onSelect={setImageInput}
          />
          <SettingsTextField
            help="Leave empty to use the model default."
            keyboardType="numeric"
            label="Max context length (tokens)"
            onChangeText={setMaxContextTokens}
            placeholder="e.g. 128000"
            value={maxContextTokens}
          />
          <SettingsTextField
            help="Leave empty for the default. Allowed range: 1–500."
            keyboardType="numeric"
            label="Max tool iterations"
            onChangeText={setMaxToolIterations}
            value={maxToolIterations}
          />
          <SettingsTextField
            help="Leave empty for the default. Allowed range: 1–86400 seconds."
            keyboardType="numeric"
            label="Max agent runtime (seconds)"
            onChangeText={setMaxRuntime}
            value={maxRuntime}
          />
          <SettingsTextField
            help="Used as this agent's operating instructions."
            label="System prompt"
            multiline
            onChangeText={setSystemPrompt}
            placeholder="You are a helpful AI assistant..."
            value={systemPrompt}
          />
        </View>
      )}

      <View style={styles.settingsActionRow}>
        <DetailActionButton Icon={Bot} label="Agent presets" onPress={() => setPresetsOpen(true)} />
        <DetailActionButton
          Icon={Save}
          busy={saving}
          disabled={loadingAgent}
          label="Save"
          onPress={saveAgent}
        />
        <DetailActionButton
          Icon={Trash2}
          busy={deleting}
          label="Delete"
          onPress={confirmDelete}
          tone={colors.red}
        />
      </View>
      <AgentPresetsSheet
        api={api}
        visible={presetsOpen}
        onClose={() => setPresetsOpen(false)}
        onSaved={refreshSummary}
      />
    </StableDetailPanel>
  );
}
