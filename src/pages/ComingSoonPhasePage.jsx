import { Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function ComingSoonPhasePage({
  title,
  phaseLabel,
  description,
}) {
  return (
    <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
      <div className="w-16 h-16 mx-auto rounded-2xl ig-story-ring p-[2.5px]">
        <div className="w-full h-full rounded-[13px] bg-white dark:bg-black flex items-center justify-center">
          <Sparkles className="w-7 h-7 text-ig-blue" />
        </div>
      </div>
      <span className="inline-block px-3 py-1 rounded-full bg-ig-blue/10 text-ig-blue text-xs font-semibold">
        {phaseLabel}
      </span>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-xs text-ig-mutedLight dark:text-ig-mutedDark">
        {description}
      </p>
      <Link
        to="/"
        className="inline-block mt-2 px-4 py-2 rounded-lg bg-ig-blue text-white text-xs font-semibold"
      >
        Back to Home Feed
      </Link>
    </div>
  );
}
