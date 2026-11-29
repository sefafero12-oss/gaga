import { useEffect, useRef, useState } from 'react';
import { Video, VideoOff, Mic, MicOff, PhoneOff, SkipForward, ShieldAlert } from 'lucide-react';

type Preference = 'everyone' | 'female' | 'male';

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [preference, setPreference] = useState<Preference>('everyone');
  const [active, setActive] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [status, setStatus] = useState('Başlamak için sohbete başla');
  const [error, setError] = useState('');

  useEffect(() => () => stop(), []);

  async function start() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Kamera erişimi için HTTPS bağlantısı ve güncel bir tarayıcı gerekli.');
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.current = media;
      if (localVideo.current) localVideo.current.srcObject = media;
      setActive(true);
      setCameraOn(true);
      setMicOn(true);
      setStatus('Kameran açık. Eşleştirme sunucusu henüz bağlanmadı.');
    } catch {
      setError('Kamera/mikrofon izni verilmedi. Tarayıcı ayarlarından izin verip tekrar dene.');
    }
  }

  function stop() {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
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
      <div className="videoCard"><video ref={remoteVideo} autoPlay playsInline /><div className="videoLabel">Karşındaki</div><div className="placeholder"><div className="avatar">?</div><b>Henüz eşleşme yok</b><span>Yeni biriyle tanışmak için başlat</span></div></div>
      <div className="videoCard"><video ref={localVideo} autoPlay muted playsInline /><div className="videoLabel">Sen</div>{!active && <div className="placeholder"><div className="avatar"><Video size={24}/></div><b>Kameran burada görünecek</b><span>Kamera izni verdiğinde</span></div>}</div>
    </section>
    <section className="controls">
      <div className="preferences"><span>Kimlerle tanışmak istersin?</span><div className="pills">{(['everyone','female','male'] as Preference[]).map(p => <button key={p} className={preference===p?'selected':''} onClick={()=>setPreference(p)}>{p==='everyone'?'Herkes':p==='female'?'Kadın':'Erkek'}</button>)}</div></div>
      <div className="actions">
        <button className="round" onClick={toggleMic} disabled={!active} aria-label="Mikrofon">{micOn?<Mic/>:<MicOff/>}</button>
        <button className="round" onClick={toggleCamera} disabled={!active} aria-label="Kamera">{cameraOn?<Video/>:<VideoOff/>}</button>
        {!active ? <button className="start" onClick={start}>Sohbete başla</button> : <><button className="next" onClick={()=>{stop();setStatus('Yeni eşleşme için sunucu bağlantısı gerekli.')}}><SkipForward size={18}/> Sonraki</button><button className="stop" onClick={stop}><PhoneOff size={18}/> Durdur</button></>}
      </div>
      <p className="status">{status}</p>{error && <p className="error">{error}</p>}
      <p className="notice">Bu sürüm kamera önizlemesini açar; uzaktaki kullanıcıya bağlanma/eşleştirme henüz etkin değildir.</p>
    </section>
    <footer><span><ShieldAlert size={14}/> Kişisel bilgilerini paylaşma.</span><span>Saygılı sohbet et.</span></footer>
  </main>;
}