import { useId, useState, type ChangeEvent, type DragEvent } from 'react';

const ACCEPTED_PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const NOT_A_PHOTO = 'Use a PNG, JPEG or WebP photo.';

interface PhotoDropzoneProps {
  onFile: (file: File) => void;
  /** The small "Change photo" button instead of the big empty-state area. */
  compact?: boolean;
}

/** Click or drag & drop a PNG/JPEG/WebP; anything else is refused with a message. */
export function PhotoDropzone({ onFile, compact = false }: PhotoDropzoneProps) {
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function accept(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
      setError(NOT_A_PHOTO);
      return;
    }
    setError(null);
    onFile(file);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // So picking the same file again still fires `change`.
    event.target.value = '';
    accept(file);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    accept(event.dataTransfer.files[0]);
  }

  return (
    <div className={compact ? 'photo-picker compact' : 'photo-picker'}>
      <label
        htmlFor={inputId}
        className={compact ? 'secondary button' : dragging ? 'dropzone is-dragging' : 'dropzone'}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {compact ? (
          'Change photo'
        ) : (
          <>
            <strong>Drop a photo here, or click to choose one</strong>
            <span className="muted small">PNG, JPEG or WebP</span>
          </>
        )}
      </label>
      <input
        id={inputId}
        type="file"
        className="visually-hidden"
        accept={ACCEPTED_PHOTO_TYPES.join(',')}
        aria-label={compact ? 'Change photo file' : 'Cover photo'}
        onChange={handleChange}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
