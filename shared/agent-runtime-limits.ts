export function updateAgentRuntimeLimits(
  config: Record<string, unknown>,
  iterationsInput: string,
  runtimeInput: string
): Record<string, unknown> {
  const iterations = iterationsInput.trim();
  const runtime = runtimeInput.trim();
  if (
    (iterations && (!/^\d+$/.test(iterations) || Number(iterations) < 1 || Number(iterations) > 500)) ||
    (runtime && (!/^\d+$/.test(runtime) || Number(runtime) < 1 || Number(runtime) > 86400))
  ) {
    throw new Error("Tool iterations must be 1–500 and runtime 1–86400 seconds.");
  }
  const value = config.model_params;
  const modelParams: Record<string, unknown> =
    value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  const result = { ...config };
  if (iterations) modelParams.max_tool_iterations = Number(iterations);
  else delete modelParams.max_tool_iterations;
  if (Object.keys(modelParams).length) result.model_params = modelParams;
  else delete result.model_params;
  if (runtime) result.max_agentic_runtime_seconds = Number(runtime);
  else delete result.max_agentic_runtime_seconds;
  return result;
}
