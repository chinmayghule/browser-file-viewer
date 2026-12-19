import { createEffect, createSignal } from 'solid-js'
import { actions, store } from '../state/store'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Input } from './ui/input'

/**
 * Alt+T: asks for a path relative to the project root, creates an empty file
 * through the save endpoint and opens it. An existing path is opened, never
 * overwritten; the status bar reports a missing parent folder.
 */
export function NewFileDialog() {
  const [path, setPath] = createSignal('')
  const [busy, setBusy] = createSignal(false)

  const close = () => {
    actions.toggleNewFile(false)
    setPath('')
    setBusy(false)
  }

  // The shortcut can toggle the dialog shut without going through close().
  createEffect(
    () => store.newFileOpen,
    (open) => {
      if (open) return
      setPath('')
      setBusy(false)
    },
  )

  const submit = async () => {
    if (!path().trim() || busy()) return
    setBusy(true)
    const created = await actions.createFile(path())
    setBusy(false)
    if (created) close()
  }

  return (
    <Dialog
      open={store.newFileOpen}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent class="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New file</DialogTitle>
          <DialogDescription>Path relative to the project root. Its folder must already exist.</DialogDescription>
        </DialogHeader>
        <Input
          aria-label="New file path"
          placeholder="src/new-file.ts"
          value={path()}
          onValueChange={(value) => setPath(value)}
          ref={(el) => queueMicrotask(() => el.focus())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submit()
            }
          }}
        />
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button size="sm" disabled={!path().trim() || busy()} onClick={() => void submit()}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
