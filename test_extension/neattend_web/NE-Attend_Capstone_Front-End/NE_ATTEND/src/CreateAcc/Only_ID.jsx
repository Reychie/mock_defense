import React, { useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const Only_ID = () => {
  const navigate = useNavigate();
  const [userId, setUserId] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const abortControllerRef = useRef(null);

  const handleBack = () => {
    navigate(-1);
  };

  // Fast input validation function with early returns
  const validateUserId = useCallback((input) => {
    const trimmed = input.trim();
    
    // Early returns for better performance
    if (!trimmed) return 'Please enter your User ID.';
    if (trimmed.length < 3) return 'User ID must be at least 3 characters long.';
    if (trimmed.length > 50) return 'User ID must be less than 50 characters.';
    
    // Use more efficient regex
    if (!/^[\w-]+$/.test(trimmed)) {
      return 'User ID can only contain letters, numbers, hyphens, and underscores.';
    }
    
    return null;
  }, []);

  // Fast API call with shorter timeout for User ID validation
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
        // Add performance optimizations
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

  // Ultra-fast User ID validation with immediate code sending
  const handleNext = useCallback(async (e) => {
    e.preventDefault();
    
    // Prevent multiple submissions
    if (isLoading) return;
    
    setError('');
    setIsLoading(true);

    try {
      const trimmed = userId.trim();
      const validationError = validateUserId(trimmed);
      
      if (validationError) {
        setError(validationError);
        setIsLoading(false);
        return;
      }

      // Get email from localStorage first
      const email = localStorage.getItem('ca_email');
      if (!email) {
        setError('Email not found. Please go back and enter your email.');
        setIsLoading(false);
        return;
      }

      // STEP 1: Fast User ID validation with retry mechanism
      console.log('Validating User ID...');
      let userIdData;
      let retryCount = 0;
      const maxRetries = 2;
      
      while (retryCount <= maxRetries) {
        try {
          const userIdResponse = await makeFastApiCall('http://127.0.0.1:8000/api/auth/check-user-id', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Accept': 'application/json'
            },
            body: JSON.stringify({ userId: trimmed })
          }, 3000); // Even shorter timeout - 3 seconds

          if (!userIdResponse.ok) {
            throw new Error(`Server error: ${userIdResponse.status}`);
          }

          userIdData = await userIdResponse.json();
          if (!userIdData.success) {
            throw new Error(userIdData.error || 'User ID validation failed');
          }
          
          // Success - break out of retry loop
          break;
          
        } catch (retryError) {
          retryCount++;
          if (retryCount > maxRetries) {
            throw retryError; // Re-throw if max retries exceeded
          }
          console.log(`Retry ${retryCount}/${maxRetries} for User ID validation...`);
          // Small delay before retry
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }

      if (userIdData.exists) {
        setError('This User ID already exists. Please login instead.');
        setIsLoading(false);
        return;
      }

      // STEP 2: Save User ID immediately
      try {
        localStorage.setItem('ca_userId', trimmed);
      } catch (storageError) {
        console.warn('Failed to save User ID to localStorage:', storageError);
      }

      // STEP 3: Send verification code IMMEDIATELY (parallel with navigation)
      console.log('Sending verification code immediately...');
      const codePromise = fetch('http://127.0.0.1:8000/api/auth/send-code', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ email }),
        keepalive: true // Keep connection alive for background request
      }).then(response => {
        if (response.ok) {
          console.log('✅ Verification code sent successfully to:', email);
          return response.json();
        } else {
          throw new Error('Failed to send verification code');
        }
      }).catch(error => {
        console.warn('⚠️ Verification code sending failed:', error);
        // Don't throw - let user continue to next step
        return { success: false, error: error.message };
      });

      // STEP 4: Navigate immediately (don't wait for code sending)
      console.log('User ID validated successfully, navigating...');
      navigate('/onlyid/concode');

      // STEP 5: Handle code sending result in background
      codePromise.then(result => {
        if (result.success) {
          console.log('✅ Verification code delivered to:', email);
        } else {
          console.warn('⚠️ Verification code delivery failed:', result.error);
        }
      });
      
    } catch (err) {
      console.error('Error in handleNext:', err);
      setError(err.message || 'An unexpected error occurred. Please try again.');
      setIsLoading(false);
    }
  }, [userId, isLoading, validateUserId, makeFastApiCall, navigate]);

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
          {/* User ID Input */}
          <div style={styles.fieldGroup}>
            <label style={styles.label}>User ID</label>
            <input
              type="text"
              value={userId}
              placeholder="Enter your User ID"
              onChange={(e) => {
                setUserId(e.target.value);
                setError(''); // Clear error on input change
              }}
              style={{
                ...styles.input,
                border: error ? '2px solid #ff4444' : 'none',
                opacity: isLoading ? 0.7 : 1
              }}
              disabled={isLoading}
              required
            />
            {error && (
              <div style={styles.errorText}>
                {error}
              </div>
            )}
          </div>

          <div style={styles.actionsRow}>
            <button 
              type="submit" 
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

export default Only_ID;
