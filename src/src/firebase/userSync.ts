// src/firebase/userSync.ts
// Este archivo reemplaza a Firebase por Upstash para no romper los componentes existentes

const getUpstash = () => {
  const url = import.meta.env.VITE_UPSTASH_REDIS_REST_URL;
  const token = import.meta.env.VITE_UPSTASH_REDIS_REST_TOKEN;
  return { url, token };
};

export const getConnectedEmail = () => {
  try { return localStorage.getItem('user_email'); } catch { return null; }
};

const upstashFetch = async (key: string, email: string | null) => {
  if (!email) return null;
  const { url, token } = getUpstash();
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/get/${email}:${key}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    return data.result ? JSON.parse(data.result) : null;
  } catch {
    return null;
  }
};

const upstashSet = async (key: string, value: any, email: string | null) => {
  if (!email) return;
  const { url, token } = getUpstash();
  if (!url || !token) return;
  try {
    await fetch(`${url}/set/${email}:${key}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(value),
    });
  } catch {}
};

export const loadNotificationConfigFromFirestore = async (email: string | null) => {
  return await upstashFetch('telegram_schedule', email);
};

export const saveNotificationConfigToFirestore = async (config: any, email: string | null) => {
  await upstashSet('telegram_schedule', config, email);
};

export const loadUserDataFromFirestore = async (email: string) => {
  return await upstashFetch('user_data', email);
};

export const saveUserDataToFirestore = async (email: string, data: any) => {
  await upstashSet('user_data', data, email);
};
