
import { useRef, useState } from "react";
import "./App.css";

export default function App() {
  const videoRef = useRef(null);
  const [camera, setCamera] = useState(false);
  const [gender, setGender] = useState("Everyone");
  const [country, setCountry] = useState("All countries");
  const [connected, setConnected] = useState(false);

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      videoRef.current.srcObject = stream;
      setCamera(true);
    } catch (error) {
      alert("Kamera veya mikrofon izni verilmedi!");
    }
  }

  function nextUser() {
    setConnected(false);
    // Bir sonraki aşamada Socket.IO eşleştirmesi bağlanacak.
  }

  return (
    <div className="app">
      <header className="header">
        <div className="logo">ome<span>chat</span></div>
        <div className="header-right">Random Video Chat</div>
      </header>

      <main className="main">
        <section className="videos">
          <div className="video-box">
            <div className="video-label">Stranger</div>
            <div className="waiting">
              {connected ? "Connecting..." : "Waiting for partner..."}
            </div>
          </div>

          <div className="video-box">
            <div className="video-label">You</div>
            <video ref={videoRef} autoPlay muted playsInline />
            {!camera && (
              <button className="camera-button" onClick={startCamera}>
                Enable Camera
              </button>
            )}
          </div>
        </section>

        <section className="controls">
          <h2>Start chatting</h2>

          <label>Gender</label>
          <select value={gender} onChange={e => setGender(e.target.value)}>
            <option value="Everyone">Everyone</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>

          <label>Country</label>
          <select value={country} onChange={e => setCountry(e.target.value)}>
            <option>All countries</option>
            <option>Turkey</option>
            <option>Germany</option>
            <option>United States</option>
          </select>

          <button className="start" onClick={() => {
            if (!camera) {
              startCamera();
              return;
            }
            setConnected(true);
          }}>
            Start
          </button>

          <button className="next" onClick={nextUser}>
            Next
          </button>

          <p className="notice">
            By using this service, you agree to the terms of use.
          </p>
        </section>
      </main>
    </div>
  );
}
