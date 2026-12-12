import { useId, useState, type ChangeEvent } from 'react';
import { ImageCropper } from './ImageCropper';

interface ImageUploadProps {
  label: string;
  value: string | null;
  aspect: number;
  outputWidth: number;
  outputHeight: number;
  onChange: (dataUrl: string | null) => void;
}

export function ImageUpload({
  label,
  value,
  aspect,
  outputWidth,
  outputHeight,
  onChange,
}: ImageUploadProps) {
  const inputId = useId();
  const [rawSrc, setRawSrc] = useState<string | null>(null);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRawSrc(URL.createObjectURL(file));
  }

  function closeCropper() {
    if (rawSrc) URL.revokeObjectURL(rawSrc);
    setRawSrc(null);
  }

  if (rawSrc) {
    return (
      <ImageCropper
        src={rawSrc}
        aspect={aspect}
        outputWidth={outputWidth}
        outputHeight={outputHeight}
        onCropped={(dataUrl) => {
          closeCropper();
          onChange(dataUrl);
        }}
        onCancel={closeCropper}
      />
    );
  }

  return (
    <div>
      {value && <img src={value} alt="" style={{ width: 48, height: 48, objectFit: 'cover' }} />}
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
      />
      {value && (
        <button type="button" onClick={() => onChange(null)}>
          Remove
        </button>
      )}
    </div>
  );
}
