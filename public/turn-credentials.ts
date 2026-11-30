
export default async function handler(
  req: {
    method?: string;
    headers: Record<string, string | string[] | undefined>;
  },
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => {
      json: (data: unknown) => void;
    };
  }
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const token = process.env.TURNIX_API_TOKEN;

  if (!token) {
    return res.status(500).json({
      error: 'TURNIX_API_TOKEN ayarlanmamış',
    });
  }

  try {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp = Array.isArray(forwarded)
      ? forwarded[0]?.split(',')[0]?.trim()
      : forwarded?.split(',')[0]?.trim();

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    if (clientIp) {
      headers['X-TURN-CLIENT-IP'] = clientIp;
    }

    const response = await fetch(
      'https://turnix.io/api/v1/credentials/ice',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ ttl: 3600 }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Turnix HTTP error:', response.status);
      return res.status(502).json({
        error: 'TURN bilgileri alınamadı',
      });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(data);

  } catch {
    return res.status(500).json({
      error: 'TURN sunucusuna bağlanılamadı',
    });
  }
}
