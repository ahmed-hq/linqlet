import { useId, useState, type FormEvent } from 'react';
import {
  ApiError,
  saveBrandKit,
  uploadCover,
  type BrandKit,
  type BrandKitResponse,
  type BrandTheme,
} from '@/lib/api';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_ACCENT = '#4f46e5';

/** An image slot: an uploaded key, the Google photo, or nothing. */
interface ImageState {
  key: string | null;
  previewUrl: string | null;
  fromProfile: boolean;
}

export interface BrandKitFormProps {
  data: BrandKitResponse;
  /** First run after sign-in: shows "Skip for now" instead of "Cancel". */
  firstRun?: boolean;
  onSaved: (kit: BrandKit) => void;
  onDismiss: () => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.serverMessage) return error.serverMessage;
    if (error.code === 'network') return "You're offline or Linqlet is unreachable. Try again.";
    if (error.code === 'payload_too_large') return 'That image is over 5 MB.';
    if (error.code === 'invalid_input') return 'Check the fields above and try again.';
  }
  return "Couldn't save your brand kit. Try again.";
}

/**
 * LNK-8: set up your brand kit once (name, what you do, face, logo, color),
 * and every new cover starts from it. Also the seller profile future offer
 * cards will pull from, which is why it asks for your X handle.
 */
export function BrandKitForm({ data, firstRun = false, onSaved, onDismiss }: BrandKitFormProps) {
  const { kit, profile } = data;
  const [name, setName] = useState(kit?.name ?? profile.name);
  const [handle, setHandle] = useState(kit?.handle ?? '');
  const [headline, setHeadline] = useState(kit?.headline ?? '');
  const [accentColor, setAccentColor] = useState(kit?.accentColor ?? DEFAULT_ACCENT);
  const [theme, setTheme] = useState<BrandTheme>(kit?.theme ?? 'light');
  const [avatar, setAvatar] = useState<ImageState>(() =>
    kit
      ? { key: kit.avatarKey, previewUrl: kit.avatarUrl, fromProfile: false }
      : { key: null, previewUrl: profile.image, fromProfile: Boolean(profile.image) },
  );
  const [logo, setLogo] = useState<ImageState>({
    key: kit?.logoKey ?? null,
    previewUrl: kit?.logoUrl ?? null,
    fromProfile: false,
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { name: useId(), handle: useId(), headline: useId(), accent: useId() };

  async function upload(file: File | undefined, set: (state: ImageState) => void) {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setError('Use a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('That image is over 5 MB.');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const { coverKey } = await uploadCover(file);
      set({ key: coverKey, previewUrl: URL.createObjectURL(file), fromProfile: false });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Add your name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { kit: saved } = await saveBrandKit({
        name: name.trim(),
        handle: handle.trim() || null,
        headline: headline.trim() || null,
        avatarKey: avatar.key,
        logoKey: logo.key,
        accentColor,
        theme,
        avatarFromProfile: avatar.fromProfile || undefined,
      });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const handleInvalid = handle !== '' && !/^@?[A-Za-z0-9_]{1,15}$/.test(handle.trim());

  return (
    <form className="brand-kit stack" onSubmit={handleSubmit}>
      <div>
        <h2>{firstRun ? 'Set up your brand kit' : 'Brand kit'}</h2>
        <p className="muted">
          Do this once and every new cover starts with your face, name and colors. You can still
          change anything per link.
        </p>
      </div>

      <label htmlFor={ids.name}>Your name</label>
      <input
        id={ids.name}
        type="text"
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />

      <label htmlFor={ids.headline}>
        What you do <span className="muted">(optional)</span>
      </label>
      <input
        id={ids.headline}
        type="text"
        maxLength={120}
        placeholder="I design landing pages for SaaS"
        value={headline}
        onChange={(e) => setHeadline(e.target.value)}
      />

      <label htmlFor={ids.handle}>
        X handle <span className="muted">(optional)</span>
      </label>
      <input
        id={ids.handle}
        type="text"
        maxLength={16}
        placeholder="@yourname"
        value={handle}
        onChange={(e) => setHandle(e.target.value)}
        aria-invalid={handleInvalid || undefined}
      />
      {handleInvalid && (
        <p role="alert" className="error">
          X handles use letters, numbers and _ only, up to 15 characters.
        </p>
      )}

      <ImageField
        label="Your photo"
        state={avatar}
        round
        hint={avatar.fromProfile ? 'Using your Google photo.' : undefined}
        onFile={(file) => void upload(file, setAvatar)}
        onRemove={() => setAvatar({ key: null, previewUrl: null, fromProfile: false })}
      />
      <ImageField
        label="Logo (optional)"
        state={logo}
        onFile={(file) => void upload(file, setLogo)}
        onRemove={() => setLogo({ key: null, previewUrl: null, fromProfile: false })}
      />

      <label htmlFor={ids.accent}>Accent color</label>
      <input
        id={ids.accent}
        type="color"
        value={accentColor}
        onChange={(e) => setAccentColor(e.target.value)}
      />

      <fieldset className="theme-picker">
        <legend>Cover style</legend>
        {(['light', 'dark'] as const).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="brand-theme"
              value={value}
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            {value === 'light' ? 'Light' : 'Dark'}
          </label>
        ))}
      </fieldset>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <div className="row">
        <button type="submit" className="primary" disabled={saving || uploading || handleInvalid}>
          {saving ? 'Saving…' : 'Save brand kit'}
        </button>
        <button type="button" className="secondary" onClick={onDismiss}>
          {firstRun ? 'Skip for now' : 'Cancel'}
        </button>
      </div>
    </form>
  );
}

function ImageField({
  label,
  state,
  round = false,
  hint,
  onFile,
  onRemove,
}: {
  label: string;
  state: ImageState;
  round?: boolean;
  hint?: string;
  onFile: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <div className="image-field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        {state.previewUrl && (
          <img
            src={state.previewUrl}
            alt=""
            width={56}
            height={56}
            style={{ borderRadius: round ? '50%' : 8, objectFit: round ? 'cover' : 'contain' }}
          />
        )}
        <input
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        {state.previewUrl && (
          <button type="button" className="link" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      {hint && <span className="muted small">{hint}</span>}
    </div>
  );
}
