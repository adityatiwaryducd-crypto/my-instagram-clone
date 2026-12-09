import { User } from 'lucide-react';
import { Link } from 'react-router-dom';

const SIZE_MAP = {
  xs: { outer: 'w-7 h-7', icon: 'w-3.5 h-3.5', pad: 'p-[1.5px]' },
  sm: { outer: 'w-9 h-9', icon: 'w-4 h-4', pad: 'p-[2px]' },
  md: { outer: 'w-11 h-11', icon: 'w-5 h-5', pad: 'p-[2px]' },
  lg: { outer: 'w-16 h-16', icon: 'w-7 h-7', pad: 'p-[2.5px]' },
  xl: { outer: 'w-20 h-20', icon: 'w-9 h-9', pad: 'p-[3px]' },
};

export default function Avatar({
  src,
  username,
  size = 'sm',
  hasStory = false,
  to,
  onClick,
  className = '',
}) {
  const s = SIZE_MAP[size] || SIZE_MAP.sm;

  const content = (
    <div
      className={`${s.outer} rounded-full shrink-0 ${
        hasStory
          ? `ig-story-ring ${s.pad}`
          : 'bg-neutral-200 dark:bg-neutral-800 p-[1px]'
      } ${className}`}
    >
      <div className="w-full h-full rounded-full bg-white dark:bg-black p-[1.5px] flex items-center justify-center overflow-hidden">
        <div className="w-full h-full rounded-full bg-neutral-100 dark:bg-ig-elevated flex items-center justify-center overflow-hidden">
          {src ? (
            <img
              src={src}
              alt={username || 'User avatar'}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <User
              className={`${s.icon} text-ig-mutedLight dark:text-ig-mutedDark`}
            />
          )}
        </div>
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="inline-flex shrink-0" onClick={onClick}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="inline-flex shrink-0">
        {content}
      </button>
    );
  }

  return content;
}
