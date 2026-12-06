import { For, Show } from "solid-js"

export const isMacPlatform = (os: string | undefined) =>
  os === "macos" || (typeof navigator !== "undefined" && /Mac/i.test(navigator.platform))

/** Mod+Enter, optionally with Shift, as display keys. macOS lists modifiers in its own order: ⇧ before ⌘. */
export const submitKeys = (mac: boolean, shift = false): readonly string[] =>
  mac ? [...(shift ? ["⇧"] : []), "⌘", "↵"] : ["Ctrl", ...(shift ? ["Shift"] : []), "Enter"]

export const keysLabel = (keys: readonly string[], mac: boolean) => keys.join(mac ? "" : "+")

/** A shortcut shown inside a button after its label. macOS symbols are separate spans so they can be sized apart. */
export function KeyHint(props: { keys: readonly string[]; mac: boolean; class?: string }) {
  return (
    <kbd class={props.class ? `wcp-keys ${props.class}` : "wcp-keys"} data-mac={props.mac ? "" : undefined}>
      <Show when={props.mac} fallback={keysLabel(props.keys, false)}>
        <For each={props.keys}>{(key) => <span class="wcp-key">{key}</span>}</For>
      </Show>
    </kbd>
  )
}
