import { useEffect, useRef, useState } from 'react';
import { Video, VideoOff, Mic, MicOff, PhoneOff, SkipForward, ShieldAlert } from 'lucide-react';

type Preference = 'everyone' | 'female' | 'male';
type Signal = { type: string; from: string; to?: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const myId = useRef('');
  const otherId = useRef('');
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const [preference, setPreference] = useState<Preference>('everyone');
  const [active, setActive] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [status, setStatus] = useState('İki sekmede de başlat düğmesine bas');
  const [error, setError] = useState('');

  useEffect(() => () => stop(), []);

  function send(message: Omit<Signal, 'from'>) {
    if (channel.current) channel.current.postMessage({ ...message, from: myId.current });
  }

  function makePeer(remoteId: string) {
    if (peer.current) return peer.current;
    otherId.current = remoteId;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    peer.current = pc;
    stream.current?.getTracks().forEach(track => pc.addTrack(track, stream.current!));
    pc.ontrack = event => {
      if (remoteVideo.current) remoteVideo.current.srcObject = event.streams[0];
      setConnected(true);
      setStatus('İki sekme birbirine bağlandı');
    };
    pc.onicecandidate = event => {
      if (event.candidate) send({ type: 'candidate', to: remoteId, candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setConnected(false);
        setStatus('Bağlantı kesildi. Tekrar başlatmayı dene.');
      }
    };
    return pc;
  }

  async function handleSignal(message: Signal) {
    if (message.from === myId.current || (message.to && message.to !== myId.current)) return;
    if (message.type === 'hello') {
      if (!otherId.current) {
        otherId.current = message.from;
        send({ type: 'hello', to: message.from });
        setStatus('Diğer sekme bulundu, bağlantı kuruluyor…');
      }
      if (myId.current < message.from && !peer.current) {
        const pc = makePeer(message.from);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        send({ type: 'offer', to: message.from, description: pc.localDescription?.toJSON() });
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
      send({ type: 'answer', to: message.from, description: pc.localDescription?.toJSON() });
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
      setStatus('Diğer sekme sohbeti kapattı');
    }
  }

  async function start() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !('BroadcastChannel' in window)) {
      setError('Bu test için HTTPS ve güncel bir tarayıcı gerekli.');
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.current = media;
      if (localVideo.current) localVideo.current.srcObject = media;
      myId.current = crypto.randomUUID();
      const bus = new BroadcastChannel('kaynasalim-two-tab-test');
      channel.current = bus;
      bus.onmessage = event => { void handleSignal(event.data as Signal).catch(() => setError('Bağlantı kurulamadı. İki sekmede de tekrar başlatmayı dene.')); };
      setActive(true);
      setCameraOn(true);
      setMicOn(true);
      setStatus('Diğer sekme bekleniyor… İki sekmede de başlat');
      window.setTimeout(() => send({ type: 'hello' }), 300);
    } catch {
      setError('Kamera/mikrofon izni verilmedi. Tarayıcı ayarlarından izin verip tekrar dene.');
    }
  }

  function stop() {
    if (otherId.current) send({ type: 'bye', to: otherId.current });
    peer.current?.close();
    peer.current = null;
    channel.current?.close();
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
      <div className="videoCard"><video ref={remoteVideo} autoPlay playsInline /><div className="videoLabel">Karşındaki</div>{!connected && <div className="placeholder"><div className="avatar">?</div><b>Henüz eşleşme yok</b><span>Test için diğer sekmede de başlat</span></div>}</div>
      <div className="videoCard"><video ref={localVideo} autoPlay muted playsInline />{!active && <div className="placeholder"><div className="avatar"><Video size={24}/></div><b>Kameran burada görünecek</b><span>Kamera izni verdiğinde</span></div>}<div className="videoLabel">Sen</div></div>
    </section>
    <section className="controls">
      <div className="preferences"><span>Kimlerle tanışmak istersin?</span><div className="pills">{(['everyone','female','male'] as Preference[]).map(p => <button key={p} className={preference===p?'selected':''} onClick={()=>setPreference(p)}>{p==='everyone'?'Herkes':p==='female'?'Kadın':'Erkek'}</button>)}</div></div>
      <div className="actions">
        <button className="round" onClick={toggleMic} disabled={!active} aria-label="Mikrofon">{micOn?<Mic/>:<MicOff/>}</button>
        <button className="round" onClick={toggleCamera} disabled={!active} aria-label="Kamera">{cameraOn?<Video/>:<VideoOff/>}</button>
        {!active ? <button className="start" onClick={start}>Sohbete başla</button> : <><button className="next" onClick={()=>{stop();}}> <SkipForward size={18}/> Sonraki</button><button className="stop" onClick={stop}><PhoneOff size={18}/> Durdur</button></>}
      </div>
      <p className="status">{status}</p>{error && <p className="error">{error}</p>}
      <p className="notice">Şimdilik aynı tarayıcıdaki iki sekme arasında test bağlantısıdır. Farklı kullanıcılarla internet üzerinden eşleştirme için sunucu kurulmalıdır.</p>
    </section>
    <footer><span><ShieldAlert size={14}/> Kişisel bilgilerini paylaşma.</span><span>Saygılı sohbet et.</span></footer>
  </main>;
}