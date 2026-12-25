export type NativeViewManagerRegistry = {
  hasViewManagerConfig?: (name: string) => boolean;
  getViewManagerConfig?: (name: string) => unknown;
};

export const isNativeViewManagerRegistered = (
  registry: NativeViewManagerRegistry,
  managerName: string
): boolean => {
  if (typeof registry.hasViewManagerConfig !== "function") return false;

  try {
    return registry.hasViewManagerConfig(managerName);
  } catch {
    return false;
  }
};

/** Whether the installed native view knows a prop, for features newer than some builds. */
export const nativeViewHasProp = (
  registry: NativeViewManagerRegistry,
  managerName: string,
  prop: string
): boolean => {
  try {
    const config = registry.getViewManagerConfig?.(managerName) as { NativeProps?: Record<string, unknown> } | null | undefined;
    return config?.NativeProps?.[prop] !== undefined;
  } catch {
    return false;
  }
};
