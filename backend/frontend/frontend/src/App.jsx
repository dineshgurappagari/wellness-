import React, { useState } from 'react';

export default function App() {
  const [messages, setMessages] = useState([
    { sender: 'ai', text: 'Hello! I am your Wellness AI assistant. How can I help you track your health goals today?' }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    
    const userMessage = { sender: 'user', text: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('http://localhost:8000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: input }),
      });

      if (!response.ok) throw new Error('Network response error');
      const data = await response.json();

      setMessages(prev => [...prev, { 
        sender: 'ai', 
        text: data.response || "Data processed successfully." 
      }]);
    } catch (error) {
      console.error("API Error:", error);
      setMessages(prev => [...prev, { 
        sender: 'ai', 
        text: "Connected to frontend successfully. Note: Ensure your FastAPI backend server is running on Port 8000 to receive live AI messages." 
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', fontFamily: 'sans-serif', height: '100vh', margin: 0, backgroundColor: '#0f172a', color: '#f8fafc' }}>
      
      {/* SIDEBAR STATUS CONTROL */}
      <div style={{ width: '300px', backgroundColor: '#1e293b', padding: '20px', display: 'flex', flexDirection: 'col', gap: '20px', borderRight: '1px solid #334155' }}>
        <div>
          <h1 style={{ color: '#34d399', margin: '0 0 5px 0', fontSize: '24px', fontWeight: '800' }}>WELLNESS AI</h1>
          <small style={{ color: '#94a3b8', letterSpacing: '1px' }}>ACTIVE DEVELOPMENT PANEL</small>
        </div>
        <hr style={{ borderColor: '#334155' }} />
        <div style={{ fontSize: '14px', color: '#cbd5e1' }}>
          <p><strong>Frontend Port:</strong> 5173 (Vite)</p>
          <p><strong>Backend Port:</strong> 8000 (FastAPI)</p>
        </div>
      </div>

      {/* CHAT INTERFACE WINDOW */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#0f172a' }}>
        <div style={{ flex: 1, padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          {messages.map((msg, idx) => (
            <div key={idx} style={{ display: 'flex', justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '60%',
                padding: '12px 16px',
                borderRadius: '12px',
                fontSize: '14px',
                lineHeight: '1.5',
                backgroundColor: msg.sender === 'user' ? '#059669' : '#1e293b',
                color: '#ffffff',
                border: msg.sender === 'user' ? 'none' : '1px solid #334155'
              }}>
                <strong style={{ display: 'block', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', opacity: 0.7 }}>
                  {msg.sender === 'user' ? 'You' : 'Wellness AI Engine'}
                </strong>
                {msg.text}
              </div>
            </div>
          ))}
          {loading && <div style={{ fontSize: '12px', color: '#64748b' }}>AI Pipeline processing tokens...</div>}
        </div>

        {/* INPUT DISPATCH CONSOLE */}
        <div style={{ padding: '20px', backgroundColor: '#1e293b', borderTop: '1px solid #334155' }}>
          <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '10px' }}>
            <input 
              type="text" 
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type symptoms, meals, or health metrics here..."
              style={{
                flex: 1,
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #334155',
                backgroundColor: '#0f172a',
                color: '#f8fafc',
                outline: 'none',
                fontSize: '14px'
              }}
            />
            <button type="submit" style={{
              backgroundColor: '#10b981',
              color: '#0f172a',
              border: 'none',
              padding: '0 24px',
              borderRadius: '8px',
              fontWeight: '600',
              cursor: 'pointer',
              fontSize: '14px'
            }}>
              Submit
            </button>
          </form>
        </div>
      </div>

    </div>
  );
}