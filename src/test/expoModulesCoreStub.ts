export class EventEmitter {
  addListener() { return { remove: () => undefined }; }
  removeAllListeners() {}
  removeSubscription() {}
  emit() {}
}

export function requireNativeModule(_name: string): unknown {
  return {};
}

export function requireOptionalNativeModule(_name: string): unknown {
  return null;
}

export const ExpoGlobal: { EventEmitter?: unknown } = {};

export class UnavailabilityError extends Error {
  constructor(moduleName: string, propertyName: string) {
    super(`The module '${moduleName}' doesn't provide '${propertyName}'`);
  }
}

export const NativeModulesProxy = {};