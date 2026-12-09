import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { supabase, uploadMediaToBucket } from '../lib/supabase';
import Avatar from './Avatar';

const FILTERS = [
  { name: 'Normal', css: '' },
  { name: 'Clarendon', css: 'contrast-125 saturate-125' },
  { name: 'Gingham', css: 'brightness-105 contrast-90 sepia-[.15]' },
  { name: 'Moon', css: 'grayscale contrast-110 brightness-105' },
  { name: 'Lark', css: 'brightness-110 contrast-95 saturate-110' },
  { name: 'Juno', css: 'sepia-[.2] contrast-115 saturate-130' },
];

const QUICK_EMOJIS = ['🔥', '❤️', '😍', '✨', '🙌', '😂', '💯', '🚀'];

export default function CreatePostModal({ isOpen, onClose, onPostCreated }) {
  const { user, profile } = useAuth();
  const fileInputRef = useRef(null);

  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedFilter, setSelectedFilter] = useState(FILTERS[0]);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      previews.forEach((p) => URL.revokeObjectURL(p.url));
      setFiles([]);
      setPreviews([]);
      setActiveIndex(0);
      setSelectedFilter(FILTERS[0]);
      setCaption('');
      setLocation('');
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const chosen = Array.from(e.target.files || []).slice(0, 10);
    if (!chosen.length) return;

    previews.forEach((p) => URL.revokeObjectURL(p.url));
    const nextPreviews = chosen.map((file) => ({
      url: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : 'image',
      name: file.name,
    }));

    setFiles(chosen);
    setPreviews(nextPreviews);
    setActiveIndex(0);
  };

  const handleShare = async () => {
    if (!files.length || submitting || !user) return;
    setSubmitting(true);

    try {
      const uploadedUrls = [];
      const uploadedTypes = [];

      for (const file of files) {
        const { publicUrl } = await uploadMediaToBucket('posts', user.id, file);
        uploadedUrls.push(publicUrl);
        uploadedTypes.push(file.type.startsWith('video/') ? 'video' : 'image');
      }

      const { data, error } = await supabase
        .from('posts')
        .insert({
          user_id: user.id,
          caption: caption.trim(),
          location: location.trim() || null,
          media_urls: uploadedUrls,
          media_types: uploadedTypes,
        })
        .select(
          `
          id,
          user_id,
          caption,
          location,
          media_urls,
          media_types,
          created_at,
          profiles:user_id (id, username, full_name, avatar_url)
        `
        )
        .single();

      if (error) throw error;

      toast.success('Post shared!');
      onPostCreated?.({
        ...data,
        likes: [],
        saved_posts: [],
        comments: [{ count: 0 }],
      });
      onClose();
    } catch (err) {
      console.error('Create post error:', err);
      toast.error(err.message || 'Could not share post.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentPreview = previews[activeIndex];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl bg-white dark:bg-ig-surface sm:rounded-2xl border-0 sm:border border-ig-borderLight dark:border-ig-borderDark flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="h-12 px-4 border-b border-ig-borderLight dark:border-ig-borderDark flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-sm font-semibold">Create new post</h2>
          {files.length > 0 ? (
            <button
              type="button"
              onClick={handleShare}
              disabled={submitting}
              className="text-sm font-semibold text-ig-blue hover:text-ig-blueHover disabled:opacity-50 flex items-center gap-1.5"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                'Share'
              )}
            </button>
          ) : (
            <span className="w-8" />
          )}
        </div>

        {/* Body */}
        {!files.length ? (
          <div className="flex-1 min-h-[380px] flex flex-col items-center justify-center p-6 text-center">
            <div className="w-20 h-20 rounded-full bg-neutral-100 dark:bg-ig-elevated flex items-center justify-center mb-4">
              <ImagePlus className="w-10 h-10 text-ig-blue" />
            </div>
            <h3 className="text-lg font-medium mb-1">
              Drag photos and videos here
            </h3>
            <p className="text-xs text-ig-mutedLight dark:text-ig-mutedDark mb-5 max-w-xs">
              Select up to 10 photos or short videos to share on your feed.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-lg bg-ig-blue hover:bg-ig-blueHover text-white text-sm font-semibold transition-colors"
            >
              Select from device
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        ) : (
          <div className="flex-1 flex flex-col md:flex-row overflow-y-auto">
            {/* Left Media Preview */}
            <div className="relative w-full md:w-[58%] bg-black flex items-center justify-center min-h-[300px] sm:min-h-[400px]">
              {currentPreview?.type === 'video' ? (
                <video
                  src={currentPreview.url}
                  controls
                  className={`max-h-[430px] w-full object-contain ${selectedFilter.css}`}
                />
              ) : (
                <img
                  src={currentPreview?.url}
                  alt="Preview"
                  className={`max-h-[430px] w-full object-contain transition-all ${selectedFilter.css}`}
                />
              )}

              {previews.length > 1 && (
                <>
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-xs font-medium">
                    {activeIndex + 1}/{previews.length}
                  </span>
                  {activeIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveIndex((i) => i - 1)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/65 text-white hover:bg-black"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                  )}
                  {activeIndex < previews.length - 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveIndex((i) => i + 1)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/65 text-white hover:bg-black"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Right Caption & Filters */}
            <div className="w-full md:w-[42%] border-t md:border-t-0 md:border-l border-ig-borderLight dark:border-ig-borderDark p-4 flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <Avatar
                  src={profile?.avatar_url}
                  username={profile?.username}
                  size="sm"
                />
                <span className="text-sm font-semibold">
                  @{profile?.username}
                </span>
              </div>

              <div>
                <textarea
                  rows={4}
                  maxLength={2200}
                  placeholder="Write a caption..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full bg-transparent text-sm resize-none focus:outline-none placeholder:text-ig-mutedLight dark:placeholder:text-ig-mutedDark"
                />
                <div className="flex items-center justify-between pt-2 border-t border-ig-borderLight dark:border-ig-borderDark">
                  <div className="flex items-center gap-1.5">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setCaption((prev) => prev + em)}
                        className="text-base hover:scale-125 transition-transform"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-ig-mutedLight dark:text-ig-mutedDark">
                    {caption.length}/2,200
                  </span>
                </div>
              </div>

              {/* Location */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-ig-borderLight dark:border-ig-borderDark bg-neutral-50 dark:bg-ig-elevated">
                <MapPin className="w-4 h-4 text-ig-mutedDark shrink-0" />
                <input
                  type="text"
                  placeholder="Add location (e.g. Patna, Bihar)"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>

              {/* Filters (Images) */}
              {currentPreview?.type === 'image' && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold mb-2 text-ig-mutedLight dark:text-ig-mutedDark">
                    <Sparkles className="w-3.5 h-3.5 text-ig-blue" />
                    <span>Filters</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {FILTERS.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        onClick={() => setSelectedFilter(f)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors ${
                          selectedFilter.name === f.name
                            ? 'border-ig-blue bg-ig-blue/10 text-ig-blue'
                            : 'border-ig-borderLight dark:border-ig-borderDark hover:bg-neutral-100 dark:hover:bg-neutral-800'
                        }`}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
                className="mt-auto text-xs text-ig-blue font-semibold hover:underline text-left"
              >
                Change selected photos/videos
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
