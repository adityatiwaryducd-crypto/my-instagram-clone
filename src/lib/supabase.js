import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://nfczguyhakrknnvkofec.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_x1IQvCThJZEuZ-UeDb0jYQ_27-3gmg_';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const RESERVED_USERNAMES = new Set([
  'explore',
  'reels',
  'direct',
  'messages',
  'login',
  'signup',
  'accounts',
  'settings',
  'notifications',
  'profile',
  'admin',
  'api',
  'p',
  'stories',
  'about',
  'help',
  'privacy',
  'terms',
]);

export function validateUsernameFormat(rawUsername) {
  const username = rawUsername.trim().toLowerCase();
  if (!username) return { valid: false, reason: 'Username is required.' };
  if (username.length < 3)
    return { valid: false, reason: 'Must be at least 3 characters.' };
  if (username.length > 30)
    return { valid: false, reason: 'Cannot exceed 30 characters.' };
  if (!/^[a-z0-9._]+$/.test(username)) {
    return {
      valid: false,
      reason: 'Only lowercase letters, numbers, "." and "_" allowed.',
    };
  }
  if (
    username.startsWith('.') ||
    username.endsWith('.') ||
    username.includes('..')
  ) {
    return {
      valid: false,
      reason: 'Cannot start/end with "." or contain "..".',
    };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { valid: false, reason: 'This username is reserved.' };
  }
  return { valid: true, reason: '' };
}

export async function uploadMediaToBucket(bucket, userId, file) {
  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const safeRandom = Math.random().toString(36).substring(2, 10);
  const filePath = `${userId}/${Date.now()}-${safeRandom}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });

  if (uploadError)
    throw new Error(uploadError.message || 'Media upload failed.');

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return { publicUrl: data.publicUrl, filePath };
}
