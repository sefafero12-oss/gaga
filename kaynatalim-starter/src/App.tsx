import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Mic, MicOff, Play, Square, Users, Video } from "lucide-react";

type Preference = "female" | "male" | "everyone";

export default function App() {
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [preference, setPreference] = useState<Preference>("everyone");
  const [running, setRunning] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [status, setStatus] = useState("Başlamak için cinsiyet tercihini seç.");
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function start() {
    setError("");
    setStatus("Kamera izni bekleniyor…");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Kamera erişimi için HTTPS bağlantısı veya localhost kullanmalısın.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });
      streamRef.current = stream;
      if (localVideo.current) {
        localVideo.current.srcObject = stream;
        await localVideo.current.play().catch(() => undefined);
      }
      setRunning(true);
      setCameraOn(true);
      setMicOn(true);
      setStatus("Kameran açık. Eşleşme sunucusu bağlandığında karşı taraf burada görünecek.");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError("Kamera ve mikrofon izni reddedildi. Tarayıcı adres çubuğundan izin verip tekrar dene.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setError("Kamera veya mikrofon bulunamadı. Cihaz bağlantısını kontrol et.");
      } else {
        setError(err instanceof Error ? err.message : "Kamera açılamadı.");
      }
      setStatus("Kamera başlatılamadı.");
    }
  }

  function stop() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    setRunning(false);
    setCameraOn(true);
    setMicOn(true);
    setStatus("Görüşme durduruldu.");
    setError("");
  }

  function toggleCamera() {
    const next = !cameraOn;
    streamRef.current?.getVideoTracks().forEach(track => { track.enabled = next; });
    setCameraOn(next);
  }

  function toggleMic() {
    const next = !micOn;
    streamRef.current?.getAudioTracks().forEach(track => { track.enabled = next; });
    setMicOn(next);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Kaynaşalım ana sayfa">
          <span className="brand-mark"><Video size={21} /></span>
          <span>kayna<span>talim</span></span>
        </a>
        <div className="top-note"><span className="online-dot" /> Rastgele görüntülü sohbet</div>
      </header>

      <section className="intro">
        <div className="eyebrow"><Users size={15} /> YENİ İNSANLARLA TANIŞ</div>
        <h1>Bir merhaba, <span>yeni bir sohbet.</span></h1>
        <p>Tercihini belirle, kameranı aç ve sohbete hazırlan.</p>
      </section>

      <section className="workspace">
        <div className="video-grid">
          <article className="video-card">
            <div className="video-label"><span className="label-dot purple" /> SEN</div>
            <video ref={localVideo} autoPlay muted playsInline />
            {!running && <div className="video-empty"><div className="empty-icon"><Camera size={27}/></div><strong>Kameran</strong><span>Başlat'a bastığında burada görüneceksin.</span></div>}
            {running && !cameraOn && <div className="camera-off"><CameraOff size={30}/><span>Kameran kapalı</span></div>}
            <div className="video-footer"><span>Yerel kamera</span><span className="live-pill">{running ? "HAZIR" : "BEKLEMEDE"}</span></div>
          </article>

          <article className="video-card stranger-card">
            <div className="video-label"><span className="label-dot blue" /> KARŞI TARAF</div>
            <video ref={remoteVideo} autoPlay playsInline />
            <div className="video-empty"><div className="empty-icon blue-icon"><Users size={27}/></div><strong>Birini bulalım</strong><span>Gerçek eşleşme sağlandığında karşı tarafın kamerası burada açılır.</span></div>
            <div className="video-footer"><span>Karşı taraf</span><span className="live-pill blue-pill">EŞLEŞME BEKLİYOR</span></div>
          </article>
        </div>

        <aside className="control-panel">
          <div className="panel-heading">
            <div><span className="panel-kicker">EŞLEŞME TERCİHİ</span><h2>Kimi tanımak istersin?</h2></div>
            <span className="sparkle">✦</span>
          </div>
          <div className="choice-row" role="group" aria-label="Cinsiyet tercihi">
            <button className={preference === "female" ? "choice active" : "choice"} onClick={() => setPreference("female")} disabled={running}>
              <span className="choice-symbol">♀</span><span>Kadın</span>
            </button>
            <button className={preference === "male" ? "choice active" : "choice"} onClick={() => setPreference("male")} disabled={running}>
              <span className="choice-symbol">♂</span><span>Erkek</span>
            </button>
            <button className={preference === "everyone" ? "choice active" : "choice"} onClick={() => setPreference("everyone")} disabled={running}>
              <span className="choice-symbol"><Users size={19}/></span><span>Herkes</span>
            </button>
          </div>

          <div className="action-row">
            {!running ? (
              <button className="start-button" onClick={start}><Play size={18} fill="currentColor"/> Başlat</button>
            ) : (
              <button className="stop-button" onClick={stop}><Square size={17} fill="currentColor"/> Durdur</button>
            )}
          </div>

          <div className="device-controls">
            <button className={micOn && running ? "device-button enabled" : "device-button"} onClick={toggleMic} disabled={!running} aria-label="Mikrofonu aç veya kapat">
              {micOn ? <Mic size={19}/> : <MicOff size={19}/>}<span>Mikrofon</span>
            </button>
            <button className={cameraOn && running ? "device-button enabled" : "device-button"} onClick={toggleCamera} disabled={!running} aria-label="Kamerayı aç veya kapat">
              {cameraOn ? <Camera size={19}/> : <CameraOff size={19}/>}<span>Kamera</span>
            </button>
          </div>

          <div className="status-line"><span className={running ? "status-indicator active-status" : "status-indicator"} />{status}</div>
          {error && <div className="error-box" role="alert">{error}</div>}
          <div className="privacy-note"><span>✦</span> Kamera görüntün iznin olmadan kaydedilmez veya yayınlanmaz. Bu sürümde henüz başka kullanıcıya bağlanma servisi eklenmemiştir.</div>
        </aside>
      </section>

      <footer><span>© 2026 Kaynaşalım</span><span>Saygılı ol · Güvende kal · Sohbetin tadını çıkar</span></footer>
    </main>
  );
}
