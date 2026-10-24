// src/upstash.ts
const url = import.meta.env.VITE_UPSTASH_REDIS_REST_URL;
const token = import.meta.env.VITE_UPSTASH_REDIS_REST_TOKEN;

export const upstash = {
  get: async (key: string, userEmail: string) => {
    const userKey = userEmail ? `${userEmail}:${key}` : `default:${key}`;
    try {
      const res = await fetch(`${url}/get/${userKey}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      return data.result ? JSON.parse(data.result) : null;
    } catch (err) {
      console.error('Error leyendo Upstash:', err);
      return null;
    }
  },

  set: async (key: string, value: any, userEmail: string) => {
    const userKey = userEmail ? `${userEmail}:${key}` : `default:${key}`;
    try {
      await fetch(`${url}/set/${userKey}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(value),
      });
    } catch (err) {
      console.error('Error guardando Upstash:', err);
    }
  },
};
