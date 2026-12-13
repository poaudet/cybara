export interface ManifestOperation {
  action: "create" | "update" | "unchanged";
  key: string;
  name: string;
  changes?: string[];
}

export interface ManifestPreview {
  success: boolean;
  revision: string;
  plan: {
    agents: ManifestOperation[];
    bots: ManifestOperation[];
    routines: ManifestOperation[];
    settings: ManifestOperation[];
  };
}
