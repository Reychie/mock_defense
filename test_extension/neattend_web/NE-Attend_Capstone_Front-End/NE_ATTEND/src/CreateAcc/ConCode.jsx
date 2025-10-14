import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const ConCode = () => {
  const navigate = useNavigate();
  const [confirmationCode, setConfirmationCode] = useState('');
  const [codeStatus, setCodeStatus] = useState('sending'); // 'sending', 'sent', 'failed'
  const [email, setEmail] = useState('');

  // Check code sending status on component mount
  useEffect(() => {
    const storedEmail = localStorage.getItem('ca_email');
    if (storedEmail) {
      setEmail(storedEmail);
      // Simulate checking if code was sent (in real app, you might poll the backend)
      setTimeout(() => {
        setCodeStatus('sent');
      }, 2000); // Assume code is sent after 2 seconds
    }
  }, []);

  const handleBack = () => {
    navigate(-1);
  };

  const handleResendCode = async () => {
    if (!email) return;
    
    setCodeStatus('sending');
    try {
      const res = await fetch('http://127.0.0.1:8000/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      
      if (res.ok) {
        setCodeStatus('sent');
      } else {
        setCodeStatus('failed');
      }
    } catch (error) {
      setCodeStatus('failed');
    }
  };

  const handleNext = async (e) => {
    e.preventDefault();
    if (!confirmationCode) {
      alert('Please enter the confirmation code.');
      return;
    }
    const email = (localStorage.getItem('ca_email') || '').trim().toLowerCase();
    if (!email) {
      alert('Missing email. Please go back to enter your email again.');
      return;
    }
    const password = localStorage.getItem('ca_password');
    try {
      const res = await fetch('http://127.0.0.1:8000/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: confirmationCode.trim() })
      });
      const result = await res.json();
      if (result.success) {
        navigate('/concode/confirm');
      } else {
        alert(result.message || result.error || 'Invalid code');
      }
    } catch (err) {
      alert('Verification error: ' + err.message);
    }
  };

  return (
    <div style={styles.screen}>
      <style>
        {`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}
      </style>
      <div style={styles.title}>CREATE ACCOUNT</div>

      <button aria-label="Go back" onClick={handleBack} style={styles.backBtn}>
        <span style={{ fontSize: 50 }}>←</span>
      </button>

      <div style={styles.card}>
        <form onSubmit={handleNext} style={styles.form}>
          {/* Confirmation Code Input */}
          <div style={styles.fieldGroup}>
            <label style={styles.label}>
              CONFIRMATION CODE (Check your Email)
            </label>
            <input
              type="text"
              value={confirmationCode}
              placeholder="Enter your confirmation code"
              onChange={(e) => setConfirmationCode(e.target.value)}
              style={styles.input}
              required
            />
            
            {/* Code Status Indicator */}
            <div style={styles.statusContainer}>
              {codeStatus === 'sending' && (
                <div style={styles.statusSending}>
                  <div style={styles.spinner}></div>
                  <span>Sending verification code to {email}...</span>
                </div>
              )}
              {codeStatus === 'sent' && (
                <div style={styles.statusSent}>
                  <span style={styles.checkmark}>✓</span>
                  <span>Code sent to {email}</span>
                </div>
              )}
              {codeStatus === 'failed' && (
                <div style={styles.statusFailed}>
                  <span style={styles.errorIcon}>⚠</span>
                  <span>Failed to send code</span>
                  <button 
                    type="button" 
                    onClick={handleResendCode}
                    style={styles.resendBtn}
                  >
                    Resend
                  </button>
                </div>
              )}
            </div>
          </div>

          <div style={styles.actionsRow}>
            <button type="submit" style={styles.nextBtn}>
              <span style={{ marginRight: 12, fontWeight: 700 }}>NEXT</span>
              <span style={{ fontSize: 18 }}>→</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const styles = {
  screen: {
    minHeight: '100vh',
    width: '100vw',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#ffffff',
    paddingTop: 0,
    position: 'relative',
    boxSizing: 'border-box'
  },
  title: {
    position: 'absolute',
    top: 200,
    left: '50%',
    transform: 'translateX(-50%)',
    fontSize: 28,
    fontWeight: 800,
    letterSpacing: 0.6,
    color: '#111',
    fontFamily: 'Segoe UI, Arial, sans-serif'
  },
  backBtn: {
    position: 'absolute',
    top: 92,
    left: '14%',
    borderRadius: 8,
    border: 'none',
    background: 'transparent',
    color: '#111',
    cursor: 'pointer',
  },
  card: {
    width: 640,
    maxWidth: '92vw',
    background: '#201B51',
    borderRadius: 16,
    padding: '40px 48px',
    boxShadow: '0 12px 32px rgba(0,0,0,0.10)',
    color: '#fff'
  },
  form: {
    width: '100%'
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column'
  },
  label: {
    fontSize: 14,
    fontStyle: 'italic',
    color: '#d7d8ff',
    marginBottom: 10
  },
  input: {
    width: '95%',
    height: 48,
    borderRadius: 14,
    border: 'none',
    outline: 'none',
    padding: '0 16px',
    fontSize: 16,
    background: '#ffffff',
    color: '#111'
  },
  actionsRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: 28
  },
  nextBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '12px 22px',
    borderRadius: 22,
    border: 'none',
    background: '#10b981',
    color: '#ffffff',
    fontWeight: 700,
    letterSpacing: 0.4,
    cursor: 'pointer',
    boxShadow: '0 6px 16px rgba(16,185,129,0.35)',
  },
  statusContainer: {
    marginTop: 12,
    minHeight: 24,
    display: 'flex',
    alignItems: 'center'
  },
  statusSending: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: '#6b7280',
    fontSize: 14
  },
  statusSent: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: '#10b981',
    fontSize: 14,
    fontWeight: 500
  },
  statusFailed: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: '#ef4444',
    fontSize: 14
  },
  spinner: {
    width: 16,
    height: 16,
    border: '2px solid #e5e7eb',
    borderTop: '2px solid #6b7280',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite'
  },
  checkmark: {
    color: '#10b981',
    fontWeight: 'bold',
    fontSize: 16
  },
  errorIcon: {
    color: '#ef4444',
    fontWeight: 'bold',
    fontSize: 16
  },
  resendBtn: {
    background: '#ef4444',
    color: 'white',
    border: 'none',
    borderRadius: 6,
    padding: '4px 12px',
    fontSize: 12,
    cursor: 'pointer',
    marginLeft: 8
  }
};

export default ConCode;
