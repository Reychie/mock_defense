// Enhanced popup logic with real-time monitoring table view
(function(){
  const monitor = document.getElementById('monitor');
  const monitorMeta = document.getElementById('monitorMeta');
  const participantList = document.getElementById('participantList');
  const attendanceTable = document.getElementById('attendanceTable');
  const attendanceTableBody = document.getElementById('attendanceTableBody');
  const toggleExtensionBtn = document.getElementById('toggleExtension');
  const showRealtimeBtn = document.getElementById('showRealtime');
  const refreshMonitor = document.getElementById('refreshMonitor');
  const exportData = document.getElementById('exportData');
  const toggleView = document.getElementById('toggleView');
  
  let currentView = 'table'; // 'table' or 'list'
  let attendanceData = new Map();
  let isMonitoring = false;

  // Enhanced render function with table view
  function renderSnapshot(snap){
    if (!snap || !snap.participants) {
      monitor.style.display = 'none';
      return;
    }
    monitor.style.display = 'block';
    
    // Update metadata
    const now = new Date();
    const updatedTime = snap.updatedAt ? new Date(snap.updatedAt).toLocaleTimeString() : now.toLocaleTimeString();
    monitorMeta.textContent = `Meet: ${snap.meetCode || '-'} | Updated: ${updatedTime} | Count: ${snap.participantCount || 0}`;
    
    // Update attendance data
    updateAttendanceData(snap.participants || []);
    
    // Render based on current view
    if (currentView === 'table') {
      renderTableView();
    } else {
      renderListView();
    }
  }

  // Update attendance data with complete structure matching instructor dashboard
  function updateAttendanceData(participants) {
    const now = new Date();
    const currentDate = now.toISOString().split('T')[0];
    
    participants.forEach(p => {
      const key = p.name || 'Unknown';
      const existing = attendanceData.get(key);
      
      if (existing) {
        // Update existing participant
        existing.duration = formatDuration(p.attendedDuration || 0);
        existing.lastUpdate = now;
        existing.status = determineAttendanceStatus(p);
        existing.attendedDuration = p.attendedDuration || 0;
        attendanceData.set(key, existing);
      } else {
        // Add new participant with complete structure
        attendanceData.set(key, {
          group: 'IT ELECTIVE',
          date: currentDate,
          codelink: generateCodeLink(key),
          studentId: generateStudentId(key),
          name: key,
          timeIn: p.joinTime ? new Date(p.joinTime).toLocaleTimeString() : '09:00 AM',
          timeOut: '10:30 AM',
          duration: formatDuration(p.attendedDuration || 0),
          log: determineAttendanceStatus(p),
          status: 'present',
          lastUpdate: now,
          isNew: true,
          joinTime: p.joinTime || now.toISOString(),
          attendedDuration: p.attendedDuration || 0
        });
      }
    });
    
    // Mark participants who left (not in current participants list)
    const currentNames = new Set(participants.map(p => p.name || 'Unknown'));
    attendanceData.forEach((data, name) => {
      if (!currentNames.has(name) && data.status !== 'left') {
        data.status = 'left';
        data.log = 'Absent';
        data.timeOut = new Date().toLocaleTimeString();
        data.lastUpdate = new Date();
      }
    });
  }

  // Generate a simple student ID for display
  function generateStudentId(name) {
    const hash = name.split('').reduce((a, b) => {
      a = ((a << 5) - a) + b.charCodeAt(0);
      return a & a;
    }, 0);
    return `2025-${Math.abs(hash).toString().padStart(3, '0')}`;
  }

  // Format duration from seconds to HH:MM:SS
  function formatDuration(seconds) {
    if (typeof seconds !== 'number') return '00:00:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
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

  // Get status color for styling
  function getStatusColor(status) {
    if (status === 'Present') return '#2ecc40';
    if (status === 'Absent') return '#ff4136';
    if (status === 'Late') return '#ffb700';
    return '#888';
  }

  // Render table view matching the instructor dashboard design
  function renderTableView() {
    attendanceTable.style.display = 'block';
    participantList.style.display = 'none';
    
    attendanceTableBody.innerHTML = '';
    
    const sortedData = Array.from(attendanceData.values()).sort((a, b) => {
      // Sort by status: present first, then late, then absent
      const statusOrder = { 'Present': 0, 'Late': 1, 'Absent': 2 };
      return statusOrder[a.log] - statusOrder[b.log];
    });
    
    sortedData.forEach((data, index) => {
      const row = document.createElement('tr');
      
      // Alternating row colors like in the image
      if (index % 2 === 0) {
        row.style.backgroundColor = 'white';
      } else {
        row.style.backgroundColor = '#f9f9f9';
      }
      
      row.style.borderBottom = '1px solid #e0e0e0';
      
      row.innerHTML = `
        <td style="padding: 6px 4px; font-size: 9px; color: #333; font-weight: 600;">${data.group || 'IT ELECTIVE'}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333;">${data.date || new Date().toISOString().split('T')[0]}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333; font-family: monospace;">${data.codelink || generateCodeLink(data.name)}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333; font-family: monospace;">${data.studentId || generateStudentId(data.name)}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333; font-weight: 500;">${data.name}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333;">${data.timeIn || '09:00 AM'}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333;">${data.timeOut || '10:30 AM'}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: #333; font-family: monospace;">${data.duration}</td>
        <td style="padding: 6px 4px; font-size: 9px; color: ${getStatusColor(data.log)}; font-weight: 700;">${data.log}</td>
      `;
      
      // Add animation for new participants
      if (data.isNew) {
        row.style.animation = 'pulse 2s ease-in-out';
        setTimeout(() => {
          row.style.animation = '';
          data.isNew = false;
        }, 2000);
      }
      
      attendanceTableBody.appendChild(row);
    });
  }

  // Generate group codes similar to the image (iro-xroa-zoc format)
  function generateGroupCode(name) {
    const codes = [
      'iro-xroa-zoc', 'itf-wayw-awc', 'tru-zzvk-tne', 'pnb-avog-ybj', 
      'igc-fjsp-fjs', 'efp-nnwy-xyd', 'abc-defg-hij', 'xyz-1234-567'
    ];
    
    // Use name hash to consistently assign group codes
    const hash = name.split('').reduce((a, b) => {
      a = ((a << 5) - a) + b.charCodeAt(0);
      return a & a;
    }, 0);
    
    return codes[Math.abs(hash) % codes.length];
  }

  // Render simple list view
  function renderListView() {
    attendanceTable.style.display = 'none';
    participantList.style.display = 'block';
    
    participantList.innerHTML = '';
    Array.from(attendanceData.values()).forEach(data => {
      const li = document.createElement('li');
      li.style.margin = '4px 0';
      li.style.fontSize = '11px';
      li.style.padding = '4px';
      li.style.background = 'rgba(255,255,255,0.05)';
      li.style.borderRadius = '4px';
      li.innerHTML = `
        <strong>${data.name}</strong> 
        <span style="color: #28a745;">(${data.duration})</span> 
        <span style="color: #ffc107;">${data.log}</span>
      `;
      participantList.appendChild(li);
    });
  }

  function updateToggleButton(enabled){
    toggleExtensionBtn.textContent = enabled ? '🟢 Disable Extension' : '🔴 Enable Extension';
    toggleExtensionBtn.style.opacity = enabled ? 1 : 0.9;
  }

  // Export attendance data as CSV
  function exportAttendanceData() {
    const data = Array.from(attendanceData.values());
    if (data.length === 0) {
      alert('No attendance data to export');
      return;
    }
    
    const csvContent = [
      'GROUP,DATE,CODELINK,STUDENT_ID,STUDENT_NAME,TIME_IN,TIME_OUT,DURATION,LOG',
      ...data.map(row => 
        `${row.group || 'IT ELECTIVE'},${row.date || new Date().toISOString().split('T')[0]},${row.codelink || generateCodeLink(row.name)},${row.studentId || generateStudentId(row.name)},"${row.name}",${row.timeIn || '09:00 AM'},${row.timeOut || '10:30 AM'},${row.duration},${row.log}`
      )
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Auto-refresh mechanism
  function startAutoRefresh() {
    if (isMonitoring) return;
    isMonitoring = true;
    
    const refreshInterval = setInterval(() => {
      try {
        chrome.storage.local.get(['realtimeMonitoring'], (res) => {
          if (res && res.realtimeMonitoring) {
            renderSnapshot(res.realtimeMonitoring);
          }
        });
      } catch(e) {}
    }, 2000); // Refresh every 2 seconds
    
    // Store interval ID for cleanup
    window.refreshInterval = refreshInterval;
  }

  function stopAutoRefresh() {
    if (window.refreshInterval) {
      clearInterval(window.refreshInterval);
      window.refreshInterval = null;
    }
    isMonitoring = false;
  }

  // Initialize toggle state
  try {
    chrome.storage.local.get(['extEnabled'], (res) => {
      const enabled = res.extEnabled !== false; // default true
      updateToggleButton(enabled);
    });
  } catch(e) {}

  // Event handlers
  toggleExtensionBtn.addEventListener('click', () => {
    try {
      chrome.storage.local.get(['extEnabled'], (res) => {
        const current = res.extEnabled !== false;
        const next = !current;
        chrome.storage.local.set({ extEnabled: next }, () => updateToggleButton(next));
      });
    } catch(e) {}
  });

  // Show realtime monitor on demand
  showRealtimeBtn.addEventListener('click', () => {
    try {
      chrome.storage.local.get(['realtimeMonitoring'], (res) => {
        renderSnapshot(res && res.realtimeMonitoring);
        monitor.style.display = 'block';
        startAutoRefresh();
      });
    } catch(e) { 
      monitor.style.display = 'block';
      startAutoRefresh();
    }
  });

  // Refresh monitor button
  refreshMonitor.addEventListener('click', () => {
    try {
      chrome.storage.local.get(['realtimeMonitoring'], (res) => {
        renderSnapshot(res && res.realtimeMonitoring);
      });
    } catch(e) {}
  });

  // Export data button
  exportData.addEventListener('click', exportAttendanceData);

  // Toggle view button
  toggleView.addEventListener('click', () => {
    currentView = currentView === 'table' ? 'list' : 'table';
    toggleView.textContent = currentView === 'table' ? '📋 Table' : '📝 List';
    
    if (currentView === 'table') {
      renderTableView();
    } else {
      renderListView();
    }
  });

  // Initial load
  try {
    chrome.storage.local.get(['realtimeMonitoring'], (res) => {
      renderSnapshot(res && res.realtimeMonitoring);
    });
  } catch(e) {}

  // Live updates with enhanced monitoring
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.realtimeMonitoring) {
        renderSnapshot(changes.realtimeMonitoring.newValue);
        if (monitor.style.display !== 'none') {
          startAutoRefresh();
        }
      }
    });
  } catch(e) {}

  // Cleanup on popup close
  window.addEventListener('beforeunload', () => {
    stopAutoRefresh();
  });
})();


