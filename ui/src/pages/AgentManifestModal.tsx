import { useState } from "react";
import { Button, Modal, Textarea } from "@/components/ui";
import { agentsApi, extractApiError } from "@/lib/api";
import type { ManifestPreview } from "../../../shared/agent-manifest-api";

export function AgentManifestModal({
  isOpen,
  onClose,
  onApplied,
}: {
  isOpen: boolean;
  onClose: () => void;
  onApplied: () => void;
}) {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<ManifestPreview | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action: "preview" | "apply" | "export"): Promise<void> => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "export") {
        const result = await agentsApi.exportManifest();
        if (!result.success || !result.data)
          throw new Error(extractApiError(result, "Export failed"));
        setSource(JSON.stringify(result.data.manifest, null, 2));
        setPreview(null);
      } else if (action === "preview") {
        setPreview(null);
        const result = await agentsApi.previewManifest(source);
        if (!result.success || !result.data?.success) {
          throw new Error(extractApiError(result, "Preview failed"));
        }
        setPreview(result.data);
      } else if (
        preview &&
        window.confirm("Apply this preview? Earlier changes may remain if a later operation fails.")
      ) {
        setPreview(null);
        const result = await agentsApi.applyManifest(source, preview.revision);
        if (!result.success || !result.data?.success) {
          throw new Error(
            extractApiError(result, "Apply failed; some changes may have been applied")
          );
        }
        setMessage(`Applied ${result.data.applied} changes.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (action === "apply") onApplied();
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Agent manifest" size="lg">
      <div className="space-y-4">
        <p className="text-sm text-gray-400">
          Paste YAML or JSON. Use inline prompts; prompt files are unavailable here. Applying leaves
          unlisted records untouched and may partially succeed. Exported unmanaged records receive
          new keys and applying them creates copies.
        </p>
        <Textarea
          label="Manifest"
          value={source}
          onChange={(event) => {
            setSource(event.target.value);
            setPreview(null);
            setMessage("");
          }}
          rows={14}
          disabled={busy}
        />
        {preview ? (
          <div className="max-h-48 overflow-auto text-sm text-gray-300">
            {Object.entries(preview.plan).map(([kind, operations]) => (
              <div key={kind}>
                <strong>{kind}</strong>
                {operations.length === 0 ? (
                  <p>No changes</p>
                ) : (
                  operations.map((operation) => (
                    <p key={operation.key}>
                      {operation.action}: {operation.name}
                      {operation.changes?.length ? ` (${operation.changes.join(", ")})` : ""}
                    </p>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : null}
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {message ? <p className="text-sm text-green-400">{message}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={() => void run("export")}>
            Export current
          </Button>
          <Button
            variant="ghost"
            disabled={busy || !source.trim()}
            onClick={() => void run("preview")}
          >
            Validate and preview
          </Button>
          <Button disabled={busy || !preview} onClick={() => void run("apply")}>
            Apply preview
          </Button>
        </div>
      </div>
    </Modal>
  );
}
