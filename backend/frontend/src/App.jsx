import React, { useState, useEffect, useRef } from 'react';

export default function App() {
  // --- STATE MANAGEMENT ---
  const [messages, setMessages] = useState([
    { sender: 'ai', text: 'Hello! I am your Wellness AI assistant. How can I help you track your health goals today?' }
  ]);
  const [textInput, setTextInput] = useState('');
  const [loading, setLoading] = useState(false);
  
  // Audio State
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  
  // Video & Fitness State
  const [isStreamingVideo, setIsStreamingVideo] = useState(false);
  const [fitnessMode, setFitnessMode] = useState('squat');
  const [fitnessMetrics, setFitnessMetrics] = useState({ reps: 0, stage: 'up', feedback: 'System Ready' });

  // --- REFS FOR HARDWARE & CONNECTIONS ---
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const imageFileInputRef = useRef(null);
  
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const websocketRef = useRef(null);
  const videoIntervalRef = useRef(null);

  // ==========================================
  // 1. TEXT CHAT IMPLEMENTATION (/api/chat)
  // ==========================================
  const handleSendText = async (e) => {
    e.preventDefault();
    if (!textInput.trim() || loading) return;

    const userMsg = { sender: 'user', text: textInput };
    setMessages(prev => [...prev, userMsg]);
    setTextInput('');
    setLoading(true);

    try {
      const response = await fetch('http://localhost:8000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textInput }),
      });
      if (!response.ok) throw new Error('Chat server returned an error');
      const data = await response.json();
      
      setMessages(prev => [...prev, { sender: 'ai', text: data.response }]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { sender: 'ai', text: '❌ Failed to reach the AI chat backend node.' }]);
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // 2. IMAGE ANALYSIS IMPLEMENTATION (/api/image)
  // ==========================================
  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setMessages(prev => [...prev, { sender: 'user', text: `📸 Uploaded image for analysis: ${file.name}` }]);
    setLoading(true);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('http://localhost:8000/api/image', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error('Vision processing failed');
      const data = await response.json();

      setMessages(prev => [...prev, { sender: 'ai', text: data.analysis || "Image processed successfully." }]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { sender: 'ai', text: '❌ Error: Vision analysis pipeline failed.' }]);
    } finally {
      setLoading(false);
      if (imageFileInputRef.current) imageFileInputRef.current.value = '';
    }
  };

  // ==========================================
  // 3. AUDIO RECORDING IMPLEMENTATION (/api/audio)
  // ==========================================
  const startAudioRecording = async () => {
    audioChunksRef.current = [];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      
      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        setMessages(prev => [...prev, { sender: 'user', text: '🎙️ Transcribing voice note...' }]);
        setLoading(true);

        const formData = new FormData();
        formData.append('file', audioBlob, 'voice.wav');

        try {
          const response = await fetch('http://localhost:8000/api/audio', {
            method: 'POST',
            body: formData,
          });
          if (!response.ok) throw new Error('Audio pipeline error');
          const data = await response.json();
          
          setMessages(prev => [...prev, { sender: 'ai', text: `📝 Voice Transcript: "${data.transcription}"` }]);
        } catch (err) {
          console.error(err);
          setMessages(prev => [...prev, { sender: 'ai', text: '❌ Failed to process or transcribe audio block.' }]);
        } finally {
          setLoading(false);
        }
      };

      mediaRecorderRef.current.start();
      setIsRecordingAudio(true);
    } catch (err) {
      console.error(err);
      alert('Microphone access denied or hardware unmounted.');
    }
  };

  const stopAudioRecording = () => {
    if (mediaRecorderRef.current && isRecordingAudio) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };

  // ==========================================
  // 4. LIVE WEBCAM & POSTURE WEBSOCKET (/ws/fitness)
  // ==========================================
  const startFitnessStreaming = async () => {
    try {
      // Connect to your local FastAPI websocket server port
      websocketRef.current = new WebSocket('ws://localhost:8000/ws/fitness');

      websocketRef.current.onopen = () => {
        console.log("WebSocket Connection Established with /ws/fitness");
      };

      websocketRef.current.onmessage = (event) => {
        const data = JSON.parse(event.data);
        // Map data from the MediaPipe analysis back to the dashboard state
        setFitnessMetrics({
          reps: data.count || 0,
          stage: data.stage || 'up',
          feedback: data.feedback || 'Analyzing Posture...'
        });
      };

      // Turn on local user webcam hardware
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsStreamingVideo(true);

      // Start processing frames and sending them at ~15 frames per second
      videoIntervalRef.current = setInterval(() => {
        captureAndSendFrame();
      }, 70);

    } catch (err) {
      console.error("Webcam/Socket initiation failure:", err);
      alert("Could not build communication pipe with MediaPipe websocket.");
    }
  };

  const captureAndSendFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const socket = websocketRef.current;

    if (!video || !canvas || !socket || socket.readyState !== WebSocket.OPEN) return;

    const ctx = canvas.getContext('2d');
    // Draw current camera matrix layout into canvas memory cache
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    // Transform into standard Base64 data string format
    const base64Image = canvas.toDataURL('image/jpeg', 0.6);

    const payload = {
      mode: fitnessMode,
      image: base64Image
    };

    socket.send(JSON.stringify(payload));
  };

  const stopFitnessStreaming = () => {
    setIsStreamingVideo(false);
    if (videoIntervalRef.current) clearInterval(videoIntervalRef.current);
    
    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }

    if (websocketRef.current) {
      websocketRef.current.close();
    }

    setFitnessMetrics({ reps: 0, stage: 'up', feedback: 'System Stopped' });
  };

  // Clean up loops if user leaves the tab
  useEffect(() => {
    return () => {
      if (videoIntervalRef.current) clearInterval(videoIntervalRef.current);
      if (websocketRef.current) websocketRef.current.close();
    };
  }, []);

  return (
    <div style={{ display: 'flex', fontFamily: 'sans-serif', height: '100vh', margin: 0, backgroundColor: '#0f172a', color: '#f8fafc' }}>
      
      {/* ==========================================
          LEFT SIDEBAR: CONTROLS & LIVE BIOMECHANICS
          ========================================== */}
      <div style={{ width: '360px', backgroundColor: '#1e293b', padding: '20px', display: 'flex', flexDirection: 'column', gap: '20px', borderRight: '1px solid #334155', overflowY: 'auto' }}>
        <div>
          <h1 style={{ color: '#34d399', margin: '0 0 5px 0', fontSize: '24px', fontWeight: '800' }}>WELLNESS AI</h1>
          <small style={{ color: '#94a3b8', letterSpacing: '1px' }}>ACTIVE FULL-STACK SYSTEM PANEL</small>
        </div>
        
        <hr style={{ borderColor: '#334155' }} />

        {/* POSTURE ENGINE INTERFACE DISPLAY */}
        <div style={{ backgroundColor: '#0f172a', padding: '15px', borderRadius: '10px', border: '1px solid #334155' }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#60a5fa', fontSize: '14px' }}>🏋️ LIVE POSTURE ENGINE</h3>
          
          <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
            <label style={{ fontSize: '12px' }}>Exercise Type:</label>
            <select 
              value={fitnessMode} 
              onChange={(e) => setFitnessMode(e.target.value)}
              style={{ backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #334155', borderRadius: '4px', padding: '2px 5px', fontSize: '12px' }}
            >
              <option value="squat">Squats</option>
              <option value="pushup">Pushups</option>
            </select>
          </div>

          {/* Core Hardware Activation Action */}
          {!isStreamingVideo ? (
            <button 
              onClick={startFitnessStreaming}
              style={{ width: '100%', backgroundColor: '#3b82f6', color: '#fff', border: 'none', padding: '10px', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              ⚡ Activate Live Webcam Tracking
            </button>
          ) : (
            <button 
              onClick={stopFitnessStreaming}
              style={{ width: '100%', backgroundColor: '#ef4444', color: '#fff', border: 'none', padding: '10px', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              🛑 Disconnect Webcam Stream
            </button>
          )}

          {/* Real-time Telemetry Display readout from MediaPipe calculation nodes */}
          <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '13px' }}>
            <div style={{ marginBottom: '6px' }}><strong>Rep Count:</strong> <span style={{ color: '#34d399', fontSize: '18px', fontWeight: 'bold' }}>{fitnessMetrics.reps}</span></div>
            <div style={{ marginBottom: '6px' }}><strong>Movement Phase:</strong> <span style={{ color: '#fbbf24', textTransform: 'uppercase' }}>{fitnessMetrics.stage}</span></div>
            <div><strong>Biomechanical Feedback:</strong> <span style={{ color: '#f87171', fontWeight: '500' }}>{fitnessMetrics.feedback}</span></div>
          </div>
        </div>

        {/* HIDDEN IN-MEMORY PROCESSING CANVAS FOR WEBCAM MATRIX EXTRACTION */}
        <canvas ref={canvasRef} width="640" height="480" style={{ display: 'none' }}></canvas>

        {/* WEBCAM REAL-TIME VIEWER SCREEN PANEL */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <label style={{ fontSize: '12px', color: '#94a3b8' }}>Live Local Camera Feed Matrix:</label>
          <div style={{ width: '100%', height: '200px', backgroundColor: '#0f172a', borderRadius: '8px', border: '1px solid #334155', overflow: 'hidden', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: isStreamingVideo ? 'block' : 'none' }}
            ></video>
            {!isStreamingVideo && <span style={{ color: '#475569', fontSize: '12px' }}>Webcam Off</span>}
          </div>
        </div>
      </div>

      {/* ==========================================
          RIGHT SIDEBAR: CONVERSATION MULTI-MODAL LOG
          ========================================== */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#0f172a' }}>
        
        {/* MESSAGES SCROLL INTERFACE CHANNELS */}
        <div style={{ flex: 1, padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          {messages.map((msg, idx) => (
            <div key={idx} style={{ display: 'flex', justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '65%',
                padding: '12px 16px',
                borderRadius: '12px',
                fontSize: '14px',
                lineHeight: '1.5',
                backgroundColor: msg.sender === 'user' ? '#059669' : '#1e293b',
                color: '#ffffff',
                border: msg.sender === 'user' ? 'none' : '1px solid #334155',
                whiteSpace: 'pre-wrap'
              }}>
                <strong style={{ display: 'block', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', opacity: 0.7 }}>
                  {msg.sender === 'user' ? 'You' : 'Wellness AI Core'}
                </strong>
                {msg.text}
              </div>
            </div>
          ))}
          {loading && <div style={{ fontSize: '12px', color: '#64748b' }}>Executing backend computation tree modules...</div>}
        </div>

        {/* ==========================================
            FOOTER: FULLY MULTI-MODAL INPUT DEVICE CONSOLE
            ========================================== */}
        <div style={{ padding: '20px', backgroundColor: '#1e293b', borderTop: '1px solid #334155' }}>
          <form onSubmit={handleSendText} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            
            {/* Native Image Upload Target Selector */}
            <input 
              type="file" 
              accept="image/*" 
              ref={imageFileInputRef} 
              onChange={handleImageUpload} 
              style={{ display: 'none' }} 
            />
            
            {/* Visual Action Upload Trigger Button Component */}
            <button 
              type="button" 
              onClick={() => imageFileInputRef.current?.click()}
              style={{ backgroundColor: '#334155', color: '#f8fafc', border: 'none', padding: '12px 15px', borderRadius: '8px', cursor: 'pointer', fontSize: '16px' }}
              title="Upload Wellness Image File"
            >
              📸
            </button>

            {/* Audio Voice Capturing Streaming Record Trigger Button Component */}
            <button 
              type="button" 
              onClick={isRecordingAudio ? stopAudioRecording : startAudioRecording}
              style={{
                backgroundColor: isRecordingAudio ? '#ef4444' : '#334155',
                color: '#f8fafc', border: 'none', padding: '12px 15px', borderRadius: '8px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold'
              }}
              title={isRecordingAudio ? "Stop Recording" : "Record Voice Assessment"}
            >
              {isRecordingAudio ? "🛑 Rec" : "🎙️"}
            </button>

            {/* Text Ingestion Channel Entry Box Input Fields */}
            <input 
              type="text" 
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Ask questions about your diet, symptoms, or workout goals..."
              style={{
                flex: 1, padding: '12px', borderRadius: '8px', border: '1px solid #334155',
                backgroundColor: '#0f172a', color: '#f8fafc', outline: 'none', fontSize: '14px'
              }}
            />
            
            <button type="submit" style={{
              backgroundColor: '#10b981', color: '#0f172a', border: 'none', padding: '0 24px',
              height: '42px', borderRadius: '8px', fontWeight: '600', cursor: 'pointer', fontSize: '14px'
            }}>
              Submit
            </button>
          </form>
        </div>
      </div>

    </div>
  );
}      