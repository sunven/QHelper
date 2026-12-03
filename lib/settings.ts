type StorageArea = 'sync' | 'local'

export type SettingStorageArea = StorageArea

type SaveResult<T> = {
  settings: T
  storageArea: StorageArea
}

export type SettingDefinition<T> = {
  key: string
  defaults: T
  /** 'local' 只写本机存储，例如用户输入的字符串内容。 */
  area: SettingStorageArea
  get: () => Promise<T>
  set: (value: Partial<T>) => Promise<SaveResult<T>>
  subscribe: (listener: (value: T) => void) => () => void
  reset: () => Promise<SaveResult<T>>
}

export type DefineSettingOptions = {
  /** 默认 'sync'；'local' 表示内容仅保存在本机，不进入浏览器账号同步。 */
  area?: SettingStorageArea
}

function getStorage(area: StorageArea) {
  try {
    const storage = globalThis.chrome?.storage?.[area]
    if (
      storage &&
      typeof storage.get === 'function' &&
      typeof storage.set === 'function'
    ) {
      return storage
    }
  } catch {}
  return undefined
}

function hasStoredValue(result: Record<string, unknown>, key: string): boolean {
  return (
    Object.prototype.hasOwnProperty.call(result, key) &&
    result[key] !== undefined
  )
}

async function getLocal<T>(key: string): Promise<T | undefined> {
  try {
    if (globalThis.chrome?.storage?.local) {
      const result = await globalThis.chrome.storage.local.get(key)
      return result[key] as T | undefined
    }
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : undefined
  } catch {
    return undefined
  }
}

async function setLocal<T>(key: string, value: T): Promise<void> {
  try {
    if (globalThis.chrome?.storage?.local) {
      await globalThis.chrome.storage.local.set({ [key]: value })
    } else {
      localStorage.setItem(key, JSON.stringify(value))
    }
  } catch {}
}

export function defineSetting<T extends object>(
  key: string,
  defaults: T,
  normalize?: (value: Partial<T> | undefined) => T,
  options: DefineSettingOptions = {},
): SettingDefinition<T> {
  const area = options.area ?? 'sync'
  const norm =
    normalize ||
    ((value: Partial<T> | undefined): T => ({ ...defaults, ...value }))
  const mirroredLocalValues = new Map<string, string>()
  const serializeForMirror = (value: T) => JSON.stringify(value)

  const get = async (): Promise<T> => {
    if (area === 'local') {
      const local = await getLocal<Partial<T>>(key)
      if (local !== undefined) {
        return norm(local)
      }

      // One-time migration: older versions synced this value; keep it locally
      // now and never write it back to sync.
      const sync = getStorage('sync')
      if (sync) {
        try {
          const result = await sync.get(key)
          if (hasStoredValue(result, key)) {
            const normalized = norm(result[key] as Partial<T>)
            await setLocal(key, normalized)
            return normalized
          }
        } catch {}
      }

      return norm(undefined)
    }

    if (area === 'sync') {
      const sync = getStorage('sync')
      if (sync) {
        try {
          const result = await sync.get(key)
          if (hasStoredValue(result, key)) {
            const normalized = norm(result[key] as Partial<T>)
            mirroredLocalValues.set(key, serializeForMirror(normalized))
            await setLocal(key, normalized)
            return normalized
          }
          const local = await getLocal<Partial<T>>(key)
          const normalized = norm(local)
          if (local !== undefined) {
            try {
              await sync.set({ [key]: normalized })
              mirroredLocalValues.set(key, serializeForMirror(normalized))
              await setLocal(key, normalized)
            } catch {}
          }
          return normalized
        } catch {}
      }
    }
    return norm(await getLocal<Partial<T>>(key))
  }

  const set = async (value: Partial<T>): Promise<SaveResult<T>> => {
    const normalized = norm(value)
    if (area === 'sync') {
      const sync = getStorage('sync')
      if (sync) {
        try {
          await sync.set({ [key]: normalized })
          mirroredLocalValues.set(key, serializeForMirror(normalized))
          await setLocal(key, normalized)
          return { settings: normalized, storageArea: 'sync' }
        } catch {}
      }
    }
    await setLocal(key, normalized)
    return { settings: normalized, storageArea: 'local' }
  }

  const subscribe = (listener: (value: T) => void): (() => void) => {
    const handler = (
      changes: { [key: string]: chrome.storage.StorageChange },
      changedArea: string,
    ) => {
      if (area === 'local') {
        if (changedArea !== 'local' || !(key in changes)) {
          return
        }

        listener(norm(changes[key].newValue as Partial<T>))
        return
      }

      if (
        (changedArea !== 'sync' && changedArea !== 'local') ||
        !(key in changes)
      ) {
        return
      }

      const normalized = norm(changes[key].newValue as Partial<T>)
      const serialized = serializeForMirror(normalized)

      if (changedArea === 'local' && mirroredLocalValues.get(key) === serialized) {
        mirroredLocalValues.delete(key)
        return
      }

      listener(normalized)

      if (changedArea === 'sync') {
        mirroredLocalValues.set(key, serialized)
        void setLocal(key, normalized)
      }
    }

    try {
      if (globalThis.chrome?.storage?.onChanged) {
        globalThis.chrome.storage.onChanged.addListener(handler)
        return () =>
          globalThis.chrome?.storage?.onChanged?.removeListener(handler)
      }
    } catch {}

    if (typeof window === 'undefined') {
      return () => {}
    }

    const localStorageHandler = (event: StorageEvent) => {
      if (event.key !== key || event.newValue === event.oldValue) {
        return
      }

      try {
        listener(
          norm(
            event.newValue
              ? (JSON.parse(event.newValue) as Partial<T>)
              : undefined,
          ),
        )
      } catch {
        listener(norm(undefined))
      }
    }

    window.addEventListener('storage', localStorageHandler)
    return () => window.removeEventListener('storage', localStorageHandler)
  }

  const reset = () => set(defaults)

  return { key, defaults, area, get, set, subscribe, reset }
}

export type SettingWatchDeps<T> = {
  getSettings?: () => Promise<T>
  onSettingsChanged?: (listener: (value: T) => void) => () => void
}

/**
 * Tool Setting Watcher：读取 Tool Setting 并应用、读失败时回落 defaults、
 * 设置变更时重新应用的共享循环；内容控制器只声明 apply 策略与卸载。
 * 返回 dispose：退订并静默后续回调。
 */
export function watchSetting<T>(
  setting: Pick<SettingDefinition<T>, 'defaults' | 'get' | 'subscribe'>,
  apply: (value: T) => void,
  deps: SettingWatchDeps<T> = {},
): () => void {
  const getSettings = deps.getSettings ?? setting.get
  const onSettingsChanged = deps.onSettingsChanged ?? setting.subscribe
  let disposed = false
  let changeApplied = false

  const applySetting = (value: T) => {
    if (!disposed) {
      apply(value)
    }
  }

  void getSettings()
    .then((value) => {
      if (!changeApplied) {
        applySetting(value)
      }
    })
    .catch(() => {
      if (!changeApplied) {
        applySetting(setting.defaults)
      }
    })

  const unsubscribe = onSettingsChanged((value) => {
    changeApplied = true
    applySetting(value)
  })

  return () => {
    disposed = true
    unsubscribe()
  }
}
