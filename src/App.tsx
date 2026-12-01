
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

type Preference = 'everyone' | 'female' | 'male';

type Signal = {
  type: 'ready' | 'offer' | 'answer' | 'candidate' | 'bye';
  from: string;
  to?: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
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
          timeout: 30000,
          reconnectAfterMs: (tries: number) =>
            Math.min(tries * 1000, 10000),
        },
      })
    : null;

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);

  const stream = useRef<MediaStream | null>(null);
  const remoteStream = useRef<MediaStream | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);

  const myId = useRef('');
  const otherId = useRef('');
  const activeRef = useRef(false);
  const startingRef = useRef(false);

  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const readyResolver = useRef<(() => void) | null>(null);
  const peerReady = useRef(false);
  const disconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [preference, setPreference] = useState<Preference>('everyone');
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [status, setStatus] = useState('Sohbete başlamak için düğmeye bas');
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      activeRef.current = false;

      if (disconnectTimer.current) {
        clearTimeout(disconnectTimer.current);
      }

      peer.current?.close();

      if (channel.current && supabase) {
        void supabase.removeChannel(channel.current);
      }

      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function playVideo(video: HTMLVideoElement | null) {
    if (!video) return;

    try {
      await video.play();
    } catch (err) {
      console.warn('Video oynatılamadı:', err);
    }
  }

  function clearRemoteVideo() {
    if (remoteVideo.current) {
      remoteVideo.current.pause();
      remoteVideo.current.srcObject = null;
    }

    remoteStream.current = null;
    setConnected(false);
  }

  async function send(message: Omit<Signal, 'from'>) {
    const currentChannel = channel.current;

    if (!currentChannel || currentChannel.state !== 'joined') {
      throw new Error(
        `Sinyal kanalı hazır değil. Kanal durumu: ${
          currentChannel?.state || 'yok'
        }`
      );
    }

    const result = await currentChannel.send({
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

  function makePeer(remoteId: string) {
    if (peer.current) {
      return peer.current;
    }

    otherId.current = remoteId;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });

    peer.current = pc;
    remoteStream.current = new MediaStream();

    stream.current?.getTracks().forEach(track => {
      if (stream.current) {
        pc.addTrack(track, stream.current);
      }
    });

    pc.ontrack = event => {
      const incomingStream =
        event.streams?.[0] || remoteStream.current;

      if (!incomingStream) return;

      if (!event.streams?.[0]) {
        const exists = incomingStream
          .getTracks()
          .some(track => track.id === event.track.id);

        if (!exists) {
          incomingStream.addTrack(event.track);
        }
      }

      remoteStream.current = incomingStream;

      if (remoteVideo.current) {
        remoteVideo.current.srcObject = incomingStream;
        void playVideo(remoteVideo.current);
      }
    };

    pc.onicecandidate = event => {
      if (event.candidate) {
        void send({
          type: 'candidate',
          to: remoteId,
          candidate: event.candidate.toJSON(),
        }).catch(err => {
          console.error('ICE gönderme hatası:', err);
        });
      }
    };

    pc.onconnectionstatechange = () => {
      console.log('WebRTC:', pc.connectionState);

      if (pc.connectionState === 'connected') {
        if (disconnectTimer.current) {
          clearTimeout(disconnectTimer.current);
          disconnectTimer.current = null;
        }

        setConnected(true);
        setStatus('Bağlantı kuruldu. İyi sohbetler!');
      }

      if (pc.connectionState === 'disconnected') {
        if (disconnectTimer.current) {
          clearTimeout(disconnectTimer.current);
        }

        disconnectTimer.current = setTimeout(() => {
          if (pc.connectionState === 'disconnected') {
            clearRemoteVideo();
            setStatus('Görüntü bağlantısı kesildi. Sonraki düğmesine basabilirsin.');
          }
        }, 5000);
      }

      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed'
      ) {
        if (disconnectTimer.current) {
          clearTimeout(disconnectTimer.current);
          disconnectTimer.current = null;
        }

        clearRemoteVideo();

        setStatus(
          pc.connectionState === 'failed'
            ? 'Görüntü bağlantısı kurulamadı. Sonraki düğmesine basabilirsin.'
            : 'Bağlantı kapatıldı.'
        );
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log('ICE:', pc.iceConnectionState);
    };

    return pc;
  }

  async function handleSignal(message: Signal) {
    if (
      !message ||
      message.from === myId.current ||
      (message.to && message.to !== myId.current)
    ) {
      return;
    }

    if (message.type === 'ready') {
      peerReady.current = true;
      readyResolver.current?.();

      if (!otherId.current) {
        otherId.current = message.from;
      }

      if (myId.current < message.from && !peer.current) {
        const pc = makePeer(message.from);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await send({
          type: 'offer',
          to: message.from,
          description: {
            type: offer.type,
            sdp: offer.sdp,
          },
        });

        setStatus('Karşı taraf bulundu, görüntü bağlantısı kuruluyor…');
      }

      return;
    }

    if (message.type === 'offer' && message.description) {
      const pc = makePeer(message.from);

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
        description: {
          type: answer.type,
          sdp: answer.sdp,
        },
      });

      setStatus('Görüntü bağlantısı kuruluyor…');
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

      if (disconnectTimer.current) {
        clearTimeout(disconnectTimer.current);
        disconnectTimer.current = null;
      }

      otherId.current = '';
      pendingCandidates.current = [];

      clearRemoteVideo();

      setStatus('Karşı taraf sohbeti bitirdi. Yeni biri aramak için Sonraki düğmesine bas.');
    }
  }

  async function waitForSubscription(ch: RealtimeChannel) {
    await new Promise<void>((resolve, reject) => {
      let completed = false;

      const timer = window.setTimeout(() => {
        finish(
          new Error(
            `Supabase bağlantısı 30 saniyede hazır olmadı. Kanal: ${ch.state}`
          )
        );
      }, 30000);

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

      ch.subscribe((state, err) => {
        console.log('Supabase Realtime:', state, err);

        if (state === 'SUBSCRIBED') {
          finish();
        } else if (
          state === 'CHANNEL_ERROR' ||
          state === 'TIMED_OUT' ||
          state === 'CLOSED'
        ) {
          finish(
            new Error(
              `Supabase Realtime bağlantı hatası: ${state}. ${
                err?.message || 'Sunucudan ayrıntı gelmedi.'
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

        reject(
          new Error('Karşı taraf yanıt vermedi. Yeniden aranıyor.')
        );
      }, 12000);

      readyResolver.current = () => {
        window.clearTimeout(timer);
        readyResolver.current = null;
        resolve();
      };
    });
  }

  async function joinSignalRoom(matchId: string, peerId: string) {
    if (!supabase) {
      throw new Error('Supabase ayarları eksik.');
    }

    otherId.current = peerId;
    peerReady.current = false;

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      if (!activeRef.current) return;

      const ch = supabase.channel(`match:${matchId}`, {
        config: {
          broadcast: {
            self: false,
          },
        },
      });

      channel.current = ch;

      ch.on('broadcast', { event: 'signal' }, ({ payload }) => {
        void handleSignal(payload as Signal).catch(err => {
          console.error('Sinyal işleme hatası:', err);

          setError(
            err instanceof Error
              ? err.message
              : 'Görüntü sinyali alınamadı.'
          );
        });
      });

      try {
        setStatus(
          attempt === 1
            ? 'Sinyal kanalı açılıyor…'
            : `Bağlantı yeniden deneniyor (${attempt}/3)…`
        );

        await waitForSubscription(ch);

        if (!activeRef.current) return;

        setStatus('Eşleşme adayı bulundu, karşı taraf doğrulanıyor…');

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

        return;
      } catch (err) {
        lastError =
          err instanceof Error ? err : new Error('Bağlantı kurulamadı.');

        console.error(`Realtime deneme ${attempt}:`, lastError);

        if (channel.current === ch) {
          channel.current = null;
        }

        await supabase.removeChannel(ch);

        if (attempt < 3 && activeRef.current) {
          await new Promise(resolve =>
            window.setTimeout(resolve, attempt * 1500)
          );
        }
      }
    }

    throw lastError || new Error('Supabase bağlantısı kurulamadı.');
  }

  async function discardCurrentMatch() {
    peer.current?.close();
    peer.current = null;

    if (disconnectTimer.current) {
      clearTimeout(disconnectTimer.current);
      disconnectTimer.current = null;
    }

    if (channel.current && supabase) {
      const oldChannel = channel.current;
      channel.current = null;

      await supabase.removeChannel(oldChannel);
    }

    otherId.current = '';
    pendingCandidates.current = [];
    readyResolver.current = null;
    peerReady.current = false;

    clearRemoteVideo();

    if (supabase && myId.current) {
      await supabase.rpc('leave_match_queue', {
        p_user_id: myId.current,
      });
    }
  }

  async function findMatch() {
    if (!supabase) {
      throw new Error('Supabase ayarları eksik.');
    }

    let failedAttempts = 0;

    setStatus('Sana uygun biri aranıyor…');

    while (activeRef.current) {
      const { data, error: matchError } = await supabase.rpc(
        'find_or_create_match',
        {
          p_user_id: myId.current,
        }
      );

      if (matchError) {
        throw new Error(`Eşleştirme hatası: ${matchError.message}`);
      }

      const match = Array.isArray(data) ? data[0] : null;

      if (match?.match_id && match?.peer_id) {
        try {
          await joinSignalRoom(match.match_id, match.peer_id);
          return;
        } catch (err) {
          if (!activeRef.current) return;

          failedAttempts++;

          const message =
            err instanceof Error ? err.message : 'Bağlantı hatası';

          setError(message);

          await discardCurrentMatch();

          if (failedAttempts >= 3) {
            throw new Error(
              `Üç bağlantı denemesi başarısız oldu. Son hata: ${message}`
            );
          }

          setStatus('Bağlantı kurulamadı. Yeniden deneniyor…');

          await new Promise(resolve =>
            window.setTimeout(resolve, 2000)
          );
        }
      } else {
        await new Promise(resolve => window.setTimeout(resolve, 2000));
      }
    }
  }

  async function start() {
    if (startingRef.current || activeRef.current) return;

    startingRef.current = true;
    setStarting(true);
    setError('');

    try {
      if (!supabase) {
        throw new Error(
          'Supabase ayarları eksik. Vercel ortam değişkenlerini kontrol et.'
        );
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Kamera için HTTPS ve güncel bir tarayıcı gerekli.');
      }

      setStatus('Kamera açılıyor…');

      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: true,
      });

      stream.current = media;

      if (localVideo.current) {
        localVideo.current.srcObject = media;
        await playVideo(localVideo.current);
      }

      myId.current = crypto.randomUUID();

      activeRef.current = true;
      setActive(true);
      setCameraOn(true);
      setMicOn(true);
      setConnected(false);

      await findMatch();
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : 'Kamera veya bağlantı hatası oluştu.';

      setError(message);
      setStatus('Bağlantı başlatılamadı');

      activeRef.current = false;

      await discardCurrentMatch().catch(() => undefined);

      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;

      if (localVideo.current) {
        localVideo.current.pause();
        localVideo.current.srcObject = null;
      }

      setActive(false);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }

  function stop() {
    activeRef.current = false;

    if (disconnectTimer.current) {
      clearTimeout(disconnectTimer.current);
      disconnectTimer.current = null;
    }

    if (otherId.current && channel.current?.state === 'joined') {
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

    if (channel.current && supabase) {
      void supabase.removeChannel(channel.current);
    }

    channel.current = null;

    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;

    if (localVideo.current) {
      localVideo.current.pause();
      localVideo.current.srcObject = null;
    }

    clearRemoteVideo();

    otherId.current = '';
    pendingCandidates.current = [];
    readyResolver.current = null;
    peerReady.current = false;

    setConnected(false);
    setActive(false);
    setStatus('Sohbet durduruldu');
  }

  async function next() {
    stop();

    await new Promise(resolve => window.setTimeout(resolve, 500));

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

        <span className="tag">Rastgele görüntülü sohbet</span>
      </header>

      <section className="stage">
        <div className="videoCard">
          <video
            ref={remoteVideo}
            autoPlay
            playsInline
          />

          <div className="videoLabel">Karşındaki</div>

          {!connected && (
            <div className="placeholder">
              <div className="avatar">?</div>
              <b>Henüz görüntü yok</b>
              <span>{status}</span>
            </div>
          )}
        </div>

        <div className="videoCard">
          <video
            ref={localVideo}
            autoPlay
            muted
            playsInline
          />

          {!active && (
            <div className="placeholder">
              <div className="avatar">
                <Video size={24} />
              </div>
              <b>Kameran burada görünecek</b>
              <span>Kamera izni verdiğinde</span>
            </div>
          )}

          <div className="videoLabel">Sen</div>
        </div>
      </section>

      <section className="controls">
        <div className="preferences">
          <span>Kimlerle tanışmak istersin?</span>

          <div className="pills">
            {(['everyone', 'female', 'male'] as Preference[]).map(p => (
              <button
                key={p}
                className={preference === p ? 'selected' : ''}
                onClick={() => setPreference(p)}
              >
                {p === 'everyone'
                  ? 'Herkes'
                  : p === 'female'
                    ? 'Kadın'
                    : 'Erkek'}
              </button>
            ))}
          </div>
        </div>

        <div className="actions">
          <button
            className="round"
            onClick={toggleMic}
            disabled={!active}
            aria-label="Mikrofon"
          >
            {micOn ? <Mic /> : <MicOff />}
          </button>

          <button
            className="round"
            onClick={toggleCamera}
            disabled={!active}
            aria-label="Kamera"
          >
            {cameraOn ? <Video /> : <VideoOff />}
          </button>

          {!active ? (
            <button
              className="start"
              onClick={start}
              disabled={starting}
            >
              {starting ? 'Bağlanıyor…' : 'Sohbete başla'}
            </button>
          ) : (
            <>
              <button className="next" onClick={next}>
                <SkipForward size={18} />
                Sonraki
              </button>

              <button className="stop" onClick={stop}>
                <PhoneOff size={18} />
                Durdur
              </button>
            </>
          )}
        </div>

        <p className="status">{status}</p>

        {error && <p className="error">{error}</p>}

        <p className="notice">
          İnternet üzerinden görüntülü bağlantı için Supabase
          eşleştirme ve WebRTC sinyalleşmesi kullanılır.
          Bazı ağlarda TURN sunucusu gerekebilir.
        </p>
      </section>

      <footer>
        <span>
          <ShieldAlert size={14} />
          Kişisel bilgilerini paylaşma.
        </span>

        <span>Saygılı sohbet et.</span>
      </footer>
    </main>
  );
}
