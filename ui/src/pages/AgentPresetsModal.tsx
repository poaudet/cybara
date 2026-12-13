import { useEffect, useState } from "react";
import { Button, Modal, Select, Textarea } from "@/components/ui";
import { extractApiError, settingsApi } from "@/lib/api";
import {
  parsePresetText,
  presetText,
  type AgentPresetKind,
} from "../../../shared/agent-presets-editor";

export function AgentPresetsModal({
  isOpen,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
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
    if (!isOpen) return;
    let active = true;
    setOriginal(null);
    setError("");
    void settingsApi
      .getConfig()
      .then((response) => {
        if (!active) return;
        if (!response.success || !response.data) {
          setError(extractApiError(response, "Could not load presets"));
          return;
        }
        setOriginal(response.data);
        setProfiles(presetText(response.data, "tool_profiles"));
        setRoles(presetText(response.data, "bot_roles"));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const save = async (): Promise<void> => {
    if (!original) return;
    setBusy(true);
    setError("");
    try {
      const desired = {
        tool_profiles: parsePresetText(profiles),
        bot_roles: parsePresetText(roles),
      };
      const validation = await settingsApi.validateAgentPresets(desired);
      if (!validation.success || !validation.data?.success) {
        throw new Error(extractApiError(validation, "Preset validation failed"));
      }
      const latest = await settingsApi.getConfig();
      if (!latest.success || !latest.data) throw new Error("Could not reload presets.");
      if (
        presetText(latest.data, "tool_profiles") !== presetText(original, "tool_profiles") ||
        presetText(latest.data, "bot_roles") !== presetText(original, "bot_roles")
      ) {
        throw new Error("Presets changed on the gateway. Reopen this editor before saving.");
      }
      const result = await settingsApi.updateConfig(desired);
      if (!result.success || !result.data?.success) {
        throw new Error(extractApiError(result, "Could not save presets"));
      }
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Agent presets" size="lg">
      <div className="space-y-4">
        <p className="text-sm text-gray-400">
          Editing these JSON objects replaces the gateway&apos;s custom profiles and roles. Changes
          can affect agent permissions.
        </p>
        <Select
          label="Preset type"
          value={kind}
          onChange={(value) => setKind(value === "bot_roles" ? "bot_roles" : "tool_profiles")}
          options={[
            { value: "tool_profiles", label: "Tool profiles" },
            { value: "bot_roles", label: "Bot roles" },
          ]}
        />
        <Textarea
          label={kind === "tool_profiles" ? "Tool profiles JSON" : "Bot roles JSON"}
          value={kind === "tool_profiles" ? profiles : roles}
          onChange={(event) =>
            kind === "tool_profiles"
              ? setProfiles(event.target.value)
              : setRoles(event.target.value)
          }
          rows={14}
          disabled={!original || busy}
        />
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!original || busy} onClick={() => void save()}>
            {busy ? "Saving..." : "Validate and save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
