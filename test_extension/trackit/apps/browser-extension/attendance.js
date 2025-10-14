let meetActionButtons;
let participantsList = new Map();
let attendanceData = new Map();
let previousParticipants = new Map(); // Track previous state for join/leave detection
let participantsButtonIndex = 1;
let startTime;
let meetDuration = 1;
let currTime;
let lastBroadcastAt = 0;
let triedOpenPanel = false;
let currentUser = null;
let groupValidation = null;
let tracking = null; // single interval handle for tracker
let extEnabledCache = true; // last known toggle state
let finalizedOnce = false; // prevent multiple finalization runs
let dashboardOpenedOnce = false; // prevent multiple dashboard opens


// Robust participant scraper to tolerate Meet DOM changes
function collectParticipantsInto(mapRef) {
    mapRef.clear();

    // Primary: role-based list items (more stable than class names)
    const listItems = document.querySelectorAll('[role="listitem"], div[aria-label][role="button"]');
    let found = 0;
    listItems.forEach(item => {
        try {
            const img = item.querySelector('img');
            // Try multiple likely name sources inside a participant row
            let nameEl = item.querySelector('.zWGUib, [data-name], [data-profile-name], [aria-label]');
            if (!nameEl) nameEl = item.querySelector('span[dir]:not(:empty)');
            if (!nameEl) nameEl = item.querySelector('div[role="button"][aria-label]');
            const avatarUrl = img && img.src ? img.src : undefined;
            let name = '';
            if (nameEl) {
                name = nameEl.textContent && nameEl.textContent.trim() ? nameEl.textContent.trim() : (nameEl.getAttribute('data-name') || nameEl.getAttribute('data-profile-name') || nameEl.getAttribute('aria-label') || '').trim();
            } else if (item.getAttribute('aria-label')) {
                name = item.getAttribute('aria-label').trim();
            }
            // Fallbacks from image attributes
            if (!name && img) {
                name = (img.getAttribute('alt') || img.getAttribute('aria-label') || '').trim();
            }
            // Last resort: look for any element with aria-label under item
            if (!name) {
                const anyLabel = item.querySelector('[aria-label]');
                if (anyLabel) name = anyLabel.getAttribute('aria-label').trim();
            }
            if (avatarUrl && name) {
                mapRef.set(avatarUrl, name.toUpperCase());
                found += 1;
            }
        } catch (e) {}
    });

    // Fallback: original class-based approach if nothing found
    if (found === 0) {
        // Fallback to legacy classes
        const currentParticipants = document.getElementsByClassName('KjWwNd');
        const currentParticipantsName = document.getElementsByClassName('zWGUib');
        for (let i = 0; i < currentParticipants.length; i++) {
            const avatar = currentParticipants[i];
            const nameEl = currentParticipantsName[i];
            if (avatar && nameEl) {
                mapRef.set(avatar.src, (nameEl.innerText || nameEl.textContent || '').toUpperCase());
                found += 1;
            }
        }
    }

    if (found === 0) {
        // Only warn if we're actually in a meeting and should have participants
        // Check if we're on a Google Meet page and if the meeting has started
        const isInMeeting = window.location.hostname === 'meet.google.com' && 
                           (document.querySelector('[data-is-muted]') || 
                            document.querySelector('[aria-label*="Turn off microphone"]') ||
                            document.querySelector('[aria-label*="Turn on microphone"]'));
        
        if (isInMeeting) {
            console.warn('Trackit: No participants found. Meet DOM may have changed.');
        }
    }
}

// Try to open the participants panel so the list exists in DOM
function openParticipantsPanelIfClosed() {
    try {
        // New Meet UIs vary; try a few likely buttons
        const candidates = [
            'button[aria-label*="People"]',
            'button[aria-label*="Show everyone"]',
            'button[aria-label*="Participants"]',
            'div[role="button"][aria-label*="People"]',
        ];
        if (!triedOpenPanel) {
            for (const sel of candidates) {
                const btn = document.querySelector(sel);
                if (btn) { btn.click(); triedOpenPanel = true; break; }
            }
        }
    } catch (e) {}
}

// Validate user access to the meeting (disabled)
async function validateUserAccess() { return true; }

// Record when user accesses the session
async function recordSessionAccess(groupId, userId) {
    try {
        console.log('📝 Recording session access for user:', userId, 'group:', groupId);
        
        const response = await fetch(`http://127.0.0.1:8000/api/groups/${groupId}/session-access`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ userId })
        });

        const result = await response.json();
        if (result.success) {
            console.log('✅ Session access recorded:', result.data);
        } else {
            console.warn('⚠️ Failed to record session access:', result.message);
        }
    } catch (error) {
        console.error('❌ Error recording session access:', error);
    }
}

// Get current user ID (mock implementation)
function getCurrentUserId() {
    // In a real app, this would get the user ID from authentication
    // For now, we'll use a mock user ID or get it from storage
    return localStorage.getItem('neattend_user_id') || '507f1f77bcf86cd799439012';
}

// Show access denied message and attempt to leave meeting
function showAccessDeniedMessage(message) {
    // Create a modal to show access denied
    const modal = document.createElement('div');
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.8);
        z-index: 10000;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: Arial, sans-serif;
    `;

    const content = document.createElement('div');
    content.style.cssText = `
        background: white;
        padding: 40px;
        border-radius: 12px;
        text-align: center;
        max-width: 400px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    `;

    content.innerHTML = `
        <div style="color: #dc3545; font-size: 48px; margin-bottom: 20px;">🚫</div>
        <h2 style="color: #dc3545; margin-bottom: 16px;">Access Denied</h2>
        <p style="color: #666; margin-bottom: 24px; line-height: 1.5;">${message}</p>
        <p style="color: #999; font-size: 14px; margin-bottom: 24px;">You will be redirected to the student dashboard.</p>
        <button id="leaveMeetingBtn" style="
            background: #dc3545;
            color: white;
            border: none;
            padding: 12px 24px;
            border-radius: 6px;
            font-size: 16px;
            cursor: pointer;
        ">Leave Meeting</button>
    `;

    modal.appendChild(content);
    document.body.appendChild(modal);

    // Handle leave meeting button
    document.getElementById('leaveMeetingBtn').onclick = () => {
        // Try to leave the meeting
        try {
            // Look for leave meeting button in Google Meet
            const leaveButton = document.querySelector('[aria-label*="Leave call"], [aria-label*="Leave meeting"]');
            if (leaveButton) {
                leaveButton.click();
            } else {
                // Fallback: redirect to dashboard
                window.location.href = 'http://localhost:5173/dashboard';
            }
        } catch (e) {
            // Fallback: redirect to dashboard
            window.location.href = 'http://localhost:5173/dashboard';
        }
    };

    // Auto-redirect after 10 seconds
    setTimeout(() => {
        window.location.href = 'http://localhost:5173/dashboard';
    }, 10000);
}

// Check if a participant is authorized
function isParticipantAuthorized(participantName) {
    if (!groupValidation || !groupValidation.members) {
        return true; // If no validation data, allow all
    }

    // Check if participant is in the approved members list
    const isAuthorized = groupValidation.members.some(member => 
        member.status === 'approved' && 
        (member.name === participantName || member.email === participantName)
    );

    return isAuthorized;
}

// Remove unauthorized participants
function removeUnauthorizedParticipants() { /* disabled */ }

// Show alert for unauthorized participant
function showUnauthorizedParticipantAlert() { /* disabled */ }

// Determine participant status based on attendance data
function determineParticipantStatus(participant) {
    if (!participant.attendedDuration) return 'joined';
    if (participant.attendedDuration < 60) return 'late'; // Less than 1 minute
    return 'present';
}

// Format duration from seconds to HH:MM:SS
function formatDuration(seconds) {
    if (typeof seconds !== 'number') return '00:00:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Send immediate update when participants change
function sendImmediateUpdate(type, participant) {
    try {
        const updatePayload = {
            meetCode: window.location.pathname.substring(1),
            timestamp: new Date().toISOString(),
            type: type, // 'join' or 'leave'
            participant: participant,
            currentParticipants: Array.from(attendanceData.values())
        };
        
        console.log(`🚀 Sending immediate ${type} update:`, updatePayload);
        
        // Update local storage for popup monitoring
        try {
            chrome.storage.local.set({
                realtimeMonitoring: {
                    meetCode: updatePayload.meetCode,
                    updatedAt: updatePayload.timestamp,
                    participantCount: updatePayload.currentParticipants.length,
                    participants: updatePayload.currentParticipants,
                    lastEvent: {
                        type: type,
                        participant: participant,
                        timestamp: updatePayload.timestamp
                    }
                }
            });
        } catch (e) {
            console.warn('Could not update local storage:', e);
        }
        
        chrome.runtime.sendMessage({ type: 'ATTENDANCE_PROGRESS', payload: updatePayload }, (response) => {
            if (chrome.runtime.lastError) {
                console.log('⚠️ Background failed, trying direct fetch for immediate update:', chrome.runtime.lastError);
                fetch('http://127.0.0.1:8000/api/attendance/progress', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(updatePayload)
                })
                .then(response => response.json())
                .then(data => console.log(`✅ Immediate ${type} update sent via direct fetch:`, data))
                .catch(err => console.error(`❌ Direct fetch failed for ${type} update:`, err));
            } else {
                console.log(`✅ Immediate ${type} update sent via background:`, response);
            }
        });
    } catch (e) {
        console.error(`❌ Error sending immediate ${type} update:`, e);
    }
}

// Detect join/leave events by comparing current vs previous participants
function detectJoinLeaveEvents() {
    const currentKeys = Array.from(participantsList.keys());
    const previousKeys = Array.from(previousParticipants.keys());
    
    // Find new participants (joined)
    const joined = currentKeys.filter(key => !previousKeys.includes(key));
    joined.forEach(avatarUrl => {
        const participant = participantsList.get(avatarUrl);
        console.log(`👋 Student joined: ${participant}`);
        sendImmediateUpdate('join', {
            name: participant,
            avatarUrl: avatarUrl,
            joinTime: new Date().toISOString(),
            isNew: true,
            status: 'joined'
        });
    });
    
    // Find left participants (left)
    const left = previousKeys.filter(key => !currentKeys.includes(key));
    left.forEach(avatarUrl => {
        const participant = previousParticipants.get(avatarUrl);
        console.log(`👋 Student left: ${participant}`);
        sendImmediateUpdate('leave', {
            name: participant,
            avatarUrl: avatarUrl,
            leaveTime: new Date().toISOString(),
            status: 'left'
        });
    });
    
    // Update previous participants for next comparison
    previousParticipants.clear();
    participantsList.forEach((name, avatarUrl) => {
        previousParticipants.set(avatarUrl, name);
    });
}

function track_attendance() {
    // Collect participants with robust selectors
    openParticipantsPanelIfClosed();
    collectParticipantsInto(participantsList);

    // Check for unauthorized participants
    removeUnauthorizedParticipants();

    // Detect join/leave events immediately
    detectJoinLeaveEvents();

    if (participantsList.size > 0) {

        if (meetDuration == 1) {
            startTime = new Date();
        }
        
        // Ensure startTime is always defined
        if (!startTime) {
            startTime = new Date();
        }

        participantsList.forEach(function(name, avatarUrl) {
            if (attendanceData.has(avatarUrl)) {
                let data = attendanceData.get(avatarUrl);
                data.attendedDuration += 1;
                data.lastAttendedTimeStamp = new Date();
                attendanceData.set(avatarUrl, data);
            } else {
                let joinTime = new Date();
                let data = {
                    avatarUrl: avatarUrl,
                    name: name,
                    joinTime: joinTime.getHours() + ":" + joinTime.getMinutes() + ":" + joinTime.getSeconds(),
                    attendedDuration: 1,
                    lastAttendedTimeStamp: new Date()
                };
                attendanceData.set(avatarUrl, data);
            }
        });

        meetDuration += 1;

        // Periodically broadcast progress to backend for realtime dashboard (every 3s)
        const now = Date.now();
        if (now - lastBroadcastAt > 3000) {
            lastBroadcastAt = now;
            try {
                const progressPayload = {
                    meetCode: window.location.pathname.substring(1),
                    timestamp: new Date().toISOString(),
                    participants: Array.from(attendanceData.values())
                };
                console.log('📡 Sending progress update:', progressPayload);
                
                // Write enhanced realtime snapshot for popup monitoring
                try {
                    const enhancedParticipants = progressPayload.participants.map(p => ({
                        ...p,
                        status: determineParticipantStatus(p),
                        lastSeen: new Date().toISOString(),
                        durationFormatted: formatDuration(p.attendedDuration || 0)
                    }));
                    
                    chrome.storage.local.set({
                        realtimeMonitoring: {
                            meetCode: progressPayload.meetCode,
                            updatedAt: progressPayload.timestamp,
                            participantCount: progressPayload.participants.length,
                            participants: enhancedParticipants,
                            sessionStartTime: startTime ? startTime.toISOString() : new Date().toISOString(),
                            currentDuration: meetDuration
                        }
                    });
                } catch (e) {
                    console.warn('Could not update realtime monitoring storage:', e);
                }
                
                try {
                    chrome.runtime.sendMessage({ type: 'ATTENDANCE_PROGRESS', payload: progressPayload }, (response) => {
                        if (chrome.runtime.lastError) {
                            console.log('⚠️ Background failed, trying direct fetch:', chrome.runtime.lastError);
                            // Fallback to direct fetch if messaging fails
                            fetch('http://127.0.0.1:8000/api/attendance/progress', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(progressPayload)
                            })
                            .then(response => response.json())
                            .then(data => console.log('✅ Progress sent via direct fetch:', data))
                            .catch(err => console.error('❌ Direct fetch failed:', err));
                        } else {
                            console.log('✅ Progress sent via background:', response);
                        }
                    });
                } catch (e) {
                    console.error('❌ Error sending progress:', e);
                }
            } catch (e) {
                console.error('❌ Error creating progress payload:', e);
            }
        }

    } else {
        try {
            meetActionButtons[participantsButtonIndex % meetActionButtons.length].click();
        } catch (error) {
            stop();
        }
    }
}

function start() {
    // Respect extension enabled/disabled state
    try {
        chrome.storage.local.get(['extEnabled'], (res) => {
            const enabled = res.extEnabled !== false; // default true
            if (!enabled) {
                console.log('NE-Attend: extension disabled, not starting tracker');
                return;
            }
            tracking = setInterval(track_attendance, 1000);
        });
    } catch (e) {
        tracking = setInterval(track_attendance, 1000);
    }
}

let stop = STOP = function() {
    if (finalizedOnce) return; // already finalized
    finalizedOnce = true;
    clearInterval(tracking);
    let meetCode = window.location.pathname.substring(1);
    let date = new Date();
    let dd = date.getDate();
    let mm = date.getMonth() + 1;
    let yyyy = date.getFullYear();

    let uuid = "meet_attendance_report_" + meetCode + dd + mm + yyyy + date.getHours() + date.getMinutes() + date.getSeconds() + date.getMilliseconds();

    date = dd + '/' + mm + "/" + yyyy;

    let stopTime = new Date();

    attendanceData.forEach(function(data, avatarUrl) {
        if (data.lastAttendedTimeStamp) {
            data.leaveTime = data.lastAttendedTimeStamp.getHours() + ":" + data.lastAttendedTimeStamp.getMinutes() + ":" + data.lastAttendedTimeStamp.getSeconds();
        } else {
            data.leaveTime = "00:00:00";
        }
        attendanceData.set(avatarUrl, data);
    });

    var attendanceDetails = {
        meetCode: meetCode,
        date: date,
        startTime: startTime ? startTime.getHours() + ":" + startTime.getMinutes() + ":" + startTime.getSeconds() : "00:00:00",
        stopTime: stopTime.getHours() + ":" + stopTime.getMinutes() + ":" + stopTime.getSeconds(),
        participants: Array.from(attendanceData.values())
    }

    attendanceReport = {}
    attendanceReport[uuid] = attendanceDetails

    chrome.storage.local.set(attendanceReport, function() {
        console.log("Attendance saved successfully.");
    });

    // Send data to NE-Attend website
    sendAttendanceDataToNEAttend(attendanceDetails);
}

// Function to send attendance data to NE-Attend website
function sendAttendanceDataToNEAttend(attendanceDetails) {
    try {
        chrome.runtime.sendMessage({ type: 'ATTENDANCE_FINAL', payload: attendanceDetails }, (res) => {
            console.log('Attendance data sent to NE-Attend:', res);
            if (!dashboardOpenedOnce) {
                dashboardOpenedOnce = true;
                window.open('http://localhost:5173/instructor-dashboard');
            }
        });
    } catch (error) {
        console.error('Messaging failed, fallback fetch:', error);
        fetch('http://127.0.0.1:8000/api/attendance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(attendanceDetails)
        })
        .catch(() => {})
        .finally(() => {
            if (!dashboardOpenedOnce) {
                dashboardOpenedOnce = true;
                window.open('http://localhost:5173/instructor-dashboard');
            }
        });
    }
}

/*
---------------------------------------------------
Update ui of google meet to support extra features.
---------------------------------------------------
*/

// Status badge helpers (only visible when extension is enabled)
let statusText = document.createElement("button");
statusText.id = "status";
statusText.className = "Jyj1Td CkXZgc";
statusText.innerHTML = "&nbsp;🔴 Running NeAttend";
statusText.style.color = "red";
statusText.style.fontWeight = "bold";
statusText.style.padding = "auto";
statusText.style.border = "none";
statusText.style.outline = "none";
statusText.style.background = "transparent";

const blinkSpeed = 500;
let blinkTimer = null;
function startBlink() {
    if (blinkTimer) return;
    blinkTimer = setInterval(function() {
        statusText.style.visibility = (statusText.style.visibility == 'hidden' ? '' : 'hidden');
    }, blinkSpeed);
}
function stopBlink() { if (blinkTimer) { clearInterval(blinkTimer); blinkTimer = null; } }

function getStatusContainer() {
    const containers = document.getElementsByClassName("Qp8KI");
    return (containers && containers[0]) ? containers[0] : null;
}
function showStatusBadge() {
    const container = getStatusContainer();
    if (!container) return;
    if (!container.contains(statusText)) {
        container.appendChild(statusText);
    }
    startBlink();
}
function hideStatusBadge() {
    stopBlink();
    try {
        if (statusText && statusText.parentElement) {
            statusText.parentElement.removeChild(statusText);
        }
    } catch (e) {}
}

function isOnMeetPage() {
    try {
        return window.location.hostname === 'meet.google.com' && window.location.pathname.length > 1;
    } catch (e) { return false; }
}

/*
-------------------
start the extension
-------------------
*/

let engine = setInterval(startEngine, 1000);

async function startEngine() {
    try {
        meetActionButtons = document.getElementsByClassName("NtU4hc");
        // Check toggle state before showing badge or starting
        try {
            chrome.storage.local.get(['extEnabled'], (res) => {
                const enabled = res.extEnabled !== false; // default true
                extEnabledCache = enabled;
                if (enabled && isOnMeetPage()) {
                    showStatusBadge();
                    start();
                } else {
                    hideStatusBadge();
                }
            });
        } catch (e) {
            // Fallback: assume enabled
            extEnabledCache = true;
            if (isOnMeetPage()) {
                showStatusBadge();
                start();
            }
        }
        // Keep engine alive; Meet DOM can load late or URL can change
    } catch (error) {
        console.error('Error starting engine:', error);
    }
};

// React to enable/disable changes at runtime
try {
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && Object.prototype.hasOwnProperty.call(changes, 'extEnabled')) {
            const enabled = changes.extEnabled.newValue !== false;
            extEnabledCache = enabled;
            if (enabled && isOnMeetPage()) {
                console.log('NE-Attend: enabled via toggle, starting tracker');
                showStatusBadge();
                start();
            } else {
                console.log('NE-Attend: disabled via toggle, stopping tracker');
                try { clearInterval(tracking); } catch (e) {}
                hideStatusBadge();
                tracking = null;
            }
        }
    });
} catch (e) {}

// Initialize cached toggle state
try {
    chrome.storage.local.get(['extEnabled'], (res) => {
        extEnabledCache = res.extEnabled !== false; // default true
    });
} catch (e) {}

// Guarded start: prevent duplicate intervals
const originalStart = start;
start = function() {
    if (tracking) return; // already running
    if (!extEnabledCache || !isOnMeetPage()) return;
    originalStart();
};

// URL monitor: auto-start/stop on navigation within Meet
let lastUrl = location.href;
setInterval(() => {
    const currentUrl = location.href;
    if (currentUrl !== lastUrl) {
        lastUrl = currentUrl;
        if (extEnabledCache && isOnMeetPage()) {
            showStatusBadge();
            start();
        } else {
            try { clearInterval(tracking); } catch (e) {}
            tracking = null;
            hideStatusBadge();
        }
    }
    // Also recover if DOM becomes ready after delay
    if (extEnabledCache && isOnMeetPage() && !tracking) {
        showStatusBadge();
        start();
    }
}, 1000);