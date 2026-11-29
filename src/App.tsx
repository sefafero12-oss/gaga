import { useEffect, useRef, useState } from 'react';
import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import { Video, VideoOff, Mic, MicOff, PhoneOff, SkipForward, ShieldAlert } from 'lucide-react';

type Preference = 'everyone' | 'female' | 'male';
type Signal = {
  type: 'ready' | 'offer' | 'answer' | 'candidate' | 'bye';
  from: string;
  to?: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const myId = useRef('');
  const otherId = useRef('');
  const activeRef = useRef(false);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const [preference, setPreference] = useState<Preference>('everyone');
  const [active, setActive] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [status, setStatus] = useState('Sohbete başlamak için düğmeye bas');
  const [error, setError] = useState('');

  useEffect(() => () => stop(), []);

  async function send(message: Omit<Signal, 'from'>) {
    if (!channel.current) return;
    await channel.current.send({
      type: 'broadcast',
      event: 'signal',
      payload: { ...message, from: myId.current }
    });
  }

  function makePeer(remoteId: string) {
    if (peer.current) return peer.current;
    otherId.current = remoteId;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    peer.current = pc;
    stream.current?.getTracks().forEach(track => pc.addTrack(track, stream.current!));
    pc.ontrack = event => {
      if (remoteVideo.current) remoteVideo.current.srcObject = event.streams[0];
      setConnected(true);
      setStatus('Bağlantı kuruldu. İyi sohbetler!');
    };
    pc.onicecandidate = event => {
      if (event.candidate) void send({ type: 'candidate', to: remoteId, candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setConnected(false);
        setStatus('Bağlantı kesildi. Sonraki düğmesine basabilirsin.');
      }
    };
    return pc;
  }

  async function handleSignal(message: Signal) {
    if (!message || message.from === myId.current || (message.to && message.to !== myId.current)) return;

    if (message.type === 'ready') {
      if (!otherId.current) otherId.current = message.from;
      if (myId.current < message.from && !peer.current) {
        const pc = makePeer(message.from);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await send({ type: 'offer', to: message.from, description: pc.localDescription?.toJSON() });
        setStatus('Karşı taraf bulundu, görüntü bağlantısı kuruluyor…');
      }
      return;
    }

    if (message.type === 'offer' && message.description) {
      const pc = makePeer(message.from);
      await pc.setRemoteDescription(message.description);
      for (const candidate of pendingCandidates.current) await pc.addIceCandidate(candidate);
      pendingCandidates.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await send({ type: 'answer', to: message.from, description: pc.localDescription?.toJSON() });
      setStatus('Görüntü bağlantısı kuruluyor…');
    } else if (message.type === 'answer' && message.description && peer.current) {
      await peer.current.setRemoteDescription(message.description);
      for (const candidate of pendingCandidates.current) await peer.current.addIceCandidate(candidate);
      pendingCandidates.current = [];
    } else if (message.type === 'candidate' && message.candidate) {
      if (peer.current?.remoteDescription) await peer.current.addIceCandidate(message.candidate);
      else pendingCandidates.current.push(message.candidate);
    } else if (message.type === 'bye') {
      peer.current?.close();
      peer.current = null;
      otherId.current = '';
      setConnected(false);
      if (remoteVideo.current) remoteVideo.current.srcObject = null;
      setStatus('Karşı taraf sohbeti bitirdi');
    }
  }

  async function waitForSubscription(ch: RealtimeChannel) {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Sinyal sunucusuna zamanında bağlanılamadı.')), 12000);
      ch.subscribe(state => {
        if (state === 'SUBSCRIBED') {
          window.clearTimeout(timer);
          resolve();
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          window.clearTimeout(timer);
          reject(new Error('Supabase Realtime bağlantısı kurulamadı. Supabase ayarlarını kontrol et.'));
        }
      });
    });
  }

  async function joinSignalRoom(matchId: string, peerId: string) {
    if (!supabase) throw new Error('Önce Supabase bağlantı bilgileri eklenmeli.');
    otherId.current = peerId;
    const ch = supabase.channel(`match:${matchId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    ch.on('broadcast', { event: 'signal' }, ({ payload }) => {
      void handleSignal(payload as Signal).catch(() => setError('Görüntü sinyali alınamadı. Tekrar dene.'));
    });
    await waitForSubscription(ch);
    setStatus('Eşleşme bulundu. Kamera bağlantısı kuruluyor…');
    // Broadcast mesajları anlık olduğu için iki cihazın da kanala katılması adına kısa süreli tekrar gönder.
    for (let i = 0; i < 6 && activeRef.current; i++) {
      await send({ type: 'ready', to: peerId });
      await new Promise(resolve => window.setTimeout(resolve, 500));
    }
  }

  async function findMatch() {
    if (!supabase) throw new Error('Supabase henüz bağlanmadı. Vercel ortam değişkenleri eksik.');
    setStatus('Sana uygun biri aranıyor…');
    while (activeRef.current) {
      const { data, error: matchError } = await supabase.rpc('find_or_create_match', { p_user_id: myId.current });
      if (matchError) throw new Error('Eşleştirme sunucusu yanıt vermedi. SQL kurulumunu kontrol et.');
      const match = Array.isArray(data) ? data[0] : null;
      if (match?.match_id && match?.peer_id) {
        await joinSignalRoom(match.match_id, match.peer_id);
        return;
      }
      await new Promise(resolve => window.setTimeout(resolve, 2000));
    }
  }

  async function start() {
    setError('');
    if (!supabase) {
      setError('Supabase bağlantısı henüz yapılmadı. Kurulum için gerekli bilgileri eklemeliyiz.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Kamera için HTTPS ve güncel bir tarayıcı gerekli.');
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.current = media;
      if (localVideo.current) localVideo.current.srcObject = media;
      myId.current = crypto.randomUUID();
      activeRef.current = true;
      setActive(true);
      setCameraOn(true);
      setMicOn(true);
      await findMatch();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Kamera veya bağlantı hatası oluştu.';
      setError(message);
      setStatus('Bağlantı başlatılamadı');
      if (!channel.current) {
        stream.current?.getTracks().forEach(track => track.stop());
        stream.current = null;
        if (localVideo.current) localVideo.current.srcObject = null;
        activeRef.current = false;
        setActive(false);
      }
    }
  }

  function stop() {
    activeRef.current = false;
    if (otherId.current && channel.current) void send({ type: 'bye', to: otherId.current });
    if (supabase && myId.current) void supabase.rpc('leave_match_queue', { p_user_id: myId.current });
    peer.current?.close();
    peer.current = null;
    if (channel.current && supabase) void supabase.removeChannel(channel.current);
    channel.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    otherId.current = '';
    pendingCandidates.current = [];
    setConnected(false);
    setActive(false);
    setStatus('Sohbet durduruldu');
  }

  async function next() {
    stop();
    await new Promise(resolve => window.setTimeout(resolve, 250));
    await start();
  }

  function toggleCamera() {
    const track = stream.current?.getVideoTracks()[0];
    if (track) { track.enabled = !track.enabled; setCameraOn(track.enabled); }
  }
  function toggleMic() {
    const track = stream.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setMicOn(track.enabled); }
  }

  return <main className="app">
    <header><div className="brand"><span className="brandIcon">K</span>kaynaşalım</div><span className="tag">Rastgele görüntülü sohbet</span></header>
    <section className="stage">
      <div className="videoCard"><video ref={remoteVideo} autoPlay playsInline /><div className="videoLabel">Karşındaki</div>{!connected && <div className="placeholder"><div className="avatar">?</div><b>Henüz eşleşme yok</b><span>Yeni biri bekleniyor</span></div>}</div>
      <div className="videoCard"><video ref={localVideo} autoPlay muted playsInline />{!active && <div className="placeholder"><div className="avatar"><Video size={24}/></div><b>Kameran burada görünecek</b><span>Kamera izni verdiğinde</span></div>}<div className="videoLabel">Sen</div></div>
    </section>
    <section className="controls">
      <div className="preferences"><span>Kimlerle tanışmak istersin?</span><div className="pills">{(['everyone','female','male'] as Preference[]).map(p => <button key={p} className={preference===p?'selected':''} onClick={()=>setPreference(p)}>{p==='everyone'?'Herkes':p==='female'?'Kadın':'Erkek'}</button>)}</div></div>
      <div className="actions">
        <button className="round" onClick={toggleMic} disabled={!active} aria-label="Mikrofon">{micOn?<Mic/>:<MicOff/>}</button>
        <button className="round" onClick={toggleCamera} disabled={!active} aria-label="Kamera">{cameraOn?<Video/>:<VideoOff/>}</button>
        {!active ? <button className="start" onClick={start}>Sohbete başla</button> : <><button className="next" onClick={next}><SkipForward size={18}/> Sonraki</button><button className="stop" onClick={stop}><PhoneOff size={18}/> Durdur</button></>}
      </div>
      <p className="status">{status}</p>{error && <p className="error">{error}</p>}
      <p className="notice">İnternet üzerinden görüntülü bağlantı için Supabase eşleştirme ve WebRTC sinyalleşmesi kullanılır. Bazı mobil ağlarda TURN sunucusu gerekebilir.</p>
    </section>
    <footer><span><ShieldAlert size={14}/> Kişisel bilgilerini paylaşma.</span><span>Saygılı sohbet et.</span></footer>
  </main>;
}
