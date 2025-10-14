import React, { useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const Email = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const abortControllerRef = useRef(null);

  const handleBack = () => {
    navigate(-1);
  };

  // Fast API call for email validation
  const makeFastApiCall = useCallback(async (url, options, timeout = 5000) => {
    // Cancel previous request if exists
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        cache: 'no-cache',
        mode: 'cors'
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timed out. Please try again.');
      }
      throw error;
    }
  }, []);

  // Email validation function
  const validateEmail = useCallback((input) => {
    const trimmed = input.trim();
    if (!trimmed) {
      return 'Please enter your email address.';
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      return 'Please enter a valid email address.';
    }
    return null;
  }, []);

  const handleNext = useCallback(async (e) => {
    e.preventDefault();
    
    // Prevent multiple submissions
    if (isLoading) return;
    
    setEmailError('');
    setPasswordError('');
    setIsLoading(true);

    try {
      const trimmed = email.trim();
      const validationError = validateEmail(trimmed);
      
      if (validationError) {
        setEmailError(validationError);
        setIsLoading(false);
        return;
      }

      // Check password length
      const pwd = localStorage.getItem('ca_password') || '';
      if (pwd.length < 6) {
        setPasswordError('Please enter a password with at least 6 characters.');
        setIsLoading(false);
        return;
      }

      // Check if email already exists
      console.log('Checking if email exists...');
      const emailCheckResponse = await makeFastApiCall('http://127.0.0.1:8000/api/auth/check-email', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ email: trimmed })
      }, 3000);

      if (!emailCheckResponse.ok) {
        throw new Error(`Server error: ${emailCheckResponse.status}`);
      }

      const emailData = await emailCheckResponse.json();
      if (!emailData.success) {
        throw new Error(emailData.error || 'Email validation failed');
      }

      if (emailData.exists) {
        setEmailError('This email already exists. Please login instead or use a different email.');
        setIsLoading(false);
        return;
      }

      // Save email and navigate
      try {
        localStorage.setItem('ca_email', trimmed);
      } catch (storageError) {
        console.warn('Failed to save email to localStorage:', storageError);
      }

      console.log('Email validated successfully, navigating...');
      navigate('/email/role');
      
    } catch (err) {
      console.error('Error in handleNext:', err);
      // Default unknown errors to email field for visibility
      setEmailError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [email, isLoading, validateEmail, makeFastApiCall, navigate]);

  // Cleanup on unmount
  React.useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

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
          <div style={styles.fieldGroup}>
            <label style={styles.label}>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(''); // Clear only email error on input change
              }}
              placeholder="example@email.com"
              style={{
                ...styles.input,
                border: emailError ? '2px solid #ff4444' : 'none',
                opacity: isLoading ? 0.7 : 1
              }}
              disabled={isLoading}
              required
            />
            {emailError && (
              <div style={styles.errorText}>
                {emailError}
              </div>
            )}
          </div>

          <div style={{ height: 18 }} />

          <div style={styles.fieldGroup}>
            <label style={styles.label}>Password</label>
            <input
              type="password"
              onChange={(e) => { try { localStorage.setItem('ca_password', e.target.value); } catch {} }}
              placeholder="Create password (min 6 chars)"
              style={{
                ...styles.input,
                border: passwordError ? '2px solid #ff4444' : 'none'
              }}
              required
            />
            {passwordError && (
              <div style={styles.errorText}>
                {passwordError}
              </div>
            )}
          </div>

          <div style={styles.actionsRow}>
            <button 
              type="button" 
              onClick={handleNext} 
              style={{
                ...styles.nextBtn,
                opacity: isLoading ? 0.7 : 1,
                cursor: isLoading ? 'not-allowed' : 'pointer'
              }}
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <div style={styles.spinner}></div>
                  <span style={{ marginLeft: 8, fontWeight: 700 }}>VALIDATING...</span>
                </>
              ) : (
                <>
                  <span style={{ marginRight: 12, fontWeight: 700 }}>NEXT</span>
                  <span style={{ fontSize: 18 }}>→</span>
                </>
              )}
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
  errorText: {
    color: '#ff4444',
    fontSize: 14,
    marginTop: 8,
    fontWeight: 500,
    fontStyle: 'italic'
  },
  spinner: {
    width: 16,
    height: 16,
    border: '2px solid #ffffff40',
    borderTop: '2px solid #ffffff',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite'
  }
};

export default Email;
