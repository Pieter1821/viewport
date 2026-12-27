import { useSyncExternalStore } from "react";
import type { Editor, EditorState } from "./editor";

/** Re-render when the editor or document changes. */
export function useEditorState(editor: Editor): EditorState {
  return useSyncExternalStore(
    (fn) => editor.subscribe(fn),
    () => editor.state,
  );
}

/** Re-render on document, selection, tool and mode changes; not on camera or hover. */
export function useRevision(editor: Editor): number {
  return useSyncExternalStore(
    (fn) => editor.subscribeUi(fn),
    () => editor.uiRevision,
  );
}
