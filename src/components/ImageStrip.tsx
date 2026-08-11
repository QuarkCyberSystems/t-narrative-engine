import { useRef, useState } from 'react'
import { assetUrl, uploadAsset } from '../api'
import { useProject, useProjectStore } from '../store/projectStore'

/** Attach / display images on any entity that has an imageIds list.
 *  Uploaded files land in the project's assets/ folder; the entity stores
 *  asset ids only. */
export function ImageStrip(props: {
  imageIds: string[]
  onChange: (imageIds: string[]) => void
  large?: boolean
}) {
  const project = useProject()
  const update = useProjectStore((s) => s.update)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  const assets = props.imageIds
    .map((id) => project.assets.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a)

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setBusy(true)
    try {
      const added: string[] = []
      for (const file of Array.from(files)) {
        const meta = await uploadAsset(file)
        update(['assets'], (draft) => {
          draft.assets.push(meta)
        })
        added.push(meta.id)
      }
      props.onChange([...props.imageIds, ...added])
    } catch (err) {
      alert(`Image upload failed: ${err instanceof Error ? err.message : err}`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const size = props.large ? 'h-28' : 'h-16'

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {assets.map((asset) => (
          <div key={asset.id} className="group relative">
            <img
              src={assetUrl(asset.filename)}
              alt={asset.title}
              title={asset.title}
              className={`${size} cursor-zoom-in rounded border border-zinc-800 object-cover`}
              onClick={() => setPreview(asset.filename)}
            />
            <button
              className="absolute -top-1.5 -right-1.5 hidden h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-zinc-800 text-[10px] text-zinc-300 group-hover:flex hover:bg-red-900"
              title="Detach image"
              onClick={() => props.onChange(props.imageIds.filter((id) => id !== asset.id))}
            >
              ×
            </button>
          </div>
        ))}
        <button
          className={`${size} btn w-16 flex-col justify-center text-lg text-zinc-600`}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          title="Attach image"
        >
          {busy ? '…' : '+'}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void onFiles(e.target.files)}
      />
      {preview && (
        <div
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/80 p-8"
          onClick={() => setPreview(null)}
        >
          <img src={assetUrl(preview)} alt="" className="max-h-full max-w-full rounded" />
        </div>
      )}
    </div>
  )
}
