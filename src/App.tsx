
import { useEffect, useRef, useState } from 'react';
import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  SkipForward,
  ShieldAlert,
} from 'lucide-react';

type Signal = {
  type: 'ready' | 'offer' | 'answer' | 'candidate' | 'bye';
  from: string;
  to?: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

type TurnResponse = {
  iceServers?: RTCIceServer[];
  expiresAt?: string;
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      })
    : null;

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);

  const stream = useRef<MediaStream | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const peerPromise = useRef<Promise<RTCPeerConnection> | null>(null);

  const myId = useRef('');
  const otherId = useRef('');
  const activeRef = useRef(false);

  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const readyResolver = useRef<(() => void) | null>(null);
  const peerReady = useRef(false);

  const [active, setActive] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => stop();
  }, []);

  async function send(message: Omit<Signal, 'from'>) {
    if (!channel.current) {
      throw new Error('Sinyal bağlantısı hazır değil.');
    }

    const result = await channel.current.send({
      type: 'broadcast',
      event: 'signal',
      payload: {
        ...message,
        from: myId.current,
      },
    });

    if (result !== 'ok') {
      throw new Error(`Sinyal gönderilemedi: ${result}`);
    }
  }

  // Turnix üzerinden TURN bilgilerini al
  async function getTurnCredentials(): Promise<RTCIceServer[]> {
    const response = await fetch('/api/turn-credentials', {
      method: 'POST',
    });

    if (!response.ok) {
      throw new Error(
        `TURN sunucusu hata verdi: HTTP ${response.status}`
      );
    }

    const data = (await response.json()) as TurnResponse;

    if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
      throw new Error('TURN sunucusu geçersiz bağlantı bilgisi döndürdü.');
    }

    return data.iceServers;
  }

  // WebRTC bağlantısını oluştur
  async function makePeer(remoteId: string): Promise<RTCPeerConnection> {
    if (peer.current) return peer.current;

    if (peerPromise.current) {
      return peerPromise.current;
    }

    const creation = (async () => {
      const iceServers = await getTurnCredentials();

      if (!activeRef.current) {
        throw new Error('Bağlantı iptal edildi.');
      }

      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 10,
      });

      peer.current = pc;
      otherId.current = remoteId;

      stream.current?.getTracks().forEach(track => {
        if (stream.current) {
          pc.addTrack(track, stream.current);
        }
      });

      pc.ontrack = event => {
        if (remoteVideo.current && event.streams[0]) {
          remoteVideo.current.srcObject = event.streams[0];
          void remoteVideo.current.play().catch(() => undefined);
        }

        setConnected(true);
      };

      pc.onicecandidate = event => {
        if (event.candidate) {
          void send({
            type: 'candidate',
            to: remoteId,
            candidate: event.candidate.toJSON(),
          }).catch(err => {
            console.error('ICE adayı gönderilemedi:', err);
            setError(
              err instanceof Error ? err.message : 'ICE bağlantı hatası.'
            );
          });
        }
      };

      pc.onconnectionstatechange = () => {
        console.log('WebRTC bağlantı durumu:', pc.connectionState);

        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'disconnected' ||
          pc.connectionState === 'closed'
        ) {
          setConnected(false);
        }

        if (pc.connectionState === 'connected') {
          setConnected(true);
        }
      };

      pc.oniceconnectionstatechange = () => {
        console.log('ICE bağlantı durumu:', pc.iceConnectionState);
      };

      return pc;
    })();

    peerPromise.current = creation;

    try {
      return await creation;
    } finally {
      if (peerPromise.current === creation) {
        peerPromise.current = null;
      }
    }
  }

  // Karşı taraftan gelen WebRTC sinyalleri
  async function handleSignal(message: Signal) {
    if (
      !message ||
      message.from === myId.current ||
      (message.to && message.to !== myId.current) ||
      !activeRef.current
    ) {
      return;
    }

    console.log('Gelen sinyal:', message.type);

    if (message.type === 'ready') {
      peerReady.current = true;
      readyResolver.current?.();

      if (myId.current < message.from && !peer.current) {
        const pc = await makePeer(message.from);

        if (!pc.localDescription && activeRef.current) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          await send({
            type: 'offer',
            to: message.from,
            description: pc.localDescription?.toJSON(),
          });
        }
      }

      return;
    }

    if (message.type === 'offer' && message.description) {
      const pc = await makePeer(message.from);

      await pc.setRemoteDescription(message.description);

      for (const candidate of pendingCandidates.current) {
        await pc.addIceCandidate(candidate);
      }

      pendingCandidates.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await send({
        type: 'answer',
        to: message.from,
        description: pc.localDescription?.toJSON(),
      });

      return;
    }

    if (
      message.type === 'answer' &&
      message.description &&
      peer.current
    ) {
      await peer.current.setRemoteDescription(message.description);

      for (const candidate of pendingCandidates.current) {
        await peer.current.addIceCandidate(candidate);
      }

      pendingCandidates.current = [];
      return;
    }

    if (message.type === 'candidate' && message.candidate) {
      if (peer.current?.remoteDescription) {
        await peer.current.addIceCandidate(message.candidate);
      } else {
        pendingCandidates.current.push(message.candidate);
      }

      return;
    }

    if (message.type === 'bye') {
      peer.current?.close();
      peer.current = null;
      peerPromise.current = null;
      otherId.current = '';

      setConnected(false);

      if (remoteVideo.current) {
        remoteVideo.current.srcObject = null;
      }
    }
  }

  // Supabase Realtime bağlantısını kontrol et
  async function waitForSubscription(ch: RealtimeChannel) {
    await new Promise<void>((resolve, reject) => {
      let completed = false;

      const finish = (err?: Error) => {
        if (completed) return;

        completed = true;
        window.clearTimeout(timer);

        if (err) {
          reject(err);
        } else {
          resolve();
        }
      };

      const timer = window.setTimeout(() => {
        console.error(
          'Supabase Realtime zaman aşımı. Kanal durumu:',
          ch.state
        );

        finish(
          new Error(
            `Supabase Realtime zaman aşımı. Kanal durumu: ${ch.state}.`
          )
        );
      }, 20000);

      ch.subscribe((status, err) => {
        console.log('Supabase Realtime durumu:', status, err);

        if (status === 'SUBSCRIBED') {
          finish();
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          finish(
            new Error(
              `Supabase bağlantı hatası: ${status}. ${
                err?.message || 'Ayrıntılı hata bulunamadı.'
              }`
            )
          );
        }
      });
    });
  }

  async function waitForOtherUser() {
    if (peerReady.current) return;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        readyResolver.current = null;
        reject(new Error('Karşı taraf yanıt vermedi.'));
      }, 10000);

      readyResolver.current = () => {
        window.clearTimeout(timer);
        readyResolver.current = null;
        resolve();
      };
    });
  }

  // Supabase sinyal kanalına bağlan
  async function joinSignalRoom(matchId: string, peerId: string) {
    if (!supabase) {
      throw new Error('Supabase ayarları eksik.');
    }

    otherId.current = peerId;
    peerReady.current = false;

    const ch = supabase.channel(`match:${matchId}`, {
      config: {
        broadcast: {
          self: false,
        },
      },
    });

    channel.current = ch;

    ch.on('broadcast', { event: 'signal' }, ({ payload }) => {
      console.log('Supabase sinyal mesajı alındı:', payload);

      void handleSignal(payload as Signal).catch(err => {
        console.error('Sinyal işleme hatası:', err);

        setError(
          err instanceof Error ? err.message : 'Sinyal hatası.'
        );
      });
    });

    await waitForSubscription(ch);

    for (
      let i = 0;
      i < 8 && activeRef.current && !peerReady.current;
      i++
    ) {
      await send({
        type: 'ready',
        to: peerId,
      });

      await new Promise(resolve => window.setTimeout(resolve, 500));
    }

    if (activeRef.current && !peerReady.current) {
      await waitForOtherUser();
    }
  }

  // Mevcut eşleşmeyi temizle
  async function discardCurrentMatch() {
    peer.current?.close();
    peer.current = null;
    peerPromise.current = null;

    if (channel.current && supabase) {
      const oldChannel = channel.current;
      channel.current = null;
      await supabase.removeChannel(oldChannel);
    }

    otherId.current = '';
    pendingCandidates.current = [];
    readyResolver.current = null;
    peerReady.current = false;

    if (remoteVideo.current) {
      remoteVideo.current.srcObject = null;
    }

    setConnected(false);

    if (supabase && myId.current) {
      const { error: leaveError } = await supabase.rpc(
        'leave_match_queue',
        {
          p_user_id: myId.current,
        }
      );

      if (leaveError) {
        console.error('Eşleşme kuyruğundan çıkış hatası:', leaveError);
      }
    }
  }

  // Supabase üzerinden eşleşme ara
  async function findMatch() {
    if (!supabase) {
      throw new Error('Supabase ayarları eksik.');
    }

    while (activeRef.current) {
      console.log('Supabase eşleşme aranıyor...');

      const { data, error: matchError } = await supabase.rpc(
        'find_or_create_match',
        {
          p_user_id: myId.current,
        }
      );

      if (matchError) {
        console.error('Eşleştirme RPC hatası:', matchError);

        throw new Error(
          `Eşleştirme hatası: ${matchError.message}`
        );
      }

      console.log('Eşleştirme sonucu:', data);

      const match = Array.isArray(data) ? data[0] : data;

      if (match?.match_id && match?.peer_id) {
        try {
          await joinSignalRoom(match.match_id, match.peer_id);
          return;
        } catch (err) {
          if (!activeRef.current) return;

          const message = err instanceof Error ? err.message : '';

          if (!message.includes('Karşı taraf yanıt vermedi')) {
            throw err;
          }

          await discardCurrentMatch();

          await new Promise(resolve => window.setTimeout(resolve, 1000));
        }
      } else {
        await new Promise(resolve => window.setTimeout(resolve, 1500));
      }
    }
  }

  // Kamerayı aç ve eşleşmeye başla
  async function start() {
    setError('');

    if (!supabase) {
      setError('Supabase ayarları eksik. Vercel değişkenlerini kontrol et.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Kamera için HTTPS ve güncel tarayıcı gerekli.');
      return;
    }

    try {
      let media: MediaStream;

      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
      } catch {
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } catch {
          media = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: true,
          });
        }
      }

      stream.current = media;

      if (localVideo.current) {
        localVideo.current.srcObject = media;
        void localVideo.current.play().catch(() => undefined);
      }

      setCameraOn(media.getVideoTracks().length > 0);
      setMicOn(media.getAudioTracks().length > 0);

      myId.current = crypto.randomUUID();

      activeRef.current = true;
      setActive(true);

      await findMatch();
    } catch (err) {
      console.error('Başlatma hatası:', err);

      setError(
        err instanceof Error ? err.message : 'Kamera veya bağlantı hatası.'
      );

      activeRef.current = false;

      await discardCurrentMatch().catch(() => undefined);

      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;

      if (localVideo.current) {
        localVideo.current.srcObject = null;
      }

      setActive(false);
    }
  }

  // Sohbeti durdur
  function stop() {
    activeRef.current = false;

    if (otherId.current && channel.current) {
      void send({
        type: 'bye',
        to: otherId.current,
      }).catch(() => undefined);
    }

    if (supabase && myId.current) {
      void supabase.rpc('leave_match_queue', {
        p_user_id: myId.current,
      });
    }

    peer.current?.close();
    peer.current = null;
    peerPromise.current = null;

    if (channel.current && supabase) {
      void supabase.removeChannel(channel.current);
    }

    channel.current = null;

    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;

    if (localVideo.current) {
      localVideo.current.srcObject = null;
    }

    if (remoteVideo.current) {
      remoteVideo.current.srcObject = null;
    }

    otherId.current = '';
    pendingCandidates.current = [];
    readyResolver.current = null;
    peerReady.current = false;

    setConnected(false);
    setActive(false);
    setCameraOn(true);
    setMicOn(true);
  }

  // Sonraki kişiye geç
  async function next() {
    stop();

    await new Promise(resolve => window.setTimeout(resolve, 700));

    await start();
  }

  function toggleCamera() {
    const track = stream.current?.getVideoTracks()[0];

    if (track) {
      track.enabled = !track.enabled;
      setCameraOn(track.enabled);
    }
  }

  function toggleMic() {
    const track = stream.current?.getAudioTracks()[0];

    if (track) {
      track.enabled = !track.enabled;
      setMicOn(track.enabled);
    }
  }

  return (
    <main className="app">
      <header>
        <div className="brand">
          <span className="brandIcon">K</span>
          kaynaşalım
        </div>

        <span className="tag">
          Rastgele görüntülü sohbet
        </span>
      </header>

      <section className="stage">
        <div className="videoCard">
          <video
            ref={remoteVideo}
            autoPlay
            playsInline
          />

          {!connected && active && (
            <div className="spinner-wrap">
              <div className="spinner"></div>
            </div>
          )}

          <div className="videoLabel">
            Karşındaki
          </div>
        </div>

        <div className="videoCard">
          <video
            ref={localVideo}
            autoPlay
            muted
            playsInline
          />

          <div className="videoLabel">
            Sen
          </div>
        </div>
      </section>

      <section className="controls">
        <div className="actions">
          <button
            className="round"
            onClick={toggleMic}
            disabled={!active || !stream.current?.getAudioTracks().length}
            aria-label="Mikrofon"
          >
            {micOn ? <Mic /> : <MicOff />}
          </button>

          <button
            className="round"
            onClick={toggleCamera}
            disabled={!active || !stream.current?.getVideoTracks().length}
            aria-label="Kamera"
          >
            {cameraOn ? <Video /> : <VideoOff />}
          </button>

          {!active ? (
            <button
              className="start"
              onClick={start}
            >
              Sohbete başla
            </button>
          ) : (
            <>
              <button
                className="next"
                onClick={next}
              >
                <SkipForward size={18} />
                Sonraki
              </button>

              <button
                className="stop"
                onClick={stop}
              >
                <PhoneOff size={18} />
                Durdur
              </button>
            </>
          )}
        </div>

        {error && (
          <p className="error">
            {error}
          </p>
        )}
      </section>

      <footer>
        <span>
          <ShieldAlert size={14} />
          Kişisel bilgilerini paylaşma.
        </span>

        <span>
          Saygılı sohbet et.
        </span>
      </footer>
    </main>
  );
}
