import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://tkwqpgoiiypbayfeyite.supabase.co';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hUZYMrzEmLzUDYErVfGsag_A02pgCQz';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export const ADMIN_EMAIL = 'dingazemir7@gmail.com';
const USERNAME_DOMAIN = 'bunker.app';
const USERNAME_REGEX = /^[a-z0-9_.]{3,20}$/;

export function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

export function isValidUsername(username) {
  return USERNAME_REGEX.test(username);
}

export function usernameToEmail(username) {
  return `${normalizeUsername(username)}@${USERNAME_DOMAIN}`;
}

export function emailToUsername(email) {
  if (!email || !email.toLowerCase().endsWith(`@${USERNAME_DOMAIN}`)) return '';
  return email.slice(0, -(`@${USERNAME_DOMAIN}`).length).toLowerCase();
}

export function isAdminUser(user) {
  if (!user) return false;
  return user.email?.toLowerCase() === ADMIN_EMAIL;
}

export function isAllowedUser(user) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  const provider = user.app_metadata?.provider;
  return provider === 'email';
}

function mapSupabaseAuthError(err) {
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('already registered') || msg.includes('already been registered') || msg.includes('user already')) {
    return 'Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı dene.';
  }
  if (msg.includes('invalid login credentials')) {
    return 'Kullanıcı adı veya şifre hatalı.';
  }
  if (msg.includes('email not confirmed')) {
    return 'E-posta onayı açık görünüyor. Supabase Authentication -> Providers -> Email ayarından "Confirm email" seçeneğini kapat.';
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return 'Supabase panelinde Google giriş sağlayıcısı henüz açılmamış. Authentication -> Providers -> Google ayarını etkinleştir.';
  }
  if (msg.includes('password should be at least')) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
  }
  return err?.message || 'İşlem tamamlanamadı. Lütfen tekrar dene.';
}

export async function registerWithUsername({ username, password, displayName }) {
  const cleanUser = normalizeUsername(username);
  if (!isValidUsername(cleanUser)) {
    throw new Error('Kullanıcı adı 3-20 karakter olmalı; sadece küçük harf (a-z), rakam, _ ve . kullanılabilir.');
  }
  if (!password || password.length < 6) {
    throw new Error('Şifre en az 6 karakter olmalıdır.');
  }
  const cleanDisplay = (displayName || '').trim().slice(0, 32) || cleanUser;

  const { data, error } = await supabase.auth.signUp({
    email: usernameToEmail(cleanUser),
    password,
    options: {
      data: { display_name: cleanDisplay, username: cleanUser },
    },
  });

  if (error) {
    throw new Error(mapSupabaseAuthError(error));
  }
  if (!data.session) {
    throw new Error(
      'Hesap oluşturuldu ama oturum açılmadı. Supabase panelinde Authentication -> Providers -> Email -> "Confirm email" ayarını kapatıp tekrar dene.'
    );
  }
  return { user: data.user, username: cleanUser, displayName: cleanDisplay };
}

export async function loginWithUsername({ username, password }) {
  const cleanUser = normalizeUsername(username);
  if (!isValidUsername(cleanUser)) {
    throw new Error('Geçerli bir kullanıcı adı girin (3-20 karakter, a-z, 0-9, _, .).');
  }
  if (!password) {
    throw new Error('Şifrenizi girin.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(cleanUser),
    password,
  });

  if (error) {
    throw new Error(mapSupabaseAuthError(error));
  }
  return { user: data.user, username: cleanUser };
}

export async function signInAdminWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });
  if (error) {
    throw new Error(mapSupabaseAuthError(error));
  }
}

export async function uploadChatImage(roomId, file) {
  if (!file) return null;
  if (!file.type.startsWith('image/')) {
    throw new Error('Sadece görsel dosyaları (PNG, JPG, WEBP, GIF) yüklenebilir.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Dosya boyutu en fazla 10 MB olabilir.');
  }
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const filePath = `${roomId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from('bunker-media').upload(filePath, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) {
    throw new Error(`Görsel yüklenemedi: ${error.message}`);
  }
  const { data } = supabase.storage.from('bunker-media').getPublicUrl(filePath);
  return data.publicUrl;
}

const AVATAR_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export async function uploadProfileAvatar(userId, file) {
  if (!file) return null;
  if (!AVATAR_MIME_TYPES.has(file.type)) {
    throw new Error('Profil fotoğrafı olarak PNG, JPG, WEBP veya hareketli GIF yükleyebilirsin.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Profil fotoğrafı en fazla 10 MB olabilir.');
  }
  const mimeExt = file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : file.type === 'image/jpeg' ? 'jpg' : 'png';
  const filePath = `avatars/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${mimeExt}`;

  const { error } = await supabase.storage.from('bunker-media').upload(filePath, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    throw new Error(`Profil fotoğrafı yüklenemedi: ${error.message}`);
  }
  const { data } = supabase.storage.from('bunker-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadRoomIcon(userId, file) {
  if (!file) return null;
  if (!AVATAR_MIME_TYPES.has(file.type)) {
    throw new Error('Oda simgesi olarak PNG, JPG, WEBP veya hareketli GIF yükleyebilirsin.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Oda fotoğrafı en fazla 10 MB olabilir.');
  }
  const mimeExt = file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : file.type === 'image/jpeg' ? 'jpg' : 'png';
  const filePath = `room-icons/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${mimeExt}`;

  const { error } = await supabase.storage.from('bunker-media').upload(filePath, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    throw new Error(`Oda fotoğrafı yüklenemedi: ${error.message}`);
  }
  const { data } = supabase.storage.from('bunker-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadProfileBanner(userId, file) {
  if (!file) return null;
  if (!AVATAR_MIME_TYPES.has(file.type)) {
    throw new Error('Kapak görseli olarak PNG, JPG, WEBP veya hareketli GIF yükleyebilirsin.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Kapak görseli en fazla 10 MB olabilir.');
  }
  const mimeExt = file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : file.type === 'image/jpeg' ? 'jpg' : 'png';
  const filePath = `banners/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${mimeExt}`;

  const { error } = await supabase.storage.from('bunker-media').upload(filePath, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    throw new Error(`Kapak görseli yüklenemedi: ${error.message}`);
  }
  const { data } = supabase.storage.from('bunker-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function signOutUser() {
  await supabase.auth.signOut();
}
