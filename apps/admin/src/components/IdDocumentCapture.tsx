'use client';

import React, { useRef, useState } from 'react';
import { Camera, ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';

/**
 * Downscales a phone or desktop photo to a JPEG well under the API's 5 MB
 * limit, keeping the text on the ID legible.
 */
export async function prepareIdImage(file: File, maxSide = 1600): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Choose a photo of the ID (JPG or PNG).');
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not read that photo. Try again.'));
      element.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not process the photo.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface IdDocumentCaptureProps {
  label: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

/** One side of the patient's ID: take a photo with the camera or choose a file. */
export const IdDocumentCapture: React.FC<IdDocumentCaptureProps> = ({
  label,
  value,
  onChange,
  disabled = false,
}) => {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const receive = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await prepareIdImage(file));
    } catch (err: any) {
      setError(err?.message || 'Could not use that photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-foreground">
          {label} <span className="text-destructive">*</span>
        </span>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-3 h-3" /> Remove
          </button>
        )}
      </div>

      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt={label} className="w-full h-40 object-contain rounded-lg border border-border bg-white" />
      ) : (
        <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle text-[11px] text-muted-foreground">
          {busy ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <ImageIcon className="w-5 h-5 mb-1 text-muted-foreground/50" />
              No photo yet
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-primary/40 text-[11px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-40"
        >
          <Camera className="w-3.5 h-3.5" /> Take photo
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-border text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <Upload className="w-3.5 h-3.5" /> Choose file
        </button>
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          void receive(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png"
        className="hidden"
        onChange={(event) => {
          void receive(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      {error && <p className="text-[10px] text-destructive">{error}</p>}
    </div>
  );
};
