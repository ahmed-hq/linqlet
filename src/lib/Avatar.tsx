import type { User } from './api';

/** The user's photo, or their initial on a plain circle. Used by the shell and Settings. */
export function Avatar({
  user,
  size = 28,
}: {
  user: Pick<User, 'name' | 'email' | 'image'>;
  size?: number;
}) {
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase() || '?';
  return user.image ? (
    <img className="avatar" src={user.image} alt="" width={size} height={size} />
  ) : (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
