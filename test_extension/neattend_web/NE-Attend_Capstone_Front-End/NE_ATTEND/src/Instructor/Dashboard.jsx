import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useNavigate, useLocation } from 'react-router-dom';
import logo from '../assets/Logologin.png';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { logout } from '../utils/auth';

const navItems = [
  { icon: 'bi-speedometer2', label: 'DASHBOARD', path: '/instructor-dashboard' },
  { icon: 'bi-clock-history', label: 'HISTORY', path: '/history' },
  { icon: 'bi-journal-text', label: 'NOTES', path: '/Note2' },
  { icon: 'bi-people-fill', label: 'GROUP', path: '/Group2' },
  { icon: 'bi-box-arrow-right', label: 'LOGOUT', path: '/logout' },
];

// Removed hardcoded meetingData to prevent data redundancy

const notificationItems = [
  'New student joined IT Elective class',
  'Attendance report generated',
  'Class schedule updated',
  'Meeting started in Room 301'
];

const Dashboard2 = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [showDropdown, setShowDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [liveRows, setLiveRows] = useState([]);
  const [historicalRows, setHistoricalRows] = useState([]);
  const [allRows, setAllRows] = useState([]); // Combined and deduplicated rows

  // Function to deduplicate and combine rows
  const combineAndDeduplicateRows = (live, historical) => {
    const combined = [...live, ...historical];
    const uniqueRows = [];
    const seen = new Set();

    combined.forEach(row => {
      // Create a unique key based on name and group
      const key = `${row.name}-${row.group}`;
      
      if (!seen.has(key)) {
        seen.add(key);
        uniqueRows.push(row);
      } else {
        // If duplicate found, prioritize live data over historical
        const existingIndex = uniqueRows.findIndex(r => `${r.name}-${r.group}` === key);
        if (existingIndex !== -1 && row.isLive && !uniqueRows[existingIndex].isLive) {
          uniqueRows[existingIndex] = row;
        }
      }
    });

    return uniqueRows;
  };

  // Update allRows whenever liveRows or historicalRows change
  useEffect(() => {
    const combined = combineAndDeduplicateRows(liveRows, historicalRows);
    setAllRows(combined);
  }, [liveRows, historicalRows]);

  // Load historical data on component mount
  useEffect(() => {
    const loadHistoricalData = async () => {
      try {
        // Load only recent attendance data to avoid redundancy
        const recentRes = await fetch('http://127.0.0.1:8000/api/attendance/recent?limit=50');
        const recent = await recentRes.json().catch(() => ({ success: false, data: [] }));

        const rows = [];

        if (recent.success && Array.isArray(recent.data)) {
          // Group by session to avoid duplicate entries
          const sessionGroups = new Map();
          
          recent.data.forEach(r => {
            const sessionKey = r.sessionId || 'unknown';
            if (!sessionGroups.has(sessionKey)) {
              sessionGroups.set(sessionKey, {
                group: r.meetCode || 'Session',
                participants: []
              });
            }
            
            sessionGroups.get(sessionKey).participants.push({
              name: r.fullName && r.fullName.trim() ? r.fullName : 'Unknown',
              duration: new Date((r.duration || 0) * 1000).toISOString().substring(11, 19),
              log: r.status || 'Present',
              sessionId: r.sessionId
            });
          });

          // Convert grouped data to rows
          sessionGroups.forEach((sessionData, sessionKey) => {
            sessionData.participants.forEach(participant => {
              rows.push({
                ...participant,
                group: sessionData.group
              });
            });
          });
        }

        setHistoricalRows(rows);
      } catch (error) {
        console.error('Error loading historical data:', error);
      }
    };

    loadHistoricalData();
  }, []);

  useEffect(() => {
    const socket = io('http://127.0.0.1:8000', {
      transports: ['websocket', 'polling'],
      timeout: 20000,
      forceNew: true
    });
    
    socket.on('connect', () => {
      console.log('✅ Connected to realtime server:', socket.id);
    });
    
    socket.on('connect_error', (error) => {
      console.error('❌ Socket connection error:', error);
    });
    
    socket.on('attendance:update', (payload) => {
      console.log('📡 Received realtime update:', payload);
      
      if (payload.type === 'participant_change') {
        // Handle immediate join/leave events
        const { eventType, participant, currentParticipants } = payload;
        
        if (eventType === 'join') {
          console.log(`👋 Student joined: ${participant.name}`);
          // Add new participant to live rows
          setLiveRows(prevRows => {
            const newRow = {
              group: 'LIVE',
              name: participant.name || 'Unknown',
              duration: '00:00:01',
              log: 'Just Joined',
              isLive: true,
              isNew: true, // Mark as newly joined
              joinTime: new Date().toISOString() // Add timestamp for better tracking
            };
            // Remove any existing entry for this participant and add new one
            const filteredRows = prevRows.filter(row => 
              !(row.name === participant.name && row.isLive)
            );
            return [newRow, ...filteredRows];
          });
        } else if (eventType === 'leave') {
          console.log(`👋 Student left: ${participant.name}`);
          // Update the participant's status to show they left
          setLiveRows(prevRows => 
            prevRows.map(row => 
              row.name === participant.name && row.isLive
                ? { ...row, log: 'Left Meeting', isLeft: true }
                : row
            )
          );
        }
        
        // Update with current participants list
        if (currentParticipants && currentParticipants.length > 0) {
          const rows = currentParticipants.map((p) => {
            const seconds = typeof p.attendedDuration === 'number' ? p.attendedDuration : 0;
            const formatted = new Date((seconds || 0) * 1000).toISOString().substring(11, 19);
            const status = determineAttendanceStatus(p);
            return {
              group: 'IT ELECTIVE',
              name: p.name || 'Unknown',
              duration: formatted,
              log: status,
              isLive: true,
              joinTime: p.joinTime || new Date().toISOString(),
              attendedDuration: seconds
            };
          });
          setLiveRows(rows);
        }
        
      } else if (payload.type === 'attendance_progress') {
        // Handle progress updates during meeting
        const participants = payload.participants || [];
        setLiveRows(prevRows => {
          // Create a map of current participants for efficient lookup
          const currentParticipants = new Map();
          participants.forEach(p => {
            const seconds = typeof p.attendedDuration === 'number' ? p.attendedDuration : 0;
            const formatted = new Date((seconds || 0) * 1000).toISOString().substring(11, 19);
            const status = determineAttendanceStatus(p);
            currentParticipants.set(p.name || 'Unknown', {
              group: 'IT ELECTIVE',
              name: p.name || 'Unknown',
              duration: formatted,
              log: status,
              isLive: true,
              joinTime: p.joinTime || new Date().toISOString(),
              attendedDuration: seconds
            });
          });

          // Update existing rows or add new ones
          const updatedRows = prevRows.map(row => {
            if (row.isLive && currentParticipants.has(row.name)) {
              return currentParticipants.get(row.name);
            }
            return row;
          });

          // Add any new participants not in existing rows
          const existingNames = new Set(prevRows.filter(r => r.isLive).map(r => r.name));
          participants.forEach(p => {
            if (!existingNames.has(p.name || 'Unknown')) {
              const seconds = typeof p.attendedDuration === 'number' ? p.attendedDuration : 0;
              const formatted = new Date((seconds || 0) * 1000).toISOString().substring(11, 19);
              updatedRows.push({
                group: 'LIVE',
                name: p.name || 'Unknown',
                duration: formatted,
                log: 'Present',
                isLive: true
              });
            }
          });

          return updatedRows;
        });
      } else if (payload.type === 'attendance_saved') {
        // Handle final save updates
        const attendance = payload.attendance || [];
        const rows = attendance.map((a) => {
          const seconds = typeof a.duration === 'number' ? a.duration : 0;
          const formatted = new Date((seconds || 0) * 1000).toISOString().substring(11, 19);
          return {
            group: 'LIVE',
            name: a.userName || 'Unknown',
            duration: formatted,
            log: a.status || 'Present',
            isLive: true
          };
        });
        setLiveRows(rows);
      }
    });
    
    socket.on('disconnect', () => {
      console.log('🔌 Disconnected from realtime server');
    });
    
    return () => {
      console.log('🧹 Cleaning up socket connection');
      socket.disconnect();
    };
  }, []);

  // Helper function to calculate duration
  const calculateDuration = (startTime, endTime) => {
    const start = new Date(`2000-01-01 ${startTime}`);
    const end = new Date(`2000-01-01 ${endTime}`);
    const diff = end - start;
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleNavigation = (path) => {
    if (path === '/logout') {
      logout(navigate);
    } else {
      navigate(path);
    }
  };

  const dropdownItemStyle = {
    padding: '10px 16px',
    cursor: 'pointer',
    fontSize: 15,
    color: '#23225c',
    fontWeight: 500,
    borderBottom: '1px solid #eee',
    background: '#fff',
  };

  return (
    <div style={{ display: 'flex', width: '100vw', height: '100vh', background: '#f4f6fb', fontFamily: 'Segoe UI, sans-serif' }}>
      <style>
        {`
          @keyframes pulse {
            0% { transform: scale(1); }
            50% { transform: scale(1.02); }
            100% { transform: scale(1); }
          }
        `}
      </style>
      {/* Sidebar */}
      <aside style={{ width: 290, background: '#201B51', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 0', boxShadow: '2px 0 16px rgba(44,44,84,0.08)', height: '100vh' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 60 }}>
          <img src={logo} alt="Logo" style={{ width: 300, height: 200, objectFit: 'contain', borderRadius: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.10)' }} />
        </div>
        <nav style={{ width: '100%' }}>
          {navItems.map((item, idx) => (
            <SidebarItem
              key={item.label}
              icon={item.icon}
              label={item.label}
              path={item.path}
              isActive={location.pathname === item.path}
              isLast={idx === navItems.length - 1}
              onClick={() => handleNavigation(item.path)}
            />
          ))}
        </nav>
      </aside>

      {/* Main */}
      <main style={{ flex: 1, padding: '48px 60px', overflowY: 'auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 36 }}>
          <h2 style={{ margin: 0, fontWeight: 800, fontSize: 36, color: '#23225c' }}>DASHBOARD</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative' }}>
            <div style={{ position: 'relative' }}>
              <i 
                className="bi bi-bell-fill" 
                style={{ fontSize: 22, color: '#23225c', cursor: 'pointer' }} 
                onClick={() => setShowNotifications(!showNotifications)}
              />
              {showNotifications && (
                <div style={{ 
                  position: 'absolute', 
                  right: 0, 
                  top: '130%', 
                  background: '#fff',
                  border: '1px solid #ccc',
                  borderRadius: 10,
                  boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
                  zIndex: 100,
                  minWidth: 250 
                }}>
                  {notificationItems.map((note, idx) => (
                    <div 
                      key={idx} 
                      style={{ 
                        padding: '10px 16px', 
                        fontSize: 14, 
                        color: '#23225c', 
                        borderBottom: '1px solid #eee' 
                      }}
                    >
                      {note}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <img 
              src="https://i.abcnewsfe.com/a/0a1c6627-6fdd-4cc3-8edf-d80790509c5a/emoji-1-abc-221220_1671573538915_hpEmbed_1x1.jpg" 
              alt="Profile" 
              style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} 
            />
            <div 
              onClick={() => setShowDropdown(!showDropdown)} 
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 10, 
                padding: '8px 16px', 
                border: '1px solid #ccc', 
                borderRadius: 20, 
                background: 'black', 
                cursor: 'pointer', 
                fontWeight: 700, 
                fontSize: 16, 
                minWidth: 100, 
                color: '#fff' 
              }}
            >
              Instructor Name <i className="bi bi-caret-down-fill" />
            </div>
            {showDropdown && (
              <div style={{ 
                position: 'absolute', 
                top: '100%', 
                right: 0, 
                background: '#fff',
                border: '1px solid #ccc',
                borderRadius: 10,
                boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
                zIndex: 99,
                minWidth: 180 
              }}>
                <div onClick={() => navigate('/I_Profile')} style={dropdownItemStyle}>View Profile</div>
                <div onClick={() => alert('Settings')} style={dropdownItemStyle}>Settings</div>
              </div>
            )}
          </div>
        </div>

        {/* Grid */}
        <div style={{ display: 'flex', gap: 40, marginBottom: 40 }}>
          {/* Table */}
          <div style={{ flex: 2, background: '#fff', borderRadius: 16, boxShadow: '0 4px 16px rgba(0,0,0,0.06)', padding: 36 }}>
            <h3 style={{ fontWeight: 800, fontSize: 26, marginBottom: 20, color: '#23225c' }}>REAL-TIME MEETING STATUS</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 17 }}>
              <thead>
                <tr style={{ background: '#EFEFFB', textAlign: 'left', borderBottom: '2px solid #ddd' }}>
                  <th style={thStyle}>GROUP</th>
                  <th style={thStyle}>DATE</th>
                  <th style={thStyle}>CODELINK</th>
                  <th style={thStyle}>STUDENT ID</th>
                  <th style={thStyle}>STUDENT NAME</th>
                  <th style={thStyle}>TIME IN</th>
                  <th style={thStyle}>TIME OUT</th>
                  <th style={thStyle}>DURATION</th>
                  <th style={thStyle}>LOG</th>
                </tr>
              </thead>
              <tbody>
                {allRows.map((row, idx) => (
                  <tr key={idx} style={{ 
                    borderBottom: '1px solid #e0e0e0', 
                    background: row.isLive ? 
                      (row.isNew ? '#fff3cd' : row.isLeft ? '#f8d7da' : '#e8f5e8') : 
                      (idx % 2 === 0 ? '#f9f9f9' : '#fff'),
                    borderLeft: row.isLive ? 
                      (row.isNew ? '4px solid #ffc107' : row.isLeft ? '4px solid #dc3545' : '4px solid #2ecc40') : 
                      'none',
                    animation: row.isNew ? 'pulse 2s ease-in-out' : 'none'
                  }}>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        (row.isNew ? '🟡 JOINING' : row.isLeft ? '🔴 LEFT' : '🔴 LIVE') : 
                        row.group || 'IT ELECTIVE'}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        new Date().toISOString().split('T')[0] : 
                        row.date || new Date().toISOString().split('T')[0]}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        generateCodeLink(row.name) : 
                        row.codelink || generateCodeLink(row.name)}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        generateStudentId(row.name) : 
                        row.studentId || generateStudentId(row.name)}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        (row.isNew ? `🆕 ${row.name}` : row.isLeft ? `👋 ${row.name}` : `👤 ${row.name}`) : 
                        row.name}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        (row.joinTime ? new Date(row.joinTime).toLocaleTimeString() : '09:00 AM') : 
                        row.timeIn || '09:00 AM'}
                    </td>
                    <td style={tdStyle}>
                      {row.isLive ? 
                        (row.isLeft ? new Date().toLocaleTimeString() : '10:30 AM') : 
                        row.timeOut || '10:30 AM'}
                    </td>
                    <td style={tdStyle}>{row.duration}</td>
                    <td style={{ 
                      ...tdStyle, 
                      color: row.isLeft ? '#dc3545' : statusColor(row.log), 
                      fontWeight: 700 
                    }}>
                      {row.isLive ? 
                        (row.isNew ? '🆕 Just Joined' : row.isLeft ? '👋 Left Meeting' : '🟢 Present') : 
                        row.log}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Policy */}
          <div style={{ flex: 1, background: '#fff', borderRadius: 16, boxShadow: '0 4px 16px rgba(0,0,0,0.06)', padding: 36 }}>
            <h3 style={{ fontWeight: 800, fontSize: 26, marginBottom: 20, color: '#23225c' }}>POLICY</h3>
            <ul style={{ paddingLeft: 22, fontSize: 18, marginBottom: 20, color: '#23225c' }}>
              <li>3 Lates = 1 Absent</li>
              <li>3 Consecutive Absent = D/F</li>
            </ul>
            <div style={{ fontStyle: 'italic', color: '#444', fontSize: 16 }}>
              Student must follow the rules. Participation will reflect their performance.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

const SidebarItem = ({ icon, label, isActive, isLast, onClick }) => {
  const [hover, setHover] = useState(false);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        padding: '18px 38px',
        cursor: 'pointer',
        fontWeight: 600,
        fontSize: 20,
        background: isActive ? '#35348a' : hover ? '#35348a' : 'transparent',
        marginBottom: isLast ? 0 : 12,
        borderTopLeftRadius: 30,
        borderBottomLeftRadius: 30,
        transition: 'background 0.2s',
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
    >
      <i className={`bi ${icon}`} style={{ fontSize: 26, color: '#fff', marginRight: 22 }}></i>
      <span style={{ fontStyle: 'italic', color: '#fff' }}>{label}</span>
    </div>
  );
};

const thStyle = {
  padding: '16px 20px',
  fontWeight: 800,
  fontSize: 18,
  background: '#EFEFFB',
  color: '#23225c',
  borderBottom: '2px solid #ddd',
};

const tdStyle = {
  padding: '16px 20px',
  fontWeight: 600,
  color: '#333',
  fontSize: 17,
};

function statusColor(status) {
  if (status === 'Present') return '#2ecc40';
  if (status === 'Absent') return '#ff4136';
  if (status === 'Late') return '#ffb700';
  return '#888';
}

// Determine attendance status based on participant data
function determineAttendanceStatus(participant) {
  const attendedDuration = participant.attendedDuration || 0;
  const joinTime = participant.joinTime ? new Date(participant.joinTime) : new Date();
  const meetingStartTime = new Date(); // Assume meeting started now for simplicity
  
  // Calculate if participant joined late (more than 15 minutes after meeting start)
  const lateThreshold = 15 * 60; // 15 minutes in seconds
  const isLate = attendedDuration < lateThreshold && 
                 (meetingStartTime - joinTime) > (lateThreshold * 1000);
  
  // Determine status based on duration and timing
  if (attendedDuration < 60) {
    return 'Absent'; // Less than 1 minute
  } else if (isLate) {
    return 'Late'; // Joined late
  } else {
    return 'Present'; // Present and on time
  }
}

// Generate student ID based on name
function generateStudentId(name) {
  const hash = name.split('').reduce((a, b) => {
    a = ((a << 5) - a) + b.charCodeAt(0);
    return a & a;
  }, 0);
  return `2025-${Math.abs(hash).toString().padStart(3, '0')}`;
}

// Generate code link based on name
function generateCodeLink(name) {
  const codes = [
    'abc-defg-hij', 'xyz-1234-567', 'mno-pqr-stu', 'vwx-yza-bcd',
    'efg-hij-klm', 'nop-qrs-tuv', 'wxy-zab-cde', 'fgh-ijk-lmn'
  ];
  
  const hash = name.split('').reduce((a, b) => {
    a = ((a << 5) - a) + b.charCodeAt(0);
    return a & a;
  }, 0);
  
  return codes[Math.abs(hash) % codes.length];
}

export default Dashboard2;
