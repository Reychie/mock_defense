chrome.runtime.onInstalled.addListener(function() {
    chrome.tabs.create({
        url: "http://localhost:5173/dashboard",
        active: true
    });
});

// Proxy network calls from content scripts (avoids mixed-content/CORS from https Meet)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        try {
            if (message && message.type === 'ATTENDANCE_PROGRESS') {
                await fetch('http://127.0.0.1:8000/api/attendance/progress', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(message.payload || {})
                });
                sendResponse({ ok: true });
                return;
            }
            if (message && message.type === 'ATTENDANCE_FINAL') {
                const res = await fetch('http://127.0.0.1:8000/api/attendance', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(message.payload || {})
                });
                const data = await res.json().catch(() => ({}));
                sendResponse({ ok: true, data });
                return;
            }
        } catch (e) {
            sendResponse({ ok: false, error: String(e) });
        }
    })();
    return true; // keep the message channel open for async response
});