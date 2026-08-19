import { Modal } from "@/components/Modal";
import { formatTime } from "@/lib/format";
import { usePlayerUi } from "@/state/PlayerUiContext";

function Field({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2">
      <span className="shrink-0 text-xs uppercase tracking-wider text-mute">{label}</span>
      <span className="min-w-0 truncate text-right text-sm text-strong">{value}</span>
    </div>
  );
}

/** Detailed metadata panel for a track (§84–85). */
export function TrackInfoModal() {
  const { trackInfo, closeTrackInfo } = usePlayerUi();
  if (!trackInfo) return null;

  return (
    <Modal open onClose={closeTrackInfo} title="Track information" wide>
      <div className="divide-y divide-[rgb(var(--border)_/_0.07)]">
        <Field label="Title" value={trackInfo.title} />
        <Field label="Artist" value={trackInfo.artist} />
        <Field label="Album" value={trackInfo.album} />
        <Field label="Album artist" value={trackInfo.albumArtist} />
        <Field label="Genre" value={trackInfo.genre} />
        <Field label="Year" value={trackInfo.year != null ? String(trackInfo.year) : undefined} />
        <Field
          label="Track"
          value={
            trackInfo.track != null
              ? String(trackInfo.track).padStart(2, "0")
              : undefined
          }
        />
        <Field
          label="Disc"
          value={trackInfo.discNumber != null ? String(trackInfo.discNumber) : undefined}
        />
        <Field
          label="Duration"
          value={formatTime(trackInfo.duration)}
        />
        <Field
          label="Bitrate"
          value={trackInfo.bitRate != null ? `${trackInfo.bitRate} kbps` : undefined}
        />
        <Field
          label="Format"
          value={
            trackInfo.contentType
              ? (trackInfo.contentType.split("/")[1] ?? trackInfo.contentType).toUpperCase()
              : trackInfo.suffix
                ? trackInfo.suffix.toUpperCase()
                : undefined
          }
        />
        <Field label="Path" value={trackInfo.path} />
        <Field
          label="Size"
          value={
            trackInfo.size != null
              ? `${(trackInfo.size / (1024 * 1024)).toFixed(1)} MB`
              : undefined
          }
        />
      </div>
    </Modal>
  );
}